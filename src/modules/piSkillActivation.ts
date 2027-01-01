import { MAX_ENTRY_BYTES, type PiOwnerRef } from "./piTranscriptStore";
import { isDebugModeEnabled } from "./debugMode";
import {
  resolveSkillPythonRuntimeDeclaration,
  prepareSkillPythonRuntime,
} from "./acp/skillRun/acpRuntimeDependencyWrapper";
import { inspectPiOwner } from "./piOwnerPersistence";
import type {
  PiGatewayToolDefinition,
  PiGatewayExecution,
} from "./piToolGateway";
import {
  fitsPiSkillContext,
  type PiPreparedMessage,
  type PiTurnPreparationInput,
} from "./piTurnPreparation";
import {
  scanPluginSkillRegistry,
  computeDirectoryChecksum,
  type PluginSkillRegistryScanOptions,
  type PluginSkillRegistrySnapshot,
  type PluginSkillRegistryEntry,
} from "./workflow/catalog/pluginSkillRegistry";
import {
  readRuntimeTextFileStrict,
  resolveRuntimePathIdentity,
} from "./runtimePersistence";
import type { PreparedSkillRun } from "./skillRunPreparation";
import { sha256PrefixedHex } from "../utils/sha256";

type Frozen = PiTurnPreparationInput["frozen"];
type Activation = {
  id: string;
  source: string;
  checksum: string;
  needsPython?: boolean;
  version?: string;
  text: string;
  callId: string;
};

export type PiSkillSession = Awaited<ReturnType<typeof createPiSkillSession>>;
export type PiSkillRoots = PluginSkillRegistryScanOptions;

function failed(reason: string): PiGatewayExecution {
  return {
    status: "failed",
    code:
      reason === "context_budget_exceeded" || reason === "resource_limited"
        ? reason
        : "policy_denied",
    effectCertainty: "confirmed_none",
    details: { reason },
  };
}

async function runnerFor(entry: PluginSkillRegistryEntry) {
  const { path } = await resolveRuntimePathIdentity({
    root: entry.sourceDir,
    path: entry.runnerJsonPath,
  });
  return JSON.parse(await readRuntimeTextFileStrict(path));
}

async function sourceKey(entry: PluginSkillRegistryEntry) {
  const key = await sha256PrefixedHex(
    new TextEncoder().encode(
      JSON.stringify([entry.sourceKind, entry.sourceDir]),
    ),
  );
  if (!key) throw new Error("pi_hash_unavailable");
  return key;
}

export async function createPiSkillSession(args: {
  owner: PiOwnerRef;
  root?: string;
  skillRoots?: PiSkillRoots;
  registry?: PluginSkillRegistrySnapshot;
  workspace: string;
  main?: PreparedSkillRun;
  mainPython?: string;
  python?: Map<string, string>;
  preparePython?: typeof prepareSkillPythonRuntime;
  commit: (activation: Activation, turnId?: string) => Promise<unknown>;
}) {
  const { owner, main } = args;
  const registry =
    args.registry ?? (await scanPluginSkillRegistry(args.skillRoots));
  const catalog = new Map(
    registry.entries
      .filter((e) => e.sourceKind !== "xpi-bundled")
      .map((e) => [e.skillId, e]),
  );
  const inspection = await inspectPiOwner(owner, args.root);
  if (inspection.status !== "valid")
    throw new Error("pi_skill_recovery_required");
  const active = new Map<string, Activation>();
  const python = args.python ?? new Map<string, string>();
  for (const entry of inspection.entries) {
    if (entry.kind !== "skill_activation") continue;
    const a = entry.payload as Activation;
    if (
      !a ||
      ![a.id, a.text, a.checksum, a.source, a.callId].every(
        (v) => typeof v === "string" && v.length,
      ) ||
      active.has(a.id) ||
      main?.skillId === a.id
    )
      throw new Error("pi_skill_recovery_required");
    active.set(a.id, a);
  }
  const isMain = (id: string) => main?.skillId === id;
  let frozen: Frozen | undefined;
  let tail: PiPreparedMessage[] = [];
  let storageFailed = false;

  function project(base: Frozen, extra?: Activation): Frozen {
    const loaded = Array.from(active.values());
    if (extra) loaded.push(extra);
    const skills: Frozen["resources"]["skills"] = [];
    if (base.tools.tools.some((t) => t.name === "skill")) {
      for (const e of catalog.values()) {
        if (
          !isMain(e.skillId) &&
          !active.has(e.skillId) &&
          e.skillId !== extra?.id
        )
          skills.push({
            ref: "skill:" + e.skillId,
            name: e.skillId,
            description: e.description,
            digest: e.checksum,
            available: true,
          });
      }
    }
    return {
      ...base,
      resources: { ...base.resources, skills },
      instructions: [
        ...base.instructions,
        ...loaded.map((a) => ({
          ref: "skill:" + a.id,
          source: "owner" as const,
          revision: a.checksum,
          digest: a.checksum,
          discoveryVersion: "pi-skill:v1",
          text: "Active Skill " + a.id + " (skill://" + a.id + "/)\n" + a.text,
        })),
      ],
    };
  }

  async function resolve(id: string) {
    const a = active.get(id);
    if (!a && !isMain(id)) throw new Error("pi_skill_not_active");
    const e = catalog.get(id);
    if (
      !e ||
      (a
        ? e.checksum !== a.checksum || (await sourceKey(e)) !== a.source
        : e.sourceDir !== main!.primarySkillDir ||
          e.checksum !== main!.resources.checksum)
    )
      throw new Error("pi_skill_changed");
    const verified = await computeDirectoryChecksum(e.sourceDir).catch(
      () => null,
    );
    if (verified?.checksum !== e.checksum) throw new Error("pi_skill_changed");
    return {
      root: e.sourceDir,
      trustedGate:
        isMain(id) &&
        (e.sourceKind === "official" ||
          (e.sourceKind === "dev-local" && isDebugModeEnabled())),
      checksum: e.checksum,
      files: a
        ? verified.runtimeTreeManifest.entries
            .filter((f) => f.kind === "file")
            .map((f) => f.relativePath)
        : main!.resources.files,
      needsPython: a?.needsPython,
      python: a ? python.get(id) : args.mainPython,
    };
  }

  const definition: PiGatewayToolDefinition = {
    name: "skill",
    capabilityId: "pi.native.skill",
    description:
      "Load a listed Skill by name. Wait for activation before using read on skill://<name>/<path> or binding Shell with skill. Skill guidance cannot override the task contract or permissions.",
    schema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          pattern: "\\S",
          description: "Exact registered Skill ID from this session's list.",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
    minimumEffects: ["bounded-read"],
    maxResultBytes: 4096,
    batchMode: "deferred",
    async classify(value) {
      const { name } = value as { name: string };
      const e = catalog.get(name);
      const effects: [
        "bounded-read",
        ...("code-execution" | "external-egress")[],
      ] = ["bounded-read"];
      const authorizationKeys: string[] = [];
      if (e && !isMain(name) && !python.has(name)) {
        const runner = await runnerFor(e).catch(() => {
          throw new Error("pi_skill_changed");
        });
        if (resolveSkillPythonRuntimeDeclaration(runner)) {
          effects.push("code-execution", "external-egress");
          authorizationKeys.push(
            "skill-runtime:" + (await sourceKey(e)) + ":" + e.checksum,
          );
        }
      }
      return {
        effects,
        authorizationKeys,
        resourceKeys: ["skill-activation:" + owner.kind + ":" + owner.ownerId],
        cost: 1,
      };
    },
    async execute(value, ctx) {
      const { name: id } = value as { name: string };
      const receipt: PiGatewayExecution = {
        status: "completed",
        effectCertainty: "confirmed_complete",
        value: { name: id, root: "skill://" + id + "/" },
      };
      if (storageFailed) throw new Error("pi_skill_persistence_failed");
      if (ctx.signal.aborted)
        return { status: "canceled", effectCertainty: "not_started" };
      const previous = active.get(id);
      if (isMain(id) || previous) {
        try {
          await resolve(id);
        } catch {
          return failed("pi_skill_changed");
        }
        if (!previous?.needsPython || python.has(id)) return receipt;
      }
      const entry = catalog.get(id);
      if (!entry) return failed("pi_skill_unavailable");
      if (!frozen) return failed("pi_skill_context_unavailable");
      let candidate: Activation;
      let executable: string | undefined;
      try {
        const runner = await runnerFor(entry);
        const { path } = await resolveRuntimePathIdentity({
          root: entry.sourceDir,
          path: entry.skillMdPath,
        });
        candidate = previous ?? {
          id,
          source: await sourceKey(entry),
          checksum: entry.checksum,
          ...(resolveSkillPythonRuntimeDeclaration(runner)
            ? { needsPython: true }
            : {}),
          ...(typeof runner.version === "string"
            ? { version: runner.version }
            : {}),
          text: await readRuntimeTextFileStrict(path),
          callId: ctx.callId!,
        };
        if (
          !candidate.text.trim() ||
          (await computeDirectoryChecksum(entry.sourceDir)).checksum !==
            entry.checksum
        )
          return failed("pi_skill_changed");
        if (
          new TextEncoder().encode(JSON.stringify(candidate)).length >=
          MAX_ENTRY_BYTES
        )
          return failed("resource_limited");
        if (
          !previous &&
          !(await fitsPiSkillContext(owner, project(frozen, candidate), tail))
        )
          return failed("context_budget_exceeded");
        if (candidate.needsPython) {
          if (
            !frozen.tools.tools.some(
              (t) => t.name === "bash" || t.name === "powershell",
            ) ||
            !ctx.authorizedKeys?.includes(
              "skill-runtime:" + candidate.source + ":" + entry.checksum,
            )
          )
            return failed("pi_skill_runtime_unavailable");
          executable = await (args.preparePython ?? prepareSkillPythonRuntime)({
            runnerJson: runner,
            cwd: args.workspace,
            signal: ctx.signal,
          });
          if (!executable) return failed("pi_skill_runtime_unavailable");
          if (
            (await computeDirectoryChecksum(entry.sourceDir)).checksum !==
            entry.checksum
          )
            return failed("pi_skill_changed");
        }
      } catch {
        return ctx.signal.aborted
          ? { status: "canceled", effectCertainty: "not_started" }
          : failed("pi_skill_preparation_failed");
      }
      if (ctx.signal.aborted)
        return { status: "canceled", effectCertainty: "not_started" };
      try {
        if (!previous) await args.commit(candidate, ctx.sourceTurnId);
      } catch (error) {
        if (error instanceof Error && error.message === "pi_entry_too_large")
          return failed("resource_limited");
        storageFailed = true;
        return {
          status: "failed",
          code: "persistence_failed",
          effectCertainty: "unknown",
        };
      }
      active.set(id, candidate);
      if (executable) python.set(id, executable);
      return receipt;
    },
  };
  return {
    definition,
    resolve,
    project(base: Frozen) {
      if (storageFailed) throw new Error("pi_skill_persistence_failed");
      frozen = base;
      return project(base);
    },
    remember(messages: readonly PiPreparedMessage[]) {
      const history = messages.filter((m) => m.entryIds.length);
      const start = history.map((m) => m.role).lastIndexOf("user");
      tail = history.slice(Math.max(0, start));
    },
  };
}

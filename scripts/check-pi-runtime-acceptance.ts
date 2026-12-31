import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify, isDeepStrictEqual } from "node:util";
import semver from "semver";
import { pathToFileURL } from "node:url";
import { readZipArchiveEntries } from "./zip-archive";
import {
  PI_BUNDLE_LIMITS,
  PI_RUNTIME_BUILD_IDENTITY_ENTRY,
  PI_RUNTIME_VERSION,
  assertCandidatePiRuntimeBuildIdentity,
  type PiBundleEvidence,
} from "../src/config/piRuntimeBuild";
import {
  PI_RUNTIME_CAPACITY_DEFAULT,
  PI_RUNTIME_VALIDATED_CAPACITY,
} from "../src/modules/piRuntimeLifecycle";
export { PI_BUNDLE_LIMITS } from "../src/config/piRuntimeBuild";
import {
  PI_CAPACITY_LIMITS,
  validatePiCapacityPerformanceRecord,
} from "../tests/zotero/performanceProbeDigest";
import {
  loadCompatibilityManifest,
  sha256File,
  PI_E2E_PHASES,
  type CompatibilityManifest,
  type CompatibilityReceipt,
} from "./zotero-compatibility-fixture";

export type PiAcceptanceCandidate = {
  sourceCommit: string;
  dirty: boolean;
  xpiSha256: string;
  version: string;
  capacity: number;
};
export type PiEvidenceStatus =
  | "passed"
  | "failed"
  | "missing"
  | "not_applicable";
const behaviorDomains = ["core", "ui", "workflow"] as const;
type BehaviorDomain = (typeof behaviorDomains)[number];
type BehaviorResult = {
  domain: BehaviorDomain;
  status: "passed" | "failed";
  cases?: { expected: string[]; passed: string[]; failed: string[] };
};
export type PiAcceptanceEvidence = {
  id: string;
  candidate: PiAcceptanceCandidate;
  status: PiEvidenceStatus;
  recordedAt: string;
  environment: string;
  artifact: string;
  behavior?: BehaviorResult[];
  confirmer?: string;
  installed?: {
    hostId: string;
    hostVersion: string;
    formalXpi: boolean;
    observed: string[];
    catalog?: {
      runtimeVersion: string;
      revisionA: string;
      revisionB: string;
      unchangedXpi: boolean;
    };
    cleanup?: {
      sample: "synthetic-development-cleanup";
      startupsObserved: number;
    };
  };
  manual?: {
    zoteroMajor: number;
    observed: string[];
    sourceEvidence: string[];
  };
  bundle?: PiBundleEvidence;
  approval?: {
    confirmer: string;
    candidateSha256: string;
    recordedAt: string;
    artifact: string;
  };
  performance?: {
    finalCandidate: boolean;
    builtCapacity: number;
    workloadCapacity: number;
    maxActive: number;
    warmupMs: number;
    idleMs: number;
    loadMs: number;
    settleMs: number;
    forcedGc: boolean;
    eventLoopP95Ms: number;
    maxStallMs: number;
    foregroundAdmissionMs: number;
    baselineRssBytes: number;
    peakRssBytes: number;
    settledRssBytes: number;
    eventLoss: number;
    starvation: number;
    overCapacity: number;
    unexplainedFailures: number;
  };
  capacitySelection?: {
    selected: number;
    committedDefault: number;
    exploration: Array<{
      platform: "linux-x64" | "windows-x64";
      capacity: number;
      passed: boolean;
      artifact: string;
    }>;
  };
  upgrade?: {
    baselineCommit: string;
    baselineVersion: string;
    baselineXpiSha256: string;
    seededWithInstalledBaseline: boolean;
    legacyPreserved: boolean;
  };
};
type PiEvidenceAttempt = PiAcceptanceEvidence & { valid: boolean };
type PiPlan =
  | { scope: "full"; reason: string; baseline?: never }
  | {
      scope: Exclude<ReturnType<typeof piEvidenceScope>, "full">;
      baseline: PiAcceptanceCandidate;
    };
export type PiAcceptanceReport = {
  plan: PiPlan;
  schema: "zotero-agents.pi-runtime-acceptance.v1";
  candidate: PiAcceptanceCandidate;
  accepted: boolean;
  items: Array<{
    id: string;
    blocking: boolean;
    status: PiEvidenceStatus;
    attempts: PiEvidenceAttempt[];
    source: "baseline" | "candidate";
    reason: string;
  }>;
};

export const PI_UPGRADE_BASELINE = "9218f30899e47d6e9b852dec978be81b1f802c2f";
const LIVE_SMOKE = [
  "api-key",
  "chatgpt-lifecycle",
  "exa",
  "byok-brave-or-perplexity",
  "openai-web-api-key",
  "openai-web-chatgpt",
  "anthropic-search",
  "anonymous-fetch",
];
const MANUAL_OBSERVATIONS: Record<string, string[]> = {
  "api-key": ["streaming"],
  "chatgpt-lifecycle": [
    "login",
    "streaming",
    "refresh-or-reuse",
    "logout",
    "unavailable-after-clear",
    "reconnect",
    "discovery",
    "function-continuation",
    "actual-completed",
    "actual-usage",
    "scope-plan-state",
  ],
  exa: ["search-results"],
  "byok-brave-or-perplexity": ["search-results"],
  "openai-web-api-key": ["search-results"],
  "openai-web-chatgpt": ["search-results", "actual-completed", "citations"],
  "anthropic-search": ["search-results"],
  "anonymous-fetch": ["public-content"],
};
const INSTALLED_OBSERVATIONS: Record<string, string[]> = {
  catalog: [
    "official-http",
    "new-model",
    "new-turn-metadata",
    "active-turn-frozen",
    "unknown-capabilities",
    "binding-preserved",
    "seed-cache",
    "update-failure-recovery",
    "account-isolation",
    "late-result-rejected",
    "main-usage",
    "compaction-usage",
    "title-usage",
    "history-usage-frozen",
  ],
  "development-cleanup": [
    "retired-credentials-removed",
    "retired-configuration-removed",
    "retired-cache-removed",
    "retired-defaults-removed",
    "other-configuration-preserved",
    "other-defaults-preserved",
    "history-preserved",
    "workspace-preserved",
    "effect-receipts-preserved",
    "unknown-no-replay",
    "idempotent",
  ],
};
function installedKind(id: string) {
  const parts = id.split(":");
  return parts[0] === "compatibility" &&
    parts.length === 3 &&
    INSTALLED_OBSERVATIONS[parts[2]]
    ? parts[2]
    : undefined;
}

export function piEvidenceScope(files: string[]) {
  let scope: "ordinary" | "presentation" | "settings" = "ordinary";
  for (const file of files) {
    if (
      file === "README.md" ||
      /^(docs|openspec\/changes\/archive)\/.+\.md$/.test(file)
    )
      continue;
    if (file === "src/modules/workflow/settings/zoteroAgentSettingsPiAccess.ts")
      scope = "settings";
    else if (
      file === "src/modules/workflow/settings/zoteroAgentSettingsLabels.ts"
    ) {
      if (scope === "ordinary") scope = "presentation";
    } else return "full";
  }
  return scope;
}

export function requiredPiEvidence(manifest: CompatibilityManifest) {
  const requirements: Array<{ id: string; blocking: boolean }> = [];
  for (const target of manifest.targets) {
    if (target.policy.mainBehavior) {
      requirements.push({
        id: `compatibility:${target.id}:full`,
        blocking: target.policy.blocking,
      });
      requirements.push({
        id: `compatibility:${target.id}:pi`,
        blocking: target.policy.blocking,
      });
      for (const kind of ["catalog", "development-cleanup"]) {
        requirements.push({
          id: `compatibility:${target.id}:${kind}`,
          blocking: target.policy.blocking,
        });
      }
    }
    if (target.policy.xpiSmoke) {
      requirements.push({
        id: `compatibility:${target.id}:xpi-fresh`,
        blocking: target.policy.blocking,
      });
      requirements.push({
        id: `compatibility:${target.id}:xpi-upgrade`,
        blocking: target.policy.blocking,
      });
    }
  }
  for (const id of [
    "bundle",
    "local:node-full",
    "local:lint",
    "local:build",
    "local:workspace-identity",
    "local:security-fault",
    "windows:stdio-canary",
    ...LIVE_SMOKE.map((id) => `manual:${id}`),
  ])
    requirements.push({ id, blocking: true });
  for (const id of [
    "performance:linux-x64",
    "performance:windows-x64",
    "capacity-selection",
  ])
    requirements.push({ id, blocking: false });
  return requirements;
}

function matchingCandidate(a: PiAcceptanceCandidate, b: PiAcceptanceCandidate) {
  return (
    a.sourceCommit === b.sourceCommit &&
    !a.dirty &&
    !b.dirty &&
    a.xpiSha256 === b.xpiSha256 &&
    a.version === b.version &&
    a.capacity === b.capacity
  );
}
function safeReference(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 500 &&
    !path.isAbsolute(value) &&
    !/[:\\\r\n|]/.test(value) &&
    value.split("/").every((part) => part !== ".." && part !== "")
  );
}
function safeToken(value: unknown): value is string {
  return typeof value === "string" && /^[\w .@+-]{1,120}$/.test(value);
}
function validCandidate(candidate: PiAcceptanceCandidate) {
  return (
    /^[a-f\d]{40}$/.test(candidate.sourceCommit) &&
    /^[a-f\d]{64}$/.test(candidate.xpiSha256) &&
    candidate.dirty === false &&
    /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(candidate.version) &&
    [4, 6, 8, 12].includes(candidate.capacity)
  );
}
function projectCandidate(
  candidate: PiAcceptanceCandidate,
): PiAcceptanceCandidate {
  return {
    sourceCommit: /^[a-f\d]{40}$/.test(candidate.sourceCommit)
      ? candidate.sourceCommit
      : "",
    dirty: candidate.dirty !== false,
    xpiSha256: /^[a-f\d]{64}$/.test(candidate.xpiSha256)
      ? candidate.xpiSha256
      : "",
    version: /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(candidate.version)
      ? candidate.version
      : "",
    capacity: [4, 6, 8, 12].includes(candidate.capacity)
      ? candidate.capacity
      : 0,
  };
}
function nonnegative(values: number[]) {
  return values.every(
    (value) =>
      typeof value === "number" && Number.isFinite(value) && value >= 0,
  );
}

function projectMetric(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function effectiveStatus(
  evidence: PiAcceptanceEvidence,
  manifest: CompatibilityManifest,
): PiEvidenceStatus {
  if (evidence.status !== "passed") return evidence.status;
  const kind = installedKind(evidence.id);
  if (kind) {
    const installed = evidence.installed;
    const host = manifest.targets.find(
      (target) => target.id === evidence.id.split(":")[1],
    );
    if (
      !host ||
      !installed ||
      installed.hostId !== host.id ||
      installed.hostVersion !== host.version ||
      installed.formalXpi !== true ||
      !Array.isArray(installed.observed) ||
      !INSTALLED_OBSERVATIONS[kind].every((fact) =>
        installed.observed.includes(fact),
      )
    )
      return "failed";
    if (kind === "catalog") {
      const catalog = installed.catalog;
      if (
        !catalog ||
        catalog.runtimeVersion !== PI_RUNTIME_VERSION ||
        !safeToken(catalog.revisionA) ||
        !safeToken(catalog.revisionB) ||
        catalog.revisionA === catalog.revisionB ||
        catalog.unchangedXpi !== true
      )
        return "failed";
    } else if (
      installed.cleanup?.sample !== "synthetic-development-cleanup" ||
      !Number.isSafeInteger(installed.cleanup.startupsObserved) ||
      installed.cleanup.startupsObserved < 2
    )
      return "failed";
  }
  if (evidence.id.startsWith("manual:")) {
    const required = MANUAL_OBSERVATIONS[evidence.id.slice(7)];
    if (
      !safeToken(evidence.confirmer) ||
      !required ||
      !evidence.manual ||
      evidence.manual.zoteroMajor !== 10 ||
      !required.every((x) => evidence.manual?.observed.includes(x)) ||
      evidence.manual.sourceEvidence.length === 0 ||
      !evidence.manual.sourceEvidence.every(safeReference)
    )
      return "failed";
  }
  if (evidence.id === "bundle") {
    const m = evidence.bundle;
    if (
      !m ||
      !m.sameInputs ||
      !m.browserGuardPassed ||
      !m.excludedFully ||
      !nonnegative([m.rawBytes, m.gzipBytes, m.xpiDeltaBytes])
    )
      return "failed";
    const exceeded = (
      Object.keys(PI_BUNDLE_LIMITS) as Array<keyof typeof PI_BUNDLE_LIMITS>
    ).some((key) => m[key] > PI_BUNDLE_LIMITS[key]);
    if (
      exceeded &&
      (!safeToken(evidence.approval?.confirmer) ||
        evidence.approval?.candidateSha256 !== evidence.candidate.xpiSha256 ||
        !Number.isFinite(Date.parse(evidence.approval.recordedAt)) ||
        !safeReference(evidence.approval.artifact))
    )
      return "failed";
  }
  if (evidence.id.startsWith("performance:")) {
    const m = evidence.performance;
    if (
      !m ||
      !m.finalCandidate ||
      m.builtCapacity !== PI_RUNTIME_CAPACITY_DEFAULT ||
      m.builtCapacity !== evidence.candidate.capacity ||
      m.workloadCapacity !== PI_RUNTIME_VALIDATED_CAPACITY ||
      m.maxActive !== PI_RUNTIME_VALIDATED_CAPACITY ||
      m.forcedGc !== false ||
      !nonnegative([
        m.builtCapacity,
        m.workloadCapacity,
        m.maxActive,
        m.warmupMs,
        m.idleMs,
        m.loadMs,
        m.settleMs,
        m.eventLoopP95Ms,
        m.maxStallMs,
        m.foregroundAdmissionMs,
        m.baselineRssBytes,
        m.peakRssBytes,
        m.settledRssBytes,
        m.eventLoss,
        m.starvation,
        m.overCapacity,
        m.unexplainedFailures,
      ]) ||
      m.warmupMs < 60_000 ||
      m.idleMs < 60_000 ||
      m.loadMs < 900_000 ||
      m.settleMs < 120_000 ||
      m.eventLoopP95Ms > PI_CAPACITY_LIMITS.lagP95Ms ||
      m.maxStallMs > PI_CAPACITY_LIMITS.lagMaxMs ||
      m.foregroundAdmissionMs > PI_CAPACITY_LIMITS.foregroundAdmissionMs ||
      m.baselineRssBytes <= 0 ||
      m.peakRssBytes >
        m.baselineRssBytes + PI_CAPACITY_LIMITS.peakRssDeltaBytes ||
      m.settledRssBytes >
        m.baselineRssBytes + PI_CAPACITY_LIMITS.settledRssDeltaBytes ||
      m.eventLoss !== 0 ||
      m.starvation !== 0 ||
      m.overCapacity !== 0 ||
      m.unexplainedFailures !== 0
    )
      return "failed";
  }
  if (evidence.id === "capacity-selection") {
    const m = evidence.capacitySelection;
    if (
      !m ||
      m.selected !== PI_RUNTIME_VALIDATED_CAPACITY ||
      m.committedDefault !== PI_RUNTIME_CAPACITY_DEFAULT ||
      m.committedDefault !== evidence.candidate.capacity ||
      !Array.isArray(m.exploration) ||
      m.exploration.some((x) => !safeReference(x.artifact)) ||
      ![4, 6, 8, 12].every((capacity) =>
        ["linux-x64", "windows-x64"].every(
          (platform) =>
            m.exploration.filter(
              (x) => x.capacity === capacity && x.platform === platform,
            ).length === 1,
        ),
      )
    )
      return "failed";
    const passing = [4, 6, 8, 12].filter((capacity) =>
      ["linux-x64", "windows-x64"].every((platform) => {
        const rows = m.exploration.filter(
          (x) => x.capacity === capacity && x.platform === platform,
        );
        return rows.length === 1 && rows[0].passed === true;
      }),
    );
    if (
      m.exploration.length !== 8 ||
      !passing.includes(4) ||
      !passing.includes(m.selected)
    )
      return "failed";
  }
  if (evidence.id.endsWith(":xpi-upgrade")) {
    const m = evidence.upgrade;
    if (
      !m ||
      m.baselineCommit !== PI_UPGRADE_BASELINE ||
      m.baselineVersion !== "0.9.0" ||
      !/^[a-f\d]{64}$/.test(m.baselineXpiSha256) ||
      !m.seededWithInstalledBaseline ||
      !m.legacyPreserved
    )
      return "failed";
  }
  return "passed";
}

function projectBehavior(results: BehaviorResult[]): BehaviorResult[] {
  if (
    !results.length ||
    new Set(results.map((x) => x.domain)).size !== results.length
  )
    throw new Error("invalid_behavior_domains");
  return results.map(({ domain, status, cases }) => {
    if (
      !behaviorDomains.includes(domain) ||
      !["passed", "failed"].includes(status)
    )
      throw new Error("invalid_behavior_domain");
    if (!cases) return { domain, status };
    const { expected, passed, failed } = cases;
    const ids = new Set(expected);
    const observed = [...passed, ...failed];
    if (
      !expected.length ||
      ids.size !== expected.length ||
      !expected.every(safeToken) ||
      !observed.length ||
      new Set(observed).size !== observed.length ||
      !observed.every((x) => ids.has(x)) ||
      (status === "passed") !== !failed.length
    )
      throw new Error("invalid_behavior_cases");
    return {
      domain,
      status,
      cases: { expected: [...expected].sort(), passed, failed },
    };
  });
}

function behaviorStatus(attempts: PiEvidenceAttempt[]): PiEvidenceStatus {
  const completed = new Set<BehaviorDomain>();
  const partial = new Map<
    BehaviorDomain,
    { expected: string[]; passed: Set<string> }
  >();
  for (const attempt of attempts) {
    if (!attempt.behavior?.length) {
      completed.clear();
      partial.clear();
      if (attempt.status === "passed")
        for (const domain of behaviorDomains) completed.add(domain);
      continue;
    }
    for (const { domain, status, cases } of attempt.behavior) {
      if (!cases) {
        partial.delete(domain);
        if (status === "passed") completed.add(domain);
        else completed.delete(domain);
        continue;
      }
      const state = partial.get(domain) ?? {
        expected: cases.expected,
        passed: new Set(completed.has(domain) ? cases.expected : []),
      };
      completed.delete(domain);
      if (!isDeepStrictEqual(state.expected, cases.expected)) {
        state.passed.clear();
        continue;
      }
      for (const id of cases.failed) state.passed.delete(id);
      for (const id of cases.passed) state.passed.add(id);
      partial.set(domain, state);
      if (state.passed.size === state.expected.length) completed.add(domain);
    }
  }
  return completed.size === behaviorDomains.length ? "passed" : "failed";
}

export function buildPiAcceptanceReport(
  candidate: PiAcceptanceCandidate,
  manifest: CompatibilityManifest,
  evidence: PiAcceptanceEvidence[],
  plan: PiPlan = { scope: "full", reason: "no_verified_baseline" },
): PiAcceptanceReport {
  const items = requiredPiEvidence(manifest).map((required) => {
    const host = required.id.endsWith(":full")
      ? manifest.targets.find(
          (target) => required.id === "compatibility:" + target.id + ":full",
        )
      : undefined;
    const attempts: PiEvidenceAttempt[] = evidence
      .filter((item) => item.id === required.id)
      .map((item) => {
        const valid =
          validCandidate(item.candidate) &&
          matchingCandidate(candidate, item.candidate) &&
          (!item.behavior ||
            (!!host && item.environment === host.id + " " + host.version)) &&
          safeReference(item.artifact) &&
          safeToken(item.environment) &&
          Number.isFinite(Date.parse(item.recordedAt)) &&
          ["passed", "failed", "missing", "not_applicable"].includes(
            item.status,
          );
        // Project explicit fields so arbitrary input cannot leak into reports.
        return {
          id: required.id,
          candidate: projectCandidate(item.candidate),
          status: valid ? effectiveStatus(item, manifest) : "failed",
          valid,
          recordedAt: Number.isFinite(Date.parse(item.recordedAt))
            ? item.recordedAt
            : "",
          artifact: safeReference(item.artifact)
            ? item.artifact
            : "invalid-reference",
          environment: safeToken(item.environment)
            ? item.environment
            : "invalid-environment",
          ...(item.behavior
            ? { behavior: projectBehavior(item.behavior) }
            : {}),
          ...(safeToken(item.confirmer) ? { confirmer: item.confirmer } : {}),
          ...(item.installed && installedKind(item.id)
            ? {
                installed: {
                  hostId: safeToken(item.installed.hostId)
                    ? item.installed.hostId
                    : "invalid-host",
                  hostVersion: /^\d+\.\d+\.\d+$/.test(
                    item.installed.hostVersion,
                  )
                    ? item.installed.hostVersion
                    : "",
                  formalXpi: item.installed.formalXpi === true,
                  observed: Array.isArray(item.installed.observed)
                    ? item.installed.observed.filter((fact) =>
                        INSTALLED_OBSERVATIONS[
                          installedKind(item.id)!
                        ].includes(fact),
                      )
                    : [],
                  ...(item.installed.catalog
                    ? {
                        catalog: {
                          runtimeVersion: /^\d+\.\d+\.\d+$/.test(
                            item.installed.catalog.runtimeVersion,
                          )
                            ? item.installed.catalog.runtimeVersion
                            : "",
                          revisionA: safeToken(item.installed.catalog.revisionA)
                            ? item.installed.catalog.revisionA
                            : "",
                          revisionB: safeToken(item.installed.catalog.revisionB)
                            ? item.installed.catalog.revisionB
                            : "",
                          unchangedXpi:
                            item.installed.catalog.unchangedXpi === true,
                        },
                      }
                    : {}),
                  ...(item.installed.cleanup
                    ? {
                        cleanup: {
                          sample: "synthetic-development-cleanup" as const,
                          startupsObserved: projectMetric(
                            item.installed.cleanup.startupsObserved,
                          ),
                        },
                      }
                    : {}),
                },
              }
            : {}),
          ...(item.manual
            ? {
                manual: {
                  zoteroMajor: Number.isInteger(item.manual.zoteroMajor)
                    ? item.manual.zoteroMajor
                    : 0,
                  observed: item.manual.observed.filter((x) =>
                    MANUAL_OBSERVATIONS[item.id.slice(7)]?.includes(x),
                  ),
                  sourceEvidence:
                    item.manual.sourceEvidence.filter(safeReference),
                },
              }
            : {}),
          ...(item.bundle
            ? {
                bundle: {
                  rawBytes: projectMetric(item.bundle.rawBytes),
                  gzipBytes: projectMetric(item.bundle.gzipBytes),
                  xpiDeltaBytes: projectMetric(item.bundle.xpiDeltaBytes),
                  sameInputs: item.bundle.sameInputs === true,
                  browserGuardPassed: item.bundle.browserGuardPassed === true,
                  excludedFully: item.bundle.excludedFully === true,
                },
              }
            : {}),
          ...(item.approval &&
          safeToken(item.approval.confirmer) &&
          safeReference(item.approval.artifact)
            ? {
                approval: {
                  confirmer: item.approval.confirmer,
                  candidateSha256: /^[a-f\d]{64}$/.test(
                    item.approval.candidateSha256,
                  )
                    ? item.approval.candidateSha256
                    : "",
                  recordedAt: Number.isFinite(
                    Date.parse(item.approval.recordedAt),
                  )
                    ? item.approval.recordedAt
                    : "",
                  artifact: item.approval.artifact,
                },
              }
            : {}),
          ...(item.performance
            ? {
                performance: {
                  finalCandidate: item.performance.finalCandidate === true,
                  builtCapacity: projectMetric(item.performance.builtCapacity),
                  workloadCapacity: projectMetric(
                    item.performance.workloadCapacity,
                  ),
                  maxActive: projectMetric(item.performance.maxActive),
                  forcedGc: item.performance.forcedGc !== false,
                  warmupMs: projectMetric(item.performance.warmupMs),
                  idleMs: projectMetric(item.performance.idleMs),
                  loadMs: projectMetric(item.performance.loadMs),
                  settleMs: projectMetric(item.performance.settleMs),
                  eventLoopP95Ms: projectMetric(
                    item.performance.eventLoopP95Ms,
                  ),
                  maxStallMs: projectMetric(item.performance.maxStallMs),
                  foregroundAdmissionMs: projectMetric(
                    item.performance.foregroundAdmissionMs,
                  ),
                  baselineRssBytes: projectMetric(
                    item.performance.baselineRssBytes,
                  ),
                  peakRssBytes: projectMetric(item.performance.peakRssBytes),
                  settledRssBytes: projectMetric(
                    item.performance.settledRssBytes,
                  ),
                  eventLoss: projectMetric(item.performance.eventLoss),
                  starvation: projectMetric(item.performance.starvation),
                  overCapacity: projectMetric(item.performance.overCapacity),
                  unexplainedFailures: projectMetric(
                    item.performance.unexplainedFailures,
                  ),
                },
              }
            : {}),
          ...(item.capacitySelection
            ? {
                capacitySelection: {
                  selected: projectMetric(item.capacitySelection.selected),
                  committedDefault: projectMetric(
                    item.capacitySelection.committedDefault,
                  ),
                  exploration: item.capacitySelection.exploration
                    .filter(
                      (x) =>
                        x.platform === "linux-x64" ||
                        x.platform === "windows-x64",
                    )
                    .map((x) => ({
                      platform:
                        x.platform === "windows-x64"
                          ? ("windows-x64" as const)
                          : ("linux-x64" as const),
                      capacity: projectMetric(x.capacity),
                      passed: x.passed === true,
                      artifact: safeReference(x.artifact)
                        ? x.artifact
                        : "invalid-reference",
                    })),
                },
              }
            : {}),
          ...(item.upgrade
            ? {
                upgrade: {
                  baselineCommit: /^[a-f\d]{40}$/.test(
                    item.upgrade.baselineCommit,
                  )
                    ? item.upgrade.baselineCommit
                    : "",
                  baselineVersion: /^\d+\.\d+\.\d+$/.test(
                    item.upgrade.baselineVersion,
                  )
                    ? item.upgrade.baselineVersion
                    : "",
                  baselineXpiSha256: /^[a-f\d]{64}$/.test(
                    item.upgrade.baselineXpiSha256,
                  )
                    ? item.upgrade.baselineXpiSha256
                    : "",
                  seededWithInstalledBaseline:
                    item.upgrade.seededWithInstalledBaseline === true,
                  legacyPreserved: item.upgrade.legacyPreserved === true,
                },
              }
            : {}),
        };
      });
    const ordered = attempts
      .filter((item) => item.valid)
      .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
    const latest = ordered.at(-1);
    const { id } = required;
    const eligible =
      plan.scope !== "full" &&
      ((plan.scope !== "settings" && id.startsWith("manual:")) ||
        (plan.scope === "ordinary" &&
          /^compatibility:.+:(pi|catalog|development-cleanup)$/.test(id)));
    const reuse = eligible && attempts.length === 0;
    return {
      ...required,
      status:
        latest && host
          ? behaviorStatus(
              ordered.filter((x) => x.environment === latest.environment),
            )
          : (latest?.status ??
            (reuse ? ("passed" as const) : ("missing" as const))),
      attempts,
      source: reuse ? ("baseline" as const) : ("candidate" as const),
      reason: attempts.length
        ? "candidate_evidence"
        : plan.scope === "full"
          ? plan.reason
          : reuse
            ? "unaffected_by_" + plan.scope
            : "required_for_" + plan.scope,
    };
  });
  return {
    schema: "zotero-agents.pi-runtime-acceptance.v1",
    plan,
    candidate: projectCandidate(candidate),
    accepted:
      validCandidate(candidate) &&
      items.every((item) => !item.blocking || item.status === "passed"),
    items,
  };
}

export function verifyPiReport(
  input: PiAcceptanceReport,
  actual: PiAcceptanceCandidate,
  manifest: CompatibilityManifest,
  plan: PiPlan,
  acceptedGaps: readonly string[] = [],
) {
  if (
    !validCandidate(actual) ||
    !matchingCandidate(actual, input.candidate) ||
    input.plan?.scope !== plan.scope ||
    (plan.baseline &&
      (!input.plan.baseline ||
        !matchingCandidate(input.plan.baseline, plan.baseline)))
  )
    return false;
  const checked = buildPiAcceptanceReport(
    actual,
    manifest,
    input.items.flatMap((item) => item.attempts),
    plan,
  );
  return (
    input.accepted === checked.accepted &&
    checked.items.every(
      (item) =>
        !item.blocking ||
        item.status === "passed" ||
        (item.status === "missing" &&
          item.attempts.length === 0 &&
          (item.id.startsWith("manual:") || item.id.endsWith(":catalog")) &&
          acceptedGaps.includes(item.id)),
    ) &&
    input.schema === checked.schema &&
    checked.items.length === input.items.length &&
    checked.items.every((required) =>
      input.items.some(
        (item) =>
          item.id === required.id &&
          item.blocking === required.blocking &&
          item.status === required.status &&
          item.source === required.source,
      ),
    )
  );
}

export function renderPiAcceptanceMarkdown(report: PiAcceptanceReport) {
  return [
    "# Pi Runtime acceptance",
    "",
    `Candidate: ${report.candidate.sourceCommit} / ${report.candidate.xpiSha256}`,
    `Clean: ${!report.candidate.dirty}; capacity: ${report.candidate.capacity}; accepted: ${report.accepted}`,
    "",
    `Scope: ${report.plan.scope} / ${report.plan.scope === "full" ? report.plan.reason : report.plan.baseline.sourceCommit + " / " + report.plan.baseline.xpiSha256}`,
    "",
    "| Evidence | Blocking | Status | Attempts | Source | Reason |",
    "| --- | --- | --- | --- | --- | --- |",
    ...report.items.map(
      (item) =>
        `| ${item.id} | ${item.blocking} | ${item.status} | ${item.attempts.length} | ${item.source} | ${item.reason} |`,
    ),
    "",
  ].join("\n");
}

export function compatibilityPiEvidence(
  receipt: CompatibilityReceipt,
  candidate: PiAcceptanceCandidate,
  artifact: string,
): PiAcceptanceEvidence[] {
  const base = {
    candidate: {
      ...candidate,
      sourceCommit: receipt.source.commit,
      dirty: receipt.source.dirty,
      xpiSha256: receipt.plugin.artifactSha256,
      version: receipt.plugin.version,
    },
    recordedAt: receipt.timing.finishedAt || receipt.timing.startedAt,
    environment: `${receipt.host.id} ${receipt.host.observedVersion || "unknown"}`,
    artifact,
  };
  const settled =
    receipt.status === "passed" &&
    receipt.cleanup.complete &&
    receipt.host.observedVersion === receipt.host.requestedVersion;
  const result: PiAcceptanceEvidence[] = [];
  const append = (kind: string, phases?: string[]) => {
    const passed =
      settled &&
      (!phases ||
        phases.every((phase) =>
          receipt.phases.some(
            (item) => item.phase === phase && item.status === "passed",
          ),
        ));
    result.push({
      ...base,
      id: `compatibility:${receipt.host.id}:${kind}`,
      status: passed ? "passed" : "failed",
    });
  };
  if (
    receipt.execution.mode === "behavior" &&
    receipt.execution.suite === "full"
  ) {
    if (receipt.execution.domain !== "e2e") {
      const phases = behaviorDomains.map((domain) => "test-" + domain);
      append("full", phases);
      const entry = result.at(-1)!;
      if (
        receipt.execution.filtered ||
        (receipt.execution.domain !== "all" &&
          receipt.execution.filtered !== false)
      )
        return [];
      if (
        receipt.cleanup.complete &&
        receipt.host.observedVersion === receipt.host.requestedVersion &&
        receipt.errors.every((error) => error.code === "test_failed")
      ) {
        entry.behavior = behaviorDomains.flatMap((domain) => {
          const phase = receipt.phases.find(
            (x) => x.phase === "test-" + domain,
          );
          return phase && phase.status !== "skipped"
            ? [{ domain, status: phase.status }]
            : [];
        });
        if (
          !entry.behavior.length ||
          (entry.behavior.every((x) => x.status === "passed") &&
            receipt.status !== "passed")
        )
          delete entry.behavior;
        else if (receipt.execution.domain !== "all")
          entry.status = receipt.status === "passed" ? "passed" : "failed";
      }
    } else if (receipt.execution.cell?.families.includes("PI"))
      append("pi", [...PI_E2E_PHASES]);
  }
  if (receipt.execution.mode === "xpi-smoke") {
    append("xpi-fresh", ["pi-xpi-fresh"]);
    append("xpi-upgrade", ["pi-xpi-upgrade"]);
    if (receipt.piUpgrade)
      result[result.length - 1].upgrade = receipt.piUpgrade;
  }
  return result;
}

export function performancePiEvidence(
  value: unknown,
  candidate: PiAcceptanceCandidate,
  artifact: string,
): PiAcceptanceEvidence {
  const validation = validatePiCapacityPerformanceRecord(
    typeof value === "object" && value !== null && "piCapacity" in value
      ? value.piCapacity
      : value,
  );
  if (!validation.valid) throw new Error("pi_performance_record_invalid");
  const record = validation.record;
  const m = record.measurements;
  const duration = (phase: string) =>
    record.phases.find((x) => x.phase === phase)?.durationMs || 0;
  return {
    id: `performance:${record.target.platform}-x64`,
    candidate: {
      ...candidate,
      sourceCommit: record.candidate.commit || "",
      xpiSha256: record.candidate.xpiSha256 || "",
      capacity: record.capacity.total,
    },
    status: record.passed ? "passed" : "failed",
    environment: `zotero-${record.target.zoteroMajor} ${record.target.platform}`,
    recordedAt: new Date().toISOString(),
    artifact,
    performance: {
      finalCandidate:
        record.stage === "final" && record.target.zoteroMajor === 10,
      builtCapacity: record.capacity.total,
      workloadCapacity: record.workload.capacity.total,
      maxActive: record.workload.maxActive,
      forcedGc: record.workload.forcedGc,
      warmupMs: duration("warmup"),
      idleMs: duration("idle"),
      loadMs: duration("mixed"),
      settleMs: duration("settle"),
      eventLoopP95Ms: m.lag.p95Ms,
      maxStallMs: m.lag.maxMs,
      foregroundAdmissionMs: m.admission.foregroundMaxMs,
      baselineRssBytes: m.rss.baselineBytes || 0,
      peakRssBytes: m.rss.peakBytes || 0,
      settledRssBytes: m.rss.settledBytes || 0,
      eventLoss: m.completeness.missing,
      starvation: Number(m.completeness.starved),
      overCapacity: m.admission.overCapacityAdmissions,
      unexplainedFailures: m.load.unexplainedFailures,
    },
  };
}

const execFileAsync = promisify(execFile);
export async function collectPiCandidate(
  xpiPath: string,
  capacity = 12,
): Promise<PiAcceptanceCandidate> {
  const [head, status, digest] = await Promise.all([
    execFileAsync("git", ["rev-parse", "HEAD"]),
    execFileAsync("git", ["status", "--porcelain"]),
    sha256File(xpiPath),
  ]);
  return packedCandidate(
    xpiPath,
    capacity,
    head.stdout.trim(),
    Boolean(status.stdout.trim()),
    digest,
  );
}

function packedCandidate(
  xpiPath: string,
  capacity: number,
  commit: string,
  dirty: boolean,
  digest: string,
) {
  const archive = readZipArchiveEntries(xpiPath, {
    selectedEntries: new Set([
      "manifest.json",
      PI_RUNTIME_BUILD_IDENTITY_ENTRY,
    ]),
  });
  const manifestBytes = archive.selectedEntries.get("manifest.json");
  const identityBytes = archive.selectedEntries.get(
    PI_RUNTIME_BUILD_IDENTITY_ENTRY,
  );
  if (!manifestBytes || !identityBytes)
    throw new Error("pi_candidate_identity_missing");
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  const identity = assertCandidatePiRuntimeBuildIdentity(
    JSON.parse(identityBytes.toString("utf8")),
  );
  if (
    identity.measurementOnly !== false ||
    identity.debug !== false ||
    identity.capacity !== capacity ||
    identity.source?.commit !== commit
  )
    throw new Error("pi_candidate_identity_mismatch");
  return {
    sourceCommit: commit,
    dirty: dirty || identity.source?.clean !== true,
    xpiSha256: digest,
    version: String(manifest.version || ""),
    capacity,
  };
}

export const PI_RELEASE_REPO = "leike0813/zotero-agents";

export async function resolvePiPlan(
  candidate: PiAcceptanceCandidate,
  manifest: CompatibilityManifest,
  directory?: string,
  run: (command: string, args: string[]) => Promise<{ stdout: string }> = (
    command,
    args,
  ) => execFileAsync(command, args, { maxBuffer: 16 * 1024 * 1024 }),
  repo = PI_RELEASE_REPO,
): Promise<PiPlan> {
  const full = (reason: string): PiPlan => ({ scope: "full", reason });
  if (!directory) return full("no_verified_baseline");
  if (!validCandidate(candidate)) return full("invalid_candidate");
  try {
    const report: PiAcceptanceReport = JSON.parse(
      await fs.readFile(path.join(directory, "summary.json"), "utf8"),
    );
    const prior = report.candidate;
    if (
      !validCandidate(prior) ||
      prior.capacity !== candidate.capacity ||
      !semver.lt(prior.version, candidate.version)
    )
      return full("invalid_baseline");
    if (!verifyPiReport(report, prior, manifest, full("baseline")))
      return full("incomplete_baseline");
    const xpi = path.join(directory, "zotero-agents.xpi");
    if (
      !matchingCandidate(
        prior,
        packedCandidate(
          xpi,
          prior.capacity,
          prior.sourceCommit,
          false,
          await sha256File(xpi),
        ),
      )
    )
      return full("baseline_xpi_mismatch");
    const tag = "v" + prior.version;
    const gh = async (resource: string) =>
      JSON.parse(
        (await run("gh", ["api", "repos/" + repo + "/" + resource])).stdout,
      );
    const release = await gh("releases/tags/" + tag);
    if (
      release.draft !== false ||
      release.tag_name !== tag ||
      (await gh("commits/" + tag)).sha !== prior.sourceCommit
    )
      return full("unverified_release");
    const git = async (...args: string[]) => (await run("git", args)).stdout;
    const from = prior.sourceCommit,
      to = candidate.sourceCommit;
    if ((await git("merge-base", from, to)).trim() !== from || from === to)
      return full("unrelated_baseline");
    const diff = await git(
      "diff",
      "--no-renames",
      "--ignore-submodules=none",
      "--name-only",
      "-z",
      from,
      to,
      "--",
    );
    if (!diff.endsWith("\0")) return full("unknown_diff");
    const files = diff.slice(0, -1).split("\0");
    for (const file of ["package.json", "package-lock.json"]) {
      if (!files.includes(file)) continue;
      const before = JSON.parse(await git("show", from + ":" + file));
      const after = JSON.parse(await git("show", to + ":" + file));
      if (
        before.version !== prior.version ||
        after.version !== candidate.version
      )
        return full("version_mismatch");
      before.version = after.version;
      if (file === "package-lock.json") {
        if (
          before.packages[""].version !== prior.version ||
          after.packages[""].version !== candidate.version
        )
          return full("version_mismatch");
        before.packages[""].version = after.version;
      }
      if (!isDeepStrictEqual(before, after))
        return full("package_inputs_changed");
    }
    const scope = piEvidenceScope(
      files.filter((f) => f !== "package.json" && f !== "package-lock.json"),
    );
    return scope === "full"
      ? full("shared_or_unknown_change")
      : { scope, baseline: projectCandidate(prior) };
  } catch {
    return full("baseline_verification_failed");
  }
}

async function main(argv: string[]) {
  const option = (name: string) => {
    const index = argv.indexOf(name);
    return index < 0 ? undefined : argv[index + 1];
  };
  const xpi = option("--xpi");
  const out = option("--out");
  const preflight = argv.includes("--plan");
  if (!xpi || (!out && !preflight))
    throw new Error("Required: --xpi PATH --out PATH [--evidence PATH]");
  const candidate = await collectPiCandidate(
    xpi,
    Number(option("--capacity") || 12),
  );
  const manifest = await loadCompatibilityManifest(
    "tests/zotero/compatibility-matrix.json",
  );
  const plan = await resolvePiPlan(
    candidate,
    manifest,
    option("--pi-baseline"),
  );
  if (preflight) {
    console.log(
      JSON.stringify(
        buildPiAcceptanceReport(candidate, manifest, [], plan),
        null,
        2,
      ),
    );
    return;
  }
  const evidencePath = option("--evidence");
  if (!out) throw new Error("missing_output");
  const evidence: PiAcceptanceEvidence[] = evidencePath
    ? JSON.parse(await fs.readFile(evidencePath, "utf8"))
    : [];
  for (let i = 0; i < argv.length; i++)
    if (argv[i] === "--bundle") {
      const file = argv[++i];
      if (!file || !safeReference(file))
        throw new Error("Bundle must be a relative artifact reference");
      const record = JSON.parse(await fs.readFile(file, "utf8"));
      if (
        record.schema !== "zotero-agents.pi-runtime-bundle-record.v1" ||
        record.id !== "bundle"
      )
        throw new Error("Invalid bundle receipt schema");
      evidence.push(record);
    }
  for (let i = 0; i < argv.length; i++)
    if (argv[i] === "--receipt") {
      const file = argv[++i];
      if (!file || !safeReference(file))
        throw new Error("Receipt must be a relative artifact reference");
      const receipt: CompatibilityReceipt = JSON.parse(
        await fs.readFile(file, "utf8"),
      );
      if (receipt.schemaId !== "zotero-agents.zotero-compatibility-receipt.v1")
        throw new Error("Invalid compatibility receipt schema");
      evidence.push(...compatibilityPiEvidence(receipt, candidate, file));
    }
  for (let i = 0; i < argv.length; i++)
    if (argv[i] === "--performance") {
      const file = argv[++i];
      if (!file || !safeReference(file))
        throw new Error("Performance must be a relative artifact reference");
      evidence.push(
        performancePiEvidence(
          JSON.parse(await fs.readFile(file, "utf8")),
          candidate,
          file,
        ),
      );
    }
  const report = buildPiAcceptanceReport(candidate, manifest, evidence, plan);
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(`${out}.json`, `${JSON.stringify(report, null, 2)}\n`);
  await fs.writeFile(`${out}.md`, renderPiAcceptanceMarkdown(report));
  console.log(
    JSON.stringify({
      accepted: report.accepted,
      missing: report.items
        .filter((x) => x.blocking && x.status !== "passed")
        .map((x) => x.id),
    }),
  );
  if (!report.accepted) process.exitCode = 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  void main(process.argv.slice(2)).catch(() => {
    console.error("pi_acceptance_input_failed");
    process.exitCode = 1;
  });

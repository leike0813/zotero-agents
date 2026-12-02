import type { BackendInstance } from "../../../backends/types";
import {
  issueAcquisitionGrantForTask,
  revokeAcquisitionGrant,
} from "../../zoteroHost/zoteroHostAcquisitionAuthority";
import { joinPath } from "../../../utils/path";
import {
  mergePathEntries as mergePlatformPathEntries,
  readRuntimePathEnv,
  splitPathEntries as splitPlatformPathEntries,
} from "../../../platform/env";
import {
  getHostBridgeToken,
  issueHostBridgeTaskCredential,
  revokeHostBridgeTaskCredential,
  redactHostBridgeToken,
} from "../server/hostBridgeAuth";
import { ensureHostBridgeServer } from "../server/hostBridgeServer";
import {
  resolveHostBridgeCliBinary,
  type HostBridgeCliResolution,
} from "./hostBridgeCliResolver";
import {
  HOST_BRIDGE_PROTOCOL_VERSION,
  type HostBridgeStatusSnapshot,
} from "../server/hostBridgeProtocol";
import {
  ensureRuntimeDirectory,
  setRuntimeExecutablePermissions,
  writeRuntimeTextFile,
} from "../../runtimePersistence";
import {
  issueHostBridgeWriteAutoApprovalGrant,
  revokeHostBridgeWriteAutoApprovalGrant,
} from "../permissions/hostBridgeWriteAutoApprovalRegistry";

export type HostBridgeCliRunInjection = {
  available: boolean;
  taskRestAvailable: boolean;
  endpoint: string;
  tokenMasked: string;
  profilePath: string;
  readmePath: string;
  shimDir?: string;
  cliDir?: string;
  binaryPath?: string;
  binarySource?: "env" | "bundled" | "path";
  pathInjected: boolean;
  autoApproveWrites: boolean;
  fallbackReason?: string;
  env: Record<string, string>;
  revokeTaskCredential?: () => void | Promise<void>;
};

type MaterializeArgs = {
  executionOnly?: boolean;
  acquisition?: boolean;
  workspaceDir: string;
  requestId: string;
  scopeKind?: "acp-chat" | "acp-skill-run";
  autoApproveWrites?: boolean;
  grantId?: string;
  resolveCli?: () => Promise<HostBridgeCliResolution>;
  ensureServer?: () => Promise<HostBridgeStatusSnapshot>;
  getToken?: () => string;
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function resolveRuntimePathEnv() {
  return readRuntimePathEnv();
}

function splitPathEntries(pathValue: string | undefined) {
  return splitPlatformPathEntries(pathValue);
}

function mergePathEntries(
  pathValue: string | undefined,
  entriesRaw: Array<string | undefined>,
) {
  return mergePlatformPathEntries(pathValue, entriesRaw);
}

function prependPath(pathValue: string | undefined, entryRaw: string) {
  return mergePathEntries(pathValue, [entryRaw]);
}

function formatPortablePath(path: string) {
  return normalizeString(path).replace(/\\/g, "/");
}

function formatShellPath(path: string) {
  return formatPortablePath(path).replace(/"/g, '\\"');
}

function formatBatchPath(path: string) {
  return normalizeString(path).replace(/"/g, '""');
}

function buildShellShim(binaryPath: string) {
  return `#!/usr/bin/env sh\nexec "${formatShellPath(binaryPath)}" "$@"\n`;
}

function buildCmdShim(binaryPath: string) {
  return `@echo off\r\n"${formatBatchPath(binaryPath)}" %*\r\n`;
}

function buildScopeJson(args: {
  acquisitionGrantId?: string;
  requestId: string;
  scopeKind?: "acp-chat" | "acp-skill-run";
  autoApproveWrites?: boolean;
  grantId?: string;
}) {
  const scopeKind =
    args.scopeKind === "acp-chat" ? "acp-chat" : "acp-skill-run";
  return {
    kind: scopeKind,
    requestId: args.requestId,
    runId: args.requestId,
    ...(args.autoApproveWrites ? { autoApproveWrites: true } : {}),
    ...(args.grantId ? { grantId: args.grantId } : {}),
    ...(args.acquisitionGrantId
      ? { acquisitionGrantId: args.acquisitionGrantId }
      : {}),
  };
}

function buildProfileJson(args: {
  acquisitionGrantId?: string;
  endpoint: string;
  requestId: string;
  scopeKind?: "acp-chat" | "acp-skill-run";
  autoApproveWrites?: boolean;
  grantId?: string;
}) {
  return {
    schema: "zotero-bridge.profile.v1",
    protocol: HOST_BRIDGE_PROTOCOL_VERSION,
    endpoint: args.endpoint,
    connectionMode: "local",
    auth: {
      type: "bearer",
      tokenEnv: "ZOTERO_BRIDGE_TOKEN",
    },
    ...(args.scopeKind === "acp-chat"
      ? {}
      : {
          scope: buildScopeJson(args),
        }),
  };
}

function buildReadme(args: {
  available: boolean;
  fallbackReason?: string;
  endpoint: string;
  profilePath: string;
  autoApproveWrites?: boolean;
}) {
  return [
    "# Zotero Bridge Runtime",
    "",
    `Endpoint: ${args.endpoint || "(unavailable)"}`,
    `Profile: ${formatPortablePath(args.profilePath)}`,
    `CLI availability: ${
      args.available
        ? "available"
        : `unavailable (${args.fallbackReason || "cli_binary_unavailable"})`
    }`,
    `Auto-approve Zotero writes for this run: ${
      args.autoApproveWrites === true ? "enabled" : "disabled"
    }.`,
    "",
    "Host Bridge CLI guidance is provided by the built-in `zotero-bridge-cli` wrapper skill.",
    "Read that skill, use `references/command-catalog.md` for discovery, and load only the selected generated card under `references/commands/`.",
    "",
  ].join("\n");
}

export async function materializeHostBridgeCliRunInjection(
  args: MaterializeArgs,
): Promise<HostBridgeCliRunInjection> {
  const workspaceDir = normalizeString(args.workspaceDir);
  const requestId = normalizeString(args.requestId);
  const autoApproveWrites = args.autoApproveWrites === true;
  if (!workspaceDir) {
    throw new Error("workspaceDir is required for Host Bridge CLI injection");
  }
  if (!requestId) {
    throw new Error("requestId is required for Host Bridge CLI injection");
  }

  let server: HostBridgeStatusSnapshot | null = null;
  let bridgeUnavailable = "";
  try {
    server = await (args.ensureServer || ensureHostBridgeServer)();
  } catch (error) {
    bridgeUnavailable =
      error instanceof Error
        ? error.message
        : String(error || "Host Bridge unavailable");
  }
  let token = "";
  try {
    token = (args.getToken || getHostBridgeToken)();
  } catch {
    token = "";
  }
  const cli = await (args.resolveCli || resolveHostBridgeCliBinary)();
  const bridgeDir = joinPath(workspaceDir, ".zotero-bridge");
  const shimDir = joinPath(bridgeDir, "bin");
  const profilePath = joinPath(bridgeDir, "profile.json");
  const readmePath = joinPath(bridgeDir, "README.md");
  const endpoint = normalizeString(server?.endpoint);
  const taskRestAvailable = !!endpoint && !!token;
  const available = cli.available && taskRestAvailable;
  const fallbackReason = bridgeUnavailable
    ? "host_bridge_unavailable"
    : cli.available
      ? token
        ? ""
        : "host_bridge_token_unavailable"
      : cli.code;

  await ensureRuntimeDirectory(bridgeDir);
  await ensureRuntimeDirectory(shimDir);
  const grantId =
    taskRestAvailable && autoApproveWrites
      ? issueHostBridgeWriteAutoApprovalGrant({ requestId, runId: requestId })
      : undefined;
  const acquisitionGrantId =
    taskRestAvailable && args.acquisition && args.scopeKind !== "acp-chat"
      ? issueAcquisitionGrantForTask("acp-skill-run", requestId)
      : undefined;
  const scope = buildScopeJson({
    requestId,
    scopeKind: args.scopeKind,
    autoApproveWrites,
    grantId,
    acquisitionGrantId,
  });
  let taskToken = "";
  const revokeTaskCredential = async () => {
    if (grantId) revokeHostBridgeWriteAutoApprovalGrant(grantId);
    if (acquisitionGrantId) revokeAcquisitionGrant(acquisitionGrantId);
    if (taskToken) await revokeHostBridgeTaskCredential(taskToken);
  };
  try {
    if (taskRestAvailable) {
      taskToken = await issueHostBridgeTaskCredential(
        scope,
        endpoint,
        token,
        args.executionOnly,
      );
    }
    await writeRuntimeTextFile(
      profilePath,
      `${JSON.stringify(
        buildProfileJson({
          endpoint,
          requestId,
          scopeKind: args.scopeKind,
          autoApproveWrites,
          grantId,
          acquisitionGrantId,
        }),
        null,
        2,
      )}\n`,
    );
    await writeRuntimeTextFile(
      readmePath,
      buildReadme({
        available,
        fallbackReason,
        endpoint,
        profilePath,
        autoApproveWrites,
      }),
    );
    if (cli.available) {
      const shellShimPath = joinPath(shimDir, "zotero-bridge");
      await writeRuntimeTextFile(shellShimPath, buildShellShim(cli.binaryPath));
      await setRuntimeExecutablePermissions(shellShimPath);
      await writeRuntimeTextFile(
        joinPath(shimDir, "zotero-bridge.cmd"),
        buildCmdShim(cli.binaryPath),
      );
    }
  } catch (error) {
    await revokeTaskCredential();
    throw error;
  }

  const env: Record<string, string> = {
    ZOTERO_BRIDGE_PROFILE: profilePath,
    ...(taskRestAvailable ? { ZOTERO_BRIDGE_ENDPOINT: endpoint } : {}),
  };
  env.ZOTERO_BRIDGE_SCOPE = JSON.stringify(scope);
  if (taskToken) {
    env.ZOTERO_BRIDGE_TOKEN = taskToken;
  }
  if (available) {
    env.PATH = mergePathEntries(undefined, [shimDir, cli.cliDir]);
    env.Path = env.PATH;
  }

  return {
    available,
    taskRestAvailable,
    endpoint,
    tokenMasked: redactHostBridgeToken(taskToken),
    profilePath,
    readmePath,
    shimDir: cli.available ? shimDir : undefined,
    cliDir: cli.available ? cli.cliDir : undefined,
    binaryPath: cli.available ? cli.binaryPath : undefined,
    binarySource: cli.available ? cli.source : undefined,
    pathInjected: available,
    autoApproveWrites,
    revokeTaskCredential: taskToken ? revokeTaskCredential : undefined,
    fallbackReason: available ? undefined : fallbackReason,
    env,
  };
}

export function createDisabledHostBridgeCliRunInjection(): HostBridgeCliRunInjection {
  return {
    available: false,
    taskRestAvailable: false,
    endpoint: "",
    tokenMasked: "",
    profilePath: "",
    readmePath: "",
    pathInjected: false,
    autoApproveWrites: false,
    fallbackReason: "zotero_host_access_disabled",
    env: {},
  };
}

export function applyHostBridgeCliEnvToBackend(args: {
  backend: BackendInstance;
  injection: HostBridgeCliRunInjection;
}) {
  const existingEnv = args.backend.env || {};
  const nextEnv = {
    ...existingEnv,
    ...args.injection.env,
  };
  if (args.injection.env.PATH) {
    const mergedPath = mergePathEntries(
      existingEnv.PATH || existingEnv.Path || resolveRuntimePathEnv(),
      splitPathEntries(args.injection.env.PATH),
    );
    nextEnv.PATH = mergedPath;
    nextEnv.Path = mergedPath;
  }
  return {
    ...args.backend,
    env: nextEnv,
  };
}

export function summarizeHostBridgeCliRunInjection(
  injection: HostBridgeCliRunInjection,
) {
  return {
    available: injection.available,
    taskRestAvailable: injection.taskRestAvailable,
    endpoint: injection.endpoint,
    tokenMasked: injection.tokenMasked,
    profilePath: injection.profilePath,
    readmePath: injection.readmePath,
    shimDir: injection.shimDir,
    cliDir: injection.cliDir,
    binarySource: injection.binarySource,
    pathInjected: injection.pathInjected,
    autoApproveWrites: injection.autoApproveWrites,
    fallbackReason: injection.fallbackReason,
  };
}

export const hostBridgeCliInjectionInternalsForTests = {
  prependPath,
  splitPathEntries,
  mergePathEntries,
  resolveRuntimePathEnv,
  buildShellShim,
  buildCmdShim,
  buildProfileJson,
  buildReadme,
};

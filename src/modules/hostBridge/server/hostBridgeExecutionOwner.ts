import {
  acquisitionScopeFromPermission,
  hasAcquisitionGrant,
} from "../../zoteroHost/zoteroHostAcquisitionAuthority";
import { isHostBridgeWriteAutoApprovalScope } from "../permissions/hostBridgeWriteAutoApprovalRegistry";
import { parseHostBridgePermissionScope } from "../permissions/hostBridgePermissionManager";
import { sha256PrefixedHex } from "../../../utils/sha256";
import {
  isHostBridgeAuthorizationValid,
  isHostBridgeExternalCredential,
  isHostBridgeExternalCredentialValid,
  isHostBridgeTaskCredential,
  isHostBridgeTaskCredentialBound,
  readHostBridgeBearer,
} from "./hostBridgeAuth";

export type HostBridgeExecutionOwnerErrorCode =
  | "invalid_request"
  | "permission_denied"
  | "unavailable";

export class HostBridgeExecutionOwnerError extends Error {
  readonly name = "HostBridgeExecutionOwnerError";

  constructor(
    readonly code: HostBridgeExecutionOwnerErrorCode,
    message: string,
  ) {
    super(message);
  }
}

function permissionDenied() {
  return new HostBridgeExecutionOwnerError(
    "permission_denied",
    "Host Bridge execution owner is unavailable",
  );
}

function executionScope(headers: Record<string, string>) {
  const raw = String(headers["x-zotero-bridge-scope"] || "").trim();
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HostBridgeExecutionOwnerError(
      "invalid_request",
      "Host Bridge execution scope must be valid JSON",
    );
  }
  const scope = parseHostBridgePermissionScope(parsed);
  if (!scope) {
    throw new HostBridgeExecutionOwnerError(
      "invalid_request",
      "Host Bridge execution scope is invalid",
    );
  }
  return scope;
}

async function ownerFingerprint(identity: Record<string, string>) {
  try {
    const fingerprint = await sha256PrefixedHex(
      new TextEncoder().encode(JSON.stringify(identity)),
    );
    if (fingerprint) return fingerprint;
  } catch {
    // Hash failures become a stable availability error without exposing identity material.
  }
  throw new HostBridgeExecutionOwnerError(
    "unavailable",
    "Host Bridge could not derive a trustworthy execution owner",
  );
}

export function trustedAcpExecutionOwner(requestId: string) {
  return ownerFingerprint({
    type: "host-task-scope",
    kind: "acp-skill-run",
    requestId,
    runId: requestId,
    frontendScopeId: "",
  });
}

export function trustedPiExecutionOwner(requestId: string) {
  if (!requestId.trim()) throw permissionDenied();
  return ownerFingerprint({ type: "builtin-pi", requestId });
}

export function trustedSkillRunnerExecutionOwner(runKey: string) {
  if (!runKey) {
    throw new HostBridgeExecutionOwnerError(
      "invalid_request",
      "SkillRunner execution owner requires a run key",
    );
  }
  return ownerFingerprint({
    type: "host-task-scope",
    kind: "skillrunner-run",
    requestId: "",
    runId: "",
    frontendScopeId: runKey,
  });
}

export async function resolveHostBridgeExecutionOwner(args: {
  headers: Record<string, string>;
  expectedToken: string;
  connectionMode: "local" | "remote";
}) {
  const scope = executionScope(args.headers);
  const presentedToken = readHostBridgeBearer(args.headers);
  if (isHostBridgeExternalCredential(presentedToken)) {
    if (scope || !(await isHostBridgeExternalCredentialValid(presentedToken)))
      throw permissionDenied();
    return ownerFingerprint({
      type: "external-workflow-connection",
      token: presentedToken,
    });
  }
  if (isHostBridgeTaskCredential(presentedToken)) {
    if (
      !scope ||
      !(await isHostBridgeTaskCredentialBound(
        presentedToken,
        scope,
        args.expectedToken,
      ))
    )
      throw permissionDenied();
    if (
      scope.acquisitionGrantId &&
      !hasAcquisitionGrant(acquisitionScopeFromPermission(scope))
    ) {
      throw permissionDenied();
    }
    return ownerFingerprint({
      type: "host-task-scope",
      kind: scope.kind,
      requestId: String(scope.requestId || ""),
      runId: String(scope.runId || ""),
      frontendScopeId: String(scope.frontendScopeId || ""),
    });
  }
  if (!(await isHostBridgeAuthorizationValid(args.headers, args.expectedToken)))
    throw permissionDenied();
  if (scope && scope.kind !== "global") {
    if (scope.acquisitionGrantId) {
      const acquisitionScope = acquisitionScopeFromPermission(scope);
      if (!hasAcquisitionGrant(acquisitionScope)) throw permissionDenied();
      return ownerFingerprint({
        type: "acquisition-grant",
        grantId: acquisitionScope!.grantId,
        kind: acquisitionScope!.kind,
        ownerId: acquisitionScope!.ownerId,
      });
    }

    const writeScope = {
      ...scope,
      connectionMode: args.connectionMode,
    };
    if (isHostBridgeWriteAutoApprovalScope(writeScope)) {
      return ownerFingerprint({
        type: "write-auto-approval-grant",
        grantId: String(scope.grantId),
        kind: scope.kind,
        requestId: String(scope.requestId || ""),
        runId: String(scope.runId || ""),
      });
    }

    throw permissionDenied();
  }

  const token = readHostBridgeBearer(args.headers);
  if (!token) throw permissionDenied();
  return ownerFingerprint({ type: "host-bridge-bearer", token });
}

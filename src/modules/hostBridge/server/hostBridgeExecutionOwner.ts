import {
  acquisitionScopeFromPermission,
  requireAcquisitionGrant,
} from "../../zoteroHost/zoteroHostAcquisitionAuthority";
import { isHostBridgeWriteAutoApprovalScope } from "../permissions/hostBridgeWriteAutoApprovalRegistry";
import { parseHostBridgePermissionScope } from "../permissions/hostBridgePermissionManager";
import { sha256PrefixedHex } from "../../../utils/sha256";
import { isHostBridgeAuthorizationValid } from "./hostBridgeAuth";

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

function bearerToken(headers: Record<string, string>) {
  const authorization = String(headers.authorization || "").trim();
  const prefix = "Bearer ";
  return authorization.startsWith(prefix)
    ? authorization.slice(prefix.length).trim()
    : "";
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

export async function resolveHostBridgeExecutionOwner(args: {
  headers: Record<string, string>;
  expectedToken: string;
  connectionMode: "local" | "remote";
}) {
  if (
    !(await isHostBridgeAuthorizationValid(args.headers, args.expectedToken))
  ) {
    throw permissionDenied();
  }

  const scope = executionScope(args.headers);
  if (scope && scope.kind !== "global") {
    if (scope.acquisitionGrantId) {
      const acquisitionScope = acquisitionScopeFromPermission(scope);
      try {
        requireAcquisitionGrant(acquisitionScope);
      } catch {
        throw permissionDenied();
      }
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

  const token = bearerToken(args.headers);
  if (!token) throw permissionDenied();
  return ownerFingerprint({ type: "host-bridge-bearer", token });
}

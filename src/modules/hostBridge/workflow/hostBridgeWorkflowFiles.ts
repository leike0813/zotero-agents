import { getBaseName, joinPath } from "../../../utils/path";
import { createSha256Accumulator } from "../../../utils/sha256";
import { WORKFLOW_ARCHIVE_LIMITS } from "../../../workflows/archive";
import {
  inspectRuntimeFileSource,
  reserveRuntimeTransferSpace,
  RUNTIME_FILE_TRANSFER_POLICY as policy,
  verifyRuntimeFileSource,
  withTransferSlot,
} from "../../runtimeFileTransfer";
import {
  appendRuntimeBytes,
  createRuntimeTemporarySiblingDirectory,
  getRuntimePersistencePaths,
  moveRuntimePath,
  removeRuntimePathStrict,
  runtimePathExists,
  listRuntimeChildrenStrict,
  statRuntimePathStrict,
} from "../../runtimePersistence";
import { getWorkflowExecutionReceiptForRecovery } from "../../workflowExecution/workflowAgentExecution";
import { FAILED_SUBMISSION_RETENTION_MS } from "../../workflowExecution/managedSubmissionBundle";
import {
  hostBridgeError,
  hostBridgeOk,
  type HostBridgeErrorCode,
} from "../server/hostBridgeProtocol";
import {
  HostHttpRequestReadError,
  type HostHttpRequest,
  type HostHttpRequestBodyStreamOptions,
} from "../server/hostHttpRequestReader";
import type { HostBridgeRouteRespond } from "../server/hostBridgeRouteContract";
import { prepareRuntimeFileHttpResponse } from "../server/runtimeHttpResponse";
import {
  getHostBridgeAgentRunRecord,
  agentRunNeedsRecovery,
  getExpiredHostBridgeAgentRunRecord,
} from "./hostBridgeWorkflowAgentRunStore";

export const workflowFilePrefix = "/bridge/v2/workflow-files/";
const uploadId = /^[0-9a-f]{64}\.(json|zip)$/;
type StreamBody = (options: HostHttpRequestBodyStreamOptions) => Promise<void>;

function fail(code: HostBridgeErrorCode, message: string): never {
  throw Object.assign(new Error(message), { code });
}

const fileRoot = () =>
  joinPath(getRuntimePersistencePaths().runtimeRoot, "workflow-files");

function uploadPath(executionRef: string, fileId: string) {
  if (!uploadId.test(fileId))
    fail("invalid_file_id", "Invalid managed file ID");
  if (!/^agent-run-[a-z0-9-]+\/req-[0-9]+-[a-zA-Z0-9._-]+$/.test(executionRef))
    fail("unknown_request", "Invalid assigned execution");
  return joinPath(fileRoot(), executionRef, fileId);
}

export async function cleanupWorkflowFileTransfers(now: number) {
  if (!(await runtimePathExists(fileRoot()))) return;
  for (const directory of await listRuntimeChildrenStrict(fileRoot())) {
    const id = getBaseName(directory);
    if (!/^agent-run-[a-z0-9-]+$/.test(id)) continue;
    const record =
      getHostBridgeAgentRunRecord(id) ?? getExpiredHostBridgeAgentRunRecord(id);
    if (
      record &&
      !["succeeded", "abandoned", "expired", "failed", "partial"].includes(
        record.state,
      )
    )
      continue;
    if (record && agentRunNeedsRecovery(record)) continue;
    const updated = record
      ? Date.parse(record.updatedAt)
      : (await statRuntimePathStrict(directory)).lastModified;
    if (
      record?.state === "succeeded" ||
      (updated && now - updated >= FAILED_SUBMISSION_RETENTION_MS)
    )
      await removeRuntimePathStrict(directory);
  }
}

export async function resolveWorkflowUpload(
  executionRef: string,
  fileId: string,
) {
  const path = uploadPath(executionRef, fileId);
  if (!(await runtimePathExists(path)))
    fail("file_not_found", "Managed file unavailable");
  const source = await inspectRuntimeFileSource(
    path,
    "sha256:" + fileId.slice(0, 64),
  );
  return verifyRuntimeFileSource(source);
}

export async function handleWorkflowFileRequest(
  request: HostHttpRequest,
  getOwner: () => Promise<string>,
  respond: HostBridgeRouteRespond,
  streamBody?: StreamBody,
) {
  try {
    const parts = request.path.slice(workflowFilePrefix.length).split("/");
    if (parts.length !== 4) fail("file_not_found", "Unknown workflow file");
    const [runId, requestId, kind, id] = parts;
    const authorize = async () => {
      const owner = await getOwner();
      const record = getHostBridgeAgentRunRecord(runId);
      if (!record || record.state === "abandoned")
        fail("agent_run_expired", "Execution unavailable");
      if (!record.executionOwner || record.executionOwner !== owner)
        fail("permission_denied", "File belongs to another execution owner");
      const assigned = record.requests.find(
        (r) => r.agentRequestId === requestId,
      );
      if (!assigned?.executionRef || !assigned.definitionBinding)
        fail("unknown_request", "Unknown assigned request");
      const submission = getWorkflowExecutionReceiptForRecovery(
        assigned.executionRef,
      );
      if (
        request.method === "PUT" &&
        (record.state !== "prepared" ||
          (submission && submission.nextAction !== "revise"))
      )
        fail("conflict", "Execution is sealed");
      return {
        record,
        executionRef: assigned.executionRef,
        binding: assigned.definitionBinding,
      };
    };
    const { record, executionRef, binding } = await authorize();
    if (
      kind === "inputs" &&
      request.method === "GET" &&
      /^(0|[1-9]\d*)$/.test(id)
    ) {
      const input = binding.inputs[Number(id)];
      const file =
        input &&
        record.inputFiles?.find(
          (f) => f.bundlePath === input.path && f.sha256 === input.sha256,
        );
      if (!file) fail("file_not_found", "Input unavailable");
      const deadline = Date.now() + policy.totalTimeoutMs;
      const inspected = await inspectRuntimeFileSource(
        file.sourcePath,
        input.sha256,
      );
      const source = await verifyRuntimeFileSource(
        { ...inspected, size: file.size ?? inspected.size, deadline },
        request.signal,
      );
      await authorize();
      return prepareRuntimeFileHttpResponse({
        filename: getBaseName(input.path),
        contentType: "application/octet-stream",
        source: { ...source, deadline },
        sha256: input.sha256,
      });
    }
    if (kind !== "uploads" || !uploadId.test(id))
      fail("invalid_file_id", "Invalid managed file reference");
    const receipt = (size: number) =>
      respond(
        200,
        "OK",
        hostBridgeOk({
          file: {
            kind: "managed_file",
            fileId: id,
            executionRef,
            sha256: "sha256:" + id.slice(0, 64),
            size,
          },
        }),
      );
    if (request.method === "GET") {
      const file = await resolveWorkflowUpload(executionRef, id);
      await authorize();
      return receipt(file.size);
    }
    if (request.method !== "PUT") fail("method_not_allowed", "Use GET or PUT");
    const length = Number(request.headers["content-length"]);
    const max = id.endsWith(".zip")
      ? WORKFLOW_ARCHIVE_LIMITS.containerBytes
      : WORKFLOW_ARCHIVE_LIMITS.totalBytes;
    if (!Number.isSafeInteger(length) || length <= 0)
      fail("invalid_request", "Expected a positive Content-Length");
    if (length > max)
      fail("upload_too_large", "Upload exceeds container budget");
    const deadline = Date.now() + policy.totalTimeoutMs;
    const target = uploadPath(executionRef, id);
    return await withTransferSlot(async () => {
      await authorize();
      const directory = await createRuntimeTemporarySiblingDirectory(target);
      const partial = joinPath(directory, "partial");
      let disk:
        | Awaited<ReturnType<typeof reserveRuntimeTransferSpace>>
        | undefined;
      try {
        const hash = await createSha256Accumulator();
        if (!hash) fail("unavailable", "Incremental digest unavailable");
        let written = 0;
        let checkedAt = 0;
        disk = await reserveRuntimeTransferSpace(directory, length + 3 * 65536);
        const onChunk = async (chunk: Uint8Array) => {
          if (request.signal?.aborted || Date.now() >= deadline)
            fail("unavailable", "Upload canceled or timed out");
          if (chunk.length > length - written)
            fail("invalid_request", "Upload exceeds declared length");
          if (written - checkedAt >= 1024 ** 2) {
            await disk!.consumed(written - checkedAt);
            checkedAt = written;
          }
          await appendRuntimeBytes(partial, chunk);
          hash.update(chunk);
          written += chunk.length;
        };
        if (streamBody)
          await streamBody({
            maxBodyBytes: length,
            onChunk,
            idleTimeoutMs: policy.idleTimeoutMs,
            totalTimeoutMs: Math.max(1, deadline - Date.now()),
          });
        else await onChunk(request.bodyBytes);
        if (written !== length || hash.digestHex() !== id.slice(0, 64))
          fail("conflict", "Upload integrity mismatch");
        await authorize();
        if (request.signal?.aborted || Date.now() >= deadline)
          fail("unavailable", "Upload canceled or timed out");
        await moveRuntimePath({
          sourcePath: partial,
          targetPath: target,
          overwrite: true,
        });
        return receipt(written);
      } finally {
        disk?.release();
        await removeRuntimePathStrict(directory);
      }
    }, request.signal);
  } catch (error) {
    const statuses = {
      conflict: 409,
      runtime_file_changed: 409,
      unknown_request: 404,
      file_not_found: 404,
      agent_run_expired: 410,
      permission_denied: 403,
      invalid_file_id: 400,
      invalid_request: 400,
      method_not_allowed: 405,
      upload_too_large: 413,
      transfer_busy: 503,
      insufficient_space: 507,
    } as const;
    const cause =
      error instanceof HostHttpRequestReadError ? error.cause : undefined;
    const key = ((cause || error) as { code?: string }).code || "";
    if (
      error instanceof HostHttpRequestReadError &&
      !Object.hasOwn(statuses, key)
    )
      throw error;
    const status = statuses[key as keyof typeof statuses] || 503;
    const code =
      key === "runtime_file_changed"
        ? "conflict"
        : key in statuses
          ? (key as HostBridgeErrorCode)
          : "unavailable";
    return respond(
      status,
      "File Transfer Error",
      hostBridgeError(
        code,
        "Workflow file transfer failed",
        status === 403 ? "auth" : "validation",
      ),
      code,
    );
  }
}

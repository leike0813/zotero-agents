import { createSha256Accumulator } from "../utils/sha256";
import {
  createCancellationController,
  type CancellationSignal,
} from "../utils/wait";
import { statRuntimePath, toRuntimeNativeFsPath } from "./runtimePersistence";

export const RUNTIME_FILE_TRANSFER_POLICY = Object.freeze({
  chunkBytes: 0x8000,
  maxConcurrentTransfers: 1,
  maxWaiters: 8,
  queueTimeoutMs: 10_000,
  idleTimeoutMs: 30_000,
  totalTimeoutMs: 30 * 60_000,
});

export type RuntimeFileTransferSource = {
  path: string;
  size: number;
  sha256?: string;
  deadline?: number;
  signal?: CancellationSignal;
};

export type RuntimeFileDigest = {
  bytesRead: number;
  sha256: string;
};

export class RuntimeFileTransferError extends Error {
  readonly code:
    | "runtime_file_unavailable"
    | "runtime_file_changed"
    | "runtime_file_transfer_unavailable"
    | "runtime_file_transfer_failed";
  readonly details?: Record<string, unknown>;

  constructor(
    code: RuntimeFileTransferError["code"],
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "RuntimeFileTransferError";
    this.code = code;
    this.details = details;
  }
}

type DynamicImport = (specifier: string) => Promise<any>;
const dynamicImport: DynamicImport = new Function(
  "specifier",
  "return import(specifier)",
) as DynamicImport;

type TransferMetrics = {
  activeTransfers: number;
  peakActiveTransfers: number;
  maxChunkBytes: number;
  digestBytes: number;
  copyBytes: number;
};

const metrics: TransferMetrics = {
  activeTransfers: 0,
  peakActiveTransfers: 0,
  maxChunkBytes: 0,
  digestBytes: 0,
  copyBytes: 0,
};

const transferWaiters: Array<() => void> = [];
let activeTransfers = 0;

function observeChunk(bytes: number, phase: "digest" | "copy") {
  metrics.maxChunkBytes = Math.max(metrics.maxChunkBytes, bytes);
  if (phase === "digest") {
    metrics.digestBytes += bytes;
  } else {
    metrics.copyBytes += bytes;
  }
}

async function acquireTransferSlot(signal?: CancellationSignal) {
  const busy = () =>
    Object.assign(new Error("File channel busy"), { code: "transfer_busy" });
  if (signal?.aborted) throw new Error("File transfer canceled");
  if (
    activeTransfers < RUNTIME_FILE_TRANSFER_POLICY.maxConcurrentTransfers &&
    transferWaiters.length === 0
  ) {
    activeTransfers += 1;
  } else {
    if (transferWaiters.length >= RUNTIME_FILE_TRANSFER_POLICY.maxWaiters)
      throw busy();
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
      };
      const start = () => {
        cleanup();
        resolve();
      };
      const cancel = () => {
        const index = transferWaiters.indexOf(start);
        if (index >= 0) transferWaiters.splice(index, 1);
        cleanup();
        reject(busy());
      };
      const timer = setTimeout(
        cancel,
        RUNTIME_FILE_TRANSFER_POLICY.queueTimeoutMs,
      );
      transferWaiters.push(start);
      signal?.addEventListener("abort", cancel);
    });
  }
  metrics.activeTransfers = activeTransfers;
  metrics.peakActiveTransfers = Math.max(
    metrics.peakActiveTransfers,
    activeTransfers,
  );
}

function releaseTransferSlot() {
  const next = transferWaiters.shift();
  if (next) {
    next();
    return;
  }
  activeTransfers = Math.max(0, activeTransfers - 1);
  metrics.activeTransfers = activeTransfers;
}

export async function withTransferSlot<T>(
  operation: () => Promise<T>,
  signal?: CancellationSignal,
): Promise<T> {
  await acquireTransferSlot(signal);
  try {
    return await operation();
  } finally {
    releaseTransferSlot();
  }
}

function runtimeComponents() {
  const runtime = globalThis as any;
  const components = runtime.Components;
  return {
    components,
    classes: components?.classes || runtime.Cc,
    interfaces: components?.interfaces || runtime.Ci,
    results: components?.results || runtime.Cr,
  };
}

function closeStreamBestEffort(stream: any) {
  try {
    stream?.close?.();
    return undefined;
  } catch (error) {
    return error;
  }
}

function createLocalFile(path: string, classes: any, interfaces: any) {
  const fileFactory = classes?.["@mozilla.org/file/local;1"];
  const nsIFile = interfaces?.nsIFile;
  if (!fileFactory || !nsIFile) return undefined;
  const file = fileFactory.createInstance(nsIFile);
  file.initWithPath(toRuntimeNativeFsPath(path));
  return file;
}

let reservedDiskBytes = 0;

export async function requireRuntimeTransferSpace(
  directory: string,
  peakBytes: number,
) {
  const { classes, interfaces } = runtimeComponents();
  const native = createLocalFile(directory, classes, interfaces);
  let free = native?.diskSpaceAvailable;
  if (free == null && (globalThis as any).process?.versions?.node) {
    const { statfs } = await dynamicImport("node:fs/promises");
    const stat = await statfs(directory);
    free = stat.bavail * stat.bsize;
  }
  if (
    !Number.isFinite(free) ||
    free < reservedDiskBytes + peakBytes + 1024 ** 3
  )
    throw Object.assign(
      new Error("Insufficient disk space for file transfer"),
      { code: "insufficient_space" },
    );
}

export async function reserveRuntimeTransferSpace(
  directory: string,
  peakBytes: number,
) {
  let reserved = peakBytes;
  reservedDiskBytes += reserved;
  const release = () => {
    reservedDiskBytes -= reserved;
    reserved = 0;
  };
  try {
    await requireRuntimeTransferSpace(directory, 0);
    return {
      async consumed(bytes: number) {
        const used = Math.min(reserved, bytes);
        reservedDiskBytes -= used;
        reserved -= used;
        await requireRuntimeTransferSpace(directory, 0);
      },
      release,
    };
  } catch (error) {
    release();
    throw error;
  }
}

async function statRuntimeFile(path: string) {
  const stat = await statRuntimePath(path);
  if (stat.exists && !stat.isDir) {
    return stat.size;
  }
  throw new RuntimeFileTransferError(
    "runtime_file_unavailable",
    "Runtime file is unavailable",
    { path },
  );
}

async function readNodeFileChunks(
  path: string,
  onChunk: (chunk: Uint8Array) => void,
) {
  const fs = await dynamicImport("fs/promises");
  const handle = await fs.open(path, "r");
  let bytesReadTotal = 0;
  try {
    while (true) {
      const buffer = new Uint8Array(RUNTIME_FILE_TRANSFER_POLICY.chunkBytes);
      const result = await handle.read(
        buffer,
        0,
        buffer.byteLength,
        bytesReadTotal,
      );
      const bytesRead = Number(result?.bytesRead || 0);
      if (bytesRead <= 0) break;
      const chunk =
        bytesRead === buffer.byteLength
          ? buffer
          : buffer.subarray(0, bytesRead);
      onChunk(chunk);
      bytesReadTotal += bytesRead;
    }
    return bytesReadTotal;
  } finally {
    await handle.close();
  }
}

function readXpcFileChunks(
  path: string,
  onChunk: (chunk: Uint8Array) => void,
): Promise<number> {
  const { components, classes, interfaces } = runtimeComponents();
  const file = createLocalFile(path, classes, interfaces);
  const fileInputFactory =
    classes?.["@mozilla.org/network/file-input-stream;1"];
  const transportFactory =
    classes?.["@mozilla.org/network/stream-transport-service;1"];
  const pumpFactory = classes?.["@mozilla.org/network/input-stream-pump;1"];
  const binaryFactory = classes?.["@mozilla.org/binaryinputstream;1"];
  if (
    !file ||
    !fileInputFactory ||
    !transportFactory ||
    !pumpFactory ||
    !binaryFactory ||
    !interfaces?.nsIFileInputStream ||
    !interfaces?.nsIStreamTransportService ||
    !interfaces?.nsIInputStreamPump ||
    !interfaces?.nsIBinaryInputStream
  ) {
    return Promise.reject(
      new RuntimeFileTransferError(
        "runtime_file_transfer_unavailable",
        "Asynchronous Zotero file input primitives are unavailable",
        { path },
      ),
    );
  }

  return new Promise<number>((resolve, reject) => {
    let fileInput: any;
    let asyncInput: any;
    let settled = false;
    let firstError: unknown;
    const failStart = (error: unknown) => {
      closeStreamBestEffort(asyncInput);
      closeStreamBestEffort(fileInput);
      if (settled) return;
      settled = true;
      reject(error);
    };
    try {
      fileInput = fileInputFactory.createInstance(
        interfaces.nsIFileInputStream,
      );
      fileInput.init(file, 0x01, 0o444, 0);
      const transportService = transportFactory.getService(
        interfaces.nsIStreamTransportService,
      );
      const transport = transportService.createInputTransport(
        fileInput,
        0,
        -1,
        true,
      );
      asyncInput = transport.openInputStream(
        0,
        RUNTIME_FILE_TRANSFER_POLICY.chunkBytes,
        1,
      );
      const pump = pumpFactory.createInstance(interfaces.nsIInputStreamPump);
      try {
        pump.init(
          asyncInput,
          RUNTIME_FILE_TRANSFER_POLICY.chunkBytes,
          1,
          false,
        );
      } catch {
        pump.init(
          asyncInput,
          0,
          0,
          RUNTIME_FILE_TRANSFER_POLICY.chunkBytes,
          1,
          false,
        );
      }
      let bytesReadTotal = 0;
      pump.asyncRead(
        {
          onStartRequest() {},
          onDataAvailable(
            _request: unknown,
            inputStream: unknown,
            _offset: number,
            count: number,
          ) {
            if (settled || firstError !== undefined) return;
            try {
              const binary = binaryFactory.createInstance(
                interfaces.nsIBinaryInputStream,
              );
              binary.setInputStream(inputStream);
              const chunk = Uint8Array.from(binary.readByteArray(count));
              onChunk(chunk);
              bytesReadTotal += chunk.byteLength;
            } catch (error) {
              firstError = error;
              try {
                pump.cancel(
                  components?.results?.NS_ERROR_FAILURE || 0x80004005,
                );
              } catch {
                // Closing the pipe requests termination; the stop callback owns settlement.
                closeStreamBestEffort(asyncInput);
              }
            }
          },
          onStopRequest(_request: unknown, status: number) {
            if (settled) return;
            settled = true;
            const closeError = closeStreamBestEffort(asyncInput);
            const sourceCloseError = closeStreamBestEffort(fileInput);
            const succeeded =
              status === 0 ||
              (typeof components?.isSuccessCode === "function" &&
                components.isSuccessCode(status));
            if (firstError !== undefined) {
              reject(firstError);
            } else if (!succeeded) {
              reject(
                new RuntimeFileTransferError(
                  "runtime_file_transfer_failed",
                  "Asynchronous Zotero file read failed",
                  { path, status },
                ),
              );
            } else if (
              closeError !== undefined ||
              sourceCloseError !== undefined
            ) {
              reject(
                new RuntimeFileTransferError(
                  "runtime_file_transfer_failed",
                  "Asynchronous Zotero file read could not close its stream",
                  { path },
                ),
              );
            } else {
              resolve(bytesReadTotal);
            }
          },
        },
        null,
      );
    } catch (error) {
      failStart(error);
    }
  });
}

async function readRuntimeFileChunks(
  path: string,
  onChunk: (chunk: Uint8Array) => void,
) {
  const runtime = globalThis as any;
  const { classes } = runtimeComponents();
  if (
    classes?.["@mozilla.org/network/input-stream-pump;1"] &&
    classes?.["@mozilla.org/network/stream-transport-service;1"]
  ) {
    return readXpcFileChunks(path, onChunk);
  }
  if (runtime.process) {
    return readNodeFileChunks(path, onChunk);
  }
  throw new RuntimeFileTransferError(
    "runtime_file_transfer_unavailable",
    "No bounded runtime file reader is available",
    { path },
  );
}

export async function inspectRuntimeFileSource(
  pathRaw: string,
  sha256?: string,
): Promise<RuntimeFileTransferSource> {
  const path = String(pathRaw || "").trim();
  if (!path) {
    throw new RuntimeFileTransferError(
      "runtime_file_unavailable",
      "Runtime file path is required",
    );
  }
  try {
    const size = await statRuntimeFile(path);
    return {
      path,
      size,
      ...(sha256 ? { sha256: String(sha256) } : {}),
    };
  } catch (error) {
    if (error instanceof RuntimeFileTransferError) throw error;
    throw new RuntimeFileTransferError(
      "runtime_file_unavailable",
      "Runtime file is unavailable",
      {
        path,
        message: error instanceof Error ? error.message : String(error || ""),
      },
    );
  }
}

export async function digestRuntimeFileSource(
  source: RuntimeFileTransferSource,
): Promise<RuntimeFileDigest> {
  return withTransferSlot(async () => {
    const accumulator = await createSha256Accumulator();
    if (!accumulator) {
      throw new RuntimeFileTransferError(
        "runtime_file_transfer_unavailable",
        "No incremental SHA-256 backend is available",
        { path: source.path },
      );
    }
    let received = 0;
    const bytesRead = await readRuntimeFileChunks(source.path, (chunk) => {
      if (
        source.signal?.aborted ||
        (source.deadline && Date.now() >= source.deadline)
      )
        throw new RuntimeFileTransferError(
          "runtime_file_transfer_failed",
          "File verification canceled or timed out",
        );
      received += chunk.byteLength;
      if (received > source.size)
        throw new RuntimeFileTransferError(
          "runtime_file_changed",
          "File grew during verification",
        );
      observeChunk(chunk.byteLength, "digest");
      accumulator.update(chunk);
    });
    return {
      bytesRead,
      sha256: `sha256:${accumulator.digestHex()}`,
    };
  }, source.signal);
}

export async function verifyRuntimeFileSource(
  source: RuntimeFileTransferSource,
  signal?: CancellationSignal,
) {
  const inspected = await inspectRuntimeFileSource(source.path, source.sha256);
  if (inspected.size !== source.size) {
    throw new RuntimeFileTransferError(
      "runtime_file_changed",
      "Runtime file size changed",
      {
        path: source.path,
        bytesExpected: source.size,
        bytesActual: inspected.size,
      },
    );
  }
  if (!source.sha256) return inspected;
  const digest = await digestRuntimeFileSource({
    ...inspected,
    deadline: source.deadline,
    signal,
  });
  if (digest.bytesRead !== source.size || digest.sha256 !== source.sha256) {
    throw new RuntimeFileTransferError(
      "runtime_file_changed",
      "Runtime file checksum changed",
      {
        path: source.path,
        bytesExpected: source.size,
        bytesActual: digest.bytesRead,
        sha256Expected: source.sha256,
        sha256Actual: digest.sha256,
      },
    );
  }
  return inspected;
}

export async function collectRuntimeFileSourceBytes(
  source: RuntimeFileTransferSource,
) {
  return withTransferSlot(async () => {
    const bytes = new Uint8Array(source.size);
    let offset = 0;
    const bytesRead = await readRuntimeFileChunks(source.path, (chunk) => {
      if (offset + chunk.byteLength > source.size)
        throw new RuntimeFileTransferError(
          "runtime_file_changed",
          "Runtime file exceeded its declared size",
        );
      observeChunk(chunk.byteLength, "copy");
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    });
    if (bytesRead !== source.size)
      throw new RuntimeFileTransferError(
        "runtime_file_changed",
        "Runtime file size changed",
      );
    return bytes;
  });
}

export type RuntimeFileResponseTransfer = {
  completion: Promise<void>;
  abort(): void;
};

function beginXpcFileCopy(args: {
  source: RuntimeFileTransferSource;
  outputStream: any;
}) {
  const { components, classes, interfaces, results } = runtimeComponents();
  const file = createLocalFile(args.source.path, classes, interfaces);
  const fileInputFactory =
    classes?.["@mozilla.org/network/file-input-stream;1"];
  const transportFactory =
    classes?.["@mozilla.org/network/stream-transport-service;1"];
  const copierFactory = classes?.["@mozilla.org/network/async-stream-copier;1"];
  if (
    !file ||
    !fileInputFactory ||
    !transportFactory ||
    !copierFactory ||
    !interfaces?.nsIFileInputStream ||
    !interfaces?.nsIStreamTransportService ||
    !interfaces?.nsIAsyncStreamCopier2
  ) {
    throw new RuntimeFileTransferError(
      "runtime_file_transfer_unavailable",
      "Asynchronous Zotero file copy primitives are unavailable",
      { path: args.source.path },
    );
  }
  let settled = false;
  let cancelRequested = false;
  let firstError: unknown;
  let fileInput: any;
  let copier: any;
  let resolveCompletion!: () => void;
  let rejectCompletion!: (error: unknown) => void;
  const completion = new Promise<void>((resolve, reject) => {
    resolveCompletion = resolve;
    rejectCompletion = reject;
  });
  const failStart = (error: unknown) => {
    closeStreamBestEffort(fileInput);
    closeStreamBestEffort(args.outputStream);
    if (settled) return;
    settled = true;
    rejectCompletion(error);
  };
  try {
    fileInput = fileInputFactory.createInstance(interfaces.nsIFileInputStream);
    fileInput.init(file, 0x01, 0o444, 0);
    const transportService = transportFactory.getService(
      interfaces.nsIStreamTransportService,
    );
    copier = copierFactory.createInstance(interfaces.nsIAsyncStreamCopier2);
    metrics.maxChunkBytes = Math.max(
      metrics.maxChunkBytes,
      RUNTIME_FILE_TRANSFER_POLICY.chunkBytes,
    );
    copier.init(
      fileInput,
      args.outputStream,
      transportService,
      RUNTIME_FILE_TRANSFER_POLICY.chunkBytes,
      true,
      true,
    );
    copier.asyncCopy(
      {
        onStartRequest() {},
        onStopRequest(_request: unknown, status: number) {
          if (settled) return;
          settled = true;
          closeStreamBestEffort(fileInput);
          const succeeded =
            status === 0 ||
            (typeof components?.isSuccessCode === "function" &&
              components.isSuccessCode(status));
          if (firstError !== undefined) {
            rejectCompletion(firstError);
          } else if (succeeded) {
            metrics.copyBytes += args.source.size;
            resolveCompletion();
          } else {
            rejectCompletion(
              new RuntimeFileTransferError(
                "runtime_file_transfer_failed",
                "Asynchronous Zotero file copy failed",
                { path: args.source.path, status },
              ),
            );
          }
        },
      },
      null,
    );
  } catch (error) {
    failStart(error);
  }
  return {
    completion,
    bytesRead: () =>
      Number(
        fileInput?.QueryInterface?.(interfaces.nsISeekableStream)?.tell?.() ??
          0,
      ),
    abort() {
      if (settled || cancelRequested) return;
      cancelRequested = true;
      firstError = new RuntimeFileTransferError(
        "runtime_file_transfer_failed",
        "Runtime file copy was aborted",
        { path: args.source.path },
      );
      try {
        copier.cancel(
          results?.NS_BINDING_ABORTED ||
            components?.results?.NS_BINDING_ABORTED ||
            0x804b0002,
        );
      } catch {
        closeStreamBestEffort(args.outputStream);
      }
    },
  };
}

function beginNodeFileCopy(args: {
  source: RuntimeFileTransferSource;
  outputStream: any;
}) {
  let aborted = false;
  let copied = 0;
  const completion = readNodeFileChunks(args.source.path, (chunk) => {
    if (aborted) {
      throw new RuntimeFileTransferError(
        "runtime_file_transfer_failed",
        "Runtime file copy was aborted",
      );
    }
    observeChunk(chunk.byteLength, "copy");
    args.outputStream.write(chunk, chunk.byteLength);
    copied += chunk.byteLength;
  }).then(() => {
    args.outputStream.close?.();
  });
  return {
    completion,
    bytesRead: () => copied,
    abort() {
      aborted = true;
      args.outputStream.close?.();
    },
  };
}

export function beginRuntimeFileResponseTransfer(args: {
  headers: string;
  source: RuntimeFileTransferSource;
  outputStream: any;
}): RuntimeFileResponseTransfer {
  let backend:
    | (RuntimeFileResponseTransfer & { bytesRead: () => number })
    | undefined;
  const cancel = createCancellationController();
  const deadline =
    args.source.deadline ??
    Date.now() + RUNTIME_FILE_TRANSFER_POLICY.totalTimeoutMs;
  const completion = withTransferSlot(async () => {
    if (cancel.signal.aborted || Date.now() >= deadline) {
      throw new RuntimeFileTransferError(
        "runtime_file_transfer_failed",
        "Runtime file response was aborted before copy",
      );
    }
    args.outputStream.write(args.headers, args.headers.length);
    const { classes } = runtimeComponents();
    backend = classes?.["@mozilla.org/network/async-stream-copier;1"]
      ? beginXpcFileCopy(args)
      : beginNodeFileCopy(args);
    let lastProgress = Date.now();
    let lastBytes = 0;
    const timer = setInterval(() => {
      const now = Date.now();
      let position = lastBytes;
      try {
        position = backend!.bytesRead();
      } catch {
        /* Stream can close before its completion callback. */
      }
      if (position !== lastBytes) {
        lastProgress = now;
        lastBytes = position;
      }
      if (
        now >= deadline ||
        now - lastProgress >= RUNTIME_FILE_TRANSFER_POLICY.idleTimeoutMs
      )
        backend!.abort();
    }, 1000);
    try {
      await backend.completion;
    } finally {
      clearInterval(timer);
    }
  }, cancel.signal);
  return {
    completion,
    abort() {
      cancel.abort();
      backend?.abort();
    },
  };
}

export const runtimeFileTransferInternalsForTests = {
  getMetrics(): TransferMetrics {
    return { ...metrics };
  },
  resetMetrics() {
    metrics.activeTransfers = activeTransfers;
    metrics.peakActiveTransfers = activeTransfers;
    metrics.maxChunkBytes = 0;
    metrics.digestBytes = 0;
    metrics.copyBytes = 0;
  },
};

import { assert } from "chai";
import { rejects as assertRejects } from "node:assert";
import { writeFileSync } from "node:fs";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import {
  RUNTIME_FILE_RANGE_MAX_BATCH_BYTES,
  RUNTIME_FILE_RANGE_MAX_BATCH_ENTRIES,
  type RuntimeFileRangeRequest,
  type RuntimeFileRangeResponse,
} from "../../src/modules/runtimeFileRangeProtocol";
import {
  resetRuntimeFileRangeReaderForTests,
  setRuntimeFileRangeWorkerFactoryForTests,
  type RuntimeFileRangeWorkerLike,
} from "../../src/modules/runtimeFileRangeReader";
import { createStoreZipBytes } from "../../src/modules/zipStore";
import {
  readWorkflowZipEntryNames,
  verifyExtractedWorkflowFile,
} from "../../src/workflows/archive";
import { ZipBundleReader } from "../../src/workflows/zipBundleReader";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function concatBytes(parts: Uint8Array[]) {
  const output = new Uint8Array(
    parts.reduce((total, part) => total + part.byteLength, 0),
  );
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.byteLength;
  }
  return output;
}

function writeU16(view: DataView, offset: number, value: number) {
  view.setUint16(offset, value, true);
}

function writeU32(view: DataView, offset: number, value: number) {
  view.setUint32(offset, value, true);
}

function writeU64(view: DataView, offset: number, value: number) {
  view.setBigUint64(offset, BigInt(value), true);
}

class FakeRangeWorker implements RuntimeFileRangeWorkerLike {
  onmessage: ((event: { data: RuntimeFileRangeResponse }) => void) | null =
    null;
  onerror: ((event: { message?: string }) => void) | null = null;
  readonly requests: RuntimeFileRangeRequest[] = [];

  constructor(private readonly source: Uint8Array) {}

  postMessage(request: RuntimeFileRangeRequest) {
    this.requests.push(request);
    queueMicrotask(() => {
      const lengths = request.ranges.map((range) =>
        range.offset >= this.source.length
          ? 0
          : Math.min(range.length, this.source.length - range.offset),
      );
      const packed = new Uint8Array(
        lengths.reduce((sum, length) => sum + length, 0),
      );
      let cursor = 0;
      request.ranges.forEach((range, index) => {
        packed.set(
          this.source.subarray(range.offset, range.offset + lengths[index]),
          cursor,
        );
        cursor += lengths[index];
      });
      this.onmessage?.({
        data: {
          version: 1,
          generation: request.generation,
          requestId: request.requestId,
          ok: true,
          buffer: packed.buffer,
          lengths,
        },
      });
    });
  }

  terminate() {}
}

type Zip64FixtureEntry = {
  name: string;
  bytes: Uint8Array;
  method?: 0 | 8;
};

function createZip64Bytes(entries: Zip64FixtureEntry[]) {
  const encoder = new TextEncoder();
  const records = entries.map((entry, index) => {
    const name = encoder.encode(entry.name);
    const compressed =
      entry.method === 8
        ? new Uint8Array(deflateRawSync(entry.bytes))
        : entry.bytes;
    return {
      ...entry,
      name,
      compressed,
      crc: crc32(entry.bytes),
      localOffset: index,
    };
  });
  const localParts: Uint8Array[] = [];
  let localOffset = 0;
  for (const record of records) {
    const header = new Uint8Array(30 + record.name.byteLength + 20);
    const view = new DataView(header.buffer);
    writeU32(view, 0, 0x04034b50);
    writeU16(view, 4, 45);
    writeU16(view, 6, 0x0800);
    writeU16(view, 8, record.method || 0);
    writeU32(view, 14, record.crc);
    writeU32(view, 18, 0xffffffff);
    writeU32(view, 22, 0xffffffff);
    writeU16(view, 26, record.name.byteLength);
    writeU16(view, 28, 20);
    header.set(record.name, 30);
    writeU16(view, 30 + record.name.byteLength, 0x0001);
    writeU16(view, 32 + record.name.byteLength, 16);
    writeU64(view, 34 + record.name.byteLength, record.bytes.byteLength);
    writeU64(view, 42 + record.name.byteLength, record.compressed.byteLength);
    record.localOffset = localOffset;
    localParts.push(header, record.compressed);
    localOffset += header.byteLength + record.compressed.byteLength;
  }

  const centralStart = localOffset;
  const centralParts: Uint8Array[] = [];
  let centralOffset = 0;
  for (const record of records) {
    const header = new Uint8Array(46 + record.name.byteLength + 28);
    const view = new DataView(header.buffer);
    writeU32(view, 0, 0x02014b50);
    writeU16(view, 4, 45);
    writeU16(view, 6, 45);
    writeU16(view, 8, 0x0800);
    writeU16(view, 10, record.method || 0);
    writeU32(view, 16, record.crc);
    writeU32(view, 20, 0xffffffff);
    writeU32(view, 24, 0xffffffff);
    writeU16(view, 28, record.name.byteLength);
    writeU16(view, 30, 28);
    writeU32(view, 42, 0xffffffff);
    header.set(record.name, 46);
    const extraOffset = 46 + record.name.byteLength;
    writeU16(view, extraOffset, 0x0001);
    writeU16(view, extraOffset + 2, 24);
    writeU64(view, extraOffset + 4, record.bytes.byteLength);
    writeU64(view, extraOffset + 12, record.compressed.byteLength);
    writeU64(view, extraOffset + 20, record.localOffset);
    centralParts.push(header);
    centralOffset += header.byteLength;
  }
  const centralEnd = centralStart + centralOffset;
  const zip64Record = new Uint8Array(56);
  const zip64View = new DataView(zip64Record.buffer);
  writeU32(zip64View, 0, 0x06064b50);
  writeU64(zip64View, 4, 44);
  writeU16(zip64View, 12, 45);
  writeU16(zip64View, 14, 45);
  writeU64(zip64View, 24, records.length);
  writeU64(zip64View, 32, records.length);
  writeU64(zip64View, 40, centralOffset);
  writeU64(zip64View, 48, centralStart);
  const locator = new Uint8Array(20);
  const locatorView = new DataView(locator.buffer);
  writeU32(locatorView, 0, 0x07064b50);
  writeU64(locatorView, 8, centralEnd);
  writeU32(locatorView, 16, 1);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeU32(eocdView, 0, 0x06054b50);
  writeU16(eocdView, 8, 0xffff);
  writeU16(eocdView, 10, 0xffff);
  writeU32(eocdView, 12, 0xffffffff);
  writeU32(eocdView, 16, 0xffffffff);
  return concatBytes([
    ...localParts,
    ...centralParts,
    zip64Record,
    locator,
    eocd,
  ]);
}

function markEntryAsSymlink(bytes: Uint8Array, entryName: string) {
  const encoder = new TextEncoder();
  const name = encoder.encode(entryName);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 0; offset + 46 <= bytes.byteLength; offset += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) continue;
    const nameLength = view.getUint16(offset + 28, true);
    if (nameLength !== name.byteLength) continue;
    const matches = name.every(
      (byte, index) => bytes[offset + 46 + index] === byte,
    );
    if (!matches) continue;
    view.setUint32(offset + 38, 0xa1ff0000, true);
    return;
  }
  throw new Error("fixture entry not found");
}

function installRuntimeGlobals(values: Record<string, unknown>) {
  const runtime = globalThis as Record<string, unknown>;
  const originals = new Map(
    Object.keys(values).map((name) => [
      name,
      Object.getOwnPropertyDescriptor(runtime, name),
    ]),
  );
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(runtime, name, {
      configurable: true,
      writable: true,
      value,
    });
  }
  return () => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(runtime, name, descriptor);
      else delete runtime[name];
    }
  };
}

async function waitForPathRemoval(targetPath: string) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await fs.access(targetPath);
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`expected temporary path to be removed: ${targetPath}`);
}

describe("workflow ZIP preflight", function () {
  let root = "";

  beforeEach(async function () {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-zip-preflight-"));
  });

  afterEach(async function () {
    resetRuntimeFileRangeReaderForTests();
    await fs.rm(root, { recursive: true, force: true });
  });

  it("reads ZIP64 central and local metadata through bounded ranges without loading the payload", async function () {
    const payload = new Uint8Array(2 * 1024 * 1024);
    payload.fill(0x61);
    const bytes = createZip64Bytes([{ name: "payload.bin", bytes: payload }]);
    const sourcePath = path.join(root, "bounded.zip");
    await fs.writeFile(sourcePath, bytes);
    const worker = new FakeRangeWorker(bytes);
    setRuntimeFileRangeWorkerFactoryForTests(() => worker);
    const restoreProcess = installRuntimeGlobals({
      process: undefined,
      IOUtils: {
        exists: async () => true,
        stat: async () => ({ type: "regular", size: bytes.byteLength }),
      },
    });
    try {
      assert.deepEqual(await readWorkflowZipEntryNames(sourcePath), [
        "payload.bin",
      ]);
    } finally {
      restoreProcess();
    }
    assert.isNotEmpty(worker.requests);
    for (const request of worker.requests) {
      assert.isAtMost(
        request.ranges.length,
        RUNTIME_FILE_RANGE_MAX_BATCH_ENTRIES,
      );
      assert.isAtMost(
        request.ranges.reduce((total, range) => total + range.length, 0),
        RUNTIME_FILE_RANGE_MAX_BATCH_BYTES,
      );
    }
    assert.isBelow(
      worker.requests
        .flatMap((request) => request.ranges)
        .reduce((total, range) => total + range.length, 0),
      128 * 1024,
    );
  });

  it("extracts a ZIP64 deflate member using its central directory sizes", async function () {
    const sourcePath = path.join(root, "zip64.zip");
    await fs.writeFile(
      sourcePath,
      createZip64Bytes([
        {
          name: "result.txt",
          bytes: new TextEncoder().encode("zip64 result"),
          method: 8,
        },
      ]),
    );
    const reader = new ZipBundleReader(sourcePath);
    try {
      assert.equal(await reader.readText("result.txt"), "zip64 result");
    } finally {
      await reader.dispose();
    }
  });

  it("rejects file and directory alias conflicts during metadata preflight", async function () {
    const sourcePath = path.join(root, "aliases.zip");
    await fs.writeFile(
      sourcePath,
      createStoreZipBytes([
        { name: "a", bytes: new TextEncoder().encode("file") },
        { name: "a/b.txt", bytes: new TextEncoder().encode("child") },
      ]),
    );
    await assertRejects(
      readWorkflowZipEntryNames(sourcePath),
      (error: { code?: string }) => error.code === "invalid_request",
    );
  });

  it("rejects ZIP symlinks before the Zotero reader extracts any member", async function () {
    const sourcePath = path.join(root, "symlink.zip");
    const bytes = createStoreZipBytes([
      { name: "link", bytes: new TextEncoder().encode("target.txt") },
    ]);
    markEntryAsSymlink(bytes, "link");
    await fs.writeFile(sourcePath, bytes);
    let extractCalls = 0;
    let closeCalls = 0;
    const restore = installRuntimeGlobals({
      Cc: {
        "@mozilla.org/libjar/zip-reader;1": {
          createInstance: () => ({
            open: () => undefined,
            findEntries: () => {
              let pending = true;
              return {
                hasMore: () => pending,
                getNext: () => {
                  pending = false;
                  return "link";
                },
              };
            },
            getEntry: () => ({ realSize: 10, permissions: 0xa1ff0000 }),
            extract: () => {
              extractCalls += 1;
            },
            close: () => {
              closeCalls += 1;
            },
          }),
        },
      },
      Ci: { nsIZipReader: {} },
      Zotero: {
        ...(globalThis as any).Zotero,
        File: { pathToFile: (p: string) => ({ path: p }) },
      },
      PathUtils: { tempDir: root },
    });
    const reader = new ZipBundleReader(sourcePath);
    try {
      await assertRejects(
        reader.getExtractedDir(),
        (error: { code?: string }) => error.code === "invalid_request",
      );
      assert.equal(extractCalls, 0);
      assert.equal(closeCalls, 1);
    } finally {
      await reader.dispose();
      restore();
    }
  });

  it("rejects an extracted link before reading or changing its target", async function () {
    const file = path.join(root, "member");
    const restore = installRuntimeGlobals({
      IOUtils: {
        stat: async (_path: string, options?: { followSymlinks?: boolean }) => {
          assert.strictEqual(options?.followSymlinks, false);
          return { type: "symlink", size: 8 };
        },
      },
    });
    try {
      await assertRejects(
        verifyExtractedWorkflowFile(file, 8),
        (error: { code?: string }) => error.code === "invalid_request",
      );
    } finally {
      restore();
    }
  });

  it("checks disk space before extraction and again while remaining entries are pending", async function () {
    const sourcePath = path.join(root, "disk.zip");
    const bytes = createStoreZipBytes([
      { name: "a.txt", bytes: new TextEncoder().encode("a") },
      { name: "b.txt", bytes: new TextEncoder().encode("b") },
    ]);
    await fs.writeFile(sourcePath, bytes);
    let diskChecks = 0;
    let extractCalls = 0;
    let closeCalls = 0;
    const freeBytes = [100 * 1024 ** 3, 1024 ** 3 - 1];
    const restore = installRuntimeGlobals({
      Cc: {
        "@mozilla.org/file/local;1": {
          createInstance: () => ({
            initWithPath: () => undefined,
            get diskSpaceAvailable() {
              diskChecks += 1;
              return freeBytes.shift() ?? 0;
            },
          }),
        },
        "@mozilla.org/libjar/zip-reader;1": {
          createInstance: () => ({
            open: () => undefined,
            findEntries: () => {
              const names = ["a.txt", "b.txt"];
              let index = 0;
              return {
                hasMore: () => index < names.length,
                getNext: () => names[index++],
              };
            },
            getEntry: () => ({ realSize: 1 }),
            extract: (name: string, target: { path: string }) => {
              extractCalls += 1;
              writeFileSync(target.path, name === "a.txt" ? "a" : "b");
            },
            close: () => {
              closeCalls += 1;
            },
          }),
        },
      },
      Ci: { nsIFile: {}, nsIZipReader: {} },
      Zotero: {
        ...(globalThis as any).Zotero,
        File: { pathToFile: (p: string) => ({ path: p }) },
      },
      PathUtils: { tempDir: root },
    });
    const reader = new ZipBundleReader(sourcePath);
    let extractedRoot = "";
    try {
      await assertRejects(
        reader.getExtractedDir(),
        (error: { code?: string }) => error.code === "insufficient_space",
      );
      assert.equal(diskChecks, 2);
      assert.equal(extractCalls, 1);
      assert.equal(closeCalls, 1);
      const leftovers = await fs.readdir(root);
      assert.sameMembers(leftovers, ["disk.zip"]);
      for (const entry of leftovers) {
        if (entry.startsWith(".zs")) {
          extractedRoot = path.join(root, entry);
        }
      }
      if (extractedRoot) await waitForPathRemoval(extractedRoot);
    } finally {
      await reader.dispose();
      restore();
    }
  });
});

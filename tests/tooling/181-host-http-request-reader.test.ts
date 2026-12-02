import { assert } from "chai";
import {
  beginHostHttpRequestRead,
  DEFAULT_HOST_HTTP_REQUEST_READ_LIMITS,
  HostHttpRequestReadError,
  type HostHttpRequestReadLimits,
} from "../../src/modules/hostBridge/server/hostHttpRequestReader";

function readHostHttpRequest(
  inputStream: unknown,
  options: Parameters<typeof beginHostHttpRequestRead>[1] = {},
) {
  return beginHostHttpRequestRead(inputStream, options).completion;
}

class FakeAsyncInputStream {
  private chunks: Uint8Array[] = [];
  private callback: any = null;
  private closedError: unknown = null;
  private readError: unknown = null;
  waitCount = 0;
  closeCount = 0;
  lastTarget: unknown;

  asyncWait(callback: any, _flags: number, _count: number, target: unknown) {
    this.callback = callback;
    if (callback) {
      this.lastTarget = target;
      this.waitCount += 1;
      if (this.chunks.length || this.closedError || this.readError) {
        this.deliver();
      }
    }
  }

  available() {
    if (this.readError) {
      throw this.readError;
    }
    if (this.chunks.length) {
      return this.chunks[0].byteLength;
    }
    if (this.closedError) {
      throw this.closedError;
    }
    return 0;
  }

  readByteArray(length: number) {
    if (this.readError) {
      throw this.readError;
    }
    const chunk = this.chunks.shift() || new Uint8Array();
    assert.isAtMost(length, chunk.byteLength);
    const result = chunk.subarray(0, length);
    if (length < chunk.byteLength) {
      this.chunks.unshift(chunk.subarray(length));
    }
    return Array.from(result);
  }

  push(bytes: Uint8Array) {
    this.chunks.push(bytes);
    this.deliver();
  }

  notify() {
    this.deliver();
  }

  end() {
    this.closedError = new Error("NS_BASE_STREAM_CLOSED");
    this.deliver();
  }

  fail(error = new Error("read exploded")) {
    this.readError = error;
    this.deliver();
  }

  close() {
    this.closeCount += 1;
  }

  private deliver() {
    const callback = this.callback;
    if (!callback) return;
    this.callback = null;
    queueMicrotask(() => {
      if (typeof callback === "function") {
        callback(this);
      } else {
        callback.onInputStreamReady(this);
      }
    });
  }
}

function bytes(text: string) {
  return new TextEncoder().encode(text);
}

function requestBytes(args: {
  body?: Uint8Array;
  headers?: readonly string[];
  method?: string;
  path?: string;
}) {
  const body = args.body || new Uint8Array();
  const headers =
    args.headers === undefined
      ? [`Content-Length: ${body.byteLength}`]
      : [...args.headers];
  const head = [
    `${args.method || "POST"} ${args.path || "/bridge/v2/call"} HTTP/1.1`,
    ...headers,
    "",
    "",
  ].join("\r\n");
  return new Uint8Array(
    Buffer.concat([Buffer.from(head, "latin1"), Buffer.from(body)]),
  );
}

function tick(delayMs = 0) {
  return new Promise<void>((resolve) => setTimeout(resolve, delayMs));
}

function installXpcom() {
  const runtime = globalThis as any;
  const previousComponents = Object.getOwnPropertyDescriptor(
    runtime,
    "Components",
  );
  const previousServices = Object.getOwnPropertyDescriptor(runtime, "Services");
  const mainThread = {};
  Object.defineProperty(runtime, "Components", {
    configurable: true,
    value: {
      classes: {
        "@mozilla.org/binaryinputstream;1": {
          createInstance: () => {
            let input: FakeAsyncInputStream;
            return {
              setInputStream(value: FakeAsyncInputStream) {
                input = value;
              },
              available() {
                return input.available();
              },
              readByteArray(length: number) {
                return input.readByteArray(length);
              },
              close() {
                input.close();
              },
            };
          },
        },
        "@mozilla.org/thread-manager;1": {
          getService: () => ({ mainThread }),
        },
      },
      interfaces: {
        nsIAsyncInputStream: {},
        nsIBinaryInputStream: {},
        nsIThreadManager: {},
      },
    },
  });
  Object.defineProperty(runtime, "Services", {
    configurable: true,
    value: { tm: { mainThread } },
  });
  return {
    mainThread,
    restore() {
      if (previousComponents) {
        Object.defineProperty(runtime, "Components", previousComponents);
      } else {
        delete runtime.Components;
      }
      if (previousServices) {
        Object.defineProperty(runtime, "Services", previousServices);
      } else {
        delete runtime.Services;
      }
    },
  };
}

async function expectReadError(
  promise: Promise<unknown>,
  code: HostHttpRequestReadError["code"],
) {
  try {
    await promise;
    assert.fail(`expected ${code}`);
  } catch (error) {
    assert.instanceOf(error, HostHttpRequestReadError);
    assert.equal((error as HostHttpRequestReadError).code, code);
    return error as HostHttpRequestReadError;
  }
}

describe("host HTTP request reader", function () {
  let xpcom: ReturnType<typeof installXpcom>;

  beforeEach(function () {
    xpcom = installXpcom();
  });

  afterEach(function () {
    xpcom.restore();
  });

  it("publishes the fixed production limits", function () {
    assert.deepEqual(DEFAULT_HOST_HTTP_REQUEST_READ_LIMITS, {
      maxHeaderBytes: 64 * 1024,
      maxBodyBytes: 16 * 1024 * 1024,
      idleTimeoutMs: 500,
      totalTimeoutMs: 30_000,
    });
  });

  it("pauses after a bounded head until the route admits a body", async function () {
    const stream = new FakeAsyncInputStream();
    const operation = beginHostHttpRequestRead(stream, { deferBody: true });
    stream.push(
      requestBytes({
        body: new Uint8Array(8 * 1024),
        headers: ["Authorization: Bearer invalid", "Content-Length: 8192"],
      }),
    );

    const head = await operation.head;
    assert.equal(head.contentLength, 8 * 1024);
    assert.isAtMost(head.bytes.byteLength, 4 * 1024);
    operation.continue(1024);
    await expectReadError(operation.completion, "body_too_large");
    assert.equal(stream.closeCount, 1);
  });

  it("admits a 17 MiB streamed body beyond the legacy buffered limit", async function () {
    const bodyBytes = 17 * 1024 * 1024;
    const stream = new FakeAsyncInputStream();
    const operation = beginHostHttpRequestRead(stream, { deferBody: true });
    stream.push(
      requestBytes({
        headers: [`Content-Length: ${bodyBytes}`],
      }),
    );

    const head = await operation.head;
    assert.equal(head.contentLength, bodyBytes);

    let receivedBytes = 0;
    let receivedChunks = 0;
    let largestChunk = 0;
    const streaming = operation.streamBody({
      maxBodyBytes: bodyBytes,
      idleTimeoutMs: 30_000,
      totalTimeoutMs: 30 * 60_000,
      async onChunk(chunk) {
        receivedBytes += chunk.byteLength;
        receivedChunks += 1;
        largestChunk = Math.max(largestChunk, chunk.byteLength);
        assert.isTrue(chunk.every((value) => value === 0xa5));
      },
    });
    const sourceChunk = new Uint8Array(256 * 1024).fill(0xa5);
    for (let sent = 0; sent < bodyBytes; sent += sourceChunk.byteLength) {
      stream.push(
        sourceChunk.slice(
          0,
          Math.min(sourceChunk.byteLength, bodyBytes - sent),
        ),
      );
      await tick();
    }

    await streaming;
    assert.equal(receivedBytes, bodyBytes);
    assert.isAtLeast(receivedChunks, Math.ceil(bodyBytes / (64 * 1024)));
    assert.isAtMost(largestChunk, 64 * 1024);
    assert.equal(stream.closeCount, 1);
  });

  it("keeps deferred admission open beyond the legacy head idle timeout", async function () {
    const stream = new FakeAsyncInputStream();
    const operation = beginHostHttpRequestRead(stream, { deferBody: true });
    stream.push(requestBytes({ headers: ["Content-Length: 1"] }));
    await operation.head;
    await tick(650);

    let received = new Uint8Array();
    const streaming = operation.streamBody({
      maxBodyBytes: 1,
      idleTimeoutMs: 30_000,
      totalTimeoutMs: 30 * 60_000,
      async onChunk(chunk) {
        received = chunk;
      },
    });
    stream.push(bytes("x"));
    await streaming;

    assert.deepEqual(Array.from(received), Array.from(bytes("x")));
    assert.equal(stream.closeCount, 1);
  });

  it("keeps the legacy continue path on the buffered body limit", async function () {
    const bodyBytes = 17 * 1024 * 1024;
    const stream = new FakeAsyncInputStream();
    const operation = beginHostHttpRequestRead(stream, { deferBody: true });
    stream.push(requestBytes({ headers: [`Content-Length: ${bodyBytes}`] }));
    await operation.head;

    operation.continue(bodyBytes);
    await expectReadError(operation.completion, "body_too_large");
    assert.equal(stream.closeCount, 1);
  });

  it("streams the buffered body prefix before reading more with sink backpressure", async function () {
    const stream = new FakeAsyncInputStream();
    const body = Uint8Array.from(
      { length: 96 * 1024 },
      (_, index) => index % 251,
    );
    const raw = requestBytes({ body });
    const bodyStart = raw.byteLength - body.byteLength;
    const splitAt = bodyStart + 512;
    const operation = beginHostHttpRequestRead(stream, { deferBody: true });
    stream.push(raw.slice(0, splitAt));
    await operation.head;

    const received: Uint8Array[] = [];
    let releaseFirst!: () => void;
    const firstSink = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const streaming = operation.streamBody({
      maxBodyBytes: body.byteLength,
      idleTimeoutMs: 500,
      totalTimeoutMs: 500,
      async onChunk(chunk) {
        received.push(chunk);
        if (received.length === 1) await firstSink;
      },
    });
    stream.push(raw.slice(splitAt));
    await tick();

    assert.deepEqual(Array.from(received[0]), Array.from(body.slice(0, 512)));
    assert.equal(received.length, 1);
    assert.equal(stream.closeCount, 0);

    releaseFirst();
    await streaming;
    assert.isTrue(
      received.every(
        (chunk) => chunk.byteLength > 0 && chunk.byteLength <= 64 * 1024,
      ),
    );
    assert.deepEqual(
      Array.from(Buffer.concat(received.map((chunk) => Buffer.from(chunk)))),
      Array.from(body),
    );
    assert.equal(stream.closeCount, 1);
  });

  it("counts time spent waiting to start streaming toward its total deadline", async function () {
    const stream = new FakeAsyncInputStream();
    const operation = beginHostHttpRequestRead(stream, {
      deferBody: true,
      limits: {
        ...DEFAULT_HOST_HTTP_REQUEST_READ_LIMITS,
        idleTimeoutMs: 500,
        totalTimeoutMs: 1_000,
      },
    });
    stream.push(requestBytes({ headers: ["Content-Length: 1"] }));
    await operation.head;
    await tick(30);

    let chunks = 0;
    const streaming = operation.streamBody({
      maxBodyBytes: 1,
      idleTimeoutMs: 500,
      totalTimeoutMs: 20,
      async onChunk() {
        chunks += 1;
      },
    });
    await expectReadError(streaming, "total_timeout");
    assert.equal(chunks, 0);
    assert.equal(stream.closeCount, 1);
  });

  it("rejects short and extra streamed bodies", async function () {
    const shortStream = new FakeAsyncInputStream();
    const shortRead = beginHostHttpRequestRead(shortStream, {
      deferBody: true,
    });
    shortStream.push(requestBytes({ headers: ["Content-Length: 2"] }));
    await shortRead.head;
    const shortChunks: Uint8Array[] = [];
    const shortBody = shortRead.streamBody({
      maxBodyBytes: 2,
      idleTimeoutMs: 500,
      totalTimeoutMs: 500,
      async onChunk(chunk) {
        shortChunks.push(chunk);
      },
    });
    shortStream.push(bytes("x"));
    await tick();
    shortStream.end();
    await expectReadError(shortBody, "early_eof");
    assert.equal(shortStream.closeCount, 1);
    assert.equal(shortChunks.length, 1);

    const extraStream = new FakeAsyncInputStream();
    const extraRead = beginHostHttpRequestRead(extraStream, {
      deferBody: true,
    });
    extraStream.push(requestBytes({ headers: ["Content-Length: 1"] }));
    await extraRead.head;
    const extraChunks: Uint8Array[] = [];
    const extraBody = extraRead.streamBody({
      maxBodyBytes: 1,
      idleTimeoutMs: 500,
      totalTimeoutMs: 500,
      async onChunk(chunk) {
        extraChunks.push(chunk);
      },
    });
    extraStream.push(bytes("ab"));
    await expectReadError(extraBody, "invalid_framing");
    assert.equal(extraStream.closeCount, 1);
    assert.equal(extraChunks.length, 1);
  });

  it("waits for an in-flight sink before settling cancellation and cleanup", async function () {
    const stream = new FakeAsyncInputStream();
    const operation = beginHostHttpRequestRead(stream, { deferBody: true });
    stream.push(requestBytes({ headers: ["Content-Length: 1"] }));
    await operation.head;

    let sinkStarted = false;
    let releaseSink!: () => void;
    const sinkGate = new Promise<void>((resolve) => {
      releaseSink = resolve;
    });
    let emitted = new Uint8Array();
    const streaming = operation.streamBody({
      maxBodyBytes: 1,
      idleTimeoutMs: 500,
      totalTimeoutMs: 500,
      async onChunk(chunk) {
        sinkStarted = true;
        emitted = chunk;
        await sinkGate;
      },
    });
    stream.push(bytes("x"));
    await tick();
    assert.isTrue(sinkStarted);
    operation.abort();
    await tick();
    assert.equal(stream.closeCount, 0);

    releaseSink();
    await expectReadError(streaming, "aborted");
    assert.deepEqual(Array.from(emitted), Array.from(bytes("x")));
    assert.equal(stream.closeCount, 1);
  });

  it("reads a complete request from one readiness callback", async function () {
    const stream = new FakeAsyncInputStream();
    const raw = requestBytes({ body: bytes("{}") });
    const pending = readHostHttpRequest(stream);
    stream.push(raw);

    const result = await pending;
    assert.deepEqual(Array.from(result.bytes), Array.from(raw));
    assert.equal(result.fragments, 1);
    assert.equal(result.waits, 1);
    assert.equal(result.bodyBytes, 2);
    assert.strictEqual(stream.lastTarget, xpcom.mainThread);
    assert.equal(stream.closeCount, 1);
  });

  it("rearms after zero available and finds a separator across chunks", async function () {
    const stream = new FakeAsyncInputStream();
    const raw = requestBytes({ body: bytes("hello") });
    const split = raw.indexOf(13, raw.indexOf(13) + 1);
    const pending = readHostHttpRequest(stream);

    stream.notify();
    await tick();
    stream.push(raw.slice(0, split + 1));
    await tick();
    stream.push(raw.slice(split + 1, raw.byteLength - 2));
    await tick();
    stream.push(raw.slice(raw.byteLength - 2));

    const result = await pending;
    assert.deepEqual(Array.from(result.bytes), Array.from(raw));
    assert.equal(result.fragments, 3);
    assert.isAtLeast(result.waits, 4);
  });

  it("preserves arbitrary binary body bytes", async function () {
    const stream = new FakeAsyncInputStream();
    const body = Uint8Array.from([0, 255, 13, 10, 128, 1]);
    const raw = requestBytes({ body });
    const pending = readHostHttpRequest(stream);
    stream.push(raw.slice(0, raw.byteLength - body.byteLength + 2));
    await tick();
    stream.push(raw.slice(raw.byteLength - body.byteLength + 2));

    const result = await pending;
    assert.deepEqual(
      Array.from(result.bytes.slice(result.headerBytes)),
      Array.from(body),
    );
  });

  it("treats missing Content-Length as an empty body", async function () {
    const stream = new FakeAsyncInputStream();
    const raw = requestBytes({ method: "GET", headers: [] });
    const pending = readHostHttpRequest(stream);
    stream.push(raw);
    const result = await pending;
    assert.equal(result.contentLength, 0);
    assert.equal(result.bodyBytes, 0);
  });

  it("resets idle timeout after each non-empty fragment", async function () {
    const stream = new FakeAsyncInputStream();
    const raw = requestBytes({ body: bytes("abcdef") });
    const limits = {
      ...DEFAULT_HOST_HTTP_REQUEST_READ_LIMITS,
      idleTimeoutMs: 25,
    };
    const pending = readHostHttpRequest(stream, { limits });
    stream.push(raw.slice(0, 20));
    await tick(15);
    stream.push(raw.slice(20, raw.byteLength - 1));
    await tick(15);
    stream.push(raw.slice(-1));
    assert.deepEqual(Array.from((await pending).bytes), Array.from(raw));
  });

  it("enforces idle and total deadlines independently", async function () {
    const idleStream = new FakeAsyncInputStream();
    const idleError = await expectReadError(
      readHostHttpRequest(idleStream, {
        limits: {
          ...DEFAULT_HOST_HTTP_REQUEST_READ_LIMITS,
          idleTimeoutMs: 15,
          totalTimeoutMs: 100,
        },
      }),
      "idle_timeout",
    );
    assert.equal(idleError.stats.waits, 1);

    const totalStream = new FakeAsyncInputStream();
    const totalError = expectReadError(
      readHostHttpRequest(totalStream, {
        limits: {
          ...DEFAULT_HOST_HTTP_REQUEST_READ_LIMITS,
          idleTimeoutMs: 30,
          totalTimeoutMs: 40,
        },
      }),
      "total_timeout",
    );
    for (let index = 0; index < 4; index += 1) {
      totalStream.push(bytes("G"));
      await tick(12);
    }
    await totalError;
  });

  it("rejects invalid Content-Length and transfer encoding", async function () {
    for (const value of ["-1", "nope", "1.5", "9007199254740992"]) {
      const stream = new FakeAsyncInputStream();
      const pending = readHostHttpRequest(stream);
      stream.push(requestBytes({ headers: [`Content-Length: ${value}`] }));
      await expectReadError(pending, "invalid_content_length");
    }

    const duplicate = new FakeAsyncInputStream();
    const duplicatePending = readHostHttpRequest(duplicate);
    duplicate.push(
      requestBytes({ headers: ["Content-Length: 0", "Content-Length: 1"] }),
    );
    await expectReadError(duplicatePending, "invalid_content_length");

    const chunked = new FakeAsyncInputStream();
    const chunkedPending = readHostHttpRequest(chunked);
    chunked.push(requestBytes({ headers: ["Transfer-Encoding: chunked"] }));
    await expectReadError(chunkedPending, "transfer_encoding_unsupported");
  });

  it("enforces inclusive header and body limits", async function () {
    const limits: HostHttpRequestReadLimits = {
      maxHeaderBytes: 80,
      maxBodyBytes: 4,
      idleTimeoutMs: 100,
      totalTimeoutMs: 200,
    };
    const fixedHeadBytes = requestBytes({ headers: ["X-Pad: "] }).byteLength;
    const atHeaderLimit = requestBytes({
      headers: [`X-Pad: ${"x".repeat(80 - fixedHeadBytes)}`],
    });
    assert.equal(atHeaderLimit.byteLength, 80);
    const headerStream = new FakeAsyncInputStream();
    const headerPending = readHostHttpRequest(headerStream, { limits });
    headerStream.push(atHeaderLimit);
    assert.equal((await headerPending).headerBytes, 80);

    const headerTooLarge = new FakeAsyncInputStream();
    const headerTooLargePending = readHostHttpRequest(headerTooLarge, {
      limits,
    });
    headerTooLarge.push(
      requestBytes({ headers: [`X-Pad: ${"x".repeat(81 - fixedHeadBytes)}`] }),
    );
    await expectReadError(headerTooLargePending, "header_too_large");

    const bodyStream = new FakeAsyncInputStream();
    const bodyPending = readHostHttpRequest(bodyStream, { limits });
    bodyStream.push(requestBytes({ body: bytes("1234") }));
    assert.equal((await bodyPending).bodyBytes, 4);

    const bodyTooLarge = new FakeAsyncInputStream();
    const bodyTooLargePending = readHostHttpRequest(bodyTooLarge, { limits });
    bodyTooLarge.push(requestBytes({ headers: ["Content-Length: 5"] }));
    await expectReadError(bodyTooLargePending, "body_too_large");
  });

  it("rejects extra body bytes and early EOF", async function () {
    const extra = new FakeAsyncInputStream();
    const extraPending = readHostHttpRequest(extra);
    extra.push(
      requestBytes({ body: bytes("ab"), headers: ["Content-Length: 1"] }),
    );
    await expectReadError(extraPending, "invalid_framing");

    const eof = new FakeAsyncInputStream();
    const eofPending = readHostHttpRequest(eof);
    eof.push(requestBytes({ headers: ["Content-Length: 2"] }));
    await tick();
    eof.end();
    await expectReadError(eofPending, "early_eof");
  });

  it("classifies unavailable async streams and read failures", async function () {
    await expectReadError(readHostHttpRequest({}), "async_stream_unavailable");

    const stream = new FakeAsyncInputStream();
    const pending = readHostHttpRequest(stream);
    stream.fail();
    await expectReadError(pending, "read_failed");
  });

  it("settles once when abort races a queued callback", async function () {
    const stream = new FakeAsyncInputStream();
    const operation = beginHostHttpRequestRead(stream);
    stream.push(requestBytes({ body: bytes("late") }));
    operation.abort();
    const error = await expectReadError(operation.completion, "aborted");
    await tick();
    assert.equal(stream.closeCount, 1);
    assert.isAtLeast(error.stats.waits, 1);
  });
});

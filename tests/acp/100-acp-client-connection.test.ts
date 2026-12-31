import { assert } from "chai";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AcpClientConnection } from "../../src/modules/acp/transport/acpClientConnection";
import {
  createAcpConnectionAdapter,
  type AcpConnectionUpdate,
  type AcpConnectionError,
} from "../../src/modules/acp/transport/acpConnectionAdapter";
import {
  describeAcpError,
  projectAcpDiagnosticEvidence,
  serializeAcpError,
} from "../../src/modules/acp/diagnostics/acpDiagnostics";
import type { AcpDiagnosticsEntry } from "../../src/modules/acpTypes";
import type { BackendInstance } from "../../src/backends/types";
import { setDebugModeOverrideForTests } from "../../src/modules/debugMode";
import {
  enableAcpRuntimePerformanceProfiler,
  resetAcpRuntimePerformanceProfilerForTests,
  snapshotAcpRuntimeProfiles,
  startAcpRuntimeProfile,
} from "../../src/modules/acp/diagnostics/acpRuntimePerformanceProfiler";
import {
  ACP_CLIENT_METHODS,
  ACP_PROTOCOL_VERSION,
  RequestError,
  type JsonRpcMessage,
  type RequestPermissionRequest,
  type SessionNotification,
} from "../../src/modules/acpProtocol";
import {
  resetRuntimeEnvironmentSnapshotForTests,
  seedRuntimeEnvironmentSnapshotForTests,
} from "../../src/platform/env";
import type { CancellationSignal } from "../../src/utils/wait";

function redefineGlobalProperty(key: string, value: unknown) {
  const runtime = globalThis as Record<string, unknown>;
  const previous = Object.getOwnPropertyDescriptor(runtime, key);
  Object.defineProperty(runtime, key, {
    value,
    writable: true,
    configurable: true,
  });
  return previous;
}

function restoreGlobalProperty(key: string, descriptor?: PropertyDescriptor) {
  const runtime = globalThis as Record<string, unknown>;
  if (!descriptor) {
    delete runtime[key];
    return;
  }
  Object.defineProperty(runtime, key, descriptor);
}

function createMessageHarness() {
  const inboundQueue: JsonRpcMessage[] = [];
  const outboundQueue: JsonRpcMessage[] = [];
  const waitingInbound: Array<
    (result: { done: boolean; value?: JsonRpcMessage }) => void
  > = [];
  const waitingOutbound: Array<(message: JsonRpcMessage) => void> = [];
  let inboundClosed = false;
  let writableCloseCount = 0;

  const flushInbound = () => {
    while (waitingInbound.length > 0) {
      if (inboundQueue.length > 0) {
        const next = waitingInbound.shift();
        next?.({
          done: false,
          value: inboundQueue.shift(),
        });
        continue;
      }
      if (inboundClosed) {
        const next = waitingInbound.shift();
        next?.({ done: true, value: undefined });
        continue;
      }
      break;
    }
  };

  const flushOutbound = () => {
    while (waitingOutbound.length > 0 && outboundQueue.length > 0) {
      const next = waitingOutbound.shift();
      next?.(outboundQueue.shift() as JsonRpcMessage);
    }
  };

  return {
    stream: {
      readable: {
        getReader() {
          return {
            async read() {
              if (inboundQueue.length > 0) {
                return {
                  done: false,
                  value: inboundQueue.shift(),
                };
              }
              if (inboundClosed) {
                return { done: true, value: undefined };
              }
              return new Promise<{ done: boolean; value?: JsonRpcMessage }>(
                (resolve) => {
                  waitingInbound.push(resolve);
                },
              );
            },
            releaseLock() {
              return;
            },
          };
        },
      },
      writable: {
        getWriter() {
          return {
            async write(message: JsonRpcMessage) {
              outboundQueue.push(message);
              flushOutbound();
            },
            async close() {
              writableCloseCount += 1;
            },
            releaseLock() {
              return;
            },
          };
        },
      },
    },
    pushInbound(message: JsonRpcMessage) {
      inboundQueue.push(message);
      flushInbound();
    },
    closeInbound() {
      inboundClosed = true;
      flushInbound();
    },
    getWritableCloseCount() {
      return writableCloseCount;
    },
    async nextOutbound() {
      if (outboundQueue.length > 0) {
        return outboundQueue.shift() as JsonRpcMessage;
      }
      return new Promise<JsonRpcMessage>((resolve) => {
        waitingOutbound.push(resolve);
      });
    },
  };
}

async function createFakeClaudeAcpServerScript(root: string) {
  const scriptPath = path.join(root, "fake-claude-acp-server.mjs");
  await fs.writeFile(
    scriptPath,
    [
      'import readline from "node:readline";',
      "let rawEnabled = false;",
      "let newSessionAttempts = 0;",
      "const rejectMeta = process.env.REJECT_META === '1';",
      "const errorUpdate = process.env.ERROR_UPDATE === '1';",
      "const toolErrorUpdate = process.env.TOOL_ERROR_UPDATE === '1';",
      "const unknownFailedUpdate = process.env.UNKNOWN_FAILED_UPDATE === '1';",
      "const promptRequestError = process.env.PROMPT_REQUEST_ERROR === '1';",
      "const requestPermission = process.env.REQUEST_PERMISSION === '1';",
      "const testForm = process.env.TEST_FORM === '1';",
      "let canAskForm = false;",
      "let formSetupRequestId;",
      "let pendingPromptId = null;",
      "function send(message) { process.stdout.write(JSON.stringify(message) + '\\n'); }",
      "const rl = readline.createInterface({ input: process.stdin });",
      "rl.on('line', (line) => {",
      "  if (!line.trim()) return;",
      "  const request = JSON.parse(line);",
      "  if (request.id === 901 && formSetupRequestId !== undefined) {",
      "    const accepted = request.result?.action === 'accept' && request.result?.content?.count === 3;",
      "    send({ jsonrpc: '2.0', id: formSetupRequestId, result: { sessionId: accepted ? 'form-accepted' : 'form-invalid' } });",
      "    formSetupRequestId = undefined;",
      "    return;",
      "  }",
      "  if (request.id === 900 && request.result && pendingPromptId !== null) {",
      "    send({ jsonrpc: '2.0', id: pendingPromptId, result: { stopReason: 'end_turn' } });",
      "    pendingPromptId = null;",
      "    return;",
      "  }",
      "  if (request.id === 900 && request.result && pendingPromptId !== null) {",
      "    send({ jsonrpc: '2.0', id: pendingPromptId, result: { stopReason: 'end_turn' } });",
      "    pendingPromptId = null;",
      "    return;",
      "  }",
      "  if (request.method === 'initialize') {",
      "    if (testForm) {",
      "      canAskForm = !!request.params?.clientCapabilities?.elicitation?.form && request.params?.clientInfo?.name === 'zotero-agents';",
      "      send({ jsonrpc: '2.0', id: request.id, result: { protocolVersion: 1, agentInfo: { name: 'fake', version: '1' }, authMethods: [{ id: 'oauth', name: 'Sign in' }, { id: 'work', name: 'Work login', type: 'agent' }, { id: 'tty', name: 'Terminal login', type: 'terminal' }] } });",
      "      return;",
      "    }",
      "    send({ jsonrpc: '2.0', id: request.id, result: { protocolVersion: 1, agentInfo: { name: process.env.PI_PROGRESS === 'non-pi' || !process.env.PI_PROGRESS ? 'fake' : 'pi-acp', version: '1' }, agentCapabilities: { sessionCapabilities: { resume: {} }, loadSession: true, mcpCapabilities: { http: true } }, authMethods: [] } });",
      "    return;",
      "  }",
      "  if (process.env.CHECK_WORKFLOW_MCP && ['session/new','session/load','session/resume'].includes(request.method)) {",
      "    const descriptor = request.params.mcpServers[0];",
      "    const headers = Object.fromEntries((descriptor?.headers || []).map(h => [h.name,h.value]));",
      "    const valid = descriptor?.url === process.env.CHECK_WORKFLOW_MCP && headers.Authorization === 'Bearer scoped-fixture' && JSON.parse(headers['X-Zotero-Bridge-Scope']).requestId === 'assigned';",
      "    send({jsonrpc:'2.0',id:request.id,...(valid ? {result:{sessionId:'assigned',title:'scoped'}} : {error:{code:-32602,message:'Missing scoped MCP'}})});",
      "    return;",
      "  }",
      "  if (request.method === 'session/new') {",
      "    if (testForm) {",
      "      if (canAskForm) {",
      "        formSetupRequestId = request.id;",
      "        send({ jsonrpc: '2.0', id: 901, method: 'elicitation/create', params: { requestId: request.id, mode: 'form', message: 'Private form marker', requestedSchema: { type: 'object', properties: { count: { type: 'integer' } }, required: ['count'] } } });",
      "      } else {",
      "        send({ jsonrpc: '2.0', id: request.id, result: { sessionId: 'form-unavailable' } });",
      "      }",
      "      return;",
      "    }",
      "    newSessionAttempts += 1;",
      "    if (rejectMeta && request.params && request.params._meta) {",
      "      send({ jsonrpc: '2.0', id: request.id, error: { code: -32602, message: 'Invalid params: unknown _meta' } });",
      "      return;",
      "    }",
      "    rawEnabled = !!(request.params && request.params._meta && request.params._meta.claudeCode && request.params._meta.claudeCode.emitRawSDKMessages);",
      "    send({ jsonrpc: '2.0', id: request.id, result: { sessionId: 'session-1', title: `attempts:${newSessionAttempts}` } });",
      "    return;",
      "  }",
      "  if (request.method === 'session/prompt') {",
      "    if (requestPermission) {",
      "      pendingPromptId = request.id;",
      "      if (process.env.BUFFER_PERMISSION === '1') send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: request.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'before permission' } } } });",
      "      send({ jsonrpc: '2.0', id: 900, method: 'session/request_permission', params: { sessionId: request.params.sessionId, toolCall: { toolCallId: 'permission-1', title: 'Write item' }, options: [{ optionId: 'allow-once', kind: 'allow_once', name: 'Allow once' }] } });",
      "      if (process.env.EXIT_AFTER_PROMPT === '1') process.stdout.end(() => process.exit(23));",
      "      return;",
      "    }",
      "    if (requestPermission) {",
      "      pendingPromptId = request.id;",
      "      send({ jsonrpc: '2.0', id: 900, method: 'session/request_permission', params: { sessionId: request.params.sessionId, toolCall: { toolCallId: 'permission-1', title: 'Mutate Zotero' }, options: [{ optionId: 'allow-once', kind: 'allow_once', name: 'Allow once' }] } });",
      "      return;",
      "    }",
      "    if (promptRequestError) {",
      "      send({ jsonrpc: '2.0', id: request.id, error: { code: -32000, message: 'backend prompt failed', data: { reason: 'provider' } } });",
      "      return;",
      "    }",
      "    send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: request.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '' } } } });",
      "    if (process.env.PI_PROGRESS) {",
      "      const texts = ['Retrying (attempt 1/3, waiting 2s)...', 'Retry finished, resuming.'];",
      "      if (process.env.PI_PROGRESS === 'mixed') texts.push('{\"__SKILL_DONE__\":true}');",
      "      for (const text of texts) send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: request.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });",
      "    }",
      "    if (errorUpdate) {",
      "      send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: request.params.sessionId, update: { sessionUpdate: 'backend_error', status: 'failed', error: { name: 'BackendStreamError', code: 'stream_error', message: 'backend stream failed' } } } });",
      "    }",
      "    if (toolErrorUpdate) {",
      "      send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: request.params.sessionId, update: { sessionUpdate: 'tool_call', toolCallId: 'tool-1', title: 'read', status: 'pending' } } });",
      "      send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: request.params.sessionId, update: { sessionUpdate: 'tool_call_update', toolCallId: 'tool-1', title: 'read', status: 'failed', rawOutput: { error: 'File not found' } } } });",
      "    }",
      "    if (unknownFailedUpdate) {",
      "      send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: request.params.sessionId, update: { sessionUpdate: 'agent_progress', status: 'failed', error: { message: 'non-prompt failed update' } } } });",
      "    }",
      "    if (rawEnabled && !process.env.PI_PROGRESS) {",
      "      send({ jsonrpc: '2.0', method: '_claude/sdkMessage', params: { sessionId: request.params.sessionId, message: { type: 'assistant', message: { content: [{ type: 'text', text: '{\"probe\":\"raw\",\"ok\":true}' }] } } } });",
      "    }",
      "    send({ jsonrpc: '2.0', id: request.id, result: { stopReason: 'end_turn' } });",
      "    if (process.env.EXIT_AFTER_PROMPT === '1') process.stdout.end(() => process.exit(0));",
      "    return;",
      "  }",
      "  send({ jsonrpc: '2.0', id: request.id, result: {} });",
      "});",
    ].join("\n"),
    "utf8",
  );
  return scriptPath;
}

function createClaudeBackend(
  scriptPath: string,
  env?: Record<string, string>,
): BackendInstance {
  return {
    id: "fake-claude-acp",
    displayName: "Fake Claude ACP",
    type: "acp",
    baseUrl: "local://fake-claude-acp",
    command: process.execPath,
    args: [scriptPath],
    env,
    acp: {
      agentFamily: "claude-code",
    },
  };
}

type RecordedAcpRequest = {
  method: string;
  params: Record<string, unknown>;
};

async function createFakeConfigOptionAcpServerScript(root: string) {
  const scriptPath = path.join(root, "fake-config-option-acp-server.mjs");
  await fs.writeFile(
    scriptPath,
    [
      'import fs from "node:fs";',
      'import readline from "node:readline";',
      'const requestLog = process.env.REQUEST_LOG || "";',
      "const rejectCode = Number(process.env.REJECT_CONFIG_OPTION_CODE || 0);",
      "const rejectNativeCode = Number(process.env.REJECT_NATIVE_CODE || 0);",
      'const rejectDetails = process.env.REJECT_CONFIG_OPTION_DETAILS || "backend rejected the configuration option";',
      "const advertiseModel = process.env.ADVERTISE_MODEL_OPTION !== '0';",
      "const ambiguousModel = process.env.AMBIGUOUS_MODEL_OPTION === '1';",
      'function send(message) { process.stdout.write(JSON.stringify(message) + "\\n"); }',
      'function record(request) { if (requestLog) fs.appendFileSync(requestLog, JSON.stringify({ method: request.method, params: request.params || null }) + "\\n", "utf8"); }',
      "const modelOption = { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'gpt-5@low', options: [{ value: 'gpt-5@low', name: 'gpt-5@low' }, { value: 'gpt-5@high', name: 'gpt-5@high' }] };",
      "const thoughtLevelOption = { id: 'thought-level', name: 'Thought level', category: 'thought_level', type: 'select', currentValue: 'medium', options: [{ value: 'medium', name: 'medium' }, { value: 'high', name: 'high' }] };",
      "function configOptions() { return advertiseModel ? [modelOption, thoughtLevelOption] : [thoughtLevelOption]; }",
      "const rl = readline.createInterface({ input: process.stdin });",
      'rl.on("line", (line) => {',
      "  if (!line.trim()) return;",
      "  const request = JSON.parse(line);",
      "  record(request);",
      "  if (request.method === 'initialize') { send({ jsonrpc: '2.0', id: request.id, result: { protocolVersion: 1, agentInfo: { name: 'fake-config', version: '1' }, agentCapabilities: {}, authMethods: [] } }); return; }",
      "  if (request.method === 'session/new') { send({ jsonrpc: '2.0', id: request.id, result: { sessionId: 'session-config', title: 'config options', configOptions: ambiguousModel ? [{ ...modelOption, id: 'model-a' }, { ...modelOption, id: 'model-b' }, thoughtLevelOption] : configOptions() } }); return; }",
      "  if (request.method === 'session/set_config_option') {",
      "    if (rejectCode) { send({ jsonrpc: '2.0', id: request.id, error: { code: rejectCode, message: 'Invalid params', data: { details: rejectDetails } } }); return; }",
      "    send({ jsonrpc: '2.0', id: request.id, result: { configOptions: configOptions().map((option) => option.id === request.params.configId ? { ...option, currentValue: request.params.value } : option) } });",
      "    return;",
      "  }",
      "  if (request.method === 'session/set_model' || request.method === 'session/set_mode') {",
      "    if (rejectNativeCode) { send({ jsonrpc: '2.0', id: request.id, error: { code: rejectNativeCode, message: 'native control rejected', data: { details: 'native control failed token=native-secret' } } }); return; }",
      "    send({ jsonrpc: '2.0', id: request.id, result: {} });",
      "    return;",
      "  }",
      "  send({ jsonrpc: '2.0', id: request.id, result: {} });",
      "});",
    ].join("\n"),
    "utf8",
  );
  return scriptPath;
}

async function createFakeNpxAcpCommand(root: string) {
  const agentPath = path.join(root, "fake-npx-acp-agent.mjs");
  const commandPath = path.join(
    root,
    process.platform === "win32" ? "npx.cmd" : "npx",
  );
  await fs.writeFile(
    agentPath,
    [
      'import fs from "node:fs";',
      'import readline from "node:readline";',
      'const cache = process.env.npm_config_cache || process.env.NPM_CONFIG_CACHE || "";',
      'const mode = process.env.FAKE_NPX_MODE || "rename-once";',
      'fs.appendFileSync(process.env.FAKE_NPX_LOG, `${cache}\\n`, "utf8");',
      'if (mode === "auth") {',
      '  process.stderr.write("npm error code E401\\nnpm error authentication required\\n");',
      "  process.exit(1);",
      "}",
      'if (mode === "silent-exit") {',
      "  process.exit(23);",
      "}",
      'if (mode === "invalid-json") {',
      '  process.stderr.write("less actionable stderr detail\\n");',
      '  process.stdout.write("{not-json}\\n");',
      "}",
      'if (mode === "eexist-always") {',
      "  process.stderr.write(`npm error code EEXIST\\nnpm error syscall rename\\nnpm error path ${cache}/_npx/source\\n`);",
      "  process.exit(217);",
      "}",
      'if (mode === "rename-once" && /generation-0(?:[\\\\/]|$)/.test(cache)) {',
      "  process.stderr.write(`npm error code ENOTEMPTY\\nnpm error syscall rename\\nnpm error path ${cache}/_npx/source\\n`);",
      "  process.exit(217);",
      "}",
      "const rl = readline.createInterface({ input: process.stdin });",
      'rl.on("line", (line) => {',
      "  const request = JSON.parse(line);",
      '  if (request.method === "initialize") {',
      '    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { protocolVersion: 1, agentInfo: { name: "fake-npx", version: "1" }, agentCapabilities: {}, authMethods: [] } }) + "\\n");',
      "  }",
      "});",
    ].join("\n"),
    "utf8",
  );
  if (process.platform === "win32") {
    await fs.writeFile(
      commandPath,
      `@echo off\r\n"${process.execPath}" "${agentPath}" %*\r\n`,
      "utf8",
    );
    // The Windows launch prefers "node npx-cli.js" resolved next to the npx
    // shim, so the fixture ships its own to keep the real npm out of the run.
    const npxCliDir = path.join(root, "node_modules", "npm", "bin");
    await fs.mkdir(npxCliDir, { recursive: true });
    await fs.writeFile(
      path.join(npxCliDir, "package.json"),
      JSON.stringify({ type: "module" }),
      "utf8",
    );
    await fs.writeFile(
      path.join(npxCliDir, "npx-cli.js"),
      'import "../../../fake-npx-acp-agent.mjs";\n',
      "utf8",
    );
  } else {
    await fs.writeFile(
      commandPath,
      `#!/bin/sh\nexec "${process.execPath}" "${agentPath}" "$@"\n`,
      "utf8",
    );
    await fs.chmod(commandPath, 0o755);
  }
  return commandPath;
}

describe("acp client connection", function () {
  afterEach(function () {
    resetAcpRuntimePerformanceProfilerForTests();
    setDebugModeOverrideForTests();
  });

  it("attributes inbound and outbound JSON-RPC traffic to a performance profile", async function () {
    setDebugModeOverrideForTests(true);
    enableAcpRuntimePerformanceProfiler();
    startAcpRuntimeProfile({
      requestId: "profiled-connection",
      displayMode: "silent",
      transport: "stdio",
      zoteroMajor: 9,
    });
    const harness = createMessageHarness();
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      harness.stream,
      { performanceProfileRequestId: "profiled-connection" },
    );

    await connection.notifySessionCancel({ sessionId: "session-active" });
    await harness.nextOutbound();
    harness.pushInbound({
      jsonrpc: "2.0",
      method: "session/update",
      params: {
        sessionId: "session-active",
        update: { sessionUpdate: "usage_update", used: 1, size: 2 },
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const messages = snapshotAcpRuntimeProfiles()?.active[0].metrics.filter(
      (entry) => entry.name === "jsonrpc_message",
    );
    assert.equal(
      messages?.reduce(
        (total, entry) => total + (entry.counter?.total || 0),
        0,
      ),
      2,
    );
    harness.closeInbound();
    await connection.close();
  });

  it("sends session/cancel as a notification without a request id", async function () {
    const harness = createMessageHarness();
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      harness.stream,
    );

    await connection.notifySessionCancel({ sessionId: "session-active" });
    const outbound = await harness.nextOutbound();
    assert.deepEqual(outbound, {
      jsonrpc: "2.0",
      method: "session/cancel",
      params: { sessionId: "session-active" },
    });
  });

  it("sends initialize request and resolves the matching response", async function () {
    const harness = createMessageHarness();
    const traces: unknown[] = [];
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      harness.stream,
      {
        onTrace: (event) => {
          traces.push(event);
        },
      },
    );

    const initializePromise = connection.initialize({
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientCapabilities: {},
    });
    const outbound = await harness.nextOutbound();
    assert.include(outbound, {
      jsonrpc: "2.0",
      method: "initialize",
    });
    assert.deepEqual(outbound.params, {
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientCapabilities: {},
    });

    harness.pushInbound({
      jsonrpc: "2.0",
      id: outbound.id,
      result: {
        protocolVersion: ACP_PROTOCOL_VERSION,
        agentInfo: {
          name: "OpenCode",
          version: "1.2.3",
        },
        authMethods: [],
      },
    });

    const response = await initializePromise;
    assert.deepEqual(response.agentInfo, {
      name: "OpenCode",
      version: "1.2.3",
    });
    assert.isTrue(
      traces.some((entry) => {
        const trace = entry as Record<string, unknown>;
        return (
          trace.direction === "out" &&
          trace.kind === "request" &&
          trace.id === 0 &&
          trace.method === "initialize"
        );
      }),
    );
    assert.isTrue(
      traces.some((entry) => {
        const trace = entry as Record<string, unknown>;
        return (
          trace.direction === "in" &&
          trace.kind === "response" &&
          trace.id === 0
        );
      }),
    );
    harness.closeInbound();
    await connection.closed;
  });

  it("rejects an explicitly unsupported protocol version", async function () {
    const harness = createMessageHarness();
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: { outcome: "cancelled" } }),
        sessionUpdate: async () => undefined,
      }),
      harness.stream,
    );
    try {
      const response = connection.initialize({
        protocolVersion: ACP_PROTOCOL_VERSION,
      });
      const request = (await harness.nextOutbound()) as { id: number };
      const rejected = response.then(
        () => null,
        (error: unknown) => error,
      );
      harness.pushInbound({
        jsonrpc: "2.0",
        id: request.id,
        result: { protocolVersion: 2 },
      });
      assert.instanceOf(await rejected, Error);
    } finally {
      harness.closeInbound();
      await connection.close();
    }
  });

  it("rejects pending requests with the underlying stream read error", async function () {
    const receiveError = new Error("stdout frame decode failed");
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      {
        readable: {
          getReader() {
            return {
              async read() {
                throw receiveError;
              },
              releaseLock() {
                return;
              },
            };
          },
        },
        writable: {
          getWriter() {
            return {
              async write() {
                return;
              },
              releaseLock() {
                return;
              },
            };
          },
        },
      },
    );

    try {
      await connection.initialize({
        protocolVersion: ACP_PROTOCOL_VERSION,
        clientCapabilities: {},
      });
      assert.fail("expected initialize to fail");
    } catch (error) {
      assert.match(
        String((error as Error)?.message || error),
        /stdout frame decode failed/,
      );
    }
    const closed = await connection.closed;
    assert.equal(closed.origin, "receive-error");
    assert.strictEqual(closed.reason, receiveError);
  });

  it("distinguishes remote EOF from an active local close", async function () {
    const remoteHarness = createMessageHarness();
    const remoteConnection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      remoteHarness.stream,
    );
    remoteHarness.closeInbound();
    assert.deepEqual(await remoteConnection.closed, {
      origin: "remote-eof",
    });

    const localHarness = createMessageHarness();
    const localConnection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      localHarness.stream,
    );
    await localConnection.close();
    assert.deepEqual(await localConnection.closed, {
      origin: "local",
      reason: "ACP connection closed by client",
    });
    localHarness.closeInbound();
  });

  it("overrides a host-inherited npm cache and retries one managed conflict without publishing the replaced close", async function () {
    this.timeout(10_000);
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "acp-npx-adapter-"));
    const command = await createFakeNpxAcpCommand(root);
    const launchLog = path.join(root, "launches.log");
    const previousRuntimeRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
    const previousNpmCache = process.env.npm_config_cache;
    process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
    process.env.npm_config_cache = path.join(root, "inherited-user-cache");
    seedRuntimeEnvironmentSnapshotForTests({
      initialized: true,
      platform: process.platform,
      source: "current-process",
      env: Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      ),
      pathKey: process.platform === "win32" ? "Path" : "PATH",
      pathEntryCount: String(process.env.PATH || "")
        .split(path.delimiter)
        .filter(Boolean).length,
    });
    const adapter = await createAcpConnectionAdapter({
      backend: {
        id: "acp-npx-retry",
        displayName: "ACP npx retry",
        type: "acp",
        baseUrl: "local://acp-npx-retry",
        command,
        args: ["fake-agent@1", "acp"],
        env: {
          FAKE_NPX_LOG: launchLog,
          FAKE_NPX_MODE: "rename-once",
        },
      },
      agentWorkspaceDir: root,
      sessionCwd: root,
      workspaceDir: root,
      runtimeDir: path.join(root, "runtime"),
    });
    const closeEvents: unknown[] = [];
    const diagnostics: Array<{ kind?: string; raw?: unknown }> = [];
    adapter.onClose((event) => {
      closeEvents.push(event);
    });
    adapter.onDiagnostics((entry) => {
      diagnostics.push(entry);
    });

    try {
      const initialized = await adapter.initialize();
      assert.equal(initialized.agentName, "fake-npx");
      const launches = (await fs.readFile(launchLog, "utf8"))
        .trim()
        .split(/\r?\n/);
      assert.lengthOf(launches, 2);
      assert.match(launches[0], /generation-0$/);
      assert.match(launches[1], /generation-1$/);
      assert.lengthOf(closeEvents, 0);
      const retries = diagnostics.filter(
        (entry) => entry.kind === "npx_cache_retry",
      );
      assert.lengthOf(retries, 1);
      assert.notInclude(JSON.stringify(retries[0]), root);
      assert.notInclude(JSON.stringify(retries[0]), "FAKE_NPX_LOG");
      const selections = diagnostics.filter(
        (entry) => entry.kind === "npx_cache_selected",
      );
      assert.lengthOf(selections, 1);
      assert.notInclude(JSON.stringify(selections[0]), root);
      assert.notInclude(JSON.stringify(selections[0]), "npm_config_cache");
    } finally {
      await adapter.close();
      resetRuntimeEnvironmentSnapshotForTests();
      if (previousRuntimeRoot === undefined) {
        delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
      } else {
        process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRuntimeRoot;
      }
      if (previousNpmCache === undefined) {
        delete process.env.npm_config_cache;
      } else {
        process.env.npm_config_cache = previousNpmCache;
      }
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  for (const testCase of [
    {
      title: "limits repeated EEXIST cache conflicts to one retry",
      mode: "eexist-always",
      expectedLaunches: 2,
      expectedError: /EEXIST/,
    },
    {
      title: "does not retry ordinary npm authentication failures",
      mode: "auth",
      expectedLaunches: 1,
      expectedError: /E401|authentication required/,
    },
    {
      title: "prioritizes receive-loop errors over drained stderr",
      mode: "invalid-json",
      expectedLaunches: 1,
      expectedError: /Failed to parse ACP JSON message/,
    },
    {
      title: "reports a nonzero exit when stderr is empty",
      mode: "silent-exit",
      expectedLaunches: 1,
      expectedError: /exited with code 23/,
    },
  ]) {
    it(testCase.title, async function () {
      this.timeout(10_000);
      const root = await fs.mkdtemp(path.join(os.tmpdir(), "acp-npx-fail-"));
      const command = await createFakeNpxAcpCommand(root);
      const launchLog = path.join(root, "launches.log");
      const previousRuntimeRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
      process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
      const adapter = await createAcpConnectionAdapter({
        backend: {
          id: `acp-npx-${testCase.mode}`,
          displayName: "ACP npx failure",
          type: "acp",
          baseUrl: `local://acp-npx-${testCase.mode}`,
          command,
          args: ["fake-agent@1", "acp"],
          env: {
            FAKE_NPX_LOG: launchLog,
            FAKE_NPX_MODE: testCase.mode,
          },
        },
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: path.join(root, "runtime"),
      });
      try {
        let failure: unknown;
        try {
          await adapter.initialize();
        } catch (error) {
          failure = error;
        }
        assert.match(
          String((failure as Error)?.message || failure),
          testCase.expectedError,
        );
        const launches = (await fs.readFile(launchLog, "utf8"))
          .trim()
          .split(/\r?\n/);
        assert.lengthOf(launches, testCase.expectedLaunches);
      } finally {
        await adapter.close();
        if (previousRuntimeRoot === undefined) {
          delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
        } else {
          process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRuntimeRoot;
        }
        await fs.rm(root, { recursive: true, force: true });
      }
    });
  }

  it("closes once, publishes EOF, rejects pending requests, and blocks new writes", async function () {
    const harness = createMessageHarness();
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      harness.stream,
    );
    const pending = connection.initialize({
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientCapabilities: {},
    });
    await harness.nextOutbound();

    const firstClose = connection.close();
    const secondClose = connection.close();
    assert.strictEqual(firstClose, secondClose);
    await firstClose;
    assert.equal(harness.getWritableCloseCount(), 1);

    const [pendingResult, newSessionResult] = await Promise.allSettled([
      pending,
      connection.newSession({ cwd: "/tmp", mcpServers: [] }),
    ]);
    assert.equal(pendingResult.status, "rejected");
    assert.match(
      String(pendingResult.status === "rejected" ? pendingResult.reason : ""),
      /closed by client/,
    );
    assert.equal(newSessionResult.status, "rejected");
    assert.match(
      String(
        newSessionResult.status === "rejected" ? newSessionResult.reason : "",
      ),
      /closing/,
    );
    harness.closeInbound();
  });

  it("handles session/request_permission and responds with the selected outcome", async function () {
    const harness = createMessageHarness();
    let capturedRequest: RequestPermissionRequest | null = null;
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async (request) => {
          capturedRequest = request;
          return {
            outcome: "selected",
            optionId: "allow-once",
          };
        },
        sessionUpdate: async () => undefined,
      }),
      harness.stream,
    );

    harness.pushInbound({
      jsonrpc: "2.0",
      id: 99,
      method: ACP_CLIENT_METHODS.session_request_permission,
      params: {
        sessionId: "session-1",
        toolCall: {
          toolCallId: "tool-1",
          title: "Inspect notes",
        },
        options: [
          {
            optionId: "allow-once",
            kind: "allow_once",
            name: "Allow Once",
          },
        ],
      },
    });

    const outbound = await harness.nextOutbound();
    assert.deepEqual(capturedRequest, {
      sessionId: "session-1",
      toolCall: {
        toolCallId: "tool-1",
        title: "Inspect notes",
      },
      options: [
        {
          optionId: "allow-once",
          kind: "allow_once",
          name: "Allow Once",
        },
      ],
    });
    assert.deepEqual(outbound, {
      jsonrpc: "2.0",
      id: 99,
      result: {
        outcome: "selected",
        optionId: "allow-once",
      },
    });
    harness.closeInbound();
    await connection.closed;
  });

  it("reads replies and cancels a form while a permission request is pending", async function () {
    const harness = createMessageHarness();
    let releasePermission!: () => void;
    let updates = 0;
    const connection = new AcpClientConnection(
      () => ({
        async requestPermission() {
          await new Promise<void>((resolve) => {
            releasePermission = resolve;
          });
          return { outcome: { outcome: "cancelled" } };
        },
        async createElicitation(_params: unknown, signal: CancellationSignal) {
          await new Promise<void>((resolve) =>
            signal.addEventListener("abort", () => resolve(), { once: true }),
          );
          return { action: "cancel" as const };
        },
        async sessionUpdate() {
          updates++;
        },
      }),
      harness.stream,
    );
    try {
      const prompt = connection.prompt({ sessionId: "s1", prompt: [] });
      const outgoing = await harness.nextOutbound();
      assert.property(outgoing, "id");
      const requestId = (outgoing as { id: number }).id;
      harness.pushInbound({
        jsonrpc: "2.0",
        id: 98,
        method: "session/request_permission",
        params: { sessionId: "s1", options: [] },
      });
      harness.pushInbound({
        jsonrpc: "2.0",
        id: "form",
        method: "elicitation/create",
        params: {
          sessionId: "s1",
          mode: "form",
          message: "Choose a scope",
          requestedSchema: { type: "object", properties: {} },
        },
      });
      harness.pushInbound({
        jsonrpc: "2.0",
        method: "session/update",
        params: { sessionId: "s1", update: { sessionUpdate: "plan" } },
      });
      harness.pushInbound({
        jsonrpc: "2.0",
        method: "$/cancel_request",
        params: { requestId: "form" },
      });
      harness.pushInbound({
        jsonrpc: "2.0",
        id: requestId,
        result: { stopReason: "end_turn" },
      });
      assert.equal((await prompt).stopReason, "end_turn");
      assert.equal(updates, 1);
      assert.deepEqual(await harness.nextOutbound(), {
        jsonrpc: "2.0",
        id: "form",
        result: { action: "cancel" },
      });
      releasePermission();
      assert.deepEqual(await harness.nextOutbound(), {
        jsonrpc: "2.0",
        id: 98,
        result: { outcome: { outcome: "cancelled" } },
      });
    } finally {
      releasePermission?.();
      harness.closeInbound();
      await connection.close();
    }
  });

  it("keeps form responses scoped to the current owner request and validates values", async function () {
    const {
      createAcpWorkspaceElicitationHandler,
      getAcpWorkspaceElicitation,
      resolveAcpWorkspaceElicitation,
    } = await import("../../src/modules/acp/acpWorkspaceElicitation");
    const { createCancellationController } =
      await import("../../src/utils/wait");
    const { projectAcpElicitationForm } =
      await import("../../src/modules/acp/transport/acpElicitation");
    const owner = {
      source: "acp-chat",
      ownerKey: "backend\nconversation",
    } as const;
    const signal = createCancellationController();
    let changes = 0;
    const handle = createAcpWorkspaceElicitationHandler(owner, () => changes++);
    const form = projectAcpElicitationForm(
      {
        mode: "form",
        sessionId: "session",
        message: "Choose a scope",
        requestedSchema: {
          type: "object",
          properties: {
            scope: {
              type: "string",
              oneOf: [{ const: "local", title: "Local only" }],
            },
            attempts: { type: "integer", minimum: 1, maximum: 4, default: 2 },
            details: { type: "boolean" },
            files: { type: "array", items: { enum: ["pdf", "note"] } },
          },
          required: ["scope", "attempts"],
        },
      },
      "form-id",
      "Test Agent",
      (id) => id === "session",
    );
    const pending = handle(form, signal.signal);
    try {
      assert.equal(getAcpWorkspaceElicitation(owner)?.id, form.id);
      assert.equal(
        form.fields.find((field) => field.id === "attempts")?.defaultValue,
        2,
      );
      const other = { ...owner, ownerKey: "backend\nother" };
      assert.isFalse(
        resolveAcpWorkspaceElicitation(other, form.id, "cancel", {}),
      );
      assert.throws(
        () =>
          resolveAcpWorkspaceElicitation(owner, form.id, "accept", {
            scope: "local",
            attempts: 0,
          }),
        RequestError,
      );
      const { handleAcpChatAction } =
        await import("../../src/modules/assistant/workspace/assistantWorkspaceActionRouter");
      const failure = await handleAcpChatAction(
        {
          owner: {
            ...owner,
            backendId: "backend",
            conversationId: "conversation",
          },
          source: owner.source,
          payload: {
            elicitationId: form.id,
            outcome: "accept",
            content: { scope: "local", attempts: 0 },
          },
        } as Parameters<typeof handleAcpChatAction>[0],
        "resolve-elicitation",
      ).then(
        () => undefined,
        (error: unknown) => error,
      );
      assert.instanceOf(failure, RequestError);
      assert.equal(getAcpWorkspaceElicitation(owner)?.id, form.id);
      const content = {
        scope: "local",
        attempts: 2,
        details: false,
        files: ["pdf"],
      };
      assert.isTrue(
        resolveAcpWorkspaceElicitation(owner, form.id, "accept", content),
      );
      assert.deepEqual(await pending, { action: "accept", content });
      assert.isFalse(
        resolveAcpWorkspaceElicitation(owner, form.id, "cancel", {}),
      );
      assert.equal(changes, 2);
      assert.isNull(getAcpWorkspaceElicitation(owner));
    } finally {
      signal.abort();
    }
  });

  it("negotiates form capability for an interactive adapter and returns the typed setup answer", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-form-"));
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      for (const interactive of [false, true]) {
        const adapter = await createAcpConnectionAdapter({
          backend: createClaudeBackend(scriptPath, { TEST_FORM: "1" }),
          agentWorkspaceDir: root,
          sessionCwd: root,
          workspaceDir: root,
          runtimeDir: root,
          onElicitation: interactive
            ? async (form) => {
                assert.equal(form.agent, "fake");
                assert.deepEqual(
                  form.fields.map(({ id, type }) => ({ id, type })),
                  [{ id: "count", type: "integer" }],
                );
                return { action: "accept", content: { count: 3 } };
              }
            : undefined,
        });
        try {
          const initialized = await adapter.initialize();
          assert.deepEqual(
            initialized.authMethods.map((entry) => entry.id),
            ["oauth", "work"],
          );
          assert.equal(
            (await adapter.newSession()).sessionId,
            interactive ? "form-accepted" : "form-unavailable",
          );
          assert.notInclude(
            adapter.getTransportSnapshot?.()?.stdoutText ?? "",
            "Private form marker",
          );
        } finally {
          await adapter.close();
        }
      }
    } finally {
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("attaches the task-scoped MCP descriptor on new, load and resume without a CLI", async function () {
    const { configureHostBridgeServerForTests, resetHostBridgeServerForTests } =
      await import("../../src/modules/hostBridge/server/hostBridgeServer");
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "acp-scoped-mcp-"));
    const endpoint = "http://127.0.0.1:26570/bridge/v2";
    configureHostBridgeServerForTests({ token: "primary-fixture", endpoint });
    try {
      const adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(
          await createFakeClaudeAcpServerScript(root),
          { CHECK_WORKFLOW_MCP: "http://127.0.0.1:26570/mcp" },
        ),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
        workflowMcpEnv: {
          ZOTERO_BRIDGE_ENDPOINT: endpoint,
          ZOTERO_BRIDGE_TOKEN: "scoped-fixture",
          ZOTERO_BRIDGE_SCOPE: JSON.stringify({
            kind: "acp-skill-run",
            requestId: "assigned",
          }),
        },
      });
      try {
        const { sessionId } = await adapter.newSession();
        assert.equal(sessionId, "assigned");
        assert.equal(
          (await adapter.loadSession!({ sessionId })).sessionTitle,
          "scoped",
        );
        assert.equal(
          (await adapter.resumeSession!({ sessionId })).sessionTitle,
          "scoped",
        );
      } finally {
        await adapter.close();
      }
    } finally {
      resetHostBridgeServerForTests();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("sends session/resume and session/load requests with cwd and MCP server params", async function () {
    const harness = createMessageHarness();
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
      }),
      harness.stream,
    );

    const resumePromise = connection.resumeSession({
      sessionId: "session-1",
      cwd: "D:\\ZoteroData",
      mcpServers: [],
    });
    const resumeOutbound = await harness.nextOutbound();
    assert.include(resumeOutbound, {
      jsonrpc: "2.0",
      method: "session/resume",
    });
    assert.deepEqual(resumeOutbound.params, {
      sessionId: "session-1",
      cwd: "D:\\ZoteroData",
      mcpServers: [],
    });
    harness.pushInbound({
      jsonrpc: "2.0",
      id: resumeOutbound.id,
      result: {
        title: "Resumed",
      },
    });
    assert.deepEqual(await resumePromise, {
      title: "Resumed",
    });

    const loadPromise = connection.loadSession({
      sessionId: "session-2",
      cwd: "D:\\ZoteroData",
      mcpServers: [],
    });
    const loadOutbound = await harness.nextOutbound();
    assert.include(loadOutbound, {
      jsonrpc: "2.0",
      method: "session/load",
    });
    assert.deepEqual(loadOutbound.params, {
      sessionId: "session-2",
      cwd: "D:\\ZoteroData",
      mcpServers: [],
    });
    harness.pushInbound({
      jsonrpc: "2.0",
      id: loadOutbound.id,
      result: null,
    });
    assert.isNull(await loadPromise);

    harness.closeInbound();
    await connection.closed;
  });

  it("does not depend on AbortController to receive session/update and close cleanly", async function () {
    const harness = createMessageHarness();
    const previousAbortController = redefineGlobalProperty(
      "AbortController",
      undefined,
    );
    const updates: SessionNotification[] = [];

    try {
      const connection = new AcpClientConnection(
        () => ({
          requestPermission: async () => ({ outcome: "cancelled" }),
          sessionUpdate: async (event) => {
            updates.push(event);
          },
        }),
        harness.stream,
      );

      harness.pushInbound({
        jsonrpc: "2.0",
        method: ACP_CLIENT_METHODS.session_update,
        params: {
          sessionId: "session-1",
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "Hello from agent",
            },
          },
        },
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.lengthOf(updates, 1);
      assert.deepEqual(updates[0], {
        sessionId: "session-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: "Hello from agent",
          },
        },
      });

      harness.closeInbound();
      await connection.closed;
    } finally {
      restoreGlobalProperty("AbortController", previousAbortController);
    }
  });

  it("routes provider extension notifications to the optional handler", async function () {
    const harness = createMessageHarness();
    const providerNotifications: JsonRpcMessage[] = [];
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async () => undefined,
        providerNotification: async (notification) => {
          providerNotifications.push(notification);
        },
      }),
      harness.stream,
    );

    harness.pushInbound({
      jsonrpc: "2.0",
      method: "_claude/sdkMessage",
      params: {
        sessionId: "session-1",
        message: {
          type: "assistant",
          message: {
            content: [{ type: "text", text: "fallback text" }],
          },
        },
      },
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.lengthOf(providerNotifications, 1);
    assert.equal(providerNotifications[0].method, "_claude/sdkMessage");

    harness.closeInbound();
    await connection.closed;
  });

  it("keeps receiving session updates when provider notifications are ignored or fail", async function () {
    const harness = createMessageHarness();
    const updates: SessionNotification[] = [];
    const previousConsoleError = console.error;
    const connection = new AcpClientConnection(
      () => ({
        requestPermission: async () => ({ outcome: "cancelled" }),
        sessionUpdate: async (event) => {
          updates.push(event);
        },
        providerNotification: async () => {
          throw new Error("extension handler failed");
        },
      }),
      harness.stream,
    );

    try {
      console.error = () => undefined;
      harness.pushInbound({
        jsonrpc: "2.0",
        method: "_claude/sdkMessage",
        params: {
          sessionId: "session-1",
        },
      });
      harness.pushInbound({
        jsonrpc: "2.0",
        method: ACP_CLIENT_METHODS.session_update,
        params: {
          sessionId: "session-1",
          update: {
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "standard text",
            },
          },
        },
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.lengthOf(updates, 1);
      assert.equal(
        (updates[0].update as { content?: { text?: string } }).content?.text,
        "standard text",
      );
    } finally {
      console.error = previousConsoleError;
    }

    harness.closeInbound();
    await connection.closed;
  });

  it("projects Claude raw SDK assistant text when the standard assistant stream is empty", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
    let adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>> | null =
      null;
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(scriptPath),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });
      const updates: AcpConnectionUpdate[] = [];
      adapter.onUpdate((event) => {
        updates.push(event);
      });

      await adapter.initialize();
      const session = await adapter.newSession();
      const response = await adapter.prompt({
        sessionId: session.sessionId,
        message: "return JSON",
      });

      assert.equal(response.stopReason, "end_turn");
      assert.deepEqual(
        updates.map(
          (event) =>
            (event.update as { content?: { text?: string } }).content?.text ||
            "",
        ),
        ["", '{"probe":"raw","ok":true}'],
      );
      const firstClose = adapter.close();
      const secondClose = adapter.close();
      assert.strictEqual(firstClose, secondClose);
      await firstClose;
    } finally {
      await adapter?.close().catch(() => undefined);
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("settles pending adapter permissions when the final listener leaves or the adapter closes", async function () {
    const adapter = await createAcpConnectionAdapter({
      backend: createClaudeBackend("/unused"),
      agentWorkspaceDir: "/tmp",
      sessionCwd: "/tmp",
      workspaceDir: "/tmp",
      runtimeDir: "/tmp",
    });
    const unsubscribe = adapter.onPermissionRequest(() => undefined);
    const embeddedPermission = (adapter as any).requestZoteroMcpToolPermission({
      toolName: "item.update_metadata",
      mutation: {},
      preview: {},
      summary: "Update metadata",
      requestedAt: new Date().toISOString(),
    });
    unsubscribe();
    assert.deepEqual(await embeddedPermission, {
      outcome: "denied",
      reason: "cancelled",
    });

    adapter.onPermissionRequest(() => undefined);
    const closingPermission = (adapter as any).requestZoteroMcpToolPermission({
      toolName: "item.update_metadata",
      mutation: {},
      preview: {},
      summary: "Update metadata",
      requestedAt: new Date().toISOString(),
    });
    await adapter.close();
    assert.deepEqual(await closingPermission, {
      outcome: "denied",
      reason: "cancelled",
    });
  });

  it("settles an ACP permission request when the final listener leaves", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
    let adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>> | null =
      null;
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(scriptPath, { REQUEST_PERMISSION: "1" }),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });
      await adapter.initialize();
      const session = await adapter.newSession();
      let received!: () => void;
      const requested = new Promise<void>((resolve) => {
        received = resolve;
      });
      const unsubscribe = adapter.onPermissionRequest(() => received());
      const prompt = adapter.prompt({
        sessionId: session.sessionId,
        message: "request permission",
      });
      await requested;
      unsubscribe();
      assert.equal((await prompt).stopReason, "end_turn");
    } finally {
      await adapter?.close().catch(() => undefined);
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  for (const scenario of ["pending", "buffered", "final-response"]) {
    const pendingPermission = scenario !== "final-response";
    it(
      scenario === "buffered"
        ? "settles a buffered permission delivered after peer exit"
        : pendingPermission
          ? "settles a pending permission prompt when the peer exits unexpectedly"
          : "delivers the final prompt response before publishing peer exit",
      async function () {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
        let adapter: Awaited<
          ReturnType<typeof createAcpConnectionAdapter>
        > | null = null;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let releaseUpdate!: () => void;
        const updateGate = new Promise<void>((resolve) => {
          releaseUpdate = resolve;
        });
        try {
          const scriptPath = await createFakeClaudeAcpServerScript(root);
          adapter = await createAcpConnectionAdapter({
            backend: createClaudeBackend(scriptPath, {
              REQUEST_PERMISSION: pendingPermission ? "1" : "0",
              EXIT_AFTER_PROMPT: "1",
              BUFFER_PERMISSION: scenario === "buffered" ? "1" : "0",
            }),
            agentWorkspaceDir: root,
            sessionCwd: root,
            workspaceDir: root,
            runtimeDir: root,
          });
          let permissionCount = 0;
          let closeCount = 0;
          let exitDiagnosticCount = 0;
          const updates: AcpConnectionUpdate[] = [];
          adapter.onUpdate(async (event) => {
            updates.push(event);
            if (scenario === "buffered") await updateGate;
          });
          adapter.onPermissionRequest(() => {
            permissionCount += 1;
          });
          adapter.onDiagnostics((entry) => {
            if (entry.kind === "exited") exitDiagnosticCount += 1;
          });
          const closed = new Promise<number | null | undefined>((resolve) => {
            adapter!.onClose((event) => {
              closeCount += 1;
              resolve(event?.exitCode);
            });
          });
          await adapter.initialize();
          const session = await adapter.newSession();
          const prompt = adapter
            .prompt({
              sessionId: session.sessionId,
              message: "exit after prompt",
            })
            .then(
              (result) => ({ result, error: undefined }),
              (error: unknown) => ({ result: undefined, error }),
            );
          assert.isTrue(await adapter.waitForTransportExit(5_000));
          if (scenario === "buffered") {
            assert.lengthOf(updates, 1);
            assert.equal(permissionCount, 0);
          }
          releaseUpdate();
          const [outcome, exitCode] = await Promise.race([
            Promise.all([prompt, closed]),
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () =>
                  reject(
                    new Error(
                      "Prompt and close did not settle after peer exit",
                    ),
                  ),
                1_000,
              );
            }),
          ]);
          assert.equal(permissionCount, scenario === "pending" ? 1 : 0);
          assert.equal(exitCode, pendingPermission ? 23 : 0);
          if (pendingPermission) {
            assert.instanceOf(outcome.error, Error);
          } else {
            assert.isUndefined(outcome.error);
            assert.equal(outcome.result?.stopReason, "end_turn");
            assert.include(
              updates.map(
                (event) =>
                  (event.update as { content?: { text?: string } }).content
                    ?.text,
              ),
              '{"probe":"raw","ok":true}',
            );
          }
          await adapter.close();
          assert.equal(closeCount, 1);
          assert.equal(exitDiagnosticCount, 1);
        } finally {
          releaseUpdate();
          clearTimeout(timer);
          await adapter?.close().catch(() => undefined);
          await fs.rm(root, { recursive: true, force: true });
        }
      },
    );
  }

  for (const mode of ["only", "mixed", "non-pi", "error"]) {
    it(`keeps ${mode} retry text visible while identifying Pi workflow progress`, async function () {
      const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
      const script = await createFakeClaudeAcpServerScript(root);
      const adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(script, {
          PI_PROGRESS: mode,
          ...(mode === "error" ? { ERROR_UPDATE: "1" } : {}),
        }),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });
      const updates: AcpConnectionUpdate[] = [];
      adapter.onUpdate((update) => {
        updates.push(update);
      });
      try {
        const session = await adapter.newSession();
        const response = await adapter.prompt({
          sessionId: session.sessionId,
          message: "run",
        });
        assert.equal(Boolean(response.piSession), mode !== "non-pi");
        assert.equal(
          response.standardAssistantTextSeen,
          mode === "mixed" || mode === "non-pi",
        );
        assert.equal(
          response.backendError?.code,
          mode === "error" ? "stream_error" : undefined,
        );
        assert.lengthOf(
          updates.filter((entry) => entry.piRetryProgress),
          mode === "non-pi" ? 0 : 2,
        );
        assert.lengthOf(
          updates.filter(
            (entry) => entry.update.sessionUpdate === "agent_message_chunk",
          ),
          mode === "mixed" ? 4 : 3,
        );
      } finally {
        await adapter.close().catch(() => undefined);
        await fs.rm(root, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 100,
        });
      }
    });
  }

  it("captures error-like session updates in prompt outcome diagnostics", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
    let adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>> | null =
      null;
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(scriptPath, { ERROR_UPDATE: "1" }),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });
      const diagnostics: Array<{ kind: string; message: string }> = [];
      adapter.onDiagnostics((entry) => {
        diagnostics.push({ kind: entry.kind, message: entry.message });
      });

      await adapter.initialize();
      const session = await adapter.newSession();
      const response = await adapter.prompt({
        sessionId: session.sessionId,
        message: "return JSON",
      });

      assert.equal(response.stopReason, "end_turn");
      assert.equal(response.backendError?.message, "backend stream failed");
      assert.equal(response.backendError?.name, "BackendStreamError");
      assert.equal(response.backendError?.code, "stream_error");
      assert.equal(response.backendError?.source, "session_update");
      assert.isTrue(
        diagnostics.some((entry) => entry.kind === "prompt_backend_error"),
      );
    } finally {
      await adapter?.close().catch(() => undefined);
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("does not classify failed tool updates as prompt backend errors", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
    let adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>> | null =
      null;
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(scriptPath, { TOOL_ERROR_UPDATE: "1" }),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });
      const diagnostics: Array<{ kind: string; message: string }> = [];
      adapter.onDiagnostics((entry) => {
        diagnostics.push({ kind: entry.kind, message: entry.message });
      });

      await adapter.initialize();
      const session = await adapter.newSession();
      const response = await adapter.prompt({
        sessionId: session.sessionId,
        message: "return JSON",
      });

      assert.equal(response.stopReason, "end_turn");
      assert.isUndefined(response.backendError);
      assert.isFalse(
        diagnostics.some((entry) => entry.kind === "prompt_backend_error"),
      );
    } finally {
      await adapter?.close().catch(() => undefined);
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("does not classify unknown failed session updates as prompt backend errors", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
    let adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>> | null =
      null;
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(scriptPath, {
          UNKNOWN_FAILED_UPDATE: "1",
        }),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });
      const diagnostics: Array<{ kind: string; message: string }> = [];
      adapter.onDiagnostics((entry) => {
        diagnostics.push({ kind: entry.kind, message: entry.message });
      });

      await adapter.initialize();
      const session = await adapter.newSession();
      const response = await adapter.prompt({
        sessionId: session.sessionId,
        message: "return JSON",
      });

      assert.equal(response.stopReason, "end_turn");
      assert.isUndefined(response.backendError);
      assert.isFalse(
        diagnostics.some((entry) => entry.kind === "prompt_backend_error"),
      );
    } finally {
      await adapter?.close().catch(() => undefined);
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("surfaces JSON-RPC prompt response errors as request errors", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
    let adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>> | null =
      null;
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(scriptPath, { PROMPT_REQUEST_ERROR: "1" }),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });

      await adapter.initialize();
      const session = await adapter.newSession();
      let caught: unknown;
      try {
        await adapter.prompt({
          sessionId: session.sessionId,
          message: "return JSON",
        });
      } catch (error) {
        caught = error;
      }

      assert.instanceOf(caught, RequestError);
      assert.equal((caught as RequestError).code, -32000);
    } finally {
      await adapter?.close().catch(() => undefined);
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("retries Claude session creation without raw SDK metadata when the backend rejects it", async function () {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
    let adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>> | null =
      null;
    try {
      const scriptPath = await createFakeClaudeAcpServerScript(root);
      adapter = await createAcpConnectionAdapter({
        backend: createClaudeBackend(scriptPath, { REJECT_META: "1" }),
        agentWorkspaceDir: root,
        sessionCwd: root,
        workspaceDir: root,
        runtimeDir: root,
      });
      const diagnostics: string[] = [];
      adapter.onDiagnostics((entry) => {
        diagnostics.push(entry.kind);
      });

      await adapter.initialize();
      const session = await adapter.newSession();

      assert.equal(session.sessionId, "session-1");
      assert.include(diagnostics, "claude_raw_sdk_extension_disabled");
    } finally {
      await adapter?.close().catch(() => undefined);
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  describe("advertised session config options", function () {
    async function readRecordedRequests(logPath: string) {
      const raw = await fs.readFile(logPath, "utf8").catch(() => "");
      return raw
        .split(/\r?\n/)
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line) as RecordedAcpRequest);
    }

    async function withConfigOptionAdapter(
      env: Record<string, string>,
      run: (context: {
        adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>>;
        sessionId: string;
        diagnostics: AcpDiagnosticsEntry[];
        updates: AcpConnectionUpdate[];
        recordedRequests: () => Promise<RecordedAcpRequest[]>;
      }) => Promise<void>,
    ) {
      const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-client-"));
      const logPath = path.join(root, "requests.log");
      let adapter: Awaited<
        ReturnType<typeof createAcpConnectionAdapter>
      > | null = null;
      try {
        const scriptPath = await createFakeConfigOptionAcpServerScript(root);
        adapter = await createAcpConnectionAdapter({
          backend: createClaudeBackend(scriptPath, {
            REQUEST_LOG: logPath,
            ...env,
          }),
          agentWorkspaceDir: root,
          sessionCwd: root,
          workspaceDir: root,
          runtimeDir: root,
        });
        const diagnostics: AcpDiagnosticsEntry[] = [];
        adapter.onDiagnostics((entry) => {
          diagnostics.push(entry);
        });
        const updates: AcpConnectionUpdate[] = [];
        adapter.onUpdate((update) => {
          updates.push(update);
        });
        await adapter.initialize();
        const session = await adapter.newSession();
        await run({
          adapter,
          sessionId: session.sessionId,
          diagnostics,
          updates,
          recordedRequests: () => readRecordedRequests(logPath),
        });
      } finally {
        await adapter?.close().catch(() => undefined);
        await fs.rm(root, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 100,
        });
      }
    }

    [-32601, -32602, -32603].forEach((code) => {
      it(`propagates session/set_config_option ${code} with native context instead of a native model RPC`, async function () {
        const details = `backend rejected model gpt-5@high (code ${code})`;
        await withConfigOptionAdapter(
          {
            REJECT_CONFIG_OPTION_CODE: String(code),
            REJECT_CONFIG_OPTION_DETAILS: details,
          },
          async ({ adapter, sessionId, diagnostics, recordedRequests }) => {
            const failure = await adapter
              .setModel({ sessionId, modelId: "gpt-5@high" })
              .then(
                () => null,
                (error: unknown) => error,
              );

            assert.instanceOf(failure, RequestError);
            assert.equal((failure as RequestError).code, code);
            assert.equal(failure?.message, "Invalid params");
            assert.deepEqual((failure as RequestError).data, { details });
            assert.deepEqual(
              (failure as AcpConnectionError).configurationRequest,
              {
                method: "session/set_config_option",
                configId: "model",
                value: "gpt-5@high",
              },
            );
            assert.deepEqual(serializeAcpError(failure).configurationRequest, {
              method: "session/set_config_option",
              configId: "model",
              value: "gpt-5@high",
            });

            const requests = await recordedRequests();
            assert.isTrue(
              requests.some(
                (entry) => entry.method === "session/set_config_option",
              ),
            );
            assert.isFalse(
              requests.some((entry) => entry.method === "session/set_model"),
            );

            const diagnostic = diagnostics.find(
              (entry) => entry.level === "error",
            );
            assert.equal(diagnostic?.code, code);
            assert.deepEqual(diagnostic?.data, { details });
            assert.include(String(diagnostic?.detail || ""), details);
            assert.include(
              JSON.stringify(diagnostic?.raw ?? null),
              "session/set_config_option",
            );
          },
        );
      });
    });

    it("uses the native model RPC with the same raw id when no model config option is advertised", async function () {
      await withConfigOptionAdapter(
        { ADVERTISE_MODEL_OPTION: "0" },
        async ({ adapter, sessionId, recordedRequests }) => {
          await adapter.setModel({ sessionId, modelId: "gpt-5@high" });

          const requests = await recordedRequests();
          assert.isFalse(
            requests.some(
              (entry) => entry.method === "session/set_config_option",
            ),
          );
          assert.deepEqual(
            requests
              .filter((entry) => entry.method === "session/set_model")
              .map((entry) => entry.params),
            [{ sessionId: "session-config", modelId: "gpt-5@high" }],
          );
        },
      );
    });

    it("keeps a rejected raw model variant rejected instead of substituting a thinking value", async function () {
      await withConfigOptionAdapter(
        {
          REJECT_CONFIG_OPTION_CODE: "-32602",
          REJECT_CONFIG_OPTION_DETAILS:
            "Invalid model reasoning: gpt-5@high declares no explicit thought_level",
        },
        async ({ adapter, sessionId, recordedRequests }) => {
          const failure = await adapter
            .setConfigOption?.({
              sessionId,
              category: "model",
              value: "gpt-5@high",
            })
            .then(
              () => null,
              (error: unknown) => error,
            );

          assert.instanceOf(failure, RequestError);
          assert.include(describeAcpError(failure), "Invalid model reasoning");

          const requests = await recordedRequests();
          assert.isFalse(
            requests.some((entry) => entry.method === "session/set_model"),
          );
          assert.isFalse(
            requests.some(
              (entry) =>
                entry.method === "session/set_config_option" &&
                entry.params.configId !== "model",
            ),
          );
        },
      );
    });

    it("publishes the config options returned by a local set to live catalog listeners", async function () {
      await withConfigOptionAdapter(
        {},
        async ({ adapter, sessionId, updates }) => {
          const applied = await adapter.setConfigOption?.({
            sessionId,
            category: "model",
            value: "gpt-5@high",
          });

          assert.isTrue(applied);
          const update = updates.find(
            (entry) => entry.update?.sessionUpdate === "config_option_update",
          );
          const configOptions = (
            update?.update as
              | { configOptions?: AcpSessionConfigOption[] }
              | undefined
          )?.configOptions;
          assert.equal(
            configOptions?.find((option) => option.id === "model")
              ?.currentValue,
            "gpt-5@high",
          );
        },
      );
    });

    [
      {
        title: "native model RPC",
        env: { ADVERTISE_MODEL_OPTION: "0" },
        method: "session/set_model",
        value: "gpt-5@high",
        apply: (
          adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>>,
          sessionId: string,
        ) => adapter.setModel({ sessionId, modelId: "gpt-5@high" }),
      },
      {
        title: "native mode RPC",
        env: {},
        method: "session/set_mode",
        value: "build",
        apply: (
          adapter: Awaited<ReturnType<typeof createAcpConnectionAdapter>>,
          sessionId: string,
        ) => adapter.setMode({ sessionId, modeId: "build" }),
      },
    ].forEach((testCase) => {
      it(`records configuration context when the ${testCase.title} fails`, async function () {
        await withConfigOptionAdapter(
          { REJECT_NATIVE_CODE: "-32000", ...testCase.env },
          async ({ adapter, sessionId, diagnostics }) => {
            const failure = await testCase.apply(adapter, sessionId).then(
              () => null,
              (error: unknown) => error,
            );

            assert.instanceOf(failure, RequestError);
            assert.equal((failure as RequestError).code, -32000);
            assert.deepEqual(
              (failure as AcpConnectionError).configurationRequest,
              { method: testCase.method, configId: "", value: testCase.value },
            );
            assert.deepEqual(serializeAcpError(failure).configurationRequest, {
              method: testCase.method,
              configId: "",
              value: testCase.value,
            });
            const diagnostic = diagnostics.find(
              (entry) => entry.level === "error",
            );
            assert.equal(diagnostic?.stage, testCase.method);
            assert.equal(diagnostic?.code, -32000);
            assert.deepEqual(diagnostic?.data, {
              details: "native control failed token=native-secret",
            });
            assert.include(
              String(diagnostic?.detail || ""),
              "native control failed",
            );
            const evidence = projectAcpDiagnosticEvidence(
              diagnostic as AcpDiagnosticsEntry,
            );
            assert.include(String(evidence.detail || ""), "<redacted>");
            assert.notInclude(String(evidence.detail || ""), "native-secret");
          },
        );
      });
    });

    it("rejects an ambiguous category instead of setting the first advertised select option", async function () {
      await withConfigOptionAdapter(
        { AMBIGUOUS_MODEL_OPTION: "1" },
        async ({ adapter, sessionId, diagnostics, recordedRequests }) => {
          const failure = await adapter
            .setConfigOption?.({
              sessionId,
              category: "model",
              value: "gpt-5@high",
            })
            .then(
              () => null,
              (error: unknown) => error,
            );

          assert.instanceOf(failure, RequestError);
          assert.equal((failure as RequestError).code, -32602);
          assert.include(describeAcpError(failure), "model-a");
          assert.include(describeAcpError(failure), "model-b");

          const requests = await recordedRequests();
          assert.isFalse(
            requests.some(
              (entry) => entry.method === "session/set_config_option",
            ),
          );
          assert.isFalse(
            requests.some((entry) => entry.method === "session/set_model"),
          );
          assert.isTrue(diagnostics.some((entry) => entry.level === "error"));
        },
      );
    });
  });
});

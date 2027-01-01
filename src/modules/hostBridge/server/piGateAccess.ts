import {
  generateHostBridgeToken,
  readHostBridgeBearer,
} from "./hostBridgeAuth";
import { parseHostHttpJsonBody } from "./hostHttpRequestReader";

const exportPapers = "paper_artifacts.export_filtered";
const readingShared = [
  "reference_index.get",
  "paper_artifacts.get_manifest",
  exportPapers,
];
const readingActions = new Map([
  [
    "host-gate bootstrap",
    {
      action: "bootstrap",
      flag: "--input",
      file: "runtime/input.json",
      calls: [...readingShared, "topics.find_by_paper_ref"],
    },
  ],
  [
    "host-gate submit-context-request",
    {
      action: "submit-context-request",
      flag: "--payload",
      file: "runtime/payloads/context-request.json",
      calls: [
        ...readingShared,
        "paper_artifacts.resolve_topic_digest",
        "topics.get_context",
        "concepts.query",
        "citation_graph.get_slice",
        "citation_graph.get_layout",
      ],
    },
  ],
]);

export function piReadingAction(command: string) {
  return readingActions.get(command);
}
const topics = [
  "topics.get_context",
  "resolvers.resolve",
  "citation_graph.get_metrics",
  exportPapers,
];
const inventory = [
  "topics.list",
  "topics.get_context",
  "library.list_items",
  "library.get_item_detail",
];
const gates = new Map([
  ["literature-deep-reading", { script: "deep_reading_runtime.py", calls: [] }],
  [
    "collection-collector",
    {
      script: "gate_runtime.py",
      calls: [...inventory, "library.sync_snapshot"],
    },
  ],
  ["create-topic-synthesis-prepare", { script: "gate.py", calls: topics }],
  ["update-topic-synthesis-prepare", { script: "gate.py", calls: topics }],
  [
    "export-research-bundle",
    {
      script: "gate_runtime.py",
      calls: [
        ...inventory,
        "reference_index.get",
        "paper_artifacts.get_manifest",
        "citation_graph.get_metrics",
        exportPapers,
        "library.readiness_audit",
      ],
    },
  ],
]);

export function piGateScript(skillId: string) {
  return gates.get(skillId)?.script;
}

// Process-local only. Never persist a gate credential or accept it for MCP.
const active = new Map<
  string,
  { requestId: string; scope: string; calls: string[]; expires: number }
>();

export async function issuePiGateAccess(
  skillId: string,
  requestId: string,
  command = "",
) {
  const gate = gates.get(skillId);
  const calls =
    skillId === "literature-deep-reading"
      ? piReadingAction(command)?.calls
      : gate?.calls;
  if (!calls?.length || !requestId.trim())
    throw new Error("pi_gate_unavailable");
  const { ensureHostBridgeServer } = await import("./hostBridgeServer");
  const { endpoint, status } = await ensureHostBridgeServer();
  if (
    status !== "running" ||
    !/^http:\/\/127\.0\.0\.1:\d+\/bridge\/v2$/.test(endpoint)
  )
    throw new Error("pi_gate_unavailable");
  const token = "zbrt1." + generateHostBridgeToken();
  const scope = JSON.stringify({ kind: "builtin-pi", requestId, skillId });
  active.set(token, {
    requestId,
    scope,
    calls,
    expires: Date.now() + 900_000,
  });
  return {
    environment: {
      ZOTERO_BRIDGE_ENDPOINT: endpoint,
      ZOTERO_BRIDGE_TOKEN: token,
      ZOTERO_BRIDGE_SCOPE: scope,
    },
    revoke: () => active.delete(token),
  };
}

export function piGateAccess(headers: Record<string, string>) {
  const gate = active.get(readHostBridgeBearer(headers));
  return gate &&
    Date.now() < gate.expires &&
    headers["x-zotero-bridge-scope"] === gate.scope
    ? gate
    : undefined;
}

export function allowsPiGateRequest(
  calls: readonly string[],
  request: {
    method: string;
    path: string;
    body: string;
    headers: Record<string, string>;
  },
) {
  if (request.method === "GET")
    return (
      calls.includes(exportPapers) &&
      /^\/bridge\/v2\/(files|operations)\/[^/]+$/.test(request.path)
    );
  if (request.method !== "POST" || request.path !== "/bridge/v2/call")
    return false;
  try {
    const payload = parseHostHttpJsonBody(request.body) as {
      capability?: unknown;
    };
    return (
      typeof payload.capability === "string" &&
      calls.includes(payload.capability) &&
      (payload.capability !== exportPapers ||
        (request.headers["x-zotero-bridge-connection-mode"] === "remote" &&
          !!request.headers["x-zotero-bridge-operation-id"]?.trim()))
    );
  } catch {
    return false;
  }
}

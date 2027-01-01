import { builtinPiBackendInstance } from "../../src/backends/registry";
import { inspectPiOwner } from "../../src/modules/piOwnerPersistence";
import type { PiGatewayAttemptReceipt } from "../../src/modules/piToolGateway";
import { assert } from "chai";
import { loadPiSelectionCatalog } from "../../src/modules/piModelCatalog";
import {
  listPiCredentials,
  deletePiCredential,
  putPiCredential,
} from "../../src/modules/piCredentialStore";
import {
  upsertPiProviderConnection,
  upsertPiModelConfiguration,
  resolvePiModelSelection,
} from "../../src/modules/piProviderConfiguration";
import { getPref, setPref } from "../../src/utils/prefs";
import { readDiagnosticsEnv } from "../zotero/testDiagnosticsOutput";

const MINIMAX_CN_PROVIDER = "minimax-cn";
const MINIMAX_CN_BASE_URL = "https://api.minimax.cn/v1";

// Compare the single approved paper with Host facts outside the writable workspace.
export async function verifyPiIngest(requestId: string) {
  const { entries } = await inspectPiOwner({
    kind: "skill_run",
    ownerId: requestId,
  });
  const workspace = entries.find(
    (entry) => entry.kind === "skill_run_workspace",
  )?.payload as { workspaceDir: string };
  const ledger = JSON.parse(
    await IOUtils.readUTF8(
      PathUtils.join(workspace.workspaceDir, "result", "search-ledger.json"),
    ),
  );
  assert.equal(ledger.status, "completed");
  assert.lengthOf(ledger.candidateResults, 1);
  const [candidate] = ledger.candidateResults;
  assert.equal(candidate.core.status, "created");
  assert.equal(candidate.finalPdfStatus, "attached");
  const writes = entries
    .filter((entry) => entry.kind === "tool_call_receipt")
    .map((entry) => entry.payload as unknown as PiGatewayAttemptReceipt)
    .filter(
      (call) =>
        call.outcome === "completed" &&
        ["literature.ingest", "attachment.import"].includes(call.capabilityId),
    );
  assert.lengthOf(writes, candidate.attachment?.status === "attached" ? 2 : 1);
  for (const call of writes) {
    const kind =
      call.capabilityId === "literature.ingest" ? "core" : "attachment";
    const prepared = candidate.prepared[kind];
    const fact = candidate[kind];
    assert.equal(prepared.identitySource, "pi");
    assert.equal(prepared.payloadHash, call.argumentDigest);
    assert.equal(call.effectCertainty, "confirmed_complete");
    assert.equal(call.domainOperation?.operationId, fact.operationId);
    const domain = entries.find(
      (entry) =>
        entry.entryId === call.domainReceiptRef &&
        entry.kind === "zotero_mutation_receipt",
    )?.payload as { receipt: { operationId: string; receiptId: string } };
    assert.equal(domain.receipt.operationId, fact.operationId);
    const result = entries.find(
      (entry) =>
        entry.kind === "tool_result" &&
        (entry.payload as { callId: string }).callId === call.callId,
    )?.payload as { text: string };
    const value = JSON.parse(result.text).value;
    assert.equal(value.receiptId, domain.receipt.receiptId);
    assert.equal(value.receipt.argumentDigest, call.argumentDigest);
    assert.deepEqual(
      value.result[kind === "core" ? "item" : "attachment"].ref,
      kind === "core" ? fact.itemRef : fact.attachmentRef,
    );
  }
}

export async function prepareWorkflowPiProvider() {
  const secret = readDiagnosticsEnv("MINIMAX_CN_API_KEY");
  if (!secret) throw new Error("workflow_pi_key_missing");
  const modelId = "DeepSeek-Flash";
  const id = `wf-pi-${Zotero.Utilities.randomString(12)}`;
  const previous = getPref("piProviderConfigurationJson");
  const fakeIp =
    readDiagnosticsEnv("ZOTERO_WORKFLOW_E2E_TRUST_FAKE_IP") === "1";
  const previousFakeIp = getPref("piFakeIpCompatibility");
  const close = async () => {
    try {
      if (fakeIp) setPref("piFakeIpCompatibility", previousFakeIp);
      setPref("piProviderConfigurationJson", previous);
    } finally {
      await deletePiCredential(id);
    }
  };
  await putPiCredential({
    id,
    label: "WF-01",
    material: { kind: "api-key", secret },
  });
  try {
    if (fakeIp) setPref("piFakeIpCompatibility", true);
    upsertPiProviderConnection({
      id,
      label: "WF-01",
      provider: MINIMAX_CN_PROVIDER,
      authVariant: "api-key",
      credentialRef: id,
      enabled: true,
      api: "openai-completions",
      baseUrl: MINIMAX_CN_BASE_URL,
    });
    upsertPiModelConfiguration({
      id,
      connectionId: id,
      modelId,
      enabled: true,
      reasoning: "low",
      customModel: {
        name: modelId,
        contextWindow: 1_000_000,
        maxTokens: 128_000,
        input: ["text"],
        supportsTools: true,
        reasoning: ["low"],
      },
    });
    resolvePiModelSelection({
      kind: "skillRun",
      credentials: listPiCredentials(),
      catalog: await loadPiSelectionCatalog(),
      explicit: { configurationId: id },
    });
    return {
      backend: builtinPiBackendInstance(),
      providerOptions: { piConfigurationId: id },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

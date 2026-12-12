import { assert } from "chai";
import { build } from "esbuild";
import { promises as fs } from "node:fs";
import { runInNewContext } from "node:vm";
import { checkRuntimeDiagnosticsReleaseElision } from "../../scripts/check-runtime-diagnostics-release-elision";
import { runtimeDiagnosticsSideEffectsPlugin } from "../../scripts/runtime-diagnostics-esbuild";

describe("runtime diagnostics release elision", function () {
  this.timeout(30_000);

  it("removes every diagnostic group from disabled bundles", async function () {
    const result = await checkRuntimeDiagnosticsReleaseElision();
    for (const name of [
      "profiler",
      "recorder",
      "replay",
      "skillRunnerAudit",
      "citationGraphCrashJournal",
    ] as const) {
      assert.equal(result.releaseBytes[name], 0);
      assert.equal(result.sourceDisabledBytes[name], 0);
      assert.isAbove(result.debugBytes[name], 0);
    }
    assert.equal(result.releaseExclusiveBytes, 0);
    assert.deepEqual(result.retainedProductionContractMarkers, [
      "synthesis-sidecar-observation.v2",
    ]);
    assert.include(result.retainedStaticMarkers, "acp-trace-replay");
    assert.isTrue(result.releaseReplayOutputEqual);
  });

  it("preserves safe runtime error reasons when sidecar traces are elided", async function () {
    const { outputFiles } = await build({
      stdin: {
        contents: `
          import { normalizeSynthesisSidecarRpcError, SynthesisSidecarRpcError }
            from "./src/modules/synthesis/sidecar/synthesisSidecarRpcClient";
          export function reason(reason) {
            return normalizeSynthesisSidecarRpcError(
              new SynthesisSidecarRpcError("service_unavailable", { reason })
            ).details.sidecarReason;
          }
        `,
        resolveDir: process.cwd(),
      },
      bundle: true,
      define: { __debug_mode__: "false" },
      format: "iife",
      globalName: "rpc",
      plugins: [runtimeDiagnosticsSideEffectsPlugin],
      write: false,
    });
    const rpc = runInNewContext(`${outputFiles[0].text}\nrpc`, {
      TextDecoder,
      TextEncoder,
    }) as { reason(value: unknown): string };
    assert.equal(rpc.reason("embedding_http_401"), "embedding_http_401");
    assert.equal(rpc.reason("private/path"), "service_unavailable");
  });

  it("uses one manifest for build classification and real-entry marker checks", async function () {
    const [esbuildSource, checkerSource, dashboardSource] = await Promise.all([
      fs.readFile("scripts/runtime-diagnostics-esbuild.ts", "utf8"),
      fs.readFile(
        "scripts/check-runtime-diagnostics-release-elision.ts",
        "utf8",
      ),
      fs.readFile("src/dashboard/dashboardPanelModel.ts", "utf8"),
    ]);
    assert.include(esbuildSource, "runtime-diagnostics-production-manifest");
    assert.include(checkerSource, "runtime-diagnostics-production-manifest");
    assert.notInclude(checkerSource, "const GROUPS =");
    assert.include(checkerSource, "forbiddenRuntimeMarkers");
    assert.include(dashboardSource, "acp-trace-replay");
  });

  it("keeps production timer scheduling independent from replay context", async function () {
    const sources = await Promise.all(
      [
        "src/modules/acp/skillRun/acpSkillRunPersistence.ts",
        "src/modules/acp/skillRun/acpSkillRunWorkspaceDataPlane.ts",
        "src/modules/acp/skillRun/acpSkillRunStore.ts",
        "src/modules/acp/chat/acpSessionManager.ts",
        "src/modules/assistant/publication/assistantWorkspacePublicationRuntime.ts",
      ].map((path) => fs.readFile(path, "utf8")),
    );
    const scheduleBodies = [
      /function scheduleSoftRunPersist[\s\S]*?function flushSoftRunPersists/.exec(
        sources[0],
      )?.[0],
      /function scheduleWorkspaceChangedEmit[\s\S]*?export function inspectAcpSkillRunTimers/.exec(
        sources[1],
      )?.[0],
      /function schedulePersistenceFlush[\s\S]*?function scheduleWorkspaceChange/.exec(
        sources[3],
      )?.[0],
      /function scheduleWorkspaceChange[\s\S]*?export function inspectAcpChatSessionTimers/.exec(
        sources[3],
      )?.[0],
      /private queue[\s\S]*?private async flushPending/.exec(sources[4])?.[0],
    ];
    for (const body of scheduleBodies) {
      assert.isString(body);
      assert.include(body || "", "setTimeout(");
      assert.notInclude(body || "", "getAcpRuntimeReplayProfileContext");
      assert.notInclude(body || "", "logicalTime");
    }
    for (const source of sources) {
      assert.notMatch(
        source,
        /import\s+\{[^}]*\}\s+from\s+["']\.\/acpRuntimeReplayLogicalTime["']/,
      );
    }
  });
});

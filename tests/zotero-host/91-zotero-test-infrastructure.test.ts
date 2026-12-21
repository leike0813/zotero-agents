import { assert } from "chai";
import { execFileSync, spawn } from "node:child_process";
import Mocha from "mocha";
import vm from "node:vm";
import { prepareSystemE2ECases } from "../zotero/systemE2ECases";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "fs/promises";
import os from "os";
import path from "path";
import {
  buildMockSkillRunnerEndpointEnvironment,
  buildForwardedTestArgs,
  buildTestEnvironment,
  parseSystemE2ERestartRequest,
  parseSystemE2EPeerRestartRequest,
  buildSystemE2EResumeEnvironment,
  resolveSystemE2EExitCode,
  terminateExactProcess,
  snapshotSystemE2EScaffold,
  parseWrappedTestInvocation,
  normalizeTestDomain,
  resolveMockSkillRunnerPort,
  resolveSystemE2EScaffoldRoot,
  selectWindowsRestartStdioBridges,
  waitForSystemE2EAdmissionCheckpoint,
} from "../../scripts/run-zotero-test-with-mock";
import { buildSynthesisCloseTestEnvironment } from "../../scripts/run-zotero-e2e-stress";
import {
  buildShardEnv,
  extractMochaFailureOutput,
} from "../../scripts/run-node-test-shards";
import { setDiagnosticVerboseOverrideForTests } from "../../src/modules/diagnosticVerbosity";
import { createZToolkit } from "../../src/utils/ztoolkit";
import {
  patchGeneratedZoteroTestRunner,
  patchZoteroTestRunnerHtml,
} from "../../scripts/patch-zotero-test-runner";
import scaffoldConfig, {
  applyZoteroTestHeadlessEnvironment,
  resolveSystemE2ETestPrefs,
  resolveTestEntries,
  resolveZoteroTestDisplayMode,
  resolveZoteroStderrDrainLauncher,
  SYSTEM_E2E_EVENT_URL_ENV,
  SYSTEM_E2E_EVENT_URL_PREF,
  SYSTEM_E2E_LITERATURE_MIGRATION_MARKER_PREF,
  ZOTERO_TEST_FIRST_RUN_PREFS,
  ZOTERO_TEST_HEADLESS_ENV,
  stageZoteroE2EFixture,
} from "../../zotero-plugin.config";
import pkg from "../../package.json";
import { LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION } from "../../src/modules/literatureArtifactMigration/definition";
import {
  canRetireFixtureRevision,
  materializeCommittedSeed,
  validateCommittedSeed,
  validateFixturePrivacy,
  validateFixtureRegistry,
} from "../../scripts/system-e2e/fixture";
import {
  classifyArtifactReference,
  createRunManifestEventCollector,
  createRunManifest,
  persistRunManifest,
  startSystemE2EEventSink,
} from "../../scripts/system-e2e/manifest";
import {
  PHASE1_FAMILY_DECLARATIONS,
  resolvePhase1FamilySelection,
  resolveSystemE2EFamilySelection,
  runFamilyLifecycle,
  SYSTEM_E2E_FAMILY_DECLARATIONS,
  validateFamilyDeclarations,
} from "../../scripts/system-e2e/familyLifecycle";
import { shouldRunPerTestSharedTeardown } from "../zotero/diagnosticBridge";
import { observeSystemE2EHealth } from "../../scripts/system-e2e/healthGate";
import {
  getRuntimePersistencePaths,
  getSynthesisSidecarRuntimePaths,
} from "../../src/modules/runtimePersistence";
import {
  buildZoteroNativeCrashEnvironment,
  parseCdbCrashEvidence,
  selectNewCrashArtifactNames,
  startZoteroNativeCrashCapture,
} from "../../scripts/zotero-native-crash-capture";

const SAMPLE_HTML = `<!DOCTYPE html>
<html>
<body>
<div id="mocha"></div>
<script>
async function send(data) {
  const req = await Zotero.HTTP.request(
    "POST",
    "http://localhost:4967/update",
    {
      body: JSON.stringify(data),
    }
  );

  if (req.status !== 200) {
    dump("Error sending data to server" + req.responseText);
    return null;
  } else {
    const result = JSON.parse(req.responseText);
    return result;
  }
}

window.debug = function (data) {
  send({ type: "debug", data });
};

function Reporter(runner) {
  function dump(str) {
    document.querySelector("#mocha").innerText += str;
  }

  runner.on("start", async function () {
    console.log("start")
    await send({ type: "start", data: { indents } });
  });

  runner.on("suite", async function (suite) {
    console.log("suite", suite)
    await send({ type: "suite", data: { title: suite.title, root: suite.root, indents } });
  });

  runner.on("suite end", async function (suite) {
    console.log("suite end", suite)
    await send({ type: "suite end", data: { title: suite.title, root: suite.root, indents } });
  });

  runner.on("pending", async function (test) {
    console.log("pending", test)
    await send({ type: "pending", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, indents: indents + 1 } });
  });

  runner.on("pass", async function (test) {
    console.log("pass", test)
    await send({ type: "pass", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, indents: indents + 1 } });
  });

  runner.on("fail", async function (test, error) {
    console.log("fail", test, error)
    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: { message: String(error?.message ?? error), stack: error?.stack, actual: error?.actual, expected: error?.expected, showDiff: error?.showDiff, operator: error?.operator }, indents: indents + 1 } });
  });

  runner.on("end", async function () {
    console.log("end")
    await send({
      type: "end",
      data: { passed: passed, failed: failed, aborted: aborted, str, indents },
    });
  });
}
</script>
</body>
</html>`;

describe("zotero test infrastructure helpers", function () {
  it("waits for a late sidecar manifest within the shared readiness budget", async function () {
    const runtime = getSynthesisSidecarRuntimePaths(
      getRuntimePersistencePaths().runtimeRoot,
    );
    const manifest = PathUtils.join(runtime.currentDir, "manifest.json");
    const previousIO = (globalThis as any).IOUtils;
    const previousNow = Date.now;
    const previousDelay = Zotero.Promise.delay;
    const started = previousNow();
    let elapsed = 0;
    Date.now = () => started + elapsed;
    Zotero.Promise.delay = async (ms: number) => {
      elapsed += ms;
    };
    (globalThis as any).IOUtils = {
      ...previousIO,
      exists: async (file: string) =>
        file === manifest ? elapsed >= 100 : previousIO.exists(file),
      readUTF8: async (file: string) => {
        if (file !== manifest) return previousIO.readUTF8(file);
        if (elapsed < 100) throw new Error("manifest not yet installed");
        return JSON.stringify({ bundleId: "synthetic-startup-bundle" });
      },
      getChildren: async (file: string) =>
        file === runtime.profilesDir ? [] : previousIO.getChildren(file),
    };
    try {
      const result = await observeSystemE2EHealth();
      assert.equal(result.status, "indeterminate");
      assert.isFalse(result.sidecarReady);
      assert.isAtLeast(elapsed, 60_000);
      assert.isAtMost(elapsed, 60_050);
    } finally {
      (globalThis as any).IOUtils = previousIO;
      Date.now = previousNow;
      Zotero.Promise.delay = previousDelay;
    }
  });
  describe("System E2E committed seed", function () {
    const registry = {
      schemaVersion: "system-e2e-fixture-registry.v1",
      fixtures: [
        {
          fixtureId: "foundation-v1",
          schemaVersion: "system-e2e-seed.v2",
          fixtureRevision: 2,
          references: ["local-e2e"],
        },
      ],
    };
    const seed = {
      schemaVersion: "system-e2e-seed.v2",
      fixtureId: "foundation-v1",
      fixtureRevision: 2,
      facts: { items: 1, attachments: 1 },
      structuralFacts: {
        referencePages: {
          itemCount: 101,
          pageSize: 100,
          titlePrefix: "Synthetic E2E Reference",
          year: "2026",
        },
        historicalTopic: {
          topicId: "synthetic-history",
          pathId: "topics/synthetic-history/current",
          provenance: "historical",
          readOnly: true,
        },
        artifactNeighbors: {
          valid: ["synthetic-topic-report", "synthetic-reference-index"],
          malformed: ["synthetic-malformed-neighbor"],
        },
        citationGraph: {
          nodes: ["synthetic-reference-a", "synthetic-reference-b"],
          edges: [["synthetic-reference-a", "synthetic-reference-b"]],
        },
        unicodeNote: {
          html: "<p>合成系统端到端注释 · Ω</p>",
        },
      },
      items: [
        {
          key: "SEED0001",
          itemType: "book",
          title: "Synthetic E2E Foundation Item",
          attachments: [
            {
              key: "SEEDATT1",
              path: "attachments/foundation.txt",
              contentType: "text/plain",
            },
          ],
        },
      ],
    };

    it("keeps fixture shape, lineage, and observable revision independent", function () {
      assert.deepEqual(validateFixtureRegistry(registry), registry);
      assert.deepEqual(validateCommittedSeed(seed, registry).identity, {
        schemaVersion: "system-e2e-seed.v2",
        fixtureId: "foundation-v1",
        fixtureRevision: 2,
      });
      assert.throws(
        () =>
          validateCommittedSeed(
            { ...seed, schemaVersion: "system-e2e-seed.v3" },
            registry,
          ),
        /fixture_registry_mismatch/,
      );
      assert.throws(
        () => validateCommittedSeed({ ...seed, fixtureRevision: 3 }, registry),
        /fixture_registry_mismatch/,
      );
    });

    it("does not retire a fixture revision while an active lane references it", function () {
      assert.isFalse(canRetireFixtureRevision(registry, "foundation-v1", 2));
      assert.isTrue(
        canRetireFixtureRevision(
          {
            ...registry,
            fixtures: [{ ...registry.fixtures[0], references: [] }],
          },
          "foundation-v1",
          2,
        ),
      );
    });

    it("requires every Phase 1 structural fact", function () {
      assert.deepEqual(validateCommittedSeed(seed, registry), {
        identity: {
          schemaVersion: "system-e2e-seed.v2",
          fixtureId: "foundation-v1",
          fixtureRevision: 2,
        },
        facts: seed.facts,
        structuralFacts: seed.structuralFacts,
      });

      for (const name of Object.keys(seed.structuralFacts)) {
        const structuralFacts = { ...seed.structuralFacts };
        delete structuralFacts[name as keyof typeof structuralFacts];
        assert.throws(
          () => validateCommittedSeed({ ...seed, structuralFacts }, registry),
          new RegExp(`fixture_structural_fact_invalid:${name}`),
        );
      }
    });

    it("materializes the same declared facts on repeated runs", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "system-e2e-seed-"));
      const source = path.join(root, "source");
      const targetA = path.join(root, "a");
      const targetB = path.join(root, "b");
      await mkdir(path.join(source, "attachments"), { recursive: true });
      await writeFile(
        path.join(source, "seed.json"),
        JSON.stringify(seed),
        "utf8",
      );
      await writeFile(
        path.join(source, "attachments", "foundation.txt"),
        "Synthetic attachment for System E2E.\n",
        "utf8",
      );

      const first = await materializeCommittedSeed({
        sourceDir: source,
        targetDir: targetA,
        registry,
      });
      const second = await materializeCommittedSeed({
        sourceDir: source,
        targetDir: targetB,
        registry,
      });

      assert.deepEqual(first.facts, { items: 1, attachments: 1 });
      assert.deepEqual(second, first);
      assert.equal(
        await readFile(path.join(targetA, "seed.json"), "utf8"),
        await readFile(path.join(targetB, "seed.json"), "utf8"),
      );

      await writeFile(path.join(targetA, "stale-runtime-state"), "stale");
      await materializeCommittedSeed({
        sourceDir: source,
        targetDir: targetA,
        registry,
      });
      let staleStateExists = true;
      try {
        await readFile(path.join(targetA, "stale-runtime-state"), "utf8");
      } catch {
        staleStateExists = false;
      }
      assert.isFalse(staleStateExists);
    });

    it("materializes the committed seed by default and fails a selected gold lane without a source", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "system-e2e-hook-"));
      const staged = await stageZoteroE2EFixture({
        domain: "e2e",
        env: {},
        testRoot: root,
      });
      assert.equal(staged?.kind, "committed-seed");
      assert.equal(staged?.fixture.fixtureId, "foundation-v1");
      assert.isString(
        await readFile(
          path.join(root, "data", "system-e2e", "seed.json"),
          "utf8",
        ),
      );

      let selectedGoldError: unknown;
      try {
        await stageZoteroE2EFixture({
          domain: "e2e",
          env: { ZOTERO_E2E_FIXTURE: "gold" },
          testRoot: root,
        });
      } catch (error) {
        selectedGoldError = error;
      }
      assert.match(String(selectedGoldError), /ZOTERO_E2E_GOLD_DATA_DIR/);
      let invalidGoldError: unknown;
      try {
        await stageZoteroE2EFixture({
          domain: "e2e",
          env: {
            ZOTERO_E2E_FIXTURE: "gold",
            ZOTERO_E2E_GOLD_DATA_DIR: path.join(root, "missing-gold"),
          },
          testRoot: root,
        });
      } catch (error) {
        invalidGoldError = error;
      }
      assert.match(String(invalidGoldError), /ENOENT|no such file/i);
      assert.isUndefined(
        await stageZoteroE2EFixture({
          domain: "core",
          env: { ZOTERO_E2E_FIXTURE: "gold" },
          testRoot: root,
        }),
      );
    });

    it("materializes the portable scenario baseline beside private gold", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "system-e2e-gold-"));
      const dataSource = path.join(root, "gold-data");
      const profileSource = path.join(root, "gold-profile");
      const testRoot = path.join(root, "test");
      await mkdir(dataSource, { recursive: true });
      await mkdir(profileSource, { recursive: true });
      await writeFile(path.join(dataSource, "zotero.sqlite"), "private-gold");
      await writeFile(path.join(profileSource, "prefs.js"), "gold-profile");

      const staged = await stageZoteroE2EFixture({
        domain: "e2e",
        env: {
          ZOTERO_E2E_FIXTURE: "gold",
          ZOTERO_E2E_GOLD_DATA_DIR: dataSource,
          ZOTERO_E2E_GOLD_PROFILE_DIR: profileSource,
        },
        testRoot,
      });

      assert.equal(staged?.kind, "private-gold");
      assert.equal(
        await readFile(path.join(testRoot, "data", "zotero.sqlite"), "utf8"),
        "private-gold",
      );
      assert.equal(
        await readFile(path.join(testRoot, "profile", "prefs.js"), "utf8"),
        "gold-profile",
      );
      assert.isString(
        await readFile(
          path.join(testRoot, "data", "system-e2e", "seed.json"),
          "utf8",
        ),
      );
    });

    it("restores the same scaffold profile and data for a runner-owned restart", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "system-e2e-resume-"));
      const resumeRoot = path.join(root, "resume");
      const testRoot = path.join(root, "test");
      await mkdir(path.join(resumeRoot, "data", "zotero-agents", "state"), {
        recursive: true,
      });
      await mkdir(path.join(resumeRoot, "profile"), { recursive: true });
      await writeFile(
        path.join(
          resumeRoot,
          "data",
          "zotero-agents",
          "state",
          "zotero-agents.db",
        ),
        "durable-state",
      );
      await writeFile(
        path.join(resumeRoot, "profile", "prefs.js"),
        "preserved-profile",
      );

      const debuggerProfile = path.join(
        resumeRoot,
        "profile",
        "chrome_debugger_profile",
      );
      await mkdir(debuggerProfile, { recursive: true });
      await writeFile(
        path.join(debuggerProfile, "prefs.js"),
        "debugger-profile",
      );
      for (const name of ["parent.lock", ".parentlock", "lock"])
        await writeFile(path.join(resumeRoot, "profile", name), name);
      const snapshot = await snapshotSystemE2EScaffold(resumeRoot);
      try {
        const copied = await readdir(path.join(snapshot, "profile"));
        assert.equal(
          await readFile(path.join(snapshot, "profile", "prefs.js"), "utf8"),
          "preserved-profile",
        );
        for (const name of [
          "parent.lock",
          ".parentlock",
          "lock",
          "chrome_debugger_profile",
        ])
          assert.notInclude(copied, name);
      } finally {
        await rm(snapshot, { recursive: true, force: true });
      }

      const staged = await stageZoteroE2EFixture({
        domain: "e2e",
        env: { ZOTERO_SYSTEM_E2E_RESUME_ROOT: resumeRoot },
        testRoot,
      });

      assert.equal(staged?.kind, "resume");
      assert.equal(
        await readFile(
          path.join(
            testRoot,
            "data",
            "zotero-agents",
            "state",
            "zotero-agents.db",
          ),
          "utf8",
        ),
        "durable-state",
      );
      assert.equal(
        await readFile(path.join(testRoot, "profile", "prefs.js"), "utf8"),
        "preserved-profile",
      );
    });

    it("arms an exact owner restart only after its post-admission checkpoint", async function () {
      assert.deepEqual(
        parseSystemE2ERestartRequest({
          type: "debug",
          data: {
            kind: "system-e2e-owner-restart-request",
            caseId: "HB-03",
            operationId: "system-e2e:hb:03",
            processId: 4242,
          },
        }),
        {
          caseId: "HB-03",
          operationId: "system-e2e:hb:03",
          processId: 4242,
        },
      );
      assert.isNull(
        parseSystemE2ERestartRequest({
          type: "debug",
          data: { kind: "unrelated", processId: 4242 },
        }),
      );

      const root = await mkdtemp(path.join(os.tmpdir(), "system-e2e-admit-"));
      const checkpointPath = path.join(
        root,
        "canonical-mutation-admission.held",
      );
      const admitted = waitForSystemE2EAdmissionCheckpoint({
        checkpointPath,
        operationId: "system-e2e:hb:03",
        timeoutMs: 1_000,
        pollIntervalMs: 1,
      });
      await writeFile(checkpointPath, "system-e2e:hb:03", "utf8");

      assert.equal(await admitted, "held");

      // A checkpoint holding a different operation must never release the
      // restart: the gate is identity-bound, not content-agnostic.
      const stalePath = path.join(root, "pi-admission.held");
      await writeFile(stalePath, "system-e2e:pi:05", "utf8");
      let gateError: unknown;
      try {
        await waitForSystemE2EAdmissionCheckpoint({
          checkpointPath: stalePath,
          operationId: "system-e2e:pi:99",
          timeoutMs: 120,
          pollIntervalMs: 5,
        });
      } catch (error) {
        gateError = error;
      }
      assert.match(
        String((gateError as Error)?.message),
        /system_e2e_restart_admission_timeout/,
      );
    });

    it("accepts the Phase 2 restart cases and preserves the relaunch environment", async function () {
      for (const [caseId, operationId] of [
        ["AC-05", "system-e2e:ac:05"],
        ["SR-02", "system-e2e:sr:02"],
        ["PI-05", "system-e2e:pi:05"],
      ]) {
        assert.deepEqual(
          parseSystemE2ERestartRequest({
            type: "debug",
            data: {
              kind: "system-e2e-owner-restart-request",
              caseId,
              operationId,
              processId: 4242,
            },
          }),
          { caseId, operationId, processId: 4242 },
        );
      }
      assert.isNull(
        parseSystemE2ERestartRequest({
          type: "debug",
          data: {
            kind: "system-e2e-owner-restart-request",
            caseId: "SR-02",
            operationId: "wrong-operation",
            processId: 4242,
          },
        }),
      );
      const env = {
        ZOTERO_TEST_DATA_DIR: "/copied/data",
        ZOTERO_TEST_SKILLRUNNER_ENDPOINT: "http://127.0.0.1:18030",
        ZOTERO_TEST_GREP: "SR-02",
      };
      assert.deepEqual(
        buildSystemE2EResumeEnvironment(env, "SR-02", "/resume"),
        {
          ...env,
          ZOTERO_SYSTEM_E2E_RESUME_CASE: "SR-02",
          ZOTERO_SYSTEM_E2E_RESUME_ROOT: "/resume",
          ZOTERO_SYSTEM_E2E_COMPLETED_CASES: "[]",
        },
      );
      assert.deepEqual(
        parseSystemE2EPeerRestartRequest({
          type: "debug",
          data: { kind: "system-e2e-peer-restart-request", caseId: "SR-03" },
        }),
        { caseId: "SR-03" },
      );
    });

    it("selects only the isolated owner's stdio bridge that still has the same identity", function () {
      const scaffoldRoot = "D:/test/scaffold";
      const bridge = {
        ProcessId: 4243,
        ParentProcessId: 4242,
        CreationDate: "2026-11-24T06:00:00Z",
        ExecutablePath:
          "D:/test/scaffold/data/zotero-agents/runtime/bin/stdio-bridge/5efa9797146c430e/zotero-stdio-bridge.exe",
      };
      const otherOwner = { ...bridge, ProcessId: 4244, ParentProcessId: 42 };
      const outside = {
        ...bridge,
        ProcessId: 4245,
        ExecutablePath:
          "D:/test/scaffold-other/data/zotero-agents/runtime/bin/zotero-stdio-bridge.exe",
      };
      const reused = {
        ...bridge,
        ProcessId: 4246,
      };
      assert.deepEqual(
        selectWindowsRestartStdioBridges(
          [bridge, otherOwner, outside, reused],
          [bridge, otherOwner, outside, { ...reused, CreationDate: "later" }],
          4242,
          scaffoldRoot,
        ),
        [bridge],
      );
    });

    it("confirms exact child termination before returning", async function () {
      const child = spawn(
        process.execPath,
        ["-e", "setInterval(() => {}, 1000)"],
        {
          stdio: "ignore",
        },
      );
      const exited = new Promise<number | null>((resolve) =>
        child.once("exit", resolve),
      );
      assert.isNumber(child.pid);
      try {
        await terminateExactProcess(child.pid!);
        const exitCode = await exited;
        if (process.platform === "win32") {
          assert.isNumber(exitCode);
        } else {
          assert.isNull(exitCode);
        }
        assert.equal(await exited, process.platform === "win32" ? 1 : null);
      } finally {
        child.kill("SIGKILL");
      }
    });

    it("rejects private database files and absolute paths", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "system-e2e-private-"));
      await writeFile(path.join(root, "zotero.sqlite"), "private", "utf8");
      let fileError: unknown;
      try {
        await validateFixturePrivacy(root);
      } catch (error) {
        fileError = error;
      }
      assert.match(String(fileError), /fixture_privacy_forbidden_file/);
      assert.throws(
        () =>
          validateCommittedSeed(
            {
              ...seed,
              items: [{ ...seed.items[0], title: "/home/person/private.pdf" }],
            },
            registry,
          ),
        /fixture_privacy_absolute_path/,
      );
    });
  });

  describe("System E2E run manifest", function () {
    const identity = {
      runId: "run:fixture-1",
      triggerLane: "local",
      sourceCommit: "0123456789abcdef",
      pluginVersion: "1.0.0",
      zoteroVersion: "10",
      platform: "linux",
      architecture: "x64",
      sidecarBuildIdentity: "current-source:0123456789abcdef",
      fixture: {
        schemaVersion: "system-e2e-seed.v1",
        fixtureId: "foundation-v1",
        fixtureRevision: 1,
      },
      startedAt: "2026-09-17T00:00:00.000Z",
    };
    const evidence = {
      publicOutcome: "foundation_ready",
      typedEvidence: [
        {
          kind: "foundation",
          schemaVersion: "system-e2e-foundation.v1",
          terminalStatus: "ready",
        },
      ],
      lifecycle: [{ checkpoint: "baseline", outcome: "ready" }],
      cleanup: "passed" as const,
      health: "passed" as const,
      artifacts: [],
    };

    it("terminalizes only complete evidence as complete", function () {
      const manifest = createRunManifest(identity);
      manifest.recordFamily({ familyId: "SL", result: "passed", ...evidence });
      assert.equal(manifest.complete().terminalState, "complete");

      const missingEvidence = createRunManifest(identity);
      missingEvidence.recordFamily({
        familyId: "SL",
        result: "passed",
        ...evidence,
        typedEvidence: [],
      });
      assert.equal(missingEvidence.complete().families[0].result, "failed");
      assert.equal(
        missingEvidence.complete().families[0].failureCode,
        "required_evidence_missing",
      );
    });

    it("preserves completed evidence and lineage when aborted or incomplete", function () {
      const manifest = createRunManifest({
        ...identity,
        predecessorRunId: "run:fixture-0",
      });
      manifest.recordFamily({ familyId: "SL", result: "passed", ...evidence });
      const aborted = manifest.abort({
        failurePhase: "health-gate",
        abortCode: "suite_health_indeterminate",
      });
      assert.equal(aborted.terminalState, "aborted");
      assert.equal(aborted.predecessorRunId, "run:fixture-0");
      assert.equal(aborted.families[0].cleanup, "passed");
      assert.equal(aborted.failurePhase, "health-gate");

      assert.equal(
        createRunManifest(identity).incomplete().terminalState,
        "incomplete",
      );
    });

    it("withholds sensitive artifacts without retaining their source path", function () {
      assert.deepEqual(
        classifyArtifactReference({
          kind: "profile-database",
          producer: "zotero",
          mediaType: "application/x-sqlite3",
          sourcePath: "/home/person/Zotero/zotero.sqlite",
          classification: "private-format",
        }),
        { status: "withheld", reasonCode: "private_format" },
      );
      assert.deepEqual(
        classifyArtifactReference({
          kind: "leak-digest",
          producer: "zotero-test",
          mediaType: "application/json",
          sourcePath: "artifacts/test-diagnostics/leak.json",
          classification: "sanitized",
        }),
        {
          status: "referenced",
          kind: "leak-digest",
          producer: "zotero-test",
          mediaType: "application/json",
          relativePath: "artifacts/test-diagnostics/leak.json",
        },
      );
    });

    it("treats manifest persistence failure as invocation infrastructure failure", async function () {
      const manifest = createRunManifest(identity).incomplete();
      let writes = 0;
      await persistRunManifest("manifest.json", manifest, async () => {
        writes += 1;
      });
      assert.equal(writes, 1);
      let persistenceError: unknown;
      try {
        await persistRunManifest("manifest.json", manifest, async () => {
          throw new Error("disk full");
        });
      } catch (error) {
        persistenceError = error;
      }
      assert.match(String(persistenceError), /run_manifest_persist_failed/);
    });

    it("indexes structured reporter events without copying log text", function () {
      const collector = createRunManifestEventCollector(identity);
      collector.accept({
        type: "debug",
        data: {
          kind: "system-e2e-run-identity",
          zoteroVersion: "9.0.4",
        },
      });
      collector.accept({
        type: "debug",
        data: {
          kind: "system-e2e-family-result",
          family: { familyId: "SL", result: "passed", ...evidence },
          logText: "must not enter manifest",
        },
      });
      collector.accept({ type: "end", data: { failed: 0, aborted: 0 } });

      const manifest = collector.finalize(0);
      assert.equal(manifest.terminalState, "complete");
      assert.equal(manifest.zoteroVersion, "9.0.4");
      assert.equal(manifest.families[0].familyId, "SL");
      assert.notInclude(JSON.stringify(manifest), "must not enter manifest");

      const restarted = createRunManifestEventCollector(identity);
      restarted.accept({
        type: "debug",
        data: {
          kind: "system-e2e-family-result",
          family: { familyId: "SL", result: "passed", ...evidence },
        },
      });
      restarted.accept({
        type: "debug",
        data: { kind: "zotero-test-fail-detail", title: "SL-02" },
      });
      restarted.accept({ type: "end", data: { failed: 0, aborted: 0 } });
      assert.equal(restarted.finalize(0).terminalState, "incomplete");

      for (const [end, exitCode] of [
        [{ failed: 1, aborted: 0 }, 0],
        [{ failed: 0, aborted: 1 }, 0],
        [{ failed: 0, aborted: 0 }, 1],
      ] as const) {
        const failed = createRunManifestEventCollector(identity);
        failed.accept({
          type: "debug",
          data: {
            kind: "system-e2e-family-result",
            family: { familyId: "SL", result: "passed", ...evidence },
          },
        });
        failed.accept({ type: "end", data: end });
        assert.equal(failed.finalize(exitCode).terminalState, "incomplete");
      }
    });

    it("requires every selected case across restarts and retains earlier failures", function () {
      const selection = {
        type: "debug",
        data: {
          kind: "system-e2e-selection",
          cases: [
            { caseId: "PA-02", familyId: "PA" },
            { caseId: "AC-05", familyId: "AC" },
          ],
        },
      };
      const collector = createRunManifestEventCollector(identity);
      collector.accept(selection);
      collector.accept({ type: "start" });
      collector.accept({ type: "fail", data: { caseId: "PA-02" } });
      collector.accept({
        type: "debug",
        data: {
          kind: "system-e2e-family-result",
          family: {
            familyId: "PA",
            caseId: "PA-02",
            result: "failed",
            ...evidence,
          },
        },
      });
      collector.accept({ type: "start" });
      collector.accept(selection);
      collector.accept({ type: "pass", data: { caseId: "AC-05" } });
      collector.accept({
        type: "debug",
        data: {
          kind: "system-e2e-family-result",
          family: {
            familyId: "AC",
            caseId: "AC-05",
            result: "passed",
            ...evidence,
          },
        },
      });
      collector.accept({ type: "end", data: { failed: 0, aborted: 0 } });
      assert.equal(collector.finalize(0).terminalState, "incomplete");
      assert.equal(resolveSystemE2EExitCode(collector.finalize(0), 0), 1);
      assert.deepEqual(collector.finalize(0).summary, {
        selected: 2,
        passed: 1,
        failed: 1,
        skipped: 0,
        incomplete: 0,
      });
      assert.sameMembers(collector.completedCaseIds(), ["PA-02", "AC-05"]);

      for (const cases of [[], [{ caseId: "PA-02", familyId: "PA" }]]) {
        const missing = createRunManifestEventCollector(identity);
        missing.accept({
          type: "debug",
          data: { kind: "system-e2e-selection", cases },
        });
        missing.accept({ type: "end", data: { failed: 0 } });
        assert.equal(missing.finalize(0).terminalState, "incomplete");
      }
    });

    it("accepts only declared platform skips and complete family evidence", function () {
      for (const allowedSkip of [undefined, "platform_unsupported"]) {
        const collector = createRunManifestEventCollector(identity);
        collector.accept({
          type: "debug",
          data: {
            kind: "system-e2e-selection",
            cases: [{ caseId: "AW-02", familyId: "AW", allowedSkip }],
          },
        });
        collector.accept({
          type: "pending",
          data: { caseId: "AW-02", skipReason: allowedSkip },
        });
        collector.accept({ type: "end", data: { failed: 0 } });
        assert.equal(
          collector.finalize(0).terminalState,
          allowedSkip ? "complete" : "incomplete",
        );
      }
      const collector = createRunManifestEventCollector(identity);
      collector.accept({
        type: "debug",
        data: {
          kind: "system-e2e-selection",
          cases: [{ caseId: "PA-02", familyId: "PA" }],
        },
      });
      collector.accept({ type: "pass", data: { caseId: "PA-02" } });
      collector.accept({ type: "end", data: { failed: 0 } });
      assert.equal(collector.finalize(0).terminalState, "incomplete");
      collector.accept({
        type: "debug",
        data: {
          kind: "system-e2e-family-result",
          family: {
            familyId: "PA",
            caseId: "PA-02",
            result: "passed",
            ...evidence,
          },
        },
      });
      assert.equal(collector.finalize(0).terminalState, "complete");
      assert.equal(resolveSystemE2EExitCode(collector.finalize(0), 0), 0);
      collector.accept({ type: "start" });
      assert.equal(collector.finalize(0).terminalState, "incomplete");
    });

    it("rejects empty, changing and duplicate selections without inferring missing cases", function () {
      for (const changed of [
        [{ caseId: "other" }],
        [{ caseId: "smoke" }, { caseId: "smoke" }],
      ]) {
        const collector = createRunManifestEventCollector(identity, {
          requireSelection: true,
        });
        collector.accept({
          type: "debug",
          data: { kind: "system-e2e-selection", cases: [{ caseId: "smoke" }] },
        });
        collector.accept({ type: "pass", data: { caseId: "smoke" } });
        collector.accept({
          type: "debug",
          data: { kind: "system-e2e-selection", cases: changed },
        });
        collector.accept({ type: "end", data: { failed: 0 } });
        assert.equal(collector.finalize(0).terminalState, "incomplete");
      }
      const missing = createRunManifestEventCollector(identity, {
        requireSelection: true,
      });
      missing.accept({
        type: "debug",
        data: {
          kind: "system-e2e-family-result",
          family: { familyId: "SL", result: "passed", ...evidence },
        },
      });
      missing.accept({ type: "end", data: { failed: 0 } });
      assert.equal(missing.finalize(0).terminalState, "incomplete");
    });

    it("retains runner-owned crash evidence when the host exits before reporting its family", function () {
      const collector = createRunManifestEventCollector({
        runId: "run-native-crash",
        triggerLane: "cg-02-windows",
        sourceCommit: "abc123",
        pluginVersion: "0.0.0",
        zoteroVersion: "pending-runtime",
        platform: "win32",
        architecture: "x64",
        sidecarBuildIdentity: "sidecar-1",
        fixture: {
          fixtureId: "fixture",
          schemaVersion: "v1",
          fixtureRevision: 1,
        },
        startedAt: "2026-09-23T00:00:00.000Z",
      });

      collector.recordArtifact("CG", "CG-02", {
        status: "referenced",
        kind: "native-crash-summary",
        producer: "CG-02",
        mediaType: "application/json",
        relativePath:
          "artifacts/test-diagnostics/system-e2e/run-native-crash/zotero-native-crash-summary.json",
      });

      const manifest = collector.finalize(1);
      assert.equal(manifest.terminalState, "incomplete");
      assert.equal(manifest.families[0].caseId, "CG-02");
      assert.deepInclude(manifest.families[0].artifacts[0], {
        kind: "native-crash-summary",
        producer: "CG-02",
      });
    });

    it("accepts reporter events through a loopback-only sink", async function () {
      const accepted: unknown[] = [];
      const sink = await startSystemE2EEventSink((event) => {
        accepted.push(event);
      });
      try {
        const response = await fetch(sink.url, {
          method: "POST",
          body: JSON.stringify({ type: "start", data: {} }),
        });
        assert.equal(response.status, 200);
        assert.deepEqual(accepted, [{ type: "start", data: {} }]);
        assert.match(sink.url, /^http:\/\/127\.0\.0\.1:\d+\/events$/);
      } finally {
        await sink.close();
      }
    });
  });

  describe("System E2E Mocha selection", function () {
    it("continues actual selected tests once across three owner restarts", async function () {
      const ids = ["smoke", "HB-03", "AC-01", "AC-05", "SR-02"];
      const executed: string[] = [];
      const completed: string[] = [];
      for (const boundary of [
        "HB-03",
        "AC-05",
        "SR-02",
        undefined,
        "invalid-selection",
      ]) {
        const root = new Mocha.Suite("", new Mocha.Context());
        const runner = new Mocha.Runner(root);
        const events: any[] = [];
        let finish!: () => void;
        const ended = new Promise<void>((resolve) => {
          finish = resolve;
        });
        for (const caseId of ids) {
          const suite = Mocha.Suite.create(root, caseId);
          suite.addTest(
            Object.assign(
              new Mocha.Test(caseId, () => {
                if (caseId !== boundary) executed.push(caseId);
              }),
              { systemE2ECase: { caseId } },
            ),
          );
        }
        root.addTest(
          Object.assign(
            new Mocha.Test("excluded", () =>
              assert.fail("grep must exclude this case"),
            ),
            { systemE2ECase: { caseId: "excluded" } },
          ),
        );
        const context = vm.createContext({
          performance,
          Services: { prefs: { setStringPref() {} } },
          Zotero: {
            HTTP: {
              request: async (method: string, url: string, options: any) => {
                if (url.endsWith("/events")) {
                  const event = JSON.parse(options.body);
                  events.push(event);
                  if (event.type === "end") finish();
                }
                return { status: 200, responseText: "{}" };
              },
            },
          },
          window: {
            __zsPrepareSystemE2ECases: (actual: any, publish: any) =>
              prepareSystemE2ECases(actual, publish, {
                families: boundary === "invalid-selection" ? "invalid" : "",
                completed: JSON.stringify(completed),
              }),
          },
          document: {
            querySelector: () => ({ appendChild() {} }),
            createTextNode: () => ({ appendData() {} }),
          },
          console,
          indents: 0,
          passed: 0,
          failed: 0,
          aborted: 0,
          str: "",
        });
        const script = patchZoteroTestRunnerHtml(SAMPLE_HTML, {
          systemE2EEventUrl: "http://127.0.0.1:1234/events",
        })
          .split("<script>")[1]
          .split("</script>")[0]
          .replaceAll("&lt;", "<")
          .replaceAll("&amp;", "&");
        vm.runInContext(script, context);
        vm.runInContext(
          "new Reporter(actualRunner)",
          Object.assign(context, { actualRunner: runner }),
        );
        runner.grep(new RegExp(ids.join("|")));
        if (boundary)
          runner.on("test", (test) => {
            if (test.title === boundary) runner.abort();
          });
        await new Promise<void>((resolve) => runner.run(() => resolve()));
        await ended;
        if (boundary === "invalid-selection") {
          assert.isFalse(events.some((event) => event.type === "pass"));
          continue;
        }
        assert.deepEqual(
          events
            .find((event) => event.data?.kind === "system-e2e-selection")
            ?.data.cases.map((entry: any) => entry.caseId),
          ids,
        );
        for (const event of events.filter(
          (event) => event.type === "pass" && event.data.caseId !== boundary,
        ))
          completed.push(event.data.caseId);
      }
      assert.deepEqual(executed, ids);
      assert.sameMembers(completed, ids);
    });

    it("uses actual grep and family selection including empty selections", async function () {
      for (const [families, pattern, expected] of [
        ["", /./, ["PA-02", "AC-01", "WF-01", "unrelated"]],
        ["PA", /./, ["PA-02", "unrelated"]],
        ["WF", /./, ["WF-01"]],
        ["WF,PA", /./, ["PA-02", "WF-01", "unrelated"]],
        ["", /AC/, ["AC-01"]],
        ["", /absent/, []],
      ] as const) {
        const root = new Mocha.Suite("", new Mocha.Context());
        for (const [caseId, familyId] of [
          ["PA-02", "PA"],
          ["AC-01", "AC"],
          ["WF-01", "WF"],
          ["unrelated", undefined],
        ])
          root.addTest(
            Object.assign(new Mocha.Test(caseId, () => {}), {
              systemE2ECase: { caseId, familyId },
            }),
          );
        const runner = new Mocha.Runner(root);
        runner.grep(pattern);
        let selected: any;
        await prepareSystemE2ECases(
          runner,
          async (event) => {
            selected = event;
          },
          { families, completed: "[]" },
        );
        assert.deepEqual(
          selected.data.cases.map((entry: any) => entry.caseId),
          expected,
        );
        assert.equal(runner.total, expected.length);
      }
    });
  });

  describe("System E2E family lifecycle", function () {
    const family = PHASE1_FAMILY_DECLARATIONS.SL;

    it("declares all Phase 1 family-owned state and bounded carry-over", function () {
      assert.deepEqual(Object.keys(PHASE1_FAMILY_DECLARATIONS), [
        "SL",
        "RH",
        "PA",
        "PM",
        "CG",
        "HB",
        "PI",
      ]);
      assert.deepEqual(
        validateFamilyDeclarations(Object.values(PHASE1_FAMILY_DECLARATIONS)),
        Object.values(PHASE1_FAMILY_DECLARATIONS),
      );
      assert.deepEqual(PHASE1_FAMILY_DECLARATIONS.SL.carryOver, [
        "sidecar-ready-generation",
      ]);
      assert.deepEqual(PHASE1_FAMILY_DECLARATIONS.PM.carryOver, [
        "maintenance-operation",
      ]);
      assert.deepEqual(PHASE1_FAMILY_DECLARATIONS.HB.carryOver, [
        "canonical-mutation-operation",
      ]);
      assert.deepEqual(PHASE1_FAMILY_DECLARATIONS.RH.carryOver, []);
      assert.deepEqual(PHASE1_FAMILY_DECLARATIONS.PA.carryOver, []);
      assert.deepEqual(PHASE1_FAMILY_DECLARATIONS.CG.carryOver, []);
      assert.deepEqual(PHASE1_FAMILY_DECLARATIONS.PI.carryOver, [
        "pi-skill-run-owner",
        "pi-restart-hold",
      ]);
    });

    it("declares WF alongside Phase 1 without promoting it into Phase 1", function () {
      assert.notProperty(PHASE1_FAMILY_DECLARATIONS, "WF");
      assert.deepEqual(Object.keys(SYSTEM_E2E_FAMILY_DECLARATIONS), [
        "SL",
        "RH",
        "PA",
        "PM",
        "CG",
        "HB",
        "PI",
        "WF",
      ]);
      assert.deepEqual(
        validateFamilyDeclarations(
          Object.values(SYSTEM_E2E_FAMILY_DECLARATIONS),
        ),
        Object.values(SYSTEM_E2E_FAMILY_DECLARATIONS),
      );
    });

    it("accepts carry-over only within its declaring family", function () {
      assert.deepEqual(validateFamilyDeclarations([family]), [family]);
      assert.throws(
        () =>
          validateFamilyDeclarations([
            family,
            {
              ...PHASE1_FAMILY_DECLARATIONS.PM,
              carryOver: ["sidecar-discovery"],
            },
          ]),
        /family_carry_over_not_owned/,
      );
    });

    it("selects complete Phase 1 families in catalog order", function () {
      assert.deepEqual(resolvePhase1FamilySelection(), [
        "SL",
        "RH",
        "PA",
        "PM",
        "CG",
        "HB",
        "PI",
      ]);
      assert.deepEqual(resolvePhase1FamilySelection("PM,SL,PM"), ["SL", "PM"]);
      assert.throws(
        () => resolvePhase1FamilySelection("SL,SL-01"),
        /family_selection_invalid/,
      );
    });

    it("selects WF explicitly while keeping the Phase 1 default", function () {
      assert.deepEqual(resolveSystemE2EFamilySelection(), [
        "SL",
        "RH",
        "PA",
        "PM",
        "CG",
        "HB",
        "PI",
      ]);
      assert.deepEqual(resolveSystemE2EFamilySelection("WF"), ["WF"]);
      assert.deepEqual(resolveSystemE2EFamilySelection("PM,WF,PM"), [
        "PM",
        "WF",
      ]);
      assert.throws(
        () => resolveSystemE2EFamilySelection("WF-01"),
        /family_selection_invalid/,
      );
      assert.throws(
        () => resolvePhase1FamilySelection("WF"),
        /family_selection_invalid/,
      );
    });

    it("runs cleanup and the health gate after an ordinary assertion failure", async function () {
      const events: string[] = [];
      const result = await runFamilyLifecycle({
        declaration: family,
        execute: async () => {
          events.push("execute");
          throw new Error("assertion failed");
        },
        cleanup: async () => {
          events.push("cleanup");
          return "passed";
        },
        healthGate: async () => {
          events.push("health");
          return {
            status: "passed",
            hostResponsive: true,
            pluginResponsive: true,
            sidecarReady: true,
            undeclaredOperations: 0,
            managedProcesses: 0,
            residualOwnedState: [],
          };
        },
      });
      assert.deepEqual(events, ["execute", "cleanup", "health"]);
      assert.equal(result.result, "failed");
      assert.isFalse(result.abort);
      assert.deepEqual(result.transitions, [
        "family-start",
        "family-cases",
        "family-cleanup",
        "health-gate",
        "family-end",
      ]);
    });

    it("fails closed when cleanup or health is indeterminate", async function () {
      const result = await runFamilyLifecycle({
        declaration: family,
        execute: async () => undefined,
        cleanup: async () => "indeterminate",
        healthGate: async () => ({
          status: "indeterminate",
          hostResponsive: true,
          pluginResponsive: true,
          sidecarReady: true,
          undeclaredOperations: 0,
          managedProcesses: 0,
          residualOwnedState: [],
        }),
      });
      assert.isTrue(result.abort);
      assert.equal(result.abortCode, "family_cleanup_indeterminate");
    });

    it("records a throwing cleanup as a failed cleanup", async function () {
      const result = await runFamilyLifecycle({
        declaration: family,
        execute: async () => undefined,
        cleanup: async () => {
          throw new Error("cleanup exploded");
        },
        healthGate: async () => ({
          status: "passed",
          hostResponsive: true,
          pluginResponsive: true,
          sidecarReady: true,
          undeclaredOperations: 0,
          managedProcesses: 0,
          residualOwnedState: [],
        }),
      });
      assert.isTrue(result.abort);
      assert.equal(result.cleanup, "failed");
      assert.equal(result.abortCode, "family_cleanup_failed");
    });

    it("fails the Suite Health Gate on an undeclared leak", async function () {
      const result = await runFamilyLifecycle({
        declaration: family,
        execute: async () => undefined,
        cleanup: async () => "passed",
        healthGate: async () => ({
          status: "passed",
          hostResponsive: true,
          pluginResponsive: true,
          sidecarReady: true,
          undeclaredOperations: 1,
          managedProcesses: 0,
          residualOwnedState: [],
        }),
      });
      assert.isTrue(result.abort);
      assert.equal(result.abortCode, "suite_health_failed");
    });
  });

  it("allows a Zotero runtime stress test to load one test entry", function () {
    assert.deepEqual(
      resolveTestEntries(
        "ui",
        "full",
        "tests/zotero/ui/full/276-dashboard-synthesis-close.zotero.test.ts",
      ),
      ["tests/zotero/setup", "tests/zotero/ui/full"],
    );
  });

  it("uses the existing close test for stress and the CG-02 catalog command", function () {
    const stress = buildSynthesisCloseTestEnvironment([], {});
    assert.equal(
      stress.ZOTERO_TEST_ENTRY,
      "tests/zotero/ui/full/276-dashboard-synthesis-close.zotero.test.ts",
    );
    assert.equal(stress.ZOTERO_SYNTHESIS_CLOSE_CYCLES, "100");
    assert.notProperty(stress, "ZOTERO_SYSTEM_E2E_CASE");

    const catalog = buildSynthesisCloseTestEnvironment(["--catalog"], {});
    assert.equal(catalog.ZOTERO_SYNTHESIS_CLOSE_CYCLES, "30");
    assert.equal(catalog.ZOTERO_SYSTEM_E2E_CASE, "CG-02");
    assert.equal(catalog.ZOTERO_E2E_TRIGGER_LANE, "cg-02-windows");
  });

  describe("Windows native crash evidence", function () {
    async function runCrashConfiguration(args: string[]) {
      return new Promise<{ code: number | null; output: string }>(
        (resolve, reject) => {
          const child = spawn(
            "pwsh",
            ["-NoProfile", "-NonInteractive", ...args],
            { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
          );
          let output = "";
          child.stdout.on("data", (chunk) => (output += chunk.toString()));
          child.stderr.on("data", (chunk) => (output += chunk.toString()));
          child.on("error", reject);
          child.on("close", (code) => resolve({ code, output }));
        },
      );
    }

    it("verifies complete memory dumps and rejects small or truncated captures", async function () {
      if (process.platform !== "win32") this.skip();
      this.timeout(30_000);
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-dump-verify-"));
      // MINIDUMP_HEADER, one Memory64List directory entry, one memory range.
      const full = Buffer.alloc(92);
      full.writeUInt32LE(0x504d444d, 0);
      full.writeUInt32LE(0xa793, 4);
      full.writeUInt32LE(1, 8);
      full.writeUInt32LE(32, 12);
      full.writeBigUInt64LE(0x220002n, 24);
      full.writeUInt32LE(9, 32);
      full.writeUInt32LE(32, 36);
      full.writeUInt32LE(44, 40);
      full.writeBigUInt64LE(1n, 44);
      full.writeBigUInt64LE(76n, 52);
      full.writeBigUInt64LE(0x10000000n, 60);
      full.writeBigUInt64LE(16n, 68);
      const mini = Buffer.from(full);
      mini.writeBigUInt64LE(0x200121n, 24);
      try {
        for (const [name, bytes, code, status] of [
          ["full", full, 0, "full_memory"],
          ["mini", mini, 2, "not_full_memory"],
          ["truncated", full.subarray(0, 80), 2, "invalid_dump"],
          ["invalid", Buffer.from("not a dump"), 2, "invalid_dump"],
        ] as const) {
          const dumpPath = path.join(root, `${name}.dmp`);
          await writeFile(dumpPath, bytes);
          const result = await runCrashConfiguration([
            "-File",
            path.resolve("scripts/zotero-native-crash-env.ps1"),
            "-Action",
            "verify",
            "-DumpPath",
            dumpPath,
            "-AsJson",
          ]);
          assert.equal(result.code, code, result.output);
          const evidence = JSON.parse(result.output);
          assert.equal(evidence.Status, status);
          assert.equal(evidence.FullMemory, code === 0);
        }
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("configures only Zotero WER values, keeps the first backup and restores original types", async function () {
      if (process.platform !== "win32") this.skip();
      this.timeout(30_000);
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-wer-config-"));
      const registryRoot = `Registry::HKEY_CURRENT_USER\\Software\\ZoteroAgentsCrashCaptureTests\\${path.basename(root)}`;
      const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
      const payload = path.join(root, "test.ps1");
      try {
        await writeFile(
          payload,
          `
$ErrorActionPreference = 'Stop'
. ${quote(path.resolve("scripts/zotero-native-crash-env.ps1"))}
$Script:WerKeyPath = ${quote(`${registryRoot}\\zotero.exe`)}
$Script:WerBackupPath = ${quote(path.join(root, "backup.json"))}
function Assert-WerAdministrator {}
try {
    $null = New-Item -Path $Script:WerKeyPath -Force
    $null = New-ItemProperty -LiteralPath $Script:WerKeyPath -Name DumpType -PropertyType DWord -Value 1
    $null = New-ItemProperty -LiteralPath $Script:WerKeyPath -Name DumpFolder -PropertyType String -Value 'D:\\original'
    $null = New-ItemProperty -LiteralPath $Script:WerKeyPath -Name CustomDumpFlags -PropertyType DWord -Value 32
    $enabled = Invoke-CrashCaptureAction -Action enable -Target Wer
    $backup = Get-Content -LiteralPath $Script:WerBackupPath -Raw
    $null = Invoke-CrashCaptureAction -Action enable -Target Wer
    $backupUnchanged = $backup -ceq (Get-Content -LiteralPath $Script:WerBackupPath -Raw)
    $null = Invoke-CrashCaptureAction -Action disable -Target Wer
    $restored = Get-Item -LiteralPath $Script:WerKeyPath
    [pscustomobject]@{
        Enabled = $enabled.Wer.Configured
        BackupUnchanged = $backupUnchanged
        DumpType = $restored.GetValue('DumpType')
        DumpFolder = $restored.GetValue('DumpFolder')
        FolderKind = $restored.GetValueKind('DumpFolder').ToString()
        CountExists = $restored.GetValueNames() -contains 'DumpCount'
        CustomDumpFlags = $restored.GetValue('CustomDumpFlags')
        BackupExists = Test-Path -LiteralPath $Script:WerBackupPath
    } | ConvertTo-Json
} finally {
    if (Test-Path -LiteralPath ${quote(registryRoot)}) {
        Remove-Item -LiteralPath ${quote(registryRoot)} -Recurse -Force
    }
}
`,
        );
        const result = await runCrashConfiguration(["-File", payload]);
        assert.equal(result.code, 0, result.output);
        const evidence = JSON.parse(result.output);
        assert.isTrue(evidence.Enabled);
        assert.isTrue(evidence.BackupUnchanged);
        assert.equal(evidence.DumpType, 1);
        assert.equal(evidence.DumpFolder, "D:\\original");
        assert.equal(evidence.FolderKind, "String");
        assert.isFalse(evidence.CountExists);
        assert.equal(evidence.CustomDumpFlags, 32);
        assert.isFalse(evidence.BackupExists);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("previews without side effects and preserves external WER edits on restore", async function () {
      if (process.platform !== "win32") this.skip();
      this.timeout(30_000);
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-wer-guard-"));
      const registryRoot = `Registry::HKEY_CURRENT_USER\\Software\\ZoteroAgentsCrashCaptureTests\\${path.basename(root)}`;
      const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
      try {
        const payload = path.join(root, "test.ps1");
        await writeFile(
          payload,
          `
$ErrorActionPreference = 'Stop'
. ${quote(path.resolve("scripts/zotero-native-crash-env.ps1"))}
$Script:WerKeyPath = ${quote(`${registryRoot}\\zotero.exe`)}
$Script:WerBackupPath = ${quote(path.join(root, "backup.json"))}
function Assert-WerAdministrator { throw 'wer_administrator_required' }
try {
    $null = Invoke-CrashCaptureAction -Action enable -Target Wer -WhatIf
    $previewUnchanged = -not (Test-Path -LiteralPath $Script:WerKeyPath) -and -not (Test-Path -LiteralPath $Script:WerBackupPath)
    $privilegeError = $null
    try { $null = Invoke-CrashCaptureAction -Action enable -Target Wer } catch { $privilegeError = $_.Exception.Message }
    $privilegeUnchanged = -not (Test-Path -LiteralPath $Script:WerKeyPath) -and -not (Test-Path -LiteralPath $Script:WerBackupPath)
    function Assert-WerAdministrator {}
    $null = Invoke-CrashCaptureAction -Action enable -Target Wer
    $null = New-ItemProperty -LiteralPath $Script:WerKeyPath -Name ExternalValue -PropertyType DWord -Value 42
    Set-ItemProperty -LiteralPath $Script:WerKeyPath -Name DumpType -Value 1
    $conflict = $null
    try { $null = Invoke-CrashCaptureAction -Action disable -Target Wer } catch { $conflict = $_.Exception.Message }
    $conflictPreserved = (Get-ItemPropertyValue -LiteralPath $Script:WerKeyPath -Name DumpType) -eq 1 -and (Test-Path -LiteralPath $Script:WerBackupPath)
    Set-ItemProperty -LiteralPath $Script:WerKeyPath -Name DumpType -Value 2
    $null = Invoke-CrashCaptureAction -Action disable -Target Wer
    $remaining = Get-Item -LiteralPath $Script:WerKeyPath
    [pscustomobject]@{
        PreviewUnchanged = $previewUnchanged
        PrivilegeError = $privilegeError
        PrivilegeUnchanged = $privilegeUnchanged
        Conflict = $conflict
        ConflictPreserved = $conflictPreserved
        ExternalValue = $remaining.GetValue('ExternalValue')
        ManagedValues = @($remaining.GetValueNames() | Where-Object { $_ -in 'DumpType', 'DumpCount', 'DumpFolder' }).Count
    } | ConvertTo-Json -Compress
} finally {
    if (Test-Path -LiteralPath ${quote(registryRoot)}) {
        Remove-Item -LiteralPath ${quote(registryRoot)} -Recurse -Force
    }
}
`,
        );
        const result = await runCrashConfiguration(["-File", payload]);
        assert.equal(result.code, 0, result.output);
        const evidence = JSON.parse(
          result.output.trim().split(/\r?\n/).at(-1)!,
        );
        assert.isTrue(evidence.PreviewUnchanged);
        assert.equal(evidence.PrivilegeError, "wer_administrator_required");
        assert.isTrue(evidence.PrivilegeUnchanged);
        assert.equal(evidence.Conflict, "wer_configuration_conflict");
        assert.isTrue(evidence.ConflictPreserved);
        assert.equal(evidence.ExternalValue, 42);
        assert.equal(evidence.ManagedValues, 0);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("enables Mozilla full dumps only for the captured Zotero child", function () {
      const source = {
        KEEP: "yes",
        MOZ_CRASHREPORTER_DISABLE: "1",
      } as NodeJS.ProcessEnv;
      const captured = buildZoteroNativeCrashEnvironment(source);

      assert.deepInclude(captured, {
        KEEP: "yes",
        MOZ_CRASHREPORTER: "1",
        MOZ_CRASHREPORTER_NO_REPORT: "1",
        MOZ_CRASHREPORTER_FULLDUMP: "1",
      });
      assert.notProperty(captured, "MOZ_CRASHREPORTER_DISABLE");
      assert.notProperty(source, "MOZ_CRASHREPORTER");
    });

    it("collects only dump artifacts created after the session baseline", function () {
      const selected = selectNewCrashArtifactNames(
        new Set(["old.dmp", "old.extra"]),
        ["old.dmp", "old.extra", "new.dmp", "new.extra", "notes.txt"],
      );

      assert.deepEqual(selected, ["new.dmp", "new.extra"]);
    });

    it("whitelists CDB evidence without leaking paths or arbitrary extra fields", function () {
      const evidence = parseCdbCrashEvidence(
        [
          "EXCEPTION_CODE: (NTSTATUS) 0xc0000005",
          "MODULE_NAME: xul",
          "IMAGE_NAME: xul.dll",
          "FAILURE_BUCKET_ID: NULL_POINTER_READ_c0000005_xul.dll!GraphOwner::close",
          "===FAULTING_STACK===",
          "00 00000000`0012f000 00007ffa`12345678 xul!GraphOwner::close+0x2a",
          "===ALL_THREADS===",
          ".  0  Id: 1234.5678 Suspend: 0 Teb: 00000000 Unfrozen",
          "00 00000000`0012f000 00007ffa`12345678 xul!GraphOwner::close+0x2a",
          "   1  Id: 1234.9999 Suspend: 0 Teb: 00000000 Unfrozen",
          "00 00000000`0022f000 00007ffa`87654321 ntdll!NtWaitForSingleObject+0x14",
          "C:\\Users\\person\\private-source.cpp:42 token=secret-value",
        ].join("\n"),
        {
          ProcessType: "main",
          BuildID: "20260826142222",
          URL: "https://secret.invalid/paper",
          Comments: "token=secret-value",
        },
      );
      const serialized = JSON.stringify(evidence);

      assert.equal(evidence.exceptionCode, "0xc0000005");
      assert.equal(evidence.faultingModule, "xul.dll");
      assert.equal(evidence.processType, "main");
      assert.lengthOf(evidence.threads, 2);
      assert.notInclude(serialized, "C:\\Users");
      assert.notInclude(serialized, "secret.invalid");
      assert.notInclude(serialized, "secret-value");
    });

    it("analyzes a new dump offline when online symbols fail", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-native-crash-"));
      const workspace = path.join(root, "workspace");
      const profile = path.join(workspace, "profile");
      const minidumps = path.join(profile, "minidumps");
      const privateRoot = path.join(root, "private");
      const summaryPath = path.join(workspace, "summary.json");
      const cdbPath = path.join(root, "cdb.exe");
      let cdbCalls = 0;
      try {
        await Promise.all([
          mkdir(minidumps, { recursive: true }),
          mkdir(privateRoot, { recursive: true }),
          writeFile(cdbPath, "fake"),
        ]);
        await writeFile(path.join(minidumps, "old.dmp"), "old");
        const capture = await startZoteroNativeCrashCapture({
          profileDir: profile,
          privateRoot,
          publicSummaryPath: summaryPath,
          zoteroBinaryPath: path.join(root, "zotero.exe"),
          workspaceRoot: workspace,
          cdbPath,
          settleMs: 0,
          runCdb: async ({ symbolMode }) => {
            cdbCalls++;
            assert.equal(symbolMode, cdbCalls === 1 ? "online" : "offline");
            return {
              exitCode: cdbCalls === 1 ? 1 : 0,
              output: [
                "EXCEPTION_CODE: (NTSTATUS) 0xc0000005",
                "IMAGE_NAME: xul.dll",
                "===FAULTING_STACK===",
                "00 00000000`0012f000 00007ffa`12345678 xul!close+0x2a",
                "===ALL_THREADS===",
                ".  0  Id: 1.2 Suspend: 0 Teb: 0 Unfrozen",
                "00 00000000`0012f000 00007ffa`12345678 xul!close+0x2a",
                "===MODULES===",
              ].join("\n"),
            };
          },
        });
        await writeFile(path.join(minidumps, "new.dmp"), "private-memory");
        await writeFile(
          path.join(minidumps, "new.extra"),
          JSON.stringify({
            ProcessType: "main",
            BuildID: "20260826142222",
            URL: "https://secret.invalid",
          }),
        );

        const summary = await capture.finish();
        const publicText = await readFile(summaryPath, "utf8");
        const privateSessions = await readdir(privateRoot);

        assert.equal(summary.status, "crash_captured");
        assert.equal(cdbCalls, 2);
        assert.include(
          summary.crashes[0].evidenceGaps,
          "online_symbols_unavailable",
        );
        assert.equal(summary.dumpCount, 1);
        assert.notInclude(await readdir(minidumps), "new.dmp");
        assert.include(await readdir(minidumps), "old.dmp");
        assert.notInclude(publicText, "private-memory");
        assert.notInclude(publicText, "secret.invalid");
        assert.lengthOf(privateSessions, 1);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("fails closed with a public capture-incomplete summary when CDB is missing", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-native-crash-"));
      const workspace = path.join(root, "workspace");
      const profile = path.join(workspace, "profile");
      const summaryPath = path.join(workspace, "summary.json");
      try {
        await mkdir(profile, { recursive: true });
        let failure: unknown;
        try {
          await startZoteroNativeCrashCapture({
            profileDir: profile,
            privateRoot: path.join(root, "private"),
            publicSummaryPath: summaryPath,
            zoteroBinaryPath: path.join(root, "zotero.exe"),
            workspaceRoot: workspace,
            cdbPath: path.join(root, "missing-cdb.exe"),
            env: {},
          });
        } catch (error) {
          failure = error;
        }
        assert.match(String(failure), /zotero_native_crash_cdb_unavailable/);
        const summary = JSON.parse(await readFile(summaryPath, "utf8"));
        assert.equal(summary.status, "capture_incomplete");
        assert.deepEqual(summary.evidenceGaps, ["cdb_unavailable"]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });

  it("routes the full E2E domain without adding it to ordinary suites", function () {
    assert.equal(normalizeTestDomain("e2e"), "e2e");
    assert.deepEqual(resolveTestEntries("e2e", "full"), [
      "tests/zotero/setup",
      "tests/zotero/e2e/full",
    ]);
    assert.notInclude(resolveTestEntries("all", "full") as string[], "e2e");
  });

  it("keeps the shared System E2E runtime alive until suite teardown", function () {
    assert.isFalse(shouldRunPerTestSharedTeardown("", "e2e"));
    assert.isFalse(
      shouldRunPerTestSharedTeardown(
        "tests/zotero/e2e/full/301-system-e2e-foundation.zotero.test.ts",
      ),
    );
    assert.isTrue(
      shouldRunPerTestSharedTeardown(
        "tests/zotero/core/example.zotero.test.ts",
      ),
    );
  });

  describe("Zotero display environment", function () {
    it("uses Xvfb without native headless on display-less Linux", function () {
      const linux = applyZoteroTestHeadlessEnvironment(
        { MOZ_HEADLESS: "1" },
        "linux",
      );
      assert.isTrue(resolveZoteroTestDisplayMode("linux", linux).needsXvfb);
      assert.isUndefined(linux.MOZ_HEADLESS);
      assert.equal(
        applyZoteroTestHeadlessEnvironment({}, "win32").MOZ_HEADLESS,
        "1",
      );
    });

    it("runs headless by default on every platform", function () {
      assert.isTrue(resolveZoteroTestDisplayMode("linux", {}).headless);
      assert.isTrue(resolveZoteroTestDisplayMode("win32", {}).headless);
      assert.isTrue(resolveZoteroTestDisplayMode("darwin", {}).headless);
    });

    it("lets the environment opt out of headless mode", function () {
      for (const value of ["0", "false", "no", "off"]) {
        const mode = resolveZoteroTestDisplayMode("win32", {
          [ZOTERO_TEST_HEADLESS_ENV]: value,
        });
        assert.isFalse(mode.headless, `expected ${value} to disable headless`);
        assert.isFalse(mode.needsXvfb);
      }
      assert.isTrue(
        resolveZoteroTestDisplayMode("win32", {
          [ZOTERO_TEST_HEADLESS_ENV]: "1",
        }).headless,
      );
    });

    it("only prepares Xvfb on a display-less Linux host", function () {
      assert.isTrue(resolveZoteroTestDisplayMode("linux", {}).needsXvfb);
      assert.isFalse(
        resolveZoteroTestDisplayMode("linux", { DISPLAY: ":0" }).needsXvfb,
      );
      assert.isFalse(
        resolveZoteroTestDisplayMode("linux", {
          WAYLAND_DISPLAY: "wayland-0",
        }).needsXvfb,
      );
      assert.isFalse(resolveZoteroTestDisplayMode("win32", {}).needsXvfb);
      assert.isFalse(resolveZoteroTestDisplayMode("darwin", {}).needsXvfb);
    });
  });

  describe("wrapper forwarded args", function () {
    it("injects --no-watch by default for zotero test targets", function () {
      assert.deepEqual(buildForwardedTestArgs("test:zotero:cli", []), [
        "--no-watch",
      ]);
    });

    it("does not inject --no-watch when --watch is explicitly requested", function () {
      assert.deepEqual(buildForwardedTestArgs("test:zotero:cli", ["--watch"]), [
        "--watch",
      ]);
    });

    it("does not duplicate explicit exit flags for zotero test targets", function () {
      assert.deepEqual(
        buildForwardedTestArgs("test:zotero:cli", ["--exit-on-finish"]),
        ["--exit-on-finish"],
      );
      assert.deepEqual(
        buildForwardedTestArgs("test:zotero:cli", ["--no-watch"]),
        ["--no-watch"],
      );
    });

    it("injects Mocha exit for node test targets so wrapper cleanup can run", function () {
      assert.deepEqual(buildForwardedTestArgs("test:node:raw", []), ["--exit"]);
      assert.deepEqual(buildForwardedTestArgs("test:node:raw:core", []), [
        "--exit",
      ]);
    });

    it("does not duplicate explicit Mocha exit flags for node test targets", function () {
      assert.deepEqual(buildForwardedTestArgs("test:node:raw", ["--exit"]), [
        "--exit",
      ]);
      assert.deepEqual(buildForwardedTestArgs("test:node:raw", ["--no-exit"]), [
        "--no-exit",
      ]);
    });

    it("does not inject node-only flags for arbitrary non-zotero targets", function () {
      assert.deepEqual(buildForwardedTestArgs("lint:check", []), []);
    });

    it("parses wrapper cli args without losing explicit test flags", function () {
      const invocation = parseWrappedTestInvocation(
        ["test:zotero:cli", "lite", "workflow", "--watch"],
        {},
      );
      assert.equal(invocation.targetScript, "test:zotero:cli");
      assert.equal(invocation.requestedMode, "lite");
      assert.equal(invocation.requestedDomain, "workflow");
      assert.deepEqual(invocation.targetTestArgs, ["--watch"]);
      assert.isFalse(invocation.verbose);
    });

    it("consumes wrapper verbose flags into the test environment", function () {
      const invocation = parseWrappedTestInvocation(
        ["test:node:raw:core", "lite", "core", "--verbose", "--grep", "demo"],
        {},
      );
      const env = buildTestEnvironment(invocation, {});

      assert.isTrue(invocation.verbose);
      assert.deepEqual(invocation.targetTestArgs, ["--grep", "demo"]);
      assert.equal(env.ZOTERO_TEST_VERBOSE, "1");
      assert.isFalse(
        buildForwardedTestArgs(
          invocation.targetScript,
          invocation.targetTestArgs,
        ).includes("--verbose"),
      );
    });

    it("provides a temp-scoped Zotero data dir without overriding runtime root", function () {
      const invocation = parseWrappedTestInvocation(
        ["test:node:raw:core", "lite", "core"],
        {},
      );
      const env = buildTestEnvironment(invocation, {});
      const dataDir = String(env.ZOTERO_TEST_DATA_DIR || "");

      assert.include(
        dataDir,
        path.join(os.tmpdir(), "zotero-agents-test-data-"),
      );
      assert.match(dataDir.replace(/\\/g, "/"), /\/Zotero_data$/);
      assert.equal(env.ZOTERO_SKILLS_RUNTIME_ROOT, undefined);
      assert.equal(env.ZOTERO_TEST_DATA_DIR_MANAGED, "1");
    });

    it("preserves caller-provided test data dir", function () {
      const invocation = parseWrappedTestInvocation(
        ["test:node:raw:core", "lite", "core"],
        {},
      );
      const provided = path.join(os.tmpdir(), "provided-zotero-data");
      const env = buildTestEnvironment(invocation, {
        ZOTERO_TEST_DATA_DIR: provided,
      });

      assert.equal(env.ZOTERO_TEST_DATA_DIR, provided);
      assert.equal(env.ZOTERO_TEST_DATA_DIR_MANAGED, undefined);
    });

    it("propagates the selected headless backend into the spawned test environment", function () {
      const invocation = parseWrappedTestInvocation(
        ["test:node:raw:core", "lite", "core"],
        {},
      );
      const env = buildTestEnvironment(invocation, {});

      if (resolveZoteroTestDisplayMode(process.platform, env).needsXvfb) {
        assert.isUndefined(env.MOZ_HEADLESS);
      } else {
        assert.equal(env.MOZ_HEADLESS, "1");
      }
    });

    it("drains a large stderr burst when the binary is configured after wrapper setup", async function () {
      if (process.platform === "win32") this.skip();
      const root = await mkdtemp(path.join(os.tmpdir(), "zs-stderr ' "));
      const previousCwd = process.cwd();
      const previousBin = process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH;
      try {
        process.chdir(root);
        // The scaffold loads .env after the outer wrapper prepares its env.
        process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH = process.execPath;
        const initialize = scaffoldConfig.test?.hooks?.["test:init"];
        assert.isFunction(initialize);
        await (initialize as () => Promise<unknown>)();
        const child = spawn(process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH!, [
          "-e",
          'require("node:fs").writeSync(2, Buffer.alloc(1024 * 1024, 120)); console.log(JSON.stringify(process.argv.slice(1)));',
          "argument ' with spaces",
        ]);
        let stdout = "";
        child.stdout.on("data", (chunk) => (stdout += chunk));
        // Like the scaffold, leave the child's stderr pipe unread.
        const timer = setTimeout(() => child.kill("SIGKILL"), 2_000);
        try {
          const exitCode = await new Promise<number | null>(
            (resolve, reject) => {
              child.once("error", reject);
              child.once("close", resolve);
            },
          );
          assert.equal(exitCode, 0, "stderr output must not block the child");
        } finally {
          clearTimeout(timer);
        }
        assert.deepEqual(JSON.parse(stdout), ["argument ' with spaces"]);
        const stderr = await readFile(
          path.join(root, ".scaffold/zotero-stderr.log"),
        );
        assert.equal(stderr.length, 1024 * 1024);
      } finally {
        process.chdir(previousCwd);
        if (previousBin === undefined) {
          delete process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH;
        } else {
          process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH = previousBin;
        }
        await rm(root, { recursive: true, force: true });
      }
    });

    it("keeps the configured Zotero binary where no launcher can run", function () {
      assert.isUndefined(
        resolveZoteroStderrDrainLauncher({
          binPath: "C:\\Zotero\\zotero.exe",
          platform: "win32",
          root: "C:\\work",
        }),
      );
    });

    it("resolves the System E2E scaffold tree from the run-local data dir", function () {
      const scaffold = path.resolve("/run/e2e-1/.scaffold/test");
      assert.equal(
        resolveSystemE2EScaffoldRoot({
          ZOTERO_TEST_DATA_DIR: path.join(scaffold, "data"),
        }),
        scaffold,
      );
      assert.equal(
        resolveSystemE2EScaffoldRoot({
          ZOTERO_TEST_DATA_DIR: "/tmp/zotero-agents-test-data-9/Zotero_data",
          ZOTERO_TEST_DATA_DIR_MANAGED: "1",
        }),
        path.resolve(".scaffold/test"),
      );
      assert.equal(
        resolveSystemE2EScaffoldRoot({}),
        path.resolve(".scaffold/test"),
      );
    });

    it("publishes the System E2E run marker into the profile before launch", function () {
      assert.deepEqual(resolveSystemE2ETestPrefs({}), {});
      assert.deepEqual(
        resolveSystemE2ETestPrefs({
          [SYSTEM_E2E_EVENT_URL_ENV]: "http://127.0.0.1:43210/events",
        }),
        {
          [SYSTEM_E2E_EVENT_URL_PREF]: "http://127.0.0.1:43210/events",
          [SYSTEM_E2E_LITERATURE_MIGRATION_MARKER_PREF]: JSON.stringify({
            addonVersion: pkg.version,
            definitionVersion: LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
            libraryId: 1,
          }),
        },
      );
    });

    it("uses repository skills in the isolated offline System E2E profile", function () {
      const workflowDir = path.resolve("workflows_builtin");
      const skillPref = `${pkg.config.prefsPrefix}.skillDir`;
      const env = {
        [SYSTEM_E2E_EVENT_URL_ENV]: "http://127.0.0.1:43210/events",
        ZOTERO_TEST_WORKFLOW_DIR: workflowDir,
      };
      assert.equal(
        resolveSystemE2ETestPrefs(env)[skillPref],
        path.resolve("skills_builtin"),
      );
      assert.isUndefined(
        resolveSystemE2ETestPrefs({ ...env, ZOTERO_WORKFLOW_E2E_MODE: "live" })[
          skillPref
        ],
      );
    });

    it("suppresses first-run UI and automatic updates in test profiles", function () {
      assert.isFalse(
        ZOTERO_TEST_FIRST_RUN_PREFS["extensions.zotero.firstRun2"],
      );
      assert.isFalse(
        ZOTERO_TEST_FIRST_RUN_PREFS["extensions.zotero.firstRunGuidance"],
      );
      assert.isFalse(
        ZOTERO_TEST_FIRST_RUN_PREFS[
          "extensions.zotero.firstRunGuidanceShown.readAloud"
        ],
      );
      assert.isFalse(ZOTERO_TEST_FIRST_RUN_PREFS["app.update.auto"]);
      assert.isFalse(ZOTERO_TEST_FIRST_RUN_PREFS["app.update.enabled"]);
      assert.isFalse(ZOTERO_TEST_FIRST_RUN_PREFS["extensions.update.enabled"]);
    });

    it("strips headless mode from the spawned environment on opt out", function () {
      const invocation = parseWrappedTestInvocation(
        ["test:node:raw:core", "lite", "core"],
        {},
      );
      const env = buildTestEnvironment(invocation, {
        [ZOTERO_TEST_HEADLESS_ENV]: "0",
        MOZ_HEADLESS: "1",
      });

      assert.equal(env.MOZ_HEADLESS, undefined);
    });

    it("uses an OS-assigned mock SkillRunner port by default", function () {
      assert.equal(resolveMockSkillRunnerPort({}), "0");
    });

    it("allows callers to pin the mock SkillRunner port", function () {
      assert.equal(
        resolveMockSkillRunnerPort({ ZOTERO_MOCK_SKILLRUNNER_PORT: "18030" }),
        "18030",
      );
      assert.equal(
        resolveMockSkillRunnerPort({ ZOTERO_MOCK_SKILLRUNNER_PORT: "invalid" }),
        "0",
      );
    });

    it("injects the resolved mock SkillRunner endpoint into target tests", function () {
      const env = buildMockSkillRunnerEndpointEnvironment(
        { ZOTERO_TEST_MODE: "full" },
        "http://127.0.0.1:49152",
      );

      assert.equal(env.ZOTERO_TEST_MODE, "full");
      assert.equal(
        env.ZOTERO_TEST_SKILLRUNNER_ENDPOINT,
        "http://127.0.0.1:49152",
      );
    });

    it("projects only Mocha failure details while preserving all failures and ANSI", function () {
      const output = [
        "\u001b[32m  ✔ passing case\u001b[0m",
        "\u001b[31m  1) first failing case\u001b[0m",
        "\u001b[32m  ✔ another passing case\u001b[0m",
        "\u001b[31m  2) second failing case\u001b[0m",
        "",
        "\u001b[31m  2 failing\u001b[0m",
        "",
        "\u001b[0m  1) first failing case:",
        "     AssertionError: first failure",
        "      + expected - actual",
        "",
        "\u001b[0m  2) second failing case:",
        "     Error: second failure",
      ].join("\n");

      const projected = extractMochaFailureOutput(output);

      assert.include(projected, "2 failing");
      assert.include(projected, "first failing case:");
      assert.include(projected, "second failing case:");
      assert.include(projected, "AssertionError: first failure");
      assert.notInclude(projected, "passing case");
      assert.notInclude(projected, "another passing case");
      assert.include(projected, `${String.fromCharCode(27)}[`);
    });

    it("preserves child diagnostics when no Mocha failure epilogue exists", function () {
      const output = "Error: test child failed before Mocha started\n";

      assert.equal(extractMochaFailureOutput(output), output.trimEnd());
    });

    it("enables shard colors by default while preserving an explicit override", function () {
      const env = buildShardEnv("node-core", "/tmp/node-test-shards", {
        ZOTERO_TEST_MODE: "full",
      });
      const overridden = buildShardEnv("node-core", "/tmp/node-test-shards", {
        FORCE_COLOR: "0",
      });

      assert.equal(env.FORCE_COLOR, "1");
      assert.equal(
        env.ZOTERO_TEST_DATA_DIR,
        path.join("/tmp/node-test-shards", "node-core", "Zotero_data"),
      );
      assert.equal(overridden.FORCE_COLOR, "0");
    });

    it("gives child runtimes canonical temp paths when the launcher uses an alias", async function () {
      const root = await mkdtemp(path.join(os.tmpdir(), "node-shard-temp-"));
      try {
        const physical = path.join(root, "physical");
        const alias = path.join(root, "alias");
        await mkdir(physical);
        await symlink(
          physical,
          alias,
          process.platform === "win32" ? "junction" : "dir",
        );
        const launchTemp =
          process.platform === "win32"
            ? execFileSync(
                "cmd.exe",
                ["/d", "/c", `for %I in ("${physical}") do @echo %~sI`],
                { encoding: "utf8", windowsVerbatimArguments: true },
              ).trim()
            : alias;
        const output = execFileSync(
          process.execPath,
          [
            "--import",
            "tsx",
            "--input-type=module",
            "-e",
            `import { buildShardEnv } from "./scripts/run-node-test-shards.ts";
             import { spawnSync } from "node:child_process";
             const child = spawnSync(process.execPath, ["-p", "require('os').tmpdir()"], {
               env: buildShardEnv("probe", process.cwd()), encoding: "utf8"
             });
             if (child.status !== 0) throw child.error || new Error(child.stderr);
             process.stdout.write(child.stdout);`,
          ],
          {
            cwd: process.cwd(),
            env: {
              ...process.env,
              TMPDIR: launchTemp,
              TEMP: launchTemp,
              TMP: launchTemp,
            },
            encoding: "utf8",
          },
        );
        assert.equal(path.resolve(output.trim()), await realpath(physical));
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });

  describe("mock Zotero data directory", function () {
    it("defaults DataDirectory to the temp-scoped test root", function () {
      const runtime = globalThis as {
        Zotero?: { DataDirectory?: { dir?: string } };
      };
      const dataDir = String(runtime.Zotero?.DataDirectory?.dir || "");

      assert.isNotEmpty(dataDir);
      assert.include(
        path.resolve(dataDir).toLowerCase(),
        path.resolve(os.tmpdir()).toLowerCase(),
      );
      assert.notEqual(
        path.basename(path.dirname(dataDir)).toLowerCase(),
        "zotero-agents",
      );
    });

    it("still allows tests to override DataDirectory and runtime root", function () {
      const runtime = globalThis as {
        Zotero?: { DataDirectory?: { dir?: string } };
      };
      const previousDataDirectory = runtime.Zotero?.DataDirectory;
      const previousRuntimeRoot = process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
      const overrideDir = path.join(os.tmpdir(), "override-zotero-data");
      try {
        if (runtime.Zotero) {
          runtime.Zotero.DataDirectory = { dir: overrideDir };
        }
        process.env.ZOTERO_SKILLS_RUNTIME_ROOT = "D:\\ExplicitRuntime";

        assert.equal(runtime.Zotero?.DataDirectory?.dir, overrideDir);
        assert.equal(
          process.env.ZOTERO_SKILLS_RUNTIME_ROOT,
          "D:\\ExplicitRuntime",
        );
      } finally {
        if (runtime.Zotero) {
          runtime.Zotero.DataDirectory = previousDataDirectory;
        }
        if (typeof previousRuntimeRoot === "undefined") {
          delete process.env.ZOTERO_SKILLS_RUNTIME_ROOT;
        } else {
          process.env.ZOTERO_SKILLS_RUNTIME_ROOT = previousRuntimeRoot;
        }
      }
    });
  });

  describe("toolkit diagnostics", function () {
    it("suppresses third-party patch traces unless verbose diagnostics are enabled", function () {
      const originalGroup = console.group;
      const originalGroupCollapsed = console.groupCollapsed;
      const originalGroupEnd = console.groupEnd;
      const originalTrace = console.trace;
      const runtime = globalThis as {
        Zotero?: { Utilities?: { randomString?: () => string } };
      };
      const originalUtilities = runtime.Zotero?.Utilities;
      let groupCalls = 0;
      let traceCalls = 0;
      console.group = (() => {
        groupCalls += 1;
      }) as typeof console.group;
      console.groupCollapsed = (() => {
        groupCalls += 1;
      }) as typeof console.groupCollapsed;
      console.groupEnd = (() => undefined) as typeof console.groupEnd;
      console.trace = (() => {
        traceCalls += 1;
      }) as typeof console.trace;
      setDiagnosticVerboseOverrideForTests(false);
      if (runtime.Zotero) {
        runtime.Zotero.Utilities = {
          ...runtime.Zotero.Utilities,
          randomString: () => "mock-random-string",
        };
      }
      try {
        try {
          createZToolkit();
        } catch {
          // The node mock does not implement every window-manager API that the
          // full toolkit initializes; this test only covers constructor logging.
        }
      } finally {
        setDiagnosticVerboseOverrideForTests();
        if (runtime.Zotero) {
          runtime.Zotero.Utilities = originalUtilities;
        }
        console.group = originalGroup;
        console.groupCollapsed = originalGroupCollapsed;
        console.groupEnd = originalGroupEnd;
        console.trace = originalTrace;
      }

      assert.equal(groupCalls, 0);
      assert.equal(traceCalls, 0);
    });
  });

  describe("generated runner patch", function () {
    it("patches runner html with fail-detail diagnostics", function () {
      const patched = patchZoteroTestRunnerHtml(SAMPLE_HTML);
      assert.include(patched, "ZOTERO_SKILLS_DIAGNOSTIC_PATCH_V1");
      assert.include(patched, 'kind: "zotero-test-fail-detail"');
      assert.include(patched, 'kind: "zotero-test-console-error"');
      assert.include(patched, "window.onunhandledrejection");
      assert.include(patched, "__zsScheduleProgressEvent");
      assert.include(patched, "__zsAppendMochaOutput(str);");
      assert.notInclude(patched, "&&");
      assert.include(patched, "&amp;&amp;");
    });

    it("mirrors reporter events to the runner-owned manifest sink", function () {
      const patched = patchZoteroTestRunnerHtml(SAMPLE_HTML, {
        systemE2EEventUrl: "http://127.0.0.1:43210/events",
      });
      assert.include(patched, "http://127.0.0.1:43210/events");
      assert.include(
        patched,
        "extensions.zotero-agents.test.systemE2EEventUrl",
      );
      assert.include(patched, "Services.prefs.setStringPref");
      assert.include(patched, "__zsMirrorSystemE2EEvent(data)");
      assert.notInclude(patched, "runtimeLogTail:");
    });

    it("removes heavyweight console object logging and innerText rewrites", function () {
      const patched = patchZoteroTestRunnerHtml(SAMPLE_HTML);
      assert.notInclude(patched, 'console.log("suite", suite)');
      assert.notInclude(patched, 'console.log("pass", test)');
      assert.notInclude(patched, 'console.log("fail", test, error)');
      assert.notInclude(patched, "innerText +=");
      assert.include(patched, "appendData");
      assert.include(
        patched,
        '<div id="mocha" style="white-space: pre-wrap; overflow-wrap: anywhere;"></div>',
      );
    });

    it("is idempotent when patching the same html twice", function () {
      const once = patchZoteroTestRunnerHtml(SAMPLE_HTML);
      const twice = patchZoteroTestRunnerHtml(once);
      assert.equal(twice, once);
    });

    it("fails fast when patch anchors are missing", function () {
      assert.throws(
        () => patchZoteroTestRunnerHtml("<html><body></body></html>"),
        /anchor not found/,
      );
    });

    it("patches generated index.xhtml in place", async function () {
      const root = await mkdtemp(
        path.join(os.tmpdir(), "zotero-test-runner-patch-"),
      );
      const runnerPath = path.join(
        root,
        ".scaffold",
        "test",
        "resource",
        "content",
        "index.xhtml",
      );
      await mkdir(path.dirname(runnerPath), { recursive: true });
      await writeFile(runnerPath, SAMPLE_HTML, "utf8");

      const patchedPath = await patchGeneratedZoteroTestRunner(root);
      const patched = await readFile(patchedPath, "utf8");

      assert.equal(patchedPath, runnerPath);
      assert.include(patched, "ZOTERO_SKILLS_DIAGNOSTIC_PATCH_V1");
    });
  });
});

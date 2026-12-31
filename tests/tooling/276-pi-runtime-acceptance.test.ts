import { assert } from "chai";
import { PI_RUNTIME_VERSION } from "../../src/config/piRuntimeBuild";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createWorkflowArchiveApi } from "../../src/workflows/archive";
import {
  buildPiAcceptanceReport,
  piEvidenceScope,
  resolvePiPlan,
  requiredPiEvidence,
  renderPiAcceptanceMarkdown,
  compatibilityPiEvidence,
  performancePiEvidence,
  collectPiCandidate,
  type PiAcceptanceCandidate,
  type PiAcceptanceEvidence,
} from "../../scripts/check-pi-runtime-acceptance";
import {
  PI_CAPACITY_PHASE_MIN_MS,
  validatePiCapacityPerformanceRecord,
  type PiCapacityPerformanceRecord,
} from "../../tests/zotero/performanceProbeDigest";
import {
  createCompatibilityReceipt,
  loadCompatibilityManifest,
} from "../../scripts/zotero-compatibility-fixture";

const candidate: PiAcceptanceCandidate = {
  sourceCommit: "a".repeat(40),
  dirty: false,
  xpiSha256: "b".repeat(64),
  version: "0.10.0",
  capacity: 12,
};
const loadManifest = () =>
  loadCompatibilityManifest("tests/zotero/compatibility-matrix.json");

describe("Pi runtime acceptance", () => {
  it("combines only matching host domains and complete case inventories, retaining newer failures", async () => {
    const manifest = await loadManifest();
    const host = manifest.targets.find((x) => x.policy.mainBehavior)!;
    const id = "compatibility:" + host.id + ":full";
    const entries: PiAcceptanceEvidence[] = [];
    const add = (
      domain: "core" | "ui" | "workflow",
      status: "passed" | "failed",
      cases?: { expected: string[]; passed: string[]; failed: string[] },
    ) =>
      entries.push({
        id,
        candidate,
        artifact: "run.json",
        environment: host.id + " " + host.version,
        recordedAt: new Date(1000 * entries.length).toISOString(),
        status,
        behavior: [{ domain, status, cases }],
      });
    const state = () =>
      buildPiAcceptanceReport(candidate, manifest, entries).items.find(
        (i) => i.id === id,
      )!.status;
    add("ui", "passed");
    add("workflow", "passed");
    add("core", "failed", {
      expected: ["a", "b", "c"],
      passed: ["a"],
      failed: ["b"],
    });
    add("core", "passed", {
      expected: ["a", "b", "c"],
      passed: ["b"],
      failed: [],
    });
    assert.notEqual(state(), "passed");
    add("core", "passed", {
      expected: ["a", "b", "c"],
      passed: ["c"],
      failed: [],
    });
    entries.at(-1)!.candidate = { ...candidate, xpiSha256: "1".repeat(64) };
    assert.notEqual(state(), "passed");
    entries.at(-1)!.candidate = candidate;
    assert.equal(state(), "passed");
    add("core", "failed", {
      expected: ["a", "b", "c"],
      passed: [],
      failed: ["b"],
    });
    assert.equal(state(), "failed");
    add("core", "passed", { expected: ["b"], passed: ["b"], failed: [] });
    assert.notEqual(state(), "passed");
    add("core", "passed");
    assert.equal(state(), "passed");
    assert.isEmpty(
      requiredPiEvidence(manifest).filter(
        (x) =>
          x.blocking &&
          (x.id.startsWith("performance:") || x.id === "capacity-selection"),
      ),
    );
  });
  it("limits reuse to independent paths and unions mixed risks", () => {
    const labels = "src/modules/workflow/settings/zoteroAgentSettingsLabels.ts";
    const access =
      "src/modules/workflow/settings/zoteroAgentSettingsPiAccess.ts";
    assert.equal(
      piEvidenceScope(["README.md", "docs/dev/guide.md"]),
      "ordinary",
    );
    assert.equal(piEvidenceScope([labels]), "presentation");
    assert.equal(piEvidenceScope([access, labels]), "settings");
    for (const risk of [
      "src/modules/piRuntimeLifecycle.ts",
      "package-lock.json",
      "tests/zotero/performanceProbeDigest.ts",
      "unknown",
    ]) {
      assert.equal(piEvidenceScope([labels, risk]), "full");
    }
  });

  const finalPerformanceRecord = (
    overrides: Partial<PiCapacityPerformanceRecord> = {},
  ): PiCapacityPerformanceRecord => {
    const { capacity: capacityOverride, workload, ...rest } = overrides;
    return {
      kind: "performance",
      probe: "pi-runtime-capacity",
      stage: "final",
      target: { platform: "linux", zoteroMajor: 10 },
      candidate: {
        commit: candidate.sourceCommit,
        xpiSha256: candidate.xpiSha256,
      },
      capacity: { total: candidate.capacity, background: 10 },
      workload: {
        capacity: { total: 6, background: 5 },
        forcedGc: false,
        mixedForeground: 9,
        mixedBackground: 36,
        maxActive: 6,
      },
      phases: [
        { phase: "warmup", durationMs: PI_CAPACITY_PHASE_MIN_MS.warmup },
        { phase: "idle", durationMs: PI_CAPACITY_PHASE_MIN_MS.idle },
        { phase: "mixed", durationMs: PI_CAPACITY_PHASE_MIN_MS.mixed },
        { phase: "settle", durationMs: PI_CAPACITY_PHASE_MIN_MS.settle },
      ],
      measurements: {
        lag: { sampleCount: 120, p95Ms: 20, maxMs: 50 },
        rss: {
          supported: true,
          baselineBytes: 100_000_000,
          peakBytes: 120_000_000,
          settledBytes: 110_000_000,
          peakDeltaBytes: 20_000_000,
          settledDeltaBytes: 10_000_000,
        },
        load: { dispatched: 120, completed: 120, unexplainedFailures: 0 },
        admission: {
          sampleCount: 30,
          foregroundMaxMs: 250,
          overCapacityAdmissions: 0,
        },
        completeness: {
          expected: 120,
          observed: 120,
          missing: 0,
          starved: false,
        },
      },
      violations: [],
      passed: true,
      ...rest,
      ...(capacityOverride ? { capacity: capacityOverride } : {}),
      ...(workload ? { workload } : {}),
    };
  };

  it("keeps baseline identity separate and never covers a fresh failure", async () => {
    const manifest = await loadManifest();
    const baseline = {
      ...candidate,
      version: "0.9.9",
      sourceCommit: "c".repeat(40),
      xpiSha256: "d".repeat(64),
    };
    const failure = performancePiEvidence(
      finalPerformanceRecord(),
      candidate,
      "perf.json",
    );
    failure.status = "failed";
    const ordinary = buildPiAcceptanceReport(candidate, manifest, [failure], {
      scope: "ordinary",
      baseline,
    });
    assert.deepEqual(ordinary.plan.baseline, baseline);
    const item = (id: string) => ordinary.items.find((x) => x.id === id)!;
    assert.equal(item(failure.id).status, "failed");
    assert.equal(item("performance:windows-x64").status, "missing");
    assert.isEmpty(item("capacity-selection").attempts);
    assert.equal(item("capacity-selection").status, "missing");
    for (const x of ordinary.items.filter(
      (x) =>
        x.id.endsWith(":full") ||
        x.id.includes(":xpi-") ||
        x.id === "bundle" ||
        x.id.startsWith("local:"),
    ))
      assert.equal(x.status, "missing");
    for (const scope of ["presentation", "settings"] as const) {
      const { items } = buildPiAcceptanceReport(candidate, manifest, [], {
        scope,
        baseline,
      });
      assert.deepEqual(
        items.filter((x) => x.source === "baseline").map((x) => x.id),
        [
          ...(scope === "presentation"
            ? items.filter((x) => x.id.startsWith("manual:")).map((x) => x.id)
            : []),
        ],
      );
    }
  });

  it("requires an original full pass even if a supplied summary claims success", async () => {
    const manifest = await loadManifest();
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-plan-"));
    try {
      const summary = buildPiAcceptanceReport(candidate, manifest, []);
      const next = {
        ...candidate,
        version: "0.10.1",
        sourceCommit: "b".repeat(40),
      };
      const file = path.join(root, "summary.json");
      for (const report of [
        { ...summary, accepted: true, items: [] },
        {
          ...summary,
          accepted: true,
          plan: { scope: "ordinary", baseline: candidate },
        },
      ]) {
        await fs.writeFile(file, JSON.stringify(report));
        assert.equal((await resolvePiPlan(next, manifest, root)).scope, "full");
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("requires the 12-slot final XPI to prove six simultaneous workload slots", () => {
    const record = finalPerformanceRecord();
    assert.isTrue(validatePiCapacityPerformanceRecord(record).valid);
    assert.isFalse(
      validatePiCapacityPerformanceRecord({
        ...record,
        workload: { ...record.workload, maxActive: 5 },
      }).valid,
    );
    assert.isFalse(
      validatePiCapacityPerformanceRecord({
        ...record,
        workload: {
          ...record.workload,
          capacity: { total: 8, background: 6 },
        },
      }).valid,
    );
    assert.isFalse(
      validatePiCapacityPerformanceRecord({
        ...record,
        capacity: { total: 8, background: 6 },
      }).valid,
    );
  });

  it("requires installed catalog and development cleanup on every behavior host", async () => {
    const manifest = await loadManifest();
    const report = buildPiAcceptanceReport(candidate, manifest, []);
    for (const host of manifest.targets.filter(
      (target) => target.policy.mainBehavior,
    )) {
      for (const kind of ["catalog", "development-cleanup"]) {
        const item = report.items.find(
          (entry) => entry.id === `compatibility:${host.id}:${kind}`,
        );
        assert.exists(item);
        assert.equal(item!.blocking, host.policy.blocking);
        assert.equal(item!.status, "missing");
      }
    }
    assert.isFalse(report.accepted);
  });
  it("requires ChatGPT completed, usage, continuation and search evidence in the live inventory", async () => {
    const manifest = await loadManifest();
    const ids = requiredPiEvidence(manifest).map((item) => item.id);
    assert.include(ids, "manual:chatgpt-lifecycle");
    assert.include(ids, "manual:openai-web-chatgpt");
    assert.notInclude(ids, "manual:codex-lifecycle");
    const evidence: PiAcceptanceEvidence = {
      id: "manual:chatgpt-lifecycle",
      candidate,
      status: "passed",
      recordedAt: "2026-10-04T00:00:00Z",
      environment: "controlled",
      artifact: "receipts/chatgpt.json",
      confirmer: "maintainer",
      manual: {
        zoteroMajor: 10,
        observed: [
          "login",
          "streaming",
          "refresh-or-reuse",
          "logout",
          "unavailable-after-clear",
          "reconnect",
        ],
        sourceEvidence: ["receipts/chatgpt-observations.json"],
      },
    };
    const status = () =>
      buildPiAcceptanceReport(candidate, manifest, [evidence]).items.find(
        (item) => item.id === evidence.id,
      )!.status;
    assert.equal(status(), "failed");
    evidence.manual!.observed.push(
      "discovery",
      "function-continuation",
      "actual-completed",
      "actual-usage",
    );
    assert.equal(status(), "failed");
    evidence.manual!.observed.push("scope-plan-state");
    assert.equal(status(), "passed");
  });
  it("validates formal catalog observations against the actual matrix host and fixed candidate", async () => {
    const manifest = await loadManifest();
    const host = manifest.targets.find((target) => target.policy.mainBehavior)!;
    const evidence: PiAcceptanceEvidence = {
      id: `compatibility:${host.id}:catalog`,
      candidate,
      status: "passed",
      recordedAt: "2026-10-05T00:00:00Z",
      environment: "controlled",
      artifact: "receipts/catalog.json",
      installed: {
        hostId: host.id,
        hostVersion: host.version,
        formalXpi: true,
        observed: [
          "official-http",
          "new-model",
          "new-turn-metadata",
          "active-turn-frozen",
          "unknown-capabilities",
          "binding-preserved",
          "seed-cache",
          "update-failure-recovery",
          "account-isolation",
          "late-result-rejected",
          "main-usage",
          "compaction-usage",
          "title-usage",
          "history-usage-frozen",
        ],
        catalog: {
          runtimeVersion: PI_RUNTIME_VERSION,
          revisionA: "snapshot-a",
          revisionB: "snapshot-b",
          unchangedXpi: true,
        },
      },
    };
    const item = () =>
      buildPiAcceptanceReport(candidate, manifest, [evidence]).items.find(
        (entry) => entry.id === evidence.id,
      )!;
    assert.equal(item().status, "passed");
    for (const patch of [
      { formalXpi: false },
      { hostVersion: "0.0.0" },
      { hostId: "another-host" },
      { observed: ["official-http"] },
      {
        observed: evidence.installed!.observed.filter(
          (fact) => fact !== "compaction-usage",
        ),
      },
      { catalog: undefined },
      { catalog: { ...evidence.installed!.catalog!, revisionB: "snapshot-a" } },
      { catalog: { ...evidence.installed!.catalog!, unchangedXpi: false } },
      {
        catalog: { ...evidence.installed!.catalog!, runtimeVersion: "0.80.7" },
      },
    ]) {
      const original = evidence.installed;
      evidence.installed = { ...original!, ...patch };
      assert.equal(item().status, "failed");
      evidence.installed = original;
    }
    const original = evidence.installed;
    evidence.installed = undefined;
    assert.equal(item().status, "failed");
    evidence.installed = original;
    assert.deepEqual(item().attempts[0].installed, original);
  });
  it("requires two installed cleanup startups and preserved owners and effects", async () => {
    const manifest = await loadManifest();
    const host = manifest.targets.find((target) => target.policy.mainBehavior)!;
    const evidence: PiAcceptanceEvidence = {
      id: `compatibility:${host.id}:development-cleanup`,
      candidate,
      status: "passed",
      recordedAt: "2026-10-05T00:00:00Z",
      environment: "controlled",
      artifact: "receipts/development-cleanup.json",
      installed: {
        hostId: host.id,
        hostVersion: host.version,
        formalXpi: true,
        observed: [
          "retired-credentials-removed",
          "retired-configuration-removed",
          "retired-cache-removed",
          "retired-defaults-removed",
          "other-configuration-preserved",
          "other-defaults-preserved",
          "history-preserved",
          "workspace-preserved",
          "effect-receipts-preserved",
          "unknown-no-replay",
          "idempotent",
        ],
        cleanup: {
          sample: "synthetic-development-cleanup",
          startupsObserved: 2,
        },
      },
    };
    const item = () =>
      buildPiAcceptanceReport(candidate, manifest, [evidence]).items.find(
        (entry) => entry.id === evidence.id,
      )!;
    assert.equal(item().status, "passed");
    const original = evidence.installed!;
    for (const startupsObserved of [0, 1, 1.5, NaN]) {
      evidence.installed = {
        ...original,
        cleanup: { ...original.cleanup!, startupsObserved },
      };
      assert.equal(item().status, "failed");
    }
    for (const fact of [
      "workspace-preserved",
      "effect-receipts-preserved",
      "unknown-no-replay",
      "idempotent",
    ]) {
      evidence.installed = {
        ...original,
        observed: original.observed.filter((entry) => entry !== fact),
      };
      assert.equal(item().status, "failed");
    }
    evidence.installed = {
      ...original,
      observed: [...original.observed, "Authorization: fixture-secret"],
      nativeError: "fixture-secret",
    } as typeof original;
    assert.equal(item().status, "passed");
    assert.notInclude(JSON.stringify(item().attempts), "fixture-secret");
    evidence.installed = original;
    assert.deepEqual(item().attempts[0].installed, original);
  });
  it("reads the packed candidate and rejects control or debug build provenance", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-candidate-"));
    const xpi = path.join(root, "candidate.xpi");
    const identity = {
      schema: "zotero-agents.pi-runtime-build.v1",
      enabled: true,
      capacity: 12,
      measurementOnly: false,
      debug: false,
      buildTime: "2026-10-01T00:00:00Z",
      source: {
        commit: execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim(),
        clean: false,
      },
    };
    const write = (stamp: typeof identity) =>
      createWorkflowArchiveApi().writeZipAtomic({
        targetPath: xpi,
        entries: [
          {
            name: "manifest.json",
            content: {
              kind: "text",
              text: JSON.stringify({ version: "0.10.0" }),
            },
          },
          {
            name: "content/pi-runtime-build.json",
            content: { kind: "text", text: JSON.stringify(stamp) },
          },
        ],
      });
    try {
      await write(identity);
      const read = await collectPiCandidate(xpi);
      assert.equal(read.version, "0.10.0");
      assert.isTrue(read.dirty);
      assert.match(read.xpiSha256, /^[a-f\d]{64}$/);
      for (const changed of [
        { enabled: false, measurementOnly: true },
        { debug: true },
        { capacity: 4 },
        { source: { ...identity.source, commit: "c".repeat(40) } },
      ]) {
        await write({ ...identity, ...changed });
        let rejected = false;
        try {
          await collectPiCandidate(xpi);
        } catch {
          rejected = true;
        }
        assert.isTrue(
          rejected,
          "a mismatching packed candidate must be rejected",
        );
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("requires all full behavior domains rather than certifying a core-only run", async () => {
    const target = (await loadManifest()).targets.find(
      (x) => x.policy.mainBehavior,
    )!;
    const receipt = createCompatibilityReceipt({
      runId: "controlled",
      source: { commit: candidate.sourceCommit, dirty: false },
      plugin: {
        version: candidate.version,
        artifactSha256: candidate.xpiSha256,
        artifactPath: "candidate.xpi",
        manifestMin: "7.0",
        manifestMax: "10.*",
      },
      host: {
        id: target.id,
        requestedVersion: target.version,
        platform: target.platform,
        archiveSha256: "c".repeat(64),
        downloadUrl: "https://example.invalid/host",
      },
      execution: { mode: "behavior", suite: "full", domain: "core" },
    });
    receipt.status = "passed";
    receipt.host.observedVersion = target.version;
    receipt.cleanup.complete = true;
    receipt.phases = [{ phase: "test-core", status: "passed", durationMs: 1 }];
    const full = () =>
      compatibilityPiEvidence(receipt, candidate, "receipts/full.json").find(
        (x) => x.id.endsWith(":full"),
      );
    assert.notEqual(full()?.status, "passed");
    receipt.execution.domain = "all";
    assert.equal(full()?.status, "failed");
    receipt.phases.push(
      ...["test-ui", "test-workflow"].map((phase) => ({
        phase,
        status: "passed" as const,
        durationMs: 1,
      })),
    );
    assert.equal(full()?.status, "passed");
  });

  it("maps probe platforms to the mandatory matrix evidence IDs", () => {
    for (const [platform, id] of [
      ["linux", "linux-x64"],
      ["windows", "windows-x64"],
    ] as const) {
      const record = {
        kind: "performance",
        probe: "pi-runtime-capacity",
        stage: "final",
        target: { platform, zoteroMajor: 10 },
        candidate: {
          commit: candidate.sourceCommit,
          xpiSha256: candidate.xpiSha256,
        },
        capacity: { total: 12, background: 10 },
        workload: {
          capacity: { total: 6, background: 5 },
          forcedGc: false,
          mixedForeground: 8,
          mixedBackground: 40,
          maxActive: 6,
        },
        phases: [
          { phase: "warmup", durationMs: 60000 },
          { phase: "idle", durationMs: 60000 },
          { phase: "mixed", durationMs: 900000 },
          { phase: "settle", durationMs: 120000 },
        ],
        measurements: {
          lag: { sampleCount: 120, p95Ms: 20, maxMs: 50 },
          rss: {
            supported: true,
            baselineBytes: 100000000,
            peakBytes: 120000000,
            settledBytes: 110000000,
            peakDeltaBytes: 20000000,
            settledDeltaBytes: 10000000,
          },
          load: { dispatched: 120, completed: 120, unexplainedFailures: 0 },
          admission: {
            sampleCount: 30,
            foregroundMaxMs: 250,
            overCapacityAdmissions: 0,
          },
          completeness: {
            expected: 120,
            observed: 120,
            missing: 0,
            starved: false,
          },
        },
        violations: [],
        passed: true,
      };
      for (const input of [record, { piCapacity: record }]) {
        const evidence = performancePiEvidence(
          input,
          candidate,
          "receipts/perf.json",
        );
        assert.equal(evidence.id, `performance:${id}`);
        assert.equal(evidence.candidate.xpiSha256, record.candidate.xpiSha256);
        assert.equal(evidence.performance?.eventLoopP95Ms, 20);
        assert.equal(evidence.performance?.builtCapacity, 12);
        assert.equal(evidence.performance?.workloadCapacity, 6);
        assert.equal(evidence.performance?.maxActive, 6);
      }
    }
  });

  it("blocks missing mandatory evidence and keeps nonblocking cells visible", async () => {
    const report = buildPiAcceptanceReport(candidate, await loadManifest(), []);
    assert.isFalse(report.accepted);
    assert.isTrue(
      report.items.some((x) => x.blocking && x.status === "missing"),
    );
    assert.isTrue(report.items.some((x) => !x.blocking));
    assert.include(renderPiAcceptanceMarkdown(report), "missing");
  });

  it("preserves failed and mismatching reruns without certifying another candidate", async () => {
    const manifest = await loadManifest();
    const id = requiredPiEvidence(manifest)[0].id;
    const evidence: PiAcceptanceEvidence[] = [
      {
        id,
        candidate,
        status: "failed",
        recordedAt: "2026-10-01T00:00:00Z",
        environment: "controlled",
        artifact: "receipts/failed.json",
      },
      {
        id,
        candidate,
        status: "passed",
        recordedAt: "2026-10-01T00:01:00Z",
        environment: "controlled",
        artifact: "receipts/pass.json",
      },
      {
        id,
        candidate: { ...candidate, xpiSha256: "c".repeat(64) },
        status: "passed",
        recordedAt: "2026-10-01T00:02:00Z",
        environment: "controlled",
        artifact: "receipts/stale.json",
      },
    ];
    const item = buildPiAcceptanceReport(candidate, manifest, evidence)
      .items[0];
    assert.equal(item.status, "passed");
    assert.lengthOf(item.attempts, 3);
    assert.equal(item.attempts[2].valid, false);
    const dirty = buildPiAcceptanceReport(
      { ...candidate, dirty: true },
      manifest,
      evidence,
    );
    assert.isFalse(dirty.accepted);
  });

  it("projects only safe candidate identity fields from report inputs", async () => {
    const input = {
      ...candidate,
      secret: "private-token",
      version: "/home/private/profile",
    };
    const report = buildPiAcceptanceReport(input, await loadManifest(), [
      {
        id: "local:node-full",
        candidate: input,
        status: "passed",
        recordedAt: "2026-10-01T00:00:00Z",
        environment: "controlled",
        artifact: "receipts/node.json",
      },
    ]);
    const serialized = JSON.stringify(report);
    assert.notInclude(serialized, "private-token");
    assert.notInclude(serialized, "/home/private/profile");
    assert.isFalse(report.accepted);
  });

  it("enforces bundle budgets and requires matching approval only above them", async () => {
    const manifest = await loadManifest();
    for (const [metric, bytes, expected] of [
      ["rawBytes", 16_331_020, "passed"],
      ["rawBytes", 20 * 1024 ** 2, "passed"],
      ["rawBytes", 20 * 1024 ** 2 + 1, "failed"],
      ["gzipBytes", 1.5 * 1024 ** 2, "passed"],
      ["gzipBytes", 1.5 * 1024 ** 2 + 1, "failed"],
      ["xpiDeltaBytes", 2 * 1024 ** 2, "passed"],
      ["xpiDeltaBytes", 2 * 1024 ** 2 + 1, "failed"],
    ] as const) {
      const evidence: PiAcceptanceEvidence = {
        id: "bundle",
        candidate,
        status: "passed",
        recordedAt: "2026-10-01T00:00:00Z",
        environment: "same-source-control",
        artifact: "receipts/bundle.json",
        bundle: {
          rawBytes: 1,
          gzipBytes: 1,
          xpiDeltaBytes: 1,
          sameInputs: true,
          browserGuardPassed: true,
          excludedFully: true,
          [metric]: bytes,
        },
      };
      const item = () =>
        buildPiAcceptanceReport(candidate, manifest, [evidence]).items.find(
          (x) => x.id === "bundle",
        )!;
      assert.equal(item().status, expected, `${metric}: ${bytes}`);
      if (expected === "passed") continue;
      evidence.approval = {
        confirmer: "maintainer",
        candidateSha256: candidate.xpiSha256,
        recordedAt: "2026-10-01T00:01:00Z",
        artifact: "receipts/approval.json",
      };
      assert.equal(item().status, "passed");
      evidence.approval.candidateSha256 = "c".repeat(64);
      assert.equal(item().status, "failed");
    }
  });

  it("omits untrusted upgrade and approval identity text", async () => {
    const privateText = "/home/private/token-value";
    const report = buildPiAcceptanceReport(candidate, await loadManifest(), [
      {
        id: "compatibility:zotero-10-linux-x64:xpi-upgrade",
        candidate,
        status: "passed",
        recordedAt: "2026-10-01T00:00:00Z",
        environment: "controlled",
        artifact: "receipts/upgrade.json",
        upgrade: {
          baselineCommit: privateText,
          baselineVersion: privateText,
          baselineXpiSha256: privateText,
          seededWithInstalledBaseline: true,
          legacyPreserved: true,
        },
        approval: {
          confirmer: "maintainer",
          artifact: "receipts/approval.json",
          candidateSha256: privateText,
          recordedAt: privateText,
        },
      },
    ]);
    assert.notInclude(JSON.stringify(report), privateText);
    assert.equal(
      report.items.find((entry) =>
        entry.id.endsWith("zotero-10-linux-x64:xpi-upgrade"),
      )?.status,
      "failed",
    );
  });

  it("does not treat not-applicable, missing measurements or absent confirmer as passed", async () => {
    const manifest = await loadManifest();
    const ids = ["manual:api-key", "performance:linux-x64", "local:node-full"];
    const evidence = ids.map((id) => ({
      id,
      candidate,
      status: "passed" as const,
      recordedAt: "2026-10-01T00:00:00Z",
      environment: "controlled",
      artifact: "receipts/example.json",
    }));
    evidence[2].status = "not_applicable" as "passed";
    const report = buildPiAcceptanceReport(candidate, manifest, evidence);
    for (const id of ids)
      assert.notEqual(report.items.find((x) => x.id === id)!.status, "passed");
  });

  it("requires live smoke observations from the fixed Zotero 10 environment", async () => {
    const manifest = await loadManifest();
    const evidence: PiAcceptanceEvidence = {
      id: "manual:api-key",
      candidate,
      status: "passed",
      recordedAt: "2026-10-01T00:00:00Z",
      environment: "controlled",
      artifact: "receipts/api-key.json",
      confirmer: "maintainer",
      manual: {
        zoteroMajor: 9,
        observed: ["streaming"],
        sourceEvidence: ["receipts/stream.json"],
      },
    };
    const status = () =>
      buildPiAcceptanceReport(candidate, manifest, [evidence]).items.find(
        (x) => x.id === evidence.id,
      )!.status;
    assert.equal(status(), "failed");
    evidence.manual!.zoteroMajor = 10;
    assert.equal(status(), "passed");
    const roundTrip = JSON.parse(
      JSON.stringify(buildPiAcceptanceReport(candidate, manifest, [evidence])),
    );
    assert.equal(
      buildPiAcceptanceReport(
        candidate,
        manifest,
        roundTrip.items.flatMap(
          (x: { attempts: PiAcceptanceEvidence[] }) => x.attempts,
        ),
      ).items.find((x) => x.id === evidence.id)!.status,
      "passed",
    );
  });

  it("requires one exploration result for every platform and capacity", async () => {
    const manifest = await loadManifest();
    const selected = { ...candidate, capacity: 12 };
    const evidence: PiAcceptanceEvidence = {
      id: "capacity-selection",
      candidate: selected,
      status: "passed",
      recordedAt: "2026-10-01T00:00:00Z",
      environment: "controlled",
      artifact: "receipts/capacity.json",
      capacitySelection: {
        selected: 6,
        committedDefault: 12,
        exploration: [4, 6, 8, 12].flatMap((capacity) =>
          (["linux-x64", "windows-x64"] as const).map((platform) => ({
            platform,
            capacity,
            passed: capacity <= 6,
            artifact: `receipts/${platform}-${capacity}.json`,
          })),
        ),
      },
    };
    const status = () =>
      buildPiAcceptanceReport(selected, manifest, [evidence]).items.find(
        (x) => x.id === evidence.id,
      )!.status;
    assert.equal(status(), "passed");
    evidence.capacitySelection!.committedDefault = 6;
    assert.equal(status(), "failed");
    evidence.capacitySelection!.committedDefault = 12;
    evidence.capacitySelection!.exploration[7] =
      evidence.capacitySelection!.exploration[5];
    assert.equal(status(), "failed");
  });

  it("round trips structured measurements and rejects unproved capacity selection", async () => {
    const manifest = await loadManifest();
    const evidence: PiAcceptanceEvidence[] = [
      {
        id: "performance:linux-x64",
        candidate,
        status: "passed",
        recordedAt: "2026-10-01T00:00:00Z",
        environment: "zotero-10-linux-x64 10.0.1",
        artifact: "receipts/perf.json",
        performance: {
          finalCandidate: true,
          builtCapacity: 12,
          workloadCapacity: 6,
          maxActive: 6,
          warmupMs: 60000,
          idleMs: 60000,
          loadMs: 900000,
          settleMs: 120000,
          forcedGc: false,
          eventLoopP95Ms: 20,
          maxStallMs: 50,
          foregroundAdmissionMs: 10,
          baselineRssBytes: 100000000,
          peakRssBytes: 120000000,
          settledRssBytes: 110000000,
          eventLoss: 0,
          starvation: 0,
          overCapacity: 0,
          unexplainedFailures: 0,
        },
      },
      {
        id: "capacity-selection",
        candidate,
        status: "passed",
        recordedAt: "2026-10-01T00:00:00Z",
        environment: "controlled",
        artifact: "receipts/selection.json",
      },
    ];
    const first = buildPiAcceptanceReport(candidate, manifest, evidence);
    const roundTrip = buildPiAcceptanceReport(
      candidate,
      manifest,
      JSON.parse(JSON.stringify(first)).items.flatMap(
        (x: { attempts: PiAcceptanceEvidence[] }) => x.attempts,
      ),
    );
    assert.equal(
      roundTrip.items.find((x) => x.id === evidence[0].id)!.status,
      "passed",
    );
    assert.equal(
      roundTrip.items.find((x) => x.id === evidence[1].id)!.status,
      "failed",
    );
    evidence[0].performance!.maxActive = 5;
    assert.equal(
      buildPiAcceptanceReport(candidate, manifest, evidence).items.find(
        (x) => x.id === evidence[0].id,
      )!.status,
      "failed",
    );
    delete (
      evidence[0].performance as Partial<
        NonNullable<PiAcceptanceEvidence["performance"]>
      >
    ).eventLoopP95Ms;
    assert.equal(
      buildPiAcceptanceReport(candidate, manifest, evidence).items.find(
        (x) => x.id === evidence[0].id,
      )!.status,
      "failed",
    );
  });
});

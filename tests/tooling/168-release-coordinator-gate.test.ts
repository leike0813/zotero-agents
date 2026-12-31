import { assert } from "chai";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createWorkflowArchiveApi } from "../../src/workflows/archive";
import {
  buildPiAcceptanceReport,
  requiredPiEvidence,
  resolvePiPlan,
  verifyPiReport,
  type PiAcceptanceEvidence,
} from "../../scripts/check-pi-runtime-acceptance";
import {
  loadCompatibilityManifest,
  sha256File,
} from "../../scripts/zotero-compatibility-fixture";

import {
  analyzeReleaseGate,
  parseReleaseGateCliArgs,
  type ReleaseGateCommandRunner,
} from "../../scripts/release-coordinator-gate";

function commandRunner(
  overrides?: Record<string, string | Error>,
): ReleaseGateCommandRunner {
  const defaults: Record<string, string | Error> = {
    "git status --porcelain": "",
    "git branch --show-current": "main\n",
    "git rev-parse --verify HEAD": "abc123\n",
    "git describe --tags --abbrev=0": "v0.5.3\n",
    "git diff --name-only v0.5.3..HEAD": "",
    "git rev-list --left-right --count HEAD...origin/main": "0\t0\n",
    "git ls-remote --tags origin refs/tags/v0.5.5": "",
    "git tag --list v0.5.5": "",
    "gh release view v0.5.5 --repo leike0813/zotero-agents": "",
  };
  const responses = { ...defaults, ...(overrides || {}) };
  return async (command, args) => {
    const key = [command, ...args].join(" ");
    const response = responses[key];
    if (response instanceof Error) {
      throw response;
    }
    return {
      stdout: response || "",
      stderr: "",
    };
  };
}

async function withPackageVersion<T>(
  version: string,
  callback: (packageJsonPath: string) => Promise<T>,
) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "zs-release-gate-"));
  try {
    const packageJsonPath = path.join(root, "package.json");
    await fs.writeFile(packageJsonPath, JSON.stringify({ version }), "utf8");
    return await callback(packageJsonPath);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

function blockerCodes(report: Awaited<ReturnType<typeof analyzeReleaseGate>>) {
  return report.blockers.map((blocker) => blocker.code);
}

describe("release coordinator gate", function () {
  it("checks the published baseline, both sides of moves and version-only changes", async () => {
    await withPackageVersion("0.10.1", async (file) => {
      const root = path.dirname(file),
        xpi = path.join(root, "zotero-agents.xpi");
      const from = "a".repeat(40),
        to = "b".repeat(40),
        version = "0.10.0";
      const stamp = {
        schema: "zotero-agents.pi-runtime-build.v1",
        enabled: true,
        capacity: 12,
        measurementOnly: false,
        debug: false,
        buildTime: "2026-10-01T00:00:00Z",
        source: { commit: from, clean: true },
      };
      await createWorkflowArchiveApi().writeZipAtomic({
        targetPath: xpi,
        entries: [
          {
            name: "manifest.json",
            content: { kind: "text", text: JSON.stringify({ version }) },
          },
          {
            name: "content/pi-runtime-build.json",
            content: { kind: "text", text: JSON.stringify(stamp) },
          },
        ],
      });
      const prior = {
        sourceCommit: from,
        version,
        xpiSha256: await sha256File(xpi),
        capacity: 12,
        dirty: false,
      };
      const current = {
        ...prior,
        version: "0.10.1",
        sourceCommit: to,
        xpiSha256: "c".repeat(64),
      };
      const manifest = {
        ...(await loadCompatibilityManifest(
          "tests/zotero/compatibility-matrix.json",
        )),
        targets: [],
      };
      const evidence = requiredPiEvidence(manifest).map(
        ({ id }): PiAcceptanceEvidence => {
          const item: PiAcceptanceEvidence = {
            id,
            candidate: prior,
            status: "passed",
            environment: "controlled",
            artifact: "results.json",
            recordedAt: stamp.buildTime,
          };
          if (id === "bundle")
            item.bundle = {
              sameInputs: true,
              browserGuardPassed: true,
              excludedFully: true,
              rawBytes: 1,
              gzipBytes: 1,
              xpiDeltaBytes: 1,
            };
          if (id.startsWith("manual:")) {
            item.confirmer = "tester";
            item.manual = {
              zoteroMajor: 10,
              sourceEvidence: ["live.json"],
              observed:
                "streaming login refresh-or-reuse logout unavailable-after-clear reconnect discovery function-continuation actual-completed actual-usage scope-plan-state search-results citations public-content".split(
                  " ",
                ),
            };
          }
          if (id.startsWith("performance:"))
            item.performance = {
              finalCandidate: true,
              builtCapacity: 12,
              workloadCapacity: 6,
              maxActive: 6,
              warmupMs: 60000,
              idleMs: 60000,
              loadMs: 900000,
              settleMs: 120000,
              forcedGc: false,
              eventLoopP95Ms: 50,
              maxStallMs: 100,
              foregroundAdmissionMs: 1,
              baselineRssBytes: 1,
              peakRssBytes: 2,
              settledRssBytes: 1,
              eventLoss: 0,
              starvation: 0,
              overCapacity: 0,
              unexplainedFailures: 0,
            };
          if (id === "capacity-selection")
            item.capacitySelection = {
              selected: 6,
              committedDefault: 12,
              exploration: [4, 6, 8, 12].flatMap((capacity) =>
                (["windows-x64", "linux-x64"] as const).map((platform) => ({
                  capacity,
                  platform,
                  passed: true,
                  artifact: "probe.json",
                })),
              ),
            };
          return item;
        },
      );
      const original = buildPiAcceptanceReport(prior, manifest, evidence);
      assert.isTrue(original.accepted);
      const summary = path.join(root, "summary.json");
      await fs.writeFile(summary, JSON.stringify(original));
      const plan = (files: string[], extra = {}, sha = from) =>
        resolvePiPlan(
          current,
          manifest,
          root,
          commandRunner({
            "gh api repos/leike0813/zotero-agents/releases/tags/v0.10.0":
              JSON.stringify({ tag_name: "v0.10.0", draft: false }),
            "gh api repos/leike0813/zotero-agents/commits/v0.10.0":
              JSON.stringify({ sha }),
            [`git merge-base ${from} ${to}`]: from,
            [`git diff --no-renames --ignore-submodules=none --name-only -z ${from} ${to} --`]:
              files.join("\0") + "\0",
            [`git show ${from}:package.json`]: JSON.stringify({ version }),
            [`git show ${to}:package.json`]: JSON.stringify({
              version: current.version,
              ...extra,
            }),
          }),
        );
      const ordinary = await plan(["package.json", "README.md"]);
      assert.equal(ordinary.scope, "ordinary");
      const fresh = evidence
        .filter(
          ({ id }) =>
            id === "bundle" ||
            id.startsWith("local:") ||
            id === "windows:stdio-canary",
        )
        .map((item) => ({ ...item, candidate: current }));
      const report = buildPiAcceptanceReport(
        current,
        manifest,
        fresh,
        ordinary,
      );
      assert.isTrue(verifyPiReport(report, current, manifest, ordinary));
      const full = await plan(["src/runtime.ts"]);
      const incomplete = buildPiAcceptanceReport(
        current,
        manifest,
        fresh,
        full,
      );
      const gaps = incomplete.items
        .filter((x) => x.id.startsWith("manual:"))
        .map((x) => x.id);
      assert.isFalse(verifyPiReport(incomplete, current, manifest, full));
      assert.isTrue(verifyPiReport(incomplete, current, manifest, full, gaps));
      const missingLint = buildPiAcceptanceReport(
        current,
        manifest,
        fresh.filter((x) => x.id !== "local:lint"),
        full,
      );
      assert.isFalse(
        verifyPiReport(missingLint, current, manifest, full, [
          ...gaps,
          "local:lint",
        ]),
      );
      const failedService = buildPiAcceptanceReport(
        current,
        manifest,
        [...fresh, { ...fresh[0], id: gaps[0], status: "failed" }],
        full,
      );
      assert.isFalse(
        verifyPiReport(failedService, current, manifest, full, gaps),
      );
      assert.isFalse(
        verifyPiReport(
          report,
          current,
          manifest,
          await plan(["src/runtime.ts"]),
        ),
      );
      const failedRun = buildPiAcceptanceReport(
        current,
        manifest,
        [...fresh, { ...fresh[0], id: "local:lint", status: "failed" }],
        ordinary,
      );
      assert.isFalse(
        verifyPiReport(
          { ...failedRun, accepted: true },
          current,
          manifest,
          ordinary,
        ),
      );
      assert.equal(
        (await plan(["package.json"], { dependencies: { pi: "2" } })).scope,
        "full",
      );
      for (const files of [
        ["src/runtime.ts"],
        ["src/runtime.ts", "docs/guide.md"],
      ])
        assert.equal((await plan(files)).scope, "full");
      assert.equal((await plan(["README.md"], {}, to)).scope, "full");
      const first = original.items[0];
      first.status = "failed";
      await fs.writeFile(summary, JSON.stringify(original));
      assert.equal((await plan(["README.md"])).scope, "full");
      first.status = "passed";
      const failed = original.items.find((x) => x.id === "local:lint")!;
      failed.blocking = false;
      failed.attempts[0].status = "failed";
      await fs.writeFile(summary, JSON.stringify(original));
      assert.equal((await plan(["README.md"])).scope, "full");
    });
  });

  it("blocks Pi releases without candidate acceptance evidence", async function () {
    await withPackageVersion("0.9.0", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.10.0",
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
      });
      assert.include(blockerCodes(report), "pi_acceptance_required");
    });
  });

  it("parses the candidate acceptance input without accepting a pass flag", () => {
    const args = parseReleaseGateCliArgs([
      "--pi-acceptance",
      "artifacts/acceptance.json",
      "--pi-xpi",
      ".scaffold/build/candidate.xpi",
      "--pi-baseline",
      "artifacts/full",
    ]);
    assert.equal(args.piAcceptancePath, "artifacts/acceptance.json");
    assert.equal(args.piXpiPath, ".scaffold/build/candidate.xpi");
    assert.equal(args.piBaselinePath, "artifacts/full");
  });

  it("rejects a reported pass without required items or matching artifact identity", async () => {
    await withPackageVersion("0.9.0", async (packageJsonPath) => {
      const root = path.dirname(packageJsonPath);
      const piAcceptancePath = path.join(root, "summary.json");
      const piXpiPath = path.join(root, "candidate.xpi");
      await fs.writeFile(piXpiPath, "unverified artifact");
      await fs.writeFile(
        piAcceptancePath,
        JSON.stringify({
          schema: "zotero-agents.pi-runtime-acceptance.v1",
          accepted: true,
          candidate: {
            sourceCommit: "a".repeat(40),
            dirty: false,
            xpiSha256: "b".repeat(64),
            version: "0.10.0",
            capacity: 12,
          },
          plan: { scope: "ordinary" },
          items: [
            {
              id: "capacity-selection",
              blocking: false,
              status: "passed",
              source: "baseline",
              attempts: [],
            },
          ],
        }),
      );
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.10.0",
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        piAcceptancePath,
        piXpiPath,
      });
      assert.include(blockerCodes(report), "pi_acceptance_required");
      assert.isFalse(report.pi_acceptance?.accepted);
      assert.equal(report.pi_acceptance?.plan?.scope, "full");
    });
  });

  it("reports ready_to_release when release gates and remote state are clean", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.schema, "zotero-agents.release-gate.v2");
      assert.equal(report.next_action, "ready_to_release");
      assert.deepEqual(report.blockers, []);
      assert.include(report.suggested_commands, "npm run release -- v0.5.5");
    });
  });

  it("allows the first tag for an already committed package version", async function () {
    await withPackageVersion("0.5.5", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.next_action, "ready_to_release");
      assert.include(
        report.suggested_commands,
        "git push origin refs/tags/v0.5.5",
      );
    });
  });

  it("blocks a target below the committed package version", async function () {
    await withPackageVersion("0.5.6", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.include(blockerCodes(report), "target_version_not_greater");
      assert.equal(report.next_action, "resolve_blockers");
    });
  });

  it("treats a GitHub release not-found response as a missing release", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner({
          "gh release view v0.5.5 --repo leike0813/zotero-agents": new Error(
            "release not found",
          ),
        }),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.github_release.status, "missing");
      assert.notInclude(blockerCodes(report), "target_release_state_unknown");
      assert.equal(report.next_action, "ready_to_release");
    });
  });

  it("keeps unexpected GitHub release lookup failures unknown", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner({
          "gh release view v0.5.5 --repo leike0813/zotero-agents": new Error(
            "HTTP 401 authentication required",
          ),
        }),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.github_release.status, "unknown");
      assert.include(blockerCodes(report), "target_release_state_unknown");
      assert.equal(report.next_action, "recover_release_state");
    });
  });

  it("blocks dirty working trees before any release action", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner({
          "git status --porcelain": [
            " M addon/bin/win32-x64/zotero-bridge.exe",
            "M  addon/bin/win32-x64/zotero-bridge.exe.sha256",
          ].join("\n"),
        }),
        testNodeFullPassed: true,
        lintCheckPassed: true,
      });

      assert.equal(report.next_action, "resolve_blockers");
      assert.include(blockerCodes(report), "dirty_worktree");
      assert.deepEqual(report.blockers[0].details?.files, [
        "addon/bin/win32-x64/zotero-bridge.exe",
        "addon/bin/win32-x64/zotero-bridge.exe.sha256",
      ]);
    });
  });

  it("routes Host Bridge candidate changes to the Host Bridge pipeline", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        changedFiles: ["rust/zotero-bridge/src/main.rs"],
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.next_action, "run_host_bridge_pipeline");
      assert.isTrue(report.host_bridge.required);
      assert.include(blockerCodes(report), "host_bridge_pipeline_required");
    });
  });

  it("does not classify the XPI Host Bridge Skill bundle as content-package content", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        changedFiles: [
          "addon/content/host-bridge-skills/zotero-bridge-cli/SKILL.md",
        ],
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: false,
      });

      assert.isTrue(report.host_bridge.required);
      assert.isFalse(report.content_package.candidate);
      assert.notInclude(
        blockerCodes(report),
        "content_package_release_not_verified",
      );
    });
  });

  it("routes catalog contracts and the unified release workflow to the Host Bridge pipeline", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        changedFiles: [
          ".github/workflows/release-host-bridge.yml",
          "src/workflows/manifestContract.ts",
          "workflows_builtin/example/task/workflow.json",
        ],
        commandRunner: commandRunner(),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.next_action, "run_host_bridge_pipeline");
      assert.includeMembers(report.host_bridge.matched_files, [
        ".github/workflows/release-host-bridge.yml",
        "src/workflows/manifestContract.ts",
        "workflows_builtin/example/task/workflow.json",
      ]);
      assert.isTrue(report.content_package.candidate);
    });
  });

  it("requires content package verification for content package candidate changes", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      for (const changedFile of [
        "workflows_builtin/manifest.json",
        "scripts/content-package/content-package-version.ts",
      ]) {
        const report = await analyzeReleaseGate({
          packageJsonPath,
          targetVersion: "v0.5.5",
          changedFiles: [changedFile],
          hostBridgeDone: true,
          commandRunner: commandRunner(),
          testNodeFullPassed: true,
          lintCheckPassed: true,
        });

        assert.equal(report.next_action, "publish_content_package");
        assert.isTrue(report.content_package.candidate);
        assert.include(
          blockerCodes(report),
          "content_package_release_not_verified",
        );
      }
    });
  });

  it("blocks release when main is not synced to origin", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner({
          "git rev-list --left-right --count HEAD...origin/main": "1\t0\n",
        }),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.next_action, "sync_main_remotes");
      assert.include(blockerCodes(report), "main_not_synced_origin");
      assert.deepEqual(report.suggested_commands, ["git push origin main"]);
    });
  });

  it("does not inspect Gitee state in the canonical release gate", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const calls: string[] = [];
      const runner = commandRunner();
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: async (command, args) => {
          calls.push([command, ...args].join(" "));
          return runner(command, args);
        },
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.next_action, "ready_to_release");
      assert.deepEqual(
        report.remotes.map((remote) => remote.name),
        ["origin"],
      );
      assert.isFalse(calls.some((call) => /gitee/i.test(call)));
    });
  });

  it("routes existing target tags to recovery", async function () {
    await withPackageVersion("0.5.4", async (packageJsonPath) => {
      const report = await analyzeReleaseGate({
        packageJsonPath,
        targetVersion: "v0.5.5",
        commandRunner: commandRunner({
          "git tag --list v0.5.5": "v0.5.5\n",
        }),
        testNodeFullPassed: true,
        lintCheckPassed: true,
        contentPackageReleaseVerified: true,
      });

      assert.equal(report.next_action, "recover_release_state");
      assert.include(blockerCodes(report), "target_tag_exists_local");
    });
  });

  it("parses CLI evidence flags", function () {
    const args = parseReleaseGateCliArgs([
      "--target",
      "v0.5.5",
      "--changed-file",
      "rust/zotero-bridge/src/main.rs",
      "--host-bridge-done",
      "--test-node-full-passed",
      "--lint-check-passed",
      "--content-package-release-verified",
    ]);

    assert.equal(args.targetVersion, "v0.5.5");
    assert.deepEqual(args.changedFiles, ["rust/zotero-bridge/src/main.rs"]);
    assert.isTrue(args.hostBridgeDone);
    assert.isTrue(args.testNodeFullPassed);
    assert.isTrue(args.lintCheckPassed);
    assert.isTrue(args.contentPackageReleaseVerified);
  });
});

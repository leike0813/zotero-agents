import { assert } from "chai";
import Ajv from "ajv/dist/2020";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  buildHostBridgeReleaseSet,
  classifyHostBridgeReleaseChanges,
  HOST_BRIDGE_PUBLIC_CONTENT,
  verifyHostBridgeReleaseSetSurfaces,
} from "../../scripts/host-bridge/host-bridge-release-set";
import {
  collectHostBridgeReleaseChangedFiles,
  createHostBridgeReleasePlan,
  resolveHostBridgeReleaseBase,
  writeHostBridgeReleasePlan,
} from "../../scripts/host-bridge/host-bridge-release-plan";
import {
  materializeHostBridgeSurfaces,
  stagedHostBridgePayloadDigests,
} from "../../scripts/host-bridge/materialize-host-bridge-surfaces";
import { resolveExactCliReleaseIntent } from "../../scripts/host-bridge/host-bridge-version-intent";
import { renderHostBridgeReleaseSet } from "../../scripts/host-bridge/render-host-bridge-release-set";
import {
  resolveHostBridgePublicationRef,
  readImmutablePublicationSource,
  selectDispatchedHostBridgeRun,
} from "../../scripts/host-bridge/dispatch-host-bridge-release";
import {
  dispatchAndResolveGithubWorkflowRun,
  selectGithubWorkflowRun,
  viewGithubWorkflowRun,
} from "../../scripts/github-workflow-run";
import {
  advanceHostBridgeReleaseReceipt,
  createHostBridgeReleaseReceipt,
} from "../../scripts/host-bridge/host-bridge-release-controller";
import { bumpHostBridgeCliPatchVersion } from "../../scripts/host-bridge/host-bridge-cli-release-governance.mjs";

function releaseBinaries(buildFingerprint = "f".repeat(64)) {
  return [
    "darwin-arm64",
    "darwin-x64",
    "linux-arm",
    "linux-arm64",
    "linux-x64",
    "linux-x86",
    "win32-x64",
  ].map((platform, index) => ({
    platform,
    binary: platform.startsWith("win32")
      ? "zotero-bridge.exe"
      : "zotero-bridge",
    sha256: String(index + 1).repeat(64),
    bytes: 12 + index,
    buildFingerprint,
  }));
}

describe("Host Bridge release coordinator", function () {
  this.timeout(30_000);

  it("advances a resumable v2 receipt only from verified remote facts", function () {
    const releaseSet = {
      schema: "host-bridge.release-set.v2" as const,
      channel: "dev" as const,
      releaseSetId: `hbrs-${"a".repeat(24)}`,
      payloadDigest: `sha256:${"b".repeat(64)}`,
      source: { commit: "abc1234" },
      surfaces: {
        cliBundle: { contentDigest: "1".repeat(64) },
        libraryAgent: { contentDigest: "2".repeat(64) },
        librarianProfile: { contentDigest: "3".repeat(64) },
      },
    };
    let receipt = createHostBridgeReleaseReceipt({
      releaseSet,
      sourceCommit: "abc1234",
      workflowRun: "run-1",
      pipelineRevision: "workflow-sha",
      prebuildCommit: "prebuild-sha",
      now: "2026-01-01T00:00:00.000Z",
    });
    assert.strictEqual(receipt.status, "partial");
    assert.strictEqual(receipt.channel, "dev");
    receipt = advanceHostBridgeReleaseReceipt(receipt, {
      step: "publish",
      status: "pending",
      surfaces: {
        cliBundle: {
          status: "published",
          commit: "cli-sha",
          contentDigest: "1".repeat(64),
        },
      },
    });
    assert.strictEqual(receipt.surfaces.cliBundle.status, "published");
    assert.strictEqual(receipt.surfaces.libraryAgent.status, "pending");
    assert.throws(
      () =>
        advanceHostBridgeReleaseReceipt(receipt, {
          step: "publish",
          status: "complete",
        }),
      /all immutable surface facts/,
    );
    receipt = advanceHostBridgeReleaseReceipt(receipt, {
      step: "publish",
      status: "complete",
      surfaces: {
        libraryAgent: {
          status: "published",
          commit: "library-sha",
          contentDigest: "2".repeat(64),
        },
        librarianProfile: {
          status: "published",
          commit: "profile-sha",
          contentDigest: "3".repeat(64),
        },
      },
    });
    receipt = advanceHostBridgeReleaseReceipt(receipt, {
      step: "verify",
      status: "complete",
      surfaces: {
        cliBundle: {
          status: "verified",
          commit: "cli-sha",
          contentDigest: "1".repeat(64),
        },
        libraryAgent: {
          status: "verified",
          commit: "library-sha",
          contentDigest: "2".repeat(64),
        },
        librarianProfile: {
          status: "verified",
          commit: "profile-sha",
          contentDigest: "3".repeat(64),
        },
      },
    });
    receipt = advanceHostBridgeReleaseReceipt(receipt, {
      step: "mutablePointers",
      status: "complete",
    });
    receipt = advanceHostBridgeReleaseReceipt(receipt, {
      step: "finalize",
      status: "complete",
    });
    assert.strictEqual(receipt.status, "complete");
  });

  it("collects committed feature changes from a clean checkout", function () {
    const root = mkdtempSync(join(tmpdir(), "host-bridge-plan-"));
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: root, encoding: "utf8" });
    git("init", "-b", "main");
    git("config", "user.name", "Host Bridge Test");
    git("config", "user.email", "host-bridge@example.invalid");
    writeFileSync(join(root, "README.md"), "base\n");
    git("add", "README.md");
    git("commit", "-m", "base");
    git("checkout", "-b", "feature");
    writeFileSync(join(root, "surface.ts"), "export {};\n");
    git("add", "surface.ts");
    git("commit", "-m", "surface");

    const changed = collectHostBridgeReleaseChangedFiles(root);
    assert.deepEqual(changed.files, ["surface.ts"]);
  });

  it("uses the committed completed release identity as the accumulated baseline", function () {
    const root = mkdtempSync(join(tmpdir(), "host-bridge-baseline-"));
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    git("init", "-b", "main");
    git("config", "user.name", "Host Bridge Test");
    git("config", "user.email", "host-bridge@example.invalid");
    writeFileSync(join(root, "base.txt"), "released\n");
    git("add", "base.txt");
    git("commit", "-m", "released");
    const released = git("rev-parse", "HEAD");
    mkdirSync(join(root, "releases/host-bridge/stable"), { recursive: true });
    writeFileSync(
      join(
        root,
        "releases/host-bridge/stable/latest-complete-release-receipt.json",
      ),
      `${JSON.stringify({ status: "complete", sourceCommit: released })}\n`,
    );
    writeFileSync(join(root, "one.txt"), "one\n");
    git("add", ".");
    git("commit", "-m", "first unreleased change");
    writeFileSync(join(root, "two.txt"), "two\n");
    git("add", ".");
    git("commit", "-m", "second unreleased change");

    assert.strictEqual(resolveHostBridgeReleaseBase(root), released);
    assert.sameMembers(collectHostBridgeReleaseChangedFiles(root).files, [
      "releases/host-bridge/stable/latest-complete-release-receipt.json",
      "one.txt",
      "two.txt",
    ]);
  });

  it("does not treat a planned release set as a completed baseline", function () {
    const root = mkdtempSync(join(tmpdir(), "host-bridge-planned-base-"));
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    git("init", "-b", "main");
    git("config", "user.name", "Host Bridge Test");
    git("config", "user.email", "host-bridge@example.invalid");
    mkdirSync(join(root, "releases/host-bridge"), { recursive: true });
    writeFileSync(join(root, "base.txt"), "base\n");
    git("add", ".");
    git("commit", "-m", "base");
    const base = git("rev-parse", "HEAD");
    writeFileSync(
      join(root, "releases/host-bridge/release-set.json"),
      `${JSON.stringify({ status: "planned", source: { commit: base } })}\n`,
    );
    git("add", ".");
    git("commit", "-m", "prepare release");

    assert.notStrictEqual(resolveHostBridgeReleaseBase(root), base);
  });

  it("writes release plans atomically to an explicit output file", function () {
    const root = mkdtempSync(join(tmpdir(), "host-bridge-plan-output-"));
    const output = join(root, "plan.json");
    const plan = { schema: "test.plan.v1", prebuildRequired: false };
    writeHostBridgeReleasePlan(output, plan);
    assert.deepEqual(JSON.parse(readFileSync(output, "utf8")), plan);
    assert.isFalse(existsSync(`${output}.tmp`));
  });

  it("correlates a manual Host Bridge dispatch by request, release set, and workflow revision", function () {
    const selected = selectDispatchedHostBridgeRun(
      [
        {
          databaseId: 1,
          displayTitle: "Host Bridge hbrs-target (request-old)",
          headSha: "workflow",
          url: "old",
        },
        {
          databaseId: 2,
          displayTitle: "Host Bridge hbrs-target (request-new)",
          headSha: "workflow",
          url: "new",
        },
      ],
      {
        releaseSetId: "hbrs-target",
        requestId: "request-new",
        workflowSha: "workflow",
      },
    );
    assert.strictEqual(selected?.databaseId, 2);
  });

  it("keeps formal Host Bridge publication on main", function () {
    assert.strictEqual(resolveHostBridgePublicationRef(undefined), "main");
    assert.strictEqual(resolveHostBridgePublicationRef("main"), "main");
    assert.strictEqual(
      resolveHostBridgePublicationRef(undefined, "dev"),
      "dev",
    );
    assert.throws(() => resolveHostBridgePublicationRef("main", "dev"));
    assert.throws(() => resolveHostBridgePublicationRef("dev", "stable"));
    assert.throws(
      () => resolveHostBridgePublicationRef("feature/prebuild"),
      /must use ref main/i,
    );
  });

  it("uses one exact request-aware GitHub workflow run resolver", async function () {
    assert.strictEqual(
      selectGithubWorkflowRun(
        [
          {
            databaseId: 1,
            displayTitle: "Build request-old",
            headSha: "source",
            url: "old",
          },
          {
            databaseId: 2,
            displayTitle: "Build request-new",
            headSha: "source",
            url: "new",
          },
        ],
        {
          displayTitle: "Build request-new",
          headSha: "source",
        },
      )?.databaseId,
      2,
    );
    assert.throws(
      () =>
        selectGithubWorkflowRun(
          [
            {
              databaseId: 2,
              displayTitle: "Build request-new",
              headSha: "source",
              url: "new",
            },
            {
              databaseId: 3,
              displayTitle: "Build request-new",
              headSha: "source",
              url: "newer",
            },
          ],
          {
            displayTitle: "Build request-new",
            headSha: "source",
          },
        ),
      /multiple workflow runs/i,
    );

    const calls: Array<{ command: string; args: string[] }> = [];
    let listAttempts = 0;
    const selected = await dispatchAndResolveGithubWorkflowRun({
      workflow: "build.yml",
      repo: "owner/repo",
      ref: "dev",
      inputs: {
        source_sha: "a".repeat(40),
        request_id: "request-new",
      },
      expectedDisplayTitle: "Build request-new",
      expectedHeadSha: "a".repeat(40),
      pollIntervalMs: 0,
      commandRunner: async (command, args) => {
        calls.push({ command, args });
        if (args[0] === "run" && args[1] === "list") {
          listAttempts += 1;
          return {
            stdout:
              listAttempts === 1
                ? JSON.stringify([
                    {
                      databaseId: 41,
                      displayTitle: "Build request-new",
                      event: "workflow_dispatch",
                      headBranch: "dev",
                      headSha: "a".repeat(40),
                      url: "https://example.invalid/runs/41",
                    },
                  ])
                : JSON.stringify([
                    {
                      databaseId: 41,
                      displayTitle: "Build request-new",
                      event: "workflow_dispatch",
                      headBranch: "dev",
                      headSha: "a".repeat(40),
                      url: "https://example.invalid/runs/41",
                    },
                    {
                      databaseId: 42,
                      displayTitle: "Build request-new",
                      event: "workflow_dispatch",
                      headBranch: "dev",
                      headSha: "a".repeat(40),
                      url: "https://example.invalid/runs/42",
                    },
                  ]),
            stderr: "",
          };
        }
        return { stdout: "", stderr: "" };
      },
    });

    assert.strictEqual(selected.databaseId, 42);
    assert.strictEqual(listAttempts, 2);
    assert.deepEqual(calls[1], {
      command: "gh",
      args: [
        "workflow",
        "run",
        "build.yml",
        "--repo",
        "owner/repo",
        "--ref",
        "dev",
        "-f",
        `source_sha=${"a".repeat(40)}`,
        "-f",
        "request_id=request-new",
      ],
    });
  });

  it("validates a resumed run against workflow, event, ref, and source", async function () {
    const headSha = "a".repeat(40);
    const run = await viewGithubWorkflowRun({
      repo: "owner/repo",
      runId: 77,
      expectedWorkflow: "build.yml",
      expectedRef: "dev",
      expectedHeadSha: headSha,
      commandRunner: async () => ({
        stdout: JSON.stringify({
          id: 77,
          display_title: "Build request-new",
          event: "workflow_dispatch",
          head_branch: "dev",
          head_sha: headSha,
          html_url: "https://example.invalid/runs/77",
          path: ".github/workflows/build.yml@dev",
        }),
        stderr: "",
      }),
    });
    assert.strictEqual(run.databaseId, 77);

    let caught: unknown;
    try {
      await viewGithubWorkflowRun({
        repo: "owner/repo",
        runId: 77,
        expectedWorkflow: "build.yml",
        expectedRef: "dev",
        expectedHeadSha: headSha,
        commandRunner: async () => ({
          stdout: JSON.stringify({
            id: 77,
            display_title: "Build request-new",
            event: "push",
            head_branch: "other",
            head_sha: headSha,
            html_url: "https://example.invalid/runs/77",
            path: ".github/workflows/other.yml",
          }),
          stderr: "",
        }),
      });
    } catch (error) {
      caught = error;
    }
    assert.match(String(caught), /workflow run 77 does not match/i);
  });

  it("uses an existing immutable manifest's historical source for a release-set resume", function () {
    assert.strictEqual(
      readImmutablePublicationSource(
        JSON.stringify({
          releaseSetId: "hbrs-target",
          sourceCommit: "a".repeat(40),
        }),
        "hbrs-target",
      ),
      "a".repeat(40),
    );
    assert.throws(
      () =>
        readImmutablePublicationSource(
          JSON.stringify({
            releaseSetId: "hbrs-other",
            sourceCommit: "a".repeat(40),
          }),
          "hbrs-target",
        ),
      /invalid manifest/i,
    );
  });

  it("plans an explicit minor release or reuses the prepared version without writing state", function () {
    const paths = [
      "releases/host-bridge/cli-release.json",
      "skills_src/zotero-bridge-cli/runner.json",
      "contracts/host-bridge/surfaces.json",
      "releases/host-bridge/release-set.json",
    ];
    const before = paths.map((path) =>
      createHash("sha256").update(readFileSync(path)).digest("hex"),
    );
    const plan = createHostBridgeReleasePlan(process.cwd(), "minor");
    const bump = plan.alreadyPrepared ? "none" : "minor";
    assert.deepEqual(plan.versionBumps, {
      cli: bump,
      cliBundle: bump,
      libraryAgent: bump,
      librarianProfile: bump,
    });
    if (plan.alreadyPrepared) {
      const { version } = JSON.parse(readFileSync(paths[0], "utf8"));
      assert.equal(plan.targetCliVersion, version);
    }
    const after = paths.map((path) =>
      createHash("sha256").update(readFileSync(path)).digest("hex"),
    );
    assert.deepEqual(after, before);
  });

  it("accepts only an exact current, next-patch, or next-minor CLI target", function () {
    assert.strictEqual(
      resolveExactCliReleaseIntent("0.5.2-dev.19", "0.5.2-dev.20"),
      "patch",
    );
    assert.strictEqual(resolveExactCliReleaseIntent("0.3.0", "0.3.0"), "auto");
    assert.strictEqual(resolveExactCliReleaseIntent("0.3.0", "0.3.1"), "patch");
    assert.strictEqual(resolveExactCliReleaseIntent("0.3.9", "0.4.0"), "minor");
    assert.throws(
      () => resolveExactCliReleaseIntent("0.3.0", "0.3.2"),
      /next patch/i,
    );
  });

  it("plans a catalog change once and flags payload changes without an input", function () {
    const root = mkdtempSync(join(tmpdir(), "host-bridge-catalog-"));
    const write = (file: string, value: unknown) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(
        join(root, file),
        typeof value === "string" ? value : JSON.stringify(value),
      );
    };
    try {
      execFileSync("git", ["init", "-b", "main"], { cwd: root });
      write(".gitignore", "/*\n!/src/\n");
      const definitions = "contracts/host-bridge/surfaces.json";
      const manifest = JSON.parse(readFileSync(definitions, "utf8"));
      for (const surface of manifest.surfaces) surface.patch = 3;
      write(definitions, manifest);
      for (const dir of HOST_BRIDGE_PUBLIC_CONTENT.libraryAgent) {
        write(`${dir}/example`, "skill");
      }
      write("skills_src/zotero-bridge-cli/README.md", "cli");
      write("rust/zotero-bridge/scripts/install.sh", "install");
      write("rust/zotero-bridge/scripts/install.ps1", "install");
      const profile = "profiles/hermes/zotero-librarian";
      write(`${profile}/README.md`, "profile");
      const cli = {
        version: "0.5.2",
        buildFingerprint: "a".repeat(64),
        binaries: [],
      };
      write(
        "scripts/host-bridge/host-bridge-cli-release-governance.mjs",
        `console.log(JSON.stringify({fingerprint:"${cli.buildFingerprint}"}))`,
      );
      const release = "releases/host-bridge";
      write(`${release}/versions.json`, {
        version: cli.version,
        dev_version: "0.5.2-dev.7",
      });
      write(`${release}/cli-release.json`, cli);
      const digests = stagedHostBridgePayloadDigests(root);
      write(`${release}/stable/release-set.json`, {
        releaseSetId: "baseline",
        cli,
        surfaces: Object.fromEntries(
          Object.entries(digests).map(([name, contentDigest]) => [
            name,
            { version: "0.5.3", contentDigest },
          ]),
        ),
      });
      write(`${release}/stable/latest-complete-release-receipt.json`, {
        releaseSetId: "baseline",
        status: "complete",
        sourceCommit: "HEAD",
      });
      const before = createHostBridgeReleasePlan(root);
      write(
        "profiles_src/hermes/zotero-librarian/scripts/__pycache__/sample.pyc",
        "cache",
      );
      assert.equal(
        createHostBridgeReleasePlan(root).preparationKey,
        before.preparationKey,
      );
      write(`${profile}/README.md`, "drift");
      assert.deepEqual(createHostBridgeReleasePlan(root).unexplainedSurfaces, [
        "librarianProfile",
      ]);
      write(`${profile}/README.md`, "profile");
      write(".gitignore", "/*\n!/rust/\n/rust/zotero-bridge/scripts/\n");
      write("rust/zotero-bridge/Cargo.toml", "version = '0.5.3-dev.0'");
      write(`${release}/cli-release.json`, { ...cli, version: "0.5.3-dev.0" });
      const cliOnly = createHostBridgeReleasePlan(root);
      assert.isTrue(cliOnly.cliBinaryInputs);
      assert.deepEqual(cliOnly.surfacePatches, before.surfacePatches);
      write(".gitignore", "/*\n!/src/\n");
      write(`${release}/cli-release.json`, cli);
      write("src/workflows/manifestContract.ts", "new provider");
      for (const dir of [
        "addon/content/host-bridge-skills",
        `${profile}/skills`,
      ]) {
        write(
          `${dir}/zotero-library-agent/references/workflow-catalog.md`,
          "new provider",
        );
      }
      const plan = createHostBridgeReleasePlan(root);
      assert.notEqual(plan.preparationKey, before.preparationKey);
      assert.isEmpty(plan.unexplainedSurfaces);
      assert.deepEqual(plan.surfacePatches, {
        cliBundle: 3,
        libraryAgent: 4,
        librarianProfile: 4,
      });
      const dev = createHostBridgeReleasePlan(root, "auto", "dev");
      assert.equal(dev.targetCliVersion, "0.5.3-dev.0");
      assert.deepEqual(dev.surfacePatches, {
        cliBundle: 3,
        libraryAgent: 3,
        librarianProfile: 3,
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps dev iterations independent and promotes from the stable counter", async function () {
    const root = mkdtempSync(join(tmpdir(), "host-bridge-channel-versions-"));
    try {
      mkdirSync(join(root, "rust/zotero-bridge/src"), { recursive: true });
      mkdirSync(join(root, "releases/host-bridge"), { recursive: true });
      writeFileSync(
        join(root, "rust/zotero-bridge/Cargo.toml"),
        '[package]\nname = "zotero-bridge"\nversion = "0.5.10"\n',
      );
      writeFileSync(
        join(root, "rust/zotero-bridge/Cargo.lock"),
        '[[package]]\nname = "zotero-bridge"\nversion = "0.5.10"\n',
      );
      writeFileSync(
        join(root, "releases/host-bridge/versions.json"),
        JSON.stringify({ version: "0.5.1", dev_version: "0.5.2-dev.0" }),
      );
      writeFileSync(
        join(root, "releases/host-bridge/cli-release.json"),
        JSON.stringify({
          version: "0.5.10",
          buildFingerprint: "old",
          binaries: [],
        }),
      );
      for (let iteration = 0; iteration < 3; iteration++) {
        writeFileSync(
          join(root, "rust/zotero-bridge/src/main.rs"),
          `fn main() { println!("${iteration}"); }\n`,
        );
        const result = await bumpHostBridgeCliPatchVersion({
          root,
          channel: "dev",
        });
        assert.strictEqual(result.version, `0.5.2-dev.${iteration}`);
        assert.strictEqual(
          JSON.parse(
            readFileSync(
              join(root, "releases/host-bridge/versions.json"),
              "utf8",
            ),
          ).version,
          "0.5.1",
        );
      }
      const stable = await bumpHostBridgeCliPatchVersion({
        root,
        channel: "stable",
      });
      assert.strictEqual(stable.version, "0.5.2");
      const manifest = JSON.parse(
        readFileSync(
          join(root, "releases/host-bridge/cli-release.json"),
          "utf8",
        ),
      );
      assert.strictEqual(manifest.binariesVersion, "0.5.10");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps content rendering version-neutral and publication release-set-gated", function () {
    const identityPaths = [
      "releases/host-bridge/cli-release.json",
      "skills_src/zotero-bridge-cli/runner.json",
      "contracts/host-bridge/surfaces.json",
      "releases/host-bridge/release-set.json",
    ];
    const before = identityPaths.map((path) => readFileSync(path, "utf8"));
    const npmExecPath = process.env.npm_execpath;
    assert.isString(
      npmExecPath,
      "run the release coordinator tests through npm",
    );
    execFileSync(
      process.execPath,
      [
        join(dirname(npmExecPath), "npm-cli.js"),
        "run",
        "render:host-bridge-content",
      ],
      {
        cwd: process.cwd(),
        stdio: "pipe",
      },
    );
    assert.deepEqual(
      identityPaths.map((path) => readFileSync(path, "utf8")),
      before,
    );
  });

  it("keeps prepared release sets independent of ambient workflow run identity", function () {
    const releaseSet = JSON.parse(
      readFileSync("releases/host-bridge/release-set.json", "utf8"),
    );
    const previousRunId = process.env.GITHUB_RUN_ID;
    try {
      delete process.env.GITHUB_RUN_ID;
      const expected = renderHostBridgeReleaseSet({
        root: process.cwd(),
        sourceCommit: releaseSet.source.commit,
      });
      process.env.GITHUB_RUN_ID =
        "ambient-ci-run-must-not-change-prepared-identity";
      const actual = renderHostBridgeReleaseSet({
        root: process.cwd(),
        sourceCommit: releaseSet.source.commit,
      });

      assert.strictEqual(actual, expected);
      assert.notProperty(JSON.parse(actual), "workflowRun");
    } finally {
      if (previousRunId === undefined) {
        delete process.env.GITHUB_RUN_ID;
      } else {
        process.env.GITHUB_RUN_ID = previousRunId;
      }
    }
  });

  it("classifies release inputs independently from generated drift", function () {
    const binary = classifyHostBridgeReleaseChanges([
      "scripts/host-bridge/build-zotero-bridge-cli.mjs",
    ]);
    assert.isTrue(binary.cliBinaryInputs);
    assert.isFalse(Object.values(binary.patchCandidates).some(Boolean));
    const plan = classifyHostBridgeReleaseChanges([
      "rust/zotero-bridge/src/commands.rs",
      "rust/zotero-bridge/scripts/install.sh",
      "skills_src/zotero-bridge-cli/SKILL.md",
      "skills_src/zotero-library-agent/skills/zotero-library-agent/SKILL.md",
      "profiles_src/hermes/zotero-librarian/SOUL.md",
      "profiles/hermes/zotero-librarian/assets/profile-manifest-source.json",
    ]);

    assert.isTrue(plan.cliBinaryInputs);
    assert.isTrue(plan.installers);
    assert.isTrue(plan.surfaces.cliBundle);
    assert.isTrue(plan.surfaces.libraryAgent);
    assert.isTrue(plan.surfaces.librarianProfile);
    assert.deepEqual(plan.generatedOnly, [
      "profiles/hermes/zotero-librarian/assets/profile-manifest-source.json",
    ]);
  });

  it("classifies semantic sources by their published surfaces", function () {
    const cases = [
      ...[
        "src/workflows/manifestContract.ts",
        "src/config/defaults.ts",
        "scripts/host-bridge/host-bridge-workflow-catalog.ts",
        "workflows_builtin/manifest.json",
        "workflows_builtin/example/workflow-package.json",
        "workflows_builtin/example/task/workflow.json",
      ].map((path) => ({
        path,
        surfaces: {
          cliBundle: false,
          libraryAgent: true,
          librarianProfile: true,
        },
      })),
      {
        path: "skills_src/zotero-bridge-cli/README.md",
        surfaces: {
          cliBundle: true,
          libraryAgent: true,
          librarianProfile: true,
        },
      },
      {
        path: "skills_src/zotero-library-agent/skills/zotero-library-agent/SKILL.md",
        surfaces: {
          cliBundle: false,
          libraryAgent: true,
          librarianProfile: true,
        },
      },
      {
        path: "profiles_src/hermes/zotero-librarian/README.md",
        surfaces: {
          cliBundle: false,
          libraryAgent: false,
          librarianProfile: true,
        },
      },
    ];

    for (const entry of cases) {
      assert.deepEqual(
        classifyHostBridgeReleaseChanges([entry.path]).surfaces,
        entry.surfaces,
        entry.path,
      );
    }
  });

  it("creates a deterministic release set from exact CLI and surface identities", function () {
    const input = {
      sourceCommit: "abc1234",
      protocol: "host-bridge.v2",
      cliSchema: "zotero-bridge.cli.v5",
      cli: {
        version: "0.2.2",
        buildFingerprint: "f".repeat(64),
        commandCatalogChecksum: "c".repeat(64),
        binaryAggregateSha256: "b".repeat(64),
        binariesBuildFingerprint: "f".repeat(64),
        binaries: releaseBinaries(),
      },
      surfaces: {
        cliBundle: {
          version: "1.0.0",
          contentDigest: "1".repeat(64),
          repository: "host-bridge/zotero-bridge-cli-bundle",
        },
        libraryAgent: {
          version: "0.2.1",
          contentDigest: "2".repeat(64),
          repository: "leike0813/zotero-library-agent-bundle",
        },
        librarianProfile: {
          version: "0.2.3",
          contentDigest: "3".repeat(64),
          repository: "leike0813/zotero-librarian-profile",
        },
      },
    } as const;

    const first = buildHostBridgeReleaseSet(input);
    const second = buildHostBridgeReleaseSet(input);
    const validateReleaseSet = new Ajv({ strict: false }).compile(
      JSON.parse(
        readFileSync(
          join(
            process.cwd(),
            "contracts/host-bridge/schemas/host-bridge.release-set.v4.schema.json",
          ),
          "utf8",
        ),
      ),
    );
    assert.strictEqual(first.schema, "host-bridge.release-set.v4");
    assert.isTrue(
      validateReleaseSet(first),
      JSON.stringify(validateReleaseSet.errors),
    );
    assert.strictEqual(first.cli.schema, "zotero-bridge-cli-release.v1");
    assert.strictEqual(
      first.cli.identity.schema,
      "host-bridge.surface-identity.v6",
    );
    assert.strictEqual(first.releaseSetId, second.releaseSetId);
    assert.match(first.releaseSetId, /^hbrs-[a-f0-9]{24}$/);
    assert.strictEqual(
      buildHostBridgeReleaseSet({ ...input, sourceCommit: "another-commit" })
        .releaseSetId,
      first.releaseSetId,
    );
    assert.strictEqual(
      first.surfaces.libraryAgent.cliIdentity.buildFingerprint,
      input.cli.buildFingerprint,
    );

    const changed = buildHostBridgeReleaseSet({
      ...input,
      cli: {
        ...input.cli,
        buildFingerprint: "e".repeat(64),
        binariesBuildFingerprint: "e".repeat(64),
      },
    });
    assert.notStrictEqual(changed.releaseSetId, first.releaseSetId);
    const devInput = {
      ...input,
      channel: "dev",
      cli: {
        ...input.cli,
        version: "0.2.3-dev.19",
        binariesVersion: "0.2.3-dev.19",
      },
      surfaces: {
        cliBundle: {
          ...input.surfaces.cliBundle,
          version: "0.2.0-dev.19",
          mutableRef: "host-bridge/zotero-bridge-cli-bundle-dev",
        },
        libraryAgent: {
          ...input.surfaces.libraryAgent,
          version: "0.2.1-dev.19",
          mutableRef: "dev",
        },
        librarianProfile: {
          ...input.surfaces.librarianProfile,
          version: "0.2.3-dev.19",
          mutableRef: "dev",
        },
      },
    };
    const dev = buildHostBridgeReleaseSet(devInput);
    assert.strictEqual(dev.channel, "dev");
    assert.notStrictEqual(dev.releaseSetId, first.releaseSetId);
    assert.isTrue(
      validateReleaseSet(dev),
      JSON.stringify(validateReleaseSet.errors),
    );
    assert.throws(() =>
      buildHostBridgeReleaseSet({
        ...devInput,
        cli: { ...devInput.cli, binariesVersion: "0.2.3" },
      }),
    );
    assert.throws(() =>
      buildHostBridgeReleaseSet({
        ...devInput,
        surfaces: {
          ...devInput.surfaces,
          libraryAgent: {
            ...devInput.surfaces.libraryAgent,
            mutableRef: "main",
          },
        },
      }),
    );
    assert.throws(() =>
      buildHostBridgeReleaseSet({
        ...devInput,
        surfaces: {
          ...devInput.surfaces,
          libraryAgent: {
            ...devInput.surfaces.libraryAgent,
            version: "0.2.1-dev.18",
          },
        },
      }),
    );
  });

  it("rejects equal SemVer surfaces carrying a different CLI identity", function () {
    const releaseSet = buildHostBridgeReleaseSet({
      sourceCommit: "abc123",
      protocol: "host-bridge.v2",
      cliSchema: "zotero-bridge.cli.v5",
      cli: {
        version: "0.2.2",
        buildFingerprint: "f".repeat(64),
        commandCatalogChecksum: "c".repeat(64),
        binaryAggregateSha256: "b".repeat(64),
        binariesBuildFingerprint: "f".repeat(64),
        binaries: releaseBinaries(),
      },
      surfaces: {
        cliBundle: {
          version: "1.0.0",
          contentDigest: "1".repeat(64),
          repository: "host-bridge/zotero-bridge-cli-bundle",
        },
        libraryAgent: {
          version: "0.2.1",
          contentDigest: "2".repeat(64),
          repository: "leike0813/zotero-library-agent-bundle",
        },
        librarianProfile: {
          version: "0.2.3",
          contentDigest: "3".repeat(64),
          repository: "leike0813/zotero-librarian-profile",
        },
      },
    });

    const manifests = Object.values(releaseSet.surfaces).map((surface) => ({
      releaseSetId: releaseSet.releaseSetId,
      cliIdentity: { ...surface.cliIdentity },
    }));
    manifests[1].cliIdentity.buildFingerprint = "0".repeat(64);

    assert.throws(
      () => verifyHostBridgeReleaseSetSurfaces(releaseSet, manifests),
      /build fingerprint/i,
    );
  });

  it("materializes one release envelope and all seven CLI binaries for every surface", function () {
    const temporaryRoot = mkdtempSync(
      join(tmpdir(), "host-bridge-materialize-"),
    );
    const outputRoot = join(temporaryRoot, "release");
    try {
      const result = materializeHostBridgeSurfaces({ outputRoot });
      const manifests = result.surfaces.map((surface) =>
        JSON.parse(readFileSync(join(surface.path, "manifest.json"), "utf8")),
      );
      assert.lengthOf(manifests, 3);
      for (const manifest of manifests) {
        assert.strictEqual(manifest.releaseSetId, result.releaseSetId);
        assert.deepEqual(manifest.cliIdentity, manifests[0].cliIdentity);
        assert.lengthOf(manifest.releaseSet.cli.binaries, 7);
      }
      for (const surface of result.surfaces) {
        assert.isTrue(existsSync(join(surface.path, "README.md")));
        const binaryRoot =
          surface.name === "librarianProfile"
            ? join(surface.path, "assets/zotero-bridge/bin")
            : join(surface.path, "bin");
        for (const binary of manifests[0].releaseSet.cli.binaries) {
          assert.isTrue(
            existsSync(join(binaryRoot, binary.platform, binary.binary)),
          );
        }
      }
      for (const surface of result.surfaces.filter(
        (entry) => entry.name !== "librarianProfile",
      )) {
        assert.isFalse(
          existsSync(join(surface.path, "skills/zotero-bridge-cli/README.md")),
          surface.name,
        );
      }
      const paths = Object.fromEntries(
        result.surfaces.map((surface) => [surface.name, surface.path]),
      ) as Record<string, string>;
      assert.strictEqual(
        readFileSync(join(paths.cliBundle, "README.md"), "utf8"),
        readFileSync("skills_src/zotero-bridge-cli/README.md", "utf8"),
      );
      assert.include(
        readFileSync(join(paths.libraryAgent, "README.md"), "utf8"),
        "Zotero Library Agent",
      );
      assert.strictEqual(
        readFileSync(join(paths.librarianProfile, "README.md"), "utf8"),
        readFileSync("profiles/hermes/zotero-librarian/README.md", "utf8"),
      );
    } finally {
      rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });

  it("derives release payload digests from deterministic envelope-free staging", function () {
    const first = stagedHostBridgePayloadDigests(process.cwd());
    const second = stagedHostBridgePayloadDigests(process.cwd());
    assert.deepEqual(second, first);
    assert.sameMembers(Object.keys(first), [
      "cliBundle",
      "libraryAgent",
      "librarianProfile",
    ]);
    for (const digest of Object.values(first)) {
      assert.match(digest, /^[a-f0-9]{64}$/);
    }
  });

  it("excludes Python caches from release payloads", function () {
    const before = stagedHostBridgePayloadDigests(process.cwd());
    const fixture = mkdtempSync(
      join("profiles/hermes/zotero-librarian/scripts", "release-test-"),
    );
    try {
      const cacheRoot = join(fixture, "__pycache__");
      mkdirSync(cacheRoot);
      writeFileSync(join(cacheRoot, "payload.pyc"), "cache");
      assert.deepEqual(stagedHostBridgePayloadDigests(process.cwd()), before);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  it("keeps legacy publishers on the rendered README sources", function () {
    const cliPublisher = readFileSync(
      "scripts/host-bridge/publish-host-bridge-cli-bundle.ps1",
      "utf8",
    );
    const libraryPublisher = readFileSync(
      "scripts/host-bridge/publish-zotero-library-agent-bundle.ps1",
      "utf8",
    );
    assert.include(cliPublisher, "skills_src/zotero-bridge-cli/README.md");
    assert.notInclude(cliPublisher, "Join-Path $SkillDir 'README.md'");
    assert.include(libraryPublisher, 'Join-Path $agentSkillRoot "README.md"');
    assert.notInclude(cliPublisher, "# Zotero Host Bridge CLI Bundle");
    assert.notInclude(libraryPublisher, "# Zotero Library Agent Bundle");
  });
});

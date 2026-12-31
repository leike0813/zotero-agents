import { assert } from "chai";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { parse as parseYaml } from "yaml";
import {
  SYNTHESIS_SIDECAR_RUNTIME_TARGETS,
  SYNTHESIS_SIDECAR_RUNTIME_TARGET_TRIPLES,
  rebuildSynthesisSidecarRuntimeBundleManifest,
  synthesisSidecarRuntimeTargetBundlePath,
  type SynthesisSidecarRuntimeBundleManifest,
  type SynthesisSidecarRuntimeTarget,
} from "../../packages/synthesis-contracts/src/sidecarRuntimeBundle";
import { SYNTHESIS_SIDECAR_CAPABILITIES } from "../../packages/synthesis-contracts/src/sidecarSystem";
import {
  createSynthesisSidecarRuntimeInstaller,
  getSynthesisSidecarRuntimeInstallPaths,
} from "../../src/modules/synthesis/sidecar/synthesisSidecarRuntimeInstaller";
import {
  SYNTHESIS_SIDECAR_RUNTIME_TARGET_MATRIX,
  computeSynthesisSidecarRuntimeIdentities,
  computeSynthesisSidecarRuntimeBuildFingerprint,
  readSynthesisSidecarRuntimeBuildRecipe,
  synthesisSidecarRuntimeIdentityInputs,
} from "../../scripts/synthesis/synthesis-sidecar-runtime-release-governance";
import { checkSynthesisSidecarRuntimeFreshness } from "../../scripts/synthesis/check-synthesis-sidecar-runtime-freshness";
import {
  stageSynthesisSidecarRuntimePrebuildArchives,
  stageSynthesisSidecarRuntimePrebuildSet,
} from "../../scripts/synthesis/stage-synthesis-sidecar-runtime-prebuilds";
import { syncSynthesisSidecarRuntimePrebuilds } from "../../scripts/synthesis/sync-synthesis-sidecar-runtime-prebuilds";
import {
  assertSynthesisSidecarRuntimePrebuildResultIdentity,
  assertSynthesisSidecarRuntimePrebuildResultSet,
  rebuildSynthesisSidecarVerificationResult,
  rebuildSynthesisSidecarRuntimePrebuildSet,
  rebuildSynthesisSidecarRuntimePrebuildResult,
} from "../../packages/synthesis-contracts/src/sidecarRuntimeRelease";
import {
  advanceSynthesisSidecarRuntimeReleaseReceipt,
  createSynthesisSidecarRuntimeReleaseReceipt,
} from "../../scripts/synthesis/synthesis-sidecar-runtime-release-controller";
import { loopbackRequest } from "../../scripts/synthesis/smoke-synthesis-rust-durable-candidate";
import { selectTrustedSynthesisSidecarVerification } from "../../scripts/synthesis/resolve-synthesis-sidecar-verification";
import {
  resolveSynthesisSidecarRuntimeCache,
  runSynthesisSidecarRuntimeCacheCommand,
} from "../../scripts/synthesis/resolve-synthesis-sidecar-runtime-cache";
import {
  packageSynthesisSidecarRuntimeSymbols,
  rebuildSynthesisSidecarRuntimeSymbolManifest,
} from "../../scripts/synthesis/package-synthesis-sidecar-runtime-symbols";
import { publishImmutableSynthesisSidecarRuntimeSet } from "../../scripts/synthesis/publish-synthesis-sidecar-runtime-prebuild";
import { extractSynthesisSidecarRuntimeArchive } from "../../scripts/synthesis/download-synthesis-sidecar-runtime-cache";

const ROOT = path.resolve(import.meta.dirname, "../..");
const INSTALL_TARGET = process.platform === "win32" ? "win32-x64" : "linux-x64";

function sha256(bytes: Uint8Array | string) {
  return createHash("sha256").update(bytes).digest("hex");
}

function bytes(value: string) {
  return new TextEncoder().encode(value);
}

function createBundle(
  target: SynthesisSidecarRuntimeTarget = "linux-x64",
  options: {
    bundleId?: string;
    buildFingerprint?: string;
    sourceFingerprint?: string;
    contentId?: string;
    createdAt?: string;
    expiresAt?: string | null;
  } = {},
) {
  const executable =
    target === "win32-x64" ? "synthesis-sidecar.exe" : "synthesis-sidecar";
  const assets = new Map<string, Uint8Array>([
    [
      executable,
      bytes(`native-${target}-${options.contentId || options.bundleId || "a"}`),
    ],
    [
      "provenance.json",
      bytes('{"schema":"synthesis-rust-sidecar-provenance.v2"}\n'),
    ],
    [
      "licenses.json",
      bytes(
        '{"schema":"synthesis-rust-sidecar-license-inventory.v1","packages":[]}\n',
      ),
    ],
    ["LICENSE-AGPL-3.0.txt", bytes("AGPL-3.0-only\n")],
  ]);
  const manifest = rebuildSynthesisSidecarRuntimeBundleManifest({
    schema: "synthesis-sidecar-runtime-bundle.v3",
    bundleId: options.bundleId || "a".repeat(64),
    implementation: "rust-native",
    serviceVersion: "0.1.0",
    protocolVersion: "synthesis-sidecar.v1",
    target,
    targetTriple: SYNTHESIS_SIDECAR_RUNTIME_TARGET_TRIPLES[target],
    executable,
    buildFingerprint: options.buildFingerprint || "b".repeat(64),
    capabilities: [...SYNTHESIS_SIDECAR_CAPABILITIES],
    createdAt: options.createdAt || "2026-07-27T00:00:00.000Z",
    expiresAt: options.expiresAt ?? null,
    provenance: {
      sourceFingerprint: options.sourceFingerprint || "c".repeat(64),
      toolchain: "nightly-2026-07-25",
      cargoLockSha256: "d".repeat(64),
      licenseInventory: "licenses.json",
    },
    files: Array.from(assets.entries())
      .map(([filePath, value]) => ({
        path: filePath,
        bytes: value.byteLength,
        sha256: sha256(value),
        executable: filePath === executable,
      }))
      .sort((left, right) => left.path.localeCompare(right.path)),
  });
  return { manifest, assets };
}

function packagedReader(
  target: SynthesisSidecarRuntimeTarget,
  bundle: ReturnType<typeof createBundle>,
) {
  const prefix = `bin/${synthesisSidecarRuntimeTargetBundlePath(target)}/`;
  return async (relativePath: string) => {
    if (relativePath === `${prefix}manifest.json`) {
      return bytes(`${JSON.stringify(bundle.manifest)}\n`);
    }
    const value = bundle.assets.get(relativePath.slice(prefix.length));
    return value ? new Uint8Array(value) : null;
  };
}

function writeBundle(
  root: string,
  target: SynthesisSidecarRuntimeTarget,
  bundle: ReturnType<typeof createBundle>,
  relativeRoot = target,
) {
  const targetRoot = path.join(root, relativeRoot);
  fs.mkdirSync(targetRoot, { recursive: true });
  fs.writeFileSync(
    path.join(targetRoot, "manifest.json"),
    `${JSON.stringify(bundle.manifest)}\n`,
  );
  for (const [relativePath, value] of bundle.assets) {
    const filePath = path.join(targetRoot, relativePath);
    fs.writeFileSync(filePath, value);
    if (relativePath === bundle.manifest.executable && target !== "win32-x64") {
      fs.chmodSync(filePath, 0o755);
    }
  }
}

function writeAddonBundle(
  root: string,
  target: SynthesisSidecarRuntimeTarget,
  bundle: ReturnType<typeof createBundle>,
) {
  writeBundle(
    root,
    target,
    bundle,
    synthesisSidecarRuntimeTargetBundlePath(target),
  );
}

describe("Synthesis sidecar native runtime packaging", function () {
  this.timeout(30_000);

  for (const scenario of [
    {
      name: "stops the ordinary build before generation when native freshness fails",
      freshnessExitCode: 17,
      reachesBuild: false,
      exitCode: 17,
    },
    {
      name: "continues the ordinary build after native freshness succeeds",
      freshnessExitCode: 0,
      reachesBuild: true,
      exitCode: 19,
    },
  ]) {
    it(scenario.name, function () {
      const root = fs.mkdtempSync(
        path.join(os.tmpdir(), "zs-build-freshness-"),
      );
      const pkg = JSON.parse(
        fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
      );
      const npmCli = process.env.npm_execpath;
      assert.isString(npmCli, "run the packaging tests through npm");
      fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
          private: true,
          scripts: {
            ...pkg.scripts,
            "check:synthesis-sidecar-runtime-freshness": "node freshness.cjs",
            "build:help-docs": "node generation.cjs",
          },
        }),
      );
      fs.writeFileSync(
        path.join(root, "freshness.cjs"),
        "require('node:fs').writeFileSync('freshness-ran', '');process.exit(Number(process.env.SYNTHESIS_TEST_FRESHNESS_EXIT));",
      );
      fs.writeFileSync(
        path.join(root, "generation.cjs"),
        "require('node:fs').writeFileSync('generation-ran', '');process.exit(19);",
      );
      const result = spawnSync(
        process.execPath,
        [npmCli!, "run", "build", "--silent"],
        {
          cwd: root,
          env: {
            ...process.env,
            SYNTHESIS_TEST_FRESHNESS_EXIT: String(scenario.freshnessExitCode),
          },
          encoding: "utf8",
          timeout: 10_000,
          windowsHide: true,
        },
      );
      assert.isUndefined(result.error);
      assert.equal(result.status, scenario.exitCode);
      assert.isTrue(fs.existsSync(path.join(root, "freshness-ran")));
      assert.equal(
        fs.existsSync(path.join(root, "generation-ran")),
        scenario.reachesBuild,
      );
    });
  }

  it("separates runtime, bundle, verification, and pipeline identities", async function () {
    const inputs = await synthesisSidecarRuntimeIdentityInputs(ROOT);
    for (const embedded of [
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/registry.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/worker.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/compute.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/transfer.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/topic-domain.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/common.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/client-citation-graph.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/client-topic-workbench.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/client-reference-canonical.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/client-tag.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/client-artifact-library-debug.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/client-concept-topic-graph.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/client-workflow-review.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/system.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/reverse-host.schema.json",
      "packages/synthesis-contracts/contract-set/canonical-literature-artifacts-v1/schemas/source-reference-artifact.schema.json",
      "packages/synthesis-contracts/contract-set/canonical-literature-artifacts-v1/schemas/citation-analysis-artifact.schema.json",
      "packages/synthesis-contracts/contract-set/canonical-literature-artifacts-v1/schemas/literature-score-artifact.schema.json",
      "packages/synthesis-contracts/contract-set/synthesis-artifact-library-debug-surface-v1/schemas.json",
      "packages/synthesis-contracts/contract-set/synthesis-production-client-v1/capabilities.json",
      "packages/synthesis-contracts/contract-set/synthesis-production-client-v1/operations.json",
      "rust/synthesis-sidecar/crates/synthesis-repository/src/schema.sql",
    ]) {
      assert.include(inputs.source, embedded);
      assert.include(inputs.build, embedded);
    }
    assert.notInclude(
      inputs.build,
      ".github/workflows/prebuild-synthesis-sidecar-runtime.yml",
    );
    assert.notInclude(
      inputs.source,
      "rust/synthesis-sidecar/build-recipe.json",
    );
    assert.include(inputs.build, "rust/synthesis-sidecar/build-recipe.json");
    assert.notInclude(
      inputs.source,
      "rust/synthesis-sidecar/crates/synthesis-test-support/src/lib.rs",
    );
    assert.include(
      inputs.verification,
      "rust/synthesis-sidecar/crates/synthesis-test-support/src/lib.rs",
    );
    assert.include(
      inputs.verificationPipeline,
      ".github/workflows/verify-synthesis-sidecar.yml",
    );
    assert.include(
      inputs.verification,
      "packages/synthesis-application/src/index.ts",
    );
    assert.notInclude(
      inputs.verification,
      "apps/synthesis-service/src/isolatedRepository.ts",
    );
    assert.include(
      inputs.prebuildPipeline,
      ".github/workflows/prebuild-synthesis-sidecar-runtime.yml",
    );
    assert.include(
      inputs.prebuildPipeline,
      "scripts/synthesis/package-synthesis-sidecar-runtime-symbols.ts",
    );
    assert.notInclude(
      inputs.build,
      "scripts/synthesis/package-synthesis-sidecar-runtime-symbols.ts",
    );
    for (const file of [
      "scripts/native-artifacts.ts",
      "scripts/publish-native-assets.sh",
      "scripts/check-native-git.mjs",
    ]) {
      assert.include(inputs.releasePipeline, file);
      assert.notInclude(inputs.build, file);
    }
    const identities = await computeSynthesisSidecarRuntimeIdentities(ROOT);
    for (const value of [
      identities.sourceFingerprint,
      identities.buildFingerprint,
      identities.verificationFingerprint,
      identities.prebuildPipelineRevision,
      identities.verificationPipelineRevision,
      identities.releasePipelineRevision,
    ]) {
      assert.match(value, /^[a-f0-9]{64}$/);
    }
  });

  it("accepts only trusted closed three-host verification evidence", function () {
    const receipt = rebuildSynthesisSidecarVerificationResult({
      schema: "synthesis-sidecar-verification-result.v2",
      repository: "example/zotero-agents",
      workflow: "verify-synthesis-sidecar.yml",
      runId: 41,
      event: "push",
      sourceSha: "a".repeat(40),
      sourceFingerprint: "d".repeat(64),
      buildFingerprint: "e".repeat(64),
      verificationFingerprint: "b".repeat(64),
      verificationPipelineRevision: "c".repeat(64),
      hosts: { linux: "passed", windows: "passed", macos: "passed" },
    });
    assert.equal(receipt.event, "push");
    assert.equal(
      selectTrustedSynthesisSidecarVerification({
        candidates: [
          {
            value: { ...receipt, sourceSha: "d".repeat(40), runId: 40 },
            run: {
              runId: 40,
              sourceSha: "d".repeat(40),
              event: "push",
            },
          },
          {
            value: receipt,
            run: {
              runId: receipt.runId,
              sourceSha: receipt.sourceSha,
              event: receipt.event,
            },
          },
        ],
        repository: receipt.repository,
        sourceSha: receipt.sourceSha,
        sourceFingerprint: receipt.sourceFingerprint,
        buildFingerprint: receipt.buildFingerprint,
        verificationFingerprint: receipt.verificationFingerprint,
        verificationPipelineRevision: receipt.verificationPipelineRevision,
      }).receipt?.runId,
      41,
    );
    assert.throws(() =>
      rebuildSynthesisSidecarVerificationResult({
        ...receipt,
        event: "pull_request",
      }),
    );
    assert.throws(() =>
      rebuildSynthesisSidecarVerificationResult({
        ...receipt,
        hosts: { linux: "passed", windows: "failed", macos: "passed" },
      }),
    );
    const mismatchedMetadata = selectTrustedSynthesisSidecarVerification({
      candidates: [
        {
          value: receipt,
          run: {
            runId: receipt.runId + 1,
            sourceSha: receipt.sourceSha,
            event: receipt.event,
          },
        },
      ],
      repository: receipt.repository,
      sourceSha: receipt.sourceSha,
      sourceFingerprint: receipt.sourceFingerprint,
      buildFingerprint: receipt.buildFingerprint,
      verificationFingerprint: receipt.verificationFingerprint,
      verificationPipelineRevision: receipt.verificationPipelineRevision,
    });
    assert.isNull(mismatchedMetadata.receipt);
    assert.deepEqual(mismatchedMetadata.diagnostics, [
      { code: "run_metadata_mismatch", runId: receipt.runId + 1 },
    ]);
  });

  it("reuses cache candidates only from the exact source SHA", async function () {
    const currentSha = "1".repeat(40);
    const donorSha = "2".repeat(40);
    const resolution = await resolveSynthesisSidecarRuntimeCache({
      repo: "example/zotero-agents",
      sourceSha: currentSha,
      sourceFingerprint: "a".repeat(64),
      buildFingerprint: "b".repeat(64),
      listRuns: async () => [
        { databaseId: 10, conclusion: "failure", sourceSha: donorSha },
        { databaseId: 9, conclusion: "failure", sourceSha: currentSha },
      ],
      listArtifacts: async ({ runId }) =>
        runId === 10
          ? [
              {
                artifactId: 100,
                name: "synthesis-sidecar-runtime-linux-x64",
                sizeInBytes: 999,
                archiveDownloadUrl: "https://example.test/donor-linux-x64",
                expired: false,
              },
            ]
          : [
              ...SYNTHESIS_SIDECAR_RUNTIME_TARGETS.map((target, index) => ({
                artifactId: index + 1,
                name: `synthesis-sidecar-runtime-${target}`,
                sizeInBytes: 100 + index,
                archiveDownloadUrl: `https://example.test/${target}`,
                expired: target === "linux-arm",
              })),
              {
                artifactId: 99,
                name: "synthesis-sidecar-runtime-symbols-win32-x64",
                sizeInBytes: 200,
                archiveDownloadUrl: "https://example.test/win32-x64-symbols",
                expired: false,
              },
            ],
    });
    assert.equal(
      resolution.schema,
      "synthesis-sidecar-runtime-cache-resolution.v4",
    );
    assert.isTrue(resolution.platforms["linux-x64"].candidate);
    assert.equal(resolution.platforms["linux-x64"].sourceSha, currentSha);
    assert.equal(resolution.platforms["linux-x64"].runId, 9);
    assert.isFalse(resolution.platforms["linux-arm"].candidate);
    assert.equal(resolution.platforms["linux-arm"].reason, "artifact_expired");
  });

  it("requires the matching Windows symbol artifact before reusing a cache run", async function () {
    const resolution = await resolveSynthesisSidecarRuntimeCache({
      repo: "example/zotero-agents",
      sourceSha: "1".repeat(40),
      sourceFingerprint: "a".repeat(64),
      buildFingerprint: "b".repeat(64),
      listRuns: async () => [
        { databaseId: 9, conclusion: "success", sourceSha: "1".repeat(40) },
      ],
      listArtifacts: async () => [
        {
          artifactId: 1,
          name: "synthesis-sidecar-runtime-win32-x64",
          sizeInBytes: 100,
          archiveDownloadUrl: "https://example.test/win32-x64",
          expired: false,
        },
      ],
    });
    assert.isFalse(resolution.platforms["win32-x64"].candidate);
    assert.equal(
      resolution.platforms["win32-x64"].reason,
      "matching_symbol_artifact_missing",
    );
  });

  it("extracts a cached archive through the host tar boundary", async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "zs-sidecar-extract-"));
    const source = path.join(root, "source", "linux-x64");
    const archive = path.join(root, "runtime.tar.gz");
    const output = path.join(root, "output");
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, "probe.txt"), "extracted\n");
    execFileSync(
      "tar",
      ["-czf", "runtime.tar.gz", "-C", "source", "linux-x64"],
      {
        cwd: root,
      },
    );

    await extractSynthesisSidecarRuntimeArchive({
      archivePath: archive,
      outputRoot: output,
    });

    assert.equal(
      fs.readFileSync(path.join(output, "linux-x64", "probe.txt"), "utf8"),
      "extracted\n",
    );
  });

  it("writes cache resolution output when its parent directory does not exist", async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "zs-sidecar-cache-"));
    const output = path.join(root, "nested", "cache-resolution.json");
    await runSynthesisSidecarRuntimeCacheCommand(
      [
        "--repo=example/zotero-agents",
        `--source-sha=${"1".repeat(40)}`,
        `--build-fingerprint=${"2".repeat(64)}`,
        `--source-fingerprint=${"3".repeat(64)}`,
        `--output=${output}`,
      ],
      { listRuns: async () => [] },
    );

    const resolution = JSON.parse(fs.readFileSync(output, "utf8"));
    assert.equal(
      resolution.schema,
      "synthesis-sidecar-runtime-cache-resolution.v4",
    );
    assert.equal(resolution.repository, "example/zotero-agents");
  });

  it("packages deterministic Windows symbols outside runtime bundles", async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "zs-sidecar-symbols-"));
    const executablePath = path.join(root, "synthesis-sidecar.exe");
    const pdbPath = path.join(root, "synthesis-sidecar.pdb");
    const first = path.join(root, "first");
    const second = path.join(root, "second");
    fs.writeFileSync(executablePath, "exe-bytes");
    fs.writeFileSync(pdbPath, "pdb-bytes-with-debug-records");
    const args = {
      sourceCommit: "1".repeat(40),
      sourceFingerprint: "2".repeat(64),
      buildFingerprint: "3".repeat(64),
      executablePath,
      pdbPath,
    };
    const manifest = await packageSynthesisSidecarRuntimeSymbols({
      ...args,
      outputRoot: first,
    });
    await packageSynthesisSidecarRuntimeSymbols({
      ...args,
      outputRoot: second,
    });
    const rebuilt = rebuildSynthesisSidecarRuntimeSymbolManifest(
      JSON.parse(fs.readFileSync(path.join(first, "manifest.json"), "utf8")),
    );
    const compressed = fs.readFileSync(
      path.join(first, "synthesis-sidecar.pdb.gz"),
    );
    assert.deepEqual(rebuilt, manifest);
    assert.throws(() =>
      rebuildSynthesisSidecarRuntimeSymbolManifest({
        ...manifest,
        archive: { ...manifest.archive, unexpected: true },
      }),
    );
    assert.equal(sha256(compressed), manifest.archive.sha256);
    assert.equal(sha256(gunzipSync(compressed)), manifest.pdb.sha256);
    assert.deepEqual(
      compressed,
      fs.readFileSync(path.join(second, "synthesis-sidecar.pdb.gz")),
    );
    assert.deepEqual(fs.readdirSync(first).sort(), [
      "manifest.json",
      "synthesis-sidecar.pdb.gz",
    ]);
    const runtime = createBundle("win32-x64");
    assert.isFalse(
      [...runtime.assets.keys()].some((name) => name.endsWith(".pdb")),
    );
  });

  it("publishes symbols immutably across source commits", async function () {
    const root = fs.mkdtempSync(
      path.join(os.tmpdir(), "zs-sidecar-symbol-store-"),
    );
    const remote = path.join(root, "remote.git");
    const candidateSet = path.join(root, "set");
    const firstSymbols = path.join(root, "symbols-first");
    const secondSymbols = path.join(root, "symbols-second");
    const conflictingSymbols = path.join(root, "symbols-conflicting");
    const executablePath = path.join(root, "synthesis-sidecar.exe");
    const pdbPath = path.join(root, "synthesis-sidecar.pdb");
    const aggregate = "a".repeat(64);
    const sourceFingerprint = "c".repeat(64);
    const buildFingerprint = "b".repeat(64);
    const firstSha = "1".repeat(40);
    const secondSha = "2".repeat(40);
    execFileSync("git", ["init", "--bare", remote], { stdio: "pipe" });
    fs.mkdirSync(candidateSet);
    fs.writeFileSync(
      path.join(candidateSet, "manifest.json"),
      Buffer.from([0, 1]),
    );
    fs.writeFileSync(executablePath, bytes("same executable"));
    fs.writeFileSync(pdbPath, bytes("first pdb"));
    await packageSynthesisSidecarRuntimeSymbols({
      sourceCommit: firstSha,
      sourceFingerprint,
      buildFingerprint,
      executablePath,
      pdbPath,
      outputRoot: firstSymbols,
    });
    fs.writeFileSync(pdbPath, bytes("second pdb"));
    await packageSynthesisSidecarRuntimeSymbols({
      sourceCommit: secondSha,
      sourceFingerprint,
      buildFingerprint,
      executablePath,
      pdbPath,
      outputRoot: secondSymbols,
    });

    const first = await publishImmutableSynthesisSidecarRuntimeSet({
      remote,
      temporaryRoot: path.join(root, "first"),
      candidateSet,
      aggregate,
      candidateSymbols: { root: firstSymbols, sourceSha: firstSha },
    });
    const second = await publishImmutableSynthesisSidecarRuntimeSet({
      remote,
      temporaryRoot: path.join(root, "second"),
      candidateSet,
      aggregate,
      candidateSymbols: { root: secondSymbols, sourceSha: secondSha },
    });
    assert.notEqual(second, first);

    const checkout = path.join(root, "checkout");
    execFileSync(
      "git",
      [
        "clone",
        "--branch",
        "synthesis-sidecar-runtime-prebuilds",
        remote,
        checkout,
      ],
      { stdio: "pipe" },
    );
    assert.isTrue(fs.existsSync(path.join(checkout, "sets", aggregate)));
    for (const sourceSha of [firstSha, secondSha]) {
      const symbolRoot = path.join(checkout, "symbols", sourceSha, "win32-x64");
      const symbolManifest = JSON.parse(
        fs.readFileSync(path.join(symbolRoot, "manifest.json"), "utf8"),
      ) as Record<string, unknown>;
      assert.equal(symbolManifest.sourceCommit, sourceSha);
      assert.isFalse(
        fs.existsSync(path.join(symbolRoot, "synthesis-sidecar.pdb.gz")),
      );
    }

    fs.writeFileSync(pdbPath, bytes("conflicting first pdb"));
    await packageSynthesisSidecarRuntimeSymbols({
      sourceCommit: firstSha,
      sourceFingerprint,
      buildFingerprint,
      executablePath,
      pdbPath,
      outputRoot: conflictingSymbols,
    });
    await publishImmutableSynthesisSidecarRuntimeSet({
      remote,
      temporaryRoot: path.join(root, "conflict"),
      candidateSet,
      aggregate,
      candidateSymbols: { root: conflictingSymbols, sourceSha: firstSha },
    }).then(
      () => assert.fail("expected immutable Windows symbol conflict"),
      (error) =>
        assert.include(
          error instanceof Error ? error.message : String(error),
          "Windows symbols",
        ),
    );
  });

  it("strictly rebuilds the XPI-owned native manifest", function () {
    const { manifest } = createBundle();
    assert.equal(manifest.implementation, "rust-native");
    assert.equal(manifest.targetTriple, "x86_64-unknown-linux-gnu");
    assert.deepEqual(manifest.capabilities, SYNTHESIS_SIDECAR_CAPABILITIES);
    assert.isTrue(Object.isFrozen(manifest));

    for (const invalid of [
      { ...manifest, nodeVersion: "24.18.0" },
      { ...manifest, targetTriple: "x86_64-unknown-linux-musl" },
      { ...manifest, capabilities: [...manifest.capabilities].reverse() },
      { ...manifest, executable: "../synthesis-sidecar" },
      { ...manifest, expiresAt: "2026-01-01T00:00:00.000Z" },
      { ...manifest, platformSignature: { scheme: "authenticode" } },
      { ...manifest, schema: "synthesis-sidecar-runtime-bundle.v2" },
    ]) {
      assert.throws(() =>
        rebuildSynthesisSidecarRuntimeBundleManifest(invalid),
      );
    }
  });

  it("packages one native executable without Node or JavaScript runtime files", function () {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "zs-native-runtime-package-"),
    );
    const binary = path.join(tempRoot, "synthesis-sidecar");
    const output = path.join(tempRoot, "bundle");
    fs.writeFileSync(binary, "native-binary");
    execFileSync(
      process.execPath,
      [
        path.join(ROOT, "node_modules/tsx/dist/cli.mjs"),
        path.join(
          ROOT,
          "scripts/synthesis/package-synthesis-sidecar-runtime.ts",
        ),
        "--target=linux-x64",
        `--rust-sidecar=${binary}`,
        "--created-at=2026-07-27T00:00:00.000Z",
        "--platform-signature=not-applicable",
        `--output=${output}`,
      ],
      { cwd: ROOT, stdio: "pipe" },
    );
    const names = fs.readdirSync(output).sort();
    assert.deepEqual(names, [
      "LICENSE-AGPL-3.0.txt",
      "licenses.json",
      "manifest.json",
      "provenance.json",
      "synthesis-sidecar",
    ]);
    const manifest = rebuildSynthesisSidecarRuntimeBundleManifest(
      JSON.parse(fs.readFileSync(path.join(output, "manifest.json"), "utf8")),
    );
    assert.equal(manifest.files.length, 4);
    assert.notInclude(JSON.stringify(manifest), "nodeVersion");
    assert.notInclude(JSON.stringify(manifest), "entrypoint");
  });

  it("materializes one current XPI bundle and reuses verified content", async function () {
    const runtimeRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "zs-native-runtime-install-"),
    );
    const firstBundle = createBundle(INSTALL_TARGET, {
      bundleId: "1".repeat(64),
    });
    let reads = 0;
    const installer = createSynthesisSidecarRuntimeInstaller({
      runtimeRoot,
      target: INSTALL_TARGET,
      readPackagedAsset: async (relativePath) => {
        reads += 1;
        return packagedReader(INSTALL_TARGET, firstBundle)(relativePath);
      },
    });

    const first = await installer.ensureInstalled();
    const firstReads = reads;
    const second = await installer.ensureInstalled();
    const paths = getSynthesisSidecarRuntimeInstallPaths(runtimeRoot);

    assert.equal(first.state, "ready", JSON.stringify(first.diagnostics));
    assert.equal(second.state, "ready");
    assert.equal(first.executablePath, second.executablePath);
    assert.equal(first.installRoot, paths.currentDir);
    assert.equal(fs.readdirSync(paths.root).sort().join(","), "current");
    assert.isAtLeast(reads, firstReads);
  });

  it("atomically replaces current content and leaves legacy runtime state inert", async function () {
    const runtimeRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "zs-native-runtime-replace-"),
    );
    const first = createBundle(INSTALL_TARGET, { bundleId: "1".repeat(64) });
    const second = createBundle(INSTALL_TARGET, {
      bundleId: "2".repeat(64),
      buildFingerprint: "e".repeat(64),
    });
    let selected = first;
    const installer = createSynthesisSidecarRuntimeInstaller({
      runtimeRoot,
      target: INSTALL_TARGET,
      readPackagedAsset: async (relativePath) =>
        packagedReader(INSTALL_TARGET, selected)(relativePath),
    });
    const paths = getSynthesisSidecarRuntimeInstallPaths(runtimeRoot);
    fs.mkdirSync(paths.legacyVersionsDir, { recursive: true });
    fs.writeFileSync(paths.legacyActivePointerPath, "legacy-active\n");
    fs.writeFileSync(
      path.join(paths.legacyVersionsDir, "legacy"),
      "legacy-version\n",
    );

    assert.equal(
      (await installer.ensureInstalled()).bundleId,
      first.manifest.bundleId,
    );
    selected = second;
    assert.equal(
      (await installer.ensureInstalled()).bundleId,
      second.manifest.bundleId,
    );
    assert.equal(
      fs.readFileSync(paths.legacyActivePointerPath, "utf8"),
      "legacy-active\n",
    );
    assert.equal(
      fs.readFileSync(path.join(paths.legacyVersionsDir, "legacy"), "utf8"),
      "legacy-version\n",
    );
  });

  it("treats XPI manifest expiry as release metadata, not startup policy", async function () {
    const expired = createBundle(INSTALL_TARGET, {
      expiresAt: "2026-07-28T00:00:00.000Z",
    });
    const restartInstaller = createSynthesisSidecarRuntimeInstaller({
      runtimeRoot: fs.mkdtempSync(path.join(os.tmpdir(), "zs-expired-active-")),
      target: INSTALL_TARGET,
      readPackagedAsset: packagedReader(INSTALL_TARGET, expired),
    });
    assert.equal((await restartInstaller.ensureInstalled()).state, "ready");
    assert.equal((await restartInstaller.ensureInstalled()).state, "ready");
  });

  it("verifies all seven native prebuilds and build workflow governance", async function () {
    const assetRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "zs-native-freshness-"),
    );
    const build = await computeSynthesisSidecarRuntimeBuildFingerprint(ROOT);
    for (const target of SYNTHESIS_SIDECAR_RUNTIME_TARGETS) {
      writeAddonBundle(
        assetRoot,
        target,
        createBundle(target, { buildFingerprint: build.fingerprint }),
      );
    }
    const freshness = await checkSynthesisSidecarRuntimeFreshness(
      ROOT,
      assetRoot,
    );
    assert.isTrue(freshness.ok);
    assert.equal(freshness.implementation, "rust-native");
    assert.deepEqual(
      freshness.targets,
      SYNTHESIS_SIDECAR_RUNTIME_TARGET_MATRIX,
    );

    writeAddonBundle(
      assetRoot,
      "win32-x64",
      createBundle("win32-x64", { buildFingerprint: "0".repeat(64) }),
    );
    const stale = await checkSynthesisSidecarRuntimeFreshness(ROOT, assetRoot);
    assert.isFalse(stale.ok);
    assert.isTrue(
      stale.diagnostics.some(
        (diagnostic) => diagnostic.code === "build_fingerprint_mismatch",
      ),
    );

    const targetRoot = path.join(
      assetRoot,
      synthesisSidecarRuntimeTargetBundlePath("win32-x64"),
    );
    for (const scenario of [
      { file: "synthesis-sidecar.exe", code: "file_mismatch" },
      { file: "manifest.json", code: "bundle_unreadable" },
    ]) {
      writeAddonBundle(
        assetRoot,
        "win32-x64",
        createBundle("win32-x64", { buildFingerprint: build.fingerprint }),
      );
      const filePath = path.join(targetRoot, scenario.file);
      if (scenario.file === "manifest.json") fs.unlinkSync(filePath);
      else fs.appendFileSync(filePath, "damaged");
      const invalid = await checkSynthesisSidecarRuntimeFreshness(
        ROOT,
        assetRoot,
      );
      assert.isFalse(invalid.ok);
      assert.isTrue(
        invalid.diagnostics.some(
          (diagnostic) => diagnostic.code === scenario.code,
        ),
      );
    }

    const workflowSource = fs.readFileSync(
      path.join(
        ROOT,
        ".github/workflows/prebuild-synthesis-sidecar-runtime.yml",
      ),
      "utf8",
    );
    const verificationWorkflowSource = fs.readFileSync(
      path.join(ROOT, ".github/workflows/verify-synthesis-sidecar.yml"),
      "utf8",
    );
    const recipe = readSynthesisSidecarRuntimeBuildRecipe({ root: ROOT });
    assert.deepEqual(
      recipe.targets.map((target) => target.platform),
      SYNTHESIS_SIDECAR_RUNTIME_TARGETS,
    );
    assert.deepEqual(
      recipe.targets.map((target) => target.target),
      SYNTHESIS_SIDECAR_RUNTIME_TARGETS.map(
        (target) => SYNTHESIS_SIDECAR_RUNTIME_TARGET_TRIPLES[target],
      ),
    );
    assert.deepEqual(
      recipe.targets
        .filter((target) => target.useZig)
        .map((target) => target.platform),
      ["linux-x86", "linux-x64", "linux-arm"],
    );
    assert.deepInclude(recipe.targets, {
      runner: "ubuntu-24.04-arm",
      platform: "linux-arm64",
      target: "aarch64-unknown-linux-gnu",
      binary: "synthesis-sidecar",
      useZig: false,
      nativeSmoke: true,
    });
    assert.deepInclude(recipe.targets, {
      runner: "windows-2025",
      platform: "win32-x64",
      target: "x86_64-pc-windows-msvc",
      binary: "synthesis-sidecar.exe",
      useZig: false,
      nativeSmoke: true,
      rustFlags:
        "-C target-feature=+crt-static -C debuginfo=1 -C link-arg=/Brepro",
    });

    const invalidRecipeRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "zs-native-recipe-"),
    );
    const invalidRecipePath = path.join(
      invalidRecipeRoot,
      "rust/synthesis-sidecar/build-recipe.json",
    );
    fs.mkdirSync(path.dirname(invalidRecipePath), { recursive: true });
    fs.writeFileSync(
      invalidRecipePath,
      JSON.stringify({
        ...recipe,
        targets: recipe.targets.map((target, index) =>
          index === 0 ? { ...target, target: "invalid-target" } : target,
        ),
      }),
    );
    assert.throws(() =>
      readSynthesisSidecarRuntimeBuildRecipe({ root: invalidRecipeRoot }),
    );
    fs.writeFileSync(
      invalidRecipePath,
      JSON.stringify({
        ...recipe,
        targets: recipe.targets.map((target) =>
          target.platform === "win32-x64"
            ? { ...target, rustFlags: "" }
            : target,
        ),
      }),
    );
    assert.throws(() =>
      readSynthesisSidecarRuntimeBuildRecipe({ root: invalidRecipeRoot }),
    );
    fs.writeFileSync(
      invalidRecipePath,
      JSON.stringify({
        ...recipe,
        targets: recipe.targets.map((target) =>
          target.platform === "linux-arm64"
            ? { ...target, useZig: true }
            : target,
        ),
      }),
    );
    assert.throws(() =>
      readSynthesisSidecarRuntimeBuildRecipe({ root: invalidRecipeRoot }),
    );

    const workflow = parseYaml(workflowSource) as {
      permissions?: { contents?: string };
      jobs?: {
        prebuild?: {
          needs?: string;
          strategy?: { matrix?: { include?: string } };
          steps?: Array<{ name?: string; env?: Record<string, string> }>;
        };
      };
    };
    assert.equal(workflow.permissions?.contents, "write");
    assert.equal(workflow.jobs?.prebuild?.needs, "plan");
    assert.equal(
      workflow.jobs?.prebuild?.strategy?.matrix?.include,
      "${{ fromJSON(needs.plan.outputs.build_matrix) }}",
    );
    assert.equal(
      workflow.jobs?.prebuild?.steps?.find(
        (step) => step.name === "Build and package target",
      )?.env?.RUSTFLAGS,
      "${{ matrix.rustFlags }}",
    );
    assert.include(
      workflowSource,
      "dtolnay/rust-toolchain@2c7215f132e9ebf062739d9130488b56d53c060c",
    );
    assert.include(
      workflowSource,
      "goto-bus-stop/setup-zig@abea47f85e598557f500fa1fd2ab7464fcb39406",
    );
    assert.include(workflowSource, "cargo install cargo-zigbuild --locked");
    assert.include(
      workflowSource,
      'cargo +${{ needs.plan.outputs.rust_toolchain }} build --release --locked --target "${{ matrix.target }}"',
    );
    assert.notInclude(workflowSource, "gcc-multilib");
    assert.notInclude(workflowSource, "gcc-arm-linux-gnueabihf");
    assert.notInclude(workflowSource, "cargo test --workspace");
    assert.notInclude(workflowSource, "clippy --workspace");
    assert.notInclude(
      workflowSource,
      "check:synthesis-cross-language-contracts",
    );
    assert.notInclude(
      workflowSource,
      "check-synthesis-native-worker-transfer-parity.ts",
    );
    assert.include(verificationWorkflowSource, "--no-fail-fast");
    assert.include(
      verificationWorkflowSource,
      "check:synthesis-native-runtime-contract-parity",
    );
    assert.include(
      verificationWorkflowSource,
      "check:synthesis-native-worker-transfer-parity",
    );
    assert.include(verificationWorkflowSource, "windows-2025");
    assert.include(
      verificationWorkflowSource,
      "synthesis-sidecar-verification-result.v2",
    );
    assert.include(verificationWorkflowSource, "verificationPipelineRevision");
    assert.include(workflowSource, "request_id:");
    assert.include(workflowSource, "source_sha:");
    assert.include(
      workflowSource,
      'test "$GITHUB_SHA" = "${{ inputs.source_sha }}"',
    );
    assert.notInclude(workflowSource, "verification_fingerprint:");
    assert.include(workflowSource, "prebuild_pipeline_revision:");
    assert.include(workflowSource, "SYNTHESIS_RUST_BUILD_FINGERPRINT:");
    assert.include(
      workflowSource,
      'smoke-synthesis-rust-sidecar-worker.ts "$binary" "${{ needs.plan.outputs.build_fingerprint }}"',
    );
    assert.notInclude(
      workflowSource,
      'smoke-synthesis-rust-sidecar-worker.ts "$binary" "$bundle/provenance.json"',
    );
    assert.notInclude(
      workflowSource,
      "resolve-synthesis-sidecar-verification.ts",
    );
    assert.include(
      workflowSource,
      "publish-synthesis-sidecar-runtime-prebuild.ts",
    );
    assert.include(workflowSource, "--archive-root=.scaffold/prebuild");
    assert.notInclude(workflowSource, "mkdir extracted");
    assert.notInclude(workflowSource, "push:");
    assert.notInclude(workflowSource, "node-v24");
    assert.notInclude(workflowSource, "SHASUMS256");
    assert.notInclude(workflowSource, "build-synthesis-rust-sidecar.yml");
    assert.notMatch(
      `${workflowSource}\n${verificationWorkflowSource}`,
      /uses:\s+[^\s]+@v\d/,
    );

    const durableSmokeSource = fs.readFileSync(
      path.join(
        ROOT,
        "scripts/synthesis/smoke-synthesis-rust-durable-candidate.ts",
      ),
      "utf8",
    );
    assert.notInclude(durableSmokeSource, 'from "node:http"');
    assert.include(durableSmokeSource, 'from "node:net"');
    assert.include(durableSmokeSource, "HTTP/1.1\\r\\n");
    assert.include(
      durableSmokeSource,
      '"content-length": String(body.byteLength)',
    );
    assert.include(
      durableSmokeSource,
      "Health route returned ${healthResponse.status} for ${target}: ${healthResponse.body}",
    );
  });

  it("completes a framed durable-smoke response without client EOF", async function () {
    const sockets = new Set<Socket>();
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
      socket.once("end", () => socket.destroy());
      let request = Buffer.alloc(0);
      let responded = false;
      socket.on("data", (chunk: Buffer) => {
        if (responded) return;
        request = Buffer.concat([request, chunk]);
        const separator = request.indexOf("\r\n\r\n");
        if (separator < 0) return;
        const length = Number(
          /\r\ncontent-length:\s*([0-9]+)/iu.exec(
            request.subarray(0, separator).toString("utf8"),
          )?.[1] || "0",
        );
        if (request.byteLength < separator + 4 + length) return;
        responded = true;
        const body = Buffer.from('{"ok":true}', "utf8");
        setTimeout(
          () =>
            socket.write(
              Buffer.concat([
                Buffer.from(
                  `HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${body.byteLength}\r\nConnection: close\r\n\r\n`,
                  "utf8",
                ),
                body,
              ]),
            ),
          10,
        );
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    assert.isObject(address);
    try {
      const response = await loopbackRequest(
        `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/synthesis/v1/health`,
      );
      assert.deepEqual(response, { status: 200, body: '{"ok":true}' });
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it("finalizes the release through the seven-target runtime synchronizer", function () {
    const workflow = parseYaml(
      fs.readFileSync(
        path.join(ROOT, ".github/workflows/release-synthesis-sidecar.yml"),
        "utf8",
      ),
    ) as {
      jobs?: {
        materialize?: {
          steps?: Array<{ name?: string; run?: string }>;
        };
      };
    };
    const finalize = workflow.jobs?.materialize?.steps?.find(
      (step) => step.name === "Finalize source main",
    );

    assert.exists(finalize);
    assert.include(
      finalize?.run,
      "npm run sync:synthesis-sidecar-runtime-prebuilds",
    );
    assert.include(finalize?.run, "--addon-root=.finalize/addon/bin");
    assert.notInclude(finalize?.run, "cp -a addon/bin/synthesis-sidecar");
  });

  it("binds and synchronizes an exact content-addressed seven-target set transactionally", async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "zs-prebuild-set-"));
    const input = path.join(root, "input");
    const store = path.join(root, "store");
    const addon = path.join(root, "addon", "bin");
    const build = await computeSynthesisSidecarRuntimeBuildFingerprint(ROOT);
    for (const target of SYNTHESIS_SIDECAR_RUNTIME_TARGETS) {
      writeBundle(
        input,
        target,
        createBundle(target, {
          buildFingerprint: build.fingerprint,
          sourceFingerprint: "a".repeat(64),
        }),
      );
    }
    const staged = await stageSynthesisSidecarRuntimePrebuildSet({
      inputRoot: input,
      outputRoot: store,
      buildFingerprint: build.fingerprint,
      sourceFingerprint: "a".repeat(64),
    });
    const nativeSmokeTargets = new Set(
      readSynthesisSidecarRuntimeBuildRecipe({ root: ROOT })
        .targets.filter((target) => target.nativeSmoke)
        .map((target) => target.platform),
    );
    const targetEvidence = Object.fromEntries(
      staged.archives.map((archive) => [
        archive.target,
        {
          mode: "built",
          artifactRunId: 42,
          artifactSourceSha: "b".repeat(40),
          archiveSha256: archive.sha256,
          archiveBytes: archive.bytes,
          smoke: nativeSmokeTargets.has(archive.target)
            ? { status: "passed", runId: 42 }
            : { status: "not_applicable" },
        },
      ]),
    );
    const resultDocument = {
      schema: "synthesis-sidecar-runtime-prebuild-result.v4",
      repository: "example/zotero-agents",
      workflow: "prebuild-synthesis-sidecar-runtime.yml",
      runId: 42,
      requestId: "sidecar-test-42",
      sourceSha: "b".repeat(40),
      sourceFingerprint: "a".repeat(64),
      buildFingerprint: build.fingerprint,
      prebuildPipelineRevision: "f".repeat(64),
      aggregate: staged.aggregate,
      prebuildBranch: "synthesis-sidecar-runtime-prebuilds",
      prebuildCommit: "c".repeat(40),
      setPath: `sets/${staged.aggregate}`,
      targets: targetEvidence,
    };
    const result = rebuildSynthesisSidecarRuntimePrebuildResult(resultDocument);
    const missingTarget = { ...targetEvidence };
    delete missingTarget["linux-arm"];
    assert.throws(() =>
      rebuildSynthesisSidecarRuntimePrebuildResult({
        ...resultDocument,
        targets: missingTarget,
      }),
    );
    assert.throws(() =>
      rebuildSynthesisSidecarRuntimePrebuildResult({
        ...resultDocument,
        targets: {
          ...targetEvidence,
          "linux-x64": {
            ...targetEvidence["linux-x64"],
            mode: "reused",
            artifactRunId: 12,
            artifactSourceSha: "d".repeat(40),
            smoke: { status: "passed", runId: 12 },
          },
        },
      }),
    );
    assert.throws(() =>
      rebuildSynthesisSidecarRuntimePrebuildResult({
        ...resultDocument,
        schema: "synthesis-sidecar-runtime-prebuild-result.v3",
      }),
    );
    assertSynthesisSidecarRuntimePrebuildResultIdentity(result, {
      aggregate: staged.aggregate,
      requestId: "sidecar-test-42",
    });
    assert.throws(() =>
      assertSynthesisSidecarRuntimePrebuildResultIdentity(result, {
        sourceSha: "d".repeat(40),
      }),
    );
    const setPath = path.join(store, "sets", staged.aggregate, "manifest.json");
    const set = rebuildSynthesisSidecarRuntimePrebuildSet(
      JSON.parse(fs.readFileSync(setPath, "utf8")),
    );
    assertSynthesisSidecarRuntimePrebuildResultSet(result, set);
    const mismatchedArchiveResult =
      rebuildSynthesisSidecarRuntimePrebuildResult({
        ...resultDocument,
        targets: {
          ...targetEvidence,
          "darwin-arm64": {
            ...targetEvidence["darwin-arm64"],
            archiveBytes: targetEvidence["darwin-arm64"].archiveBytes + 1,
          },
        },
      });
    assert.throws(() =>
      assertSynthesisSidecarRuntimePrebuildResultSet(
        mismatchedArchiveResult,
        set,
      ),
    );
    assert.throws(() =>
      rebuildSynthesisSidecarRuntimePrebuildSet({
        ...set,
        archives: set.archives.slice(0, -1),
      }),
    );
    assert.throws(() =>
      rebuildSynthesisSidecarRuntimePrebuildSet({
        ...set,
        archives: [
          { ...set.archives[0] },
          { ...set.archives[0] },
          ...set.archives.slice(2),
        ],
      }),
    );
    const siblingBinary = path.join(addon, "linux-arm", "zotero-bridge");
    fs.mkdirSync(path.dirname(siblingBinary), { recursive: true });
    fs.writeFileSync(siblingBinary, "host-bridge");
    const synced = await syncSynthesisSidecarRuntimePrebuilds({
      aggregate: staged.aggregate,
      storeRoot: store,
      addonRoot: addon,
      result,
      expected: { sourceSha: "b".repeat(40), runId: 42 },
    });
    assert.isTrue(synced.ok);
    assert.isTrue(
      fs.existsSync(
        path.join(addon, "linux-arm", "synthesis-sidecar", "synthesis-sidecar"),
      ),
    );
    assert.equal(fs.readFileSync(siblingBinary, "utf8"), "host-bridge");
    assert.isFalse(
      fs.existsSync(path.join(addon, "synthesis-sidecar", "linux-arm")),
    );

    const archiveRoot = path.join(root, "archives");
    fs.mkdirSync(archiveRoot, { recursive: true });
    for (const archive of staged.archives) {
      const archiveBytes = fs.readFileSync(
        path.join(store, "sets", staged.aggregate, archive.file),
      );
      assert.equal(
        archiveBytes.readUInt32LE(4),
        0,
        "gzip timestamp must be deterministic",
      );
      fs.copyFileSync(
        path.join(store, "sets", staged.aggregate, archive.file),
        path.join(archiveRoot, archive.file),
      );
    }
    const restaged = await stageSynthesisSidecarRuntimePrebuildArchives({
      archiveRoot,
      outputRoot: store,
      buildFingerprint: build.fingerprint,
      sourceFingerprint: "a".repeat(64),
    });
    assert.equal(restaged.aggregate, staged.aggregate);
    fs.unlinkSync(path.join(archiveRoot, staged.archives[0]!.file));
    await stageSynthesisSidecarRuntimePrebuildArchives({
      archiveRoot,
      outputRoot: store,
      buildFingerprint: build.fingerprint,
      sourceFingerprint: "a".repeat(64),
    }).then(
      () => assert.fail("expected missing archive to be rejected"),
      () => undefined,
    );

    const sourceMismatchRoot = path.join(root, "source-mismatch");
    for (const target of SYNTHESIS_SIDECAR_RUNTIME_TARGETS) {
      writeBundle(
        sourceMismatchRoot,
        target,
        createBundle(target, {
          buildFingerprint: build.fingerprint,
          sourceFingerprint: "f".repeat(64),
        }),
      );
    }
    await stageSynthesisSidecarRuntimePrebuildSet({
      inputRoot: sourceMismatchRoot,
      outputRoot: store,
      buildFingerprint: build.fingerprint,
      sourceFingerprint: "a".repeat(64),
    }).then(
      () => assert.fail("expected source provenance mismatch to be rejected"),
      () => undefined,
    );
    fs.writeFileSync(
      path.join(store, "sets", staged.aggregate, staged.archives[0]!.file),
      "digest drift",
    );
    await syncSynthesisSidecarRuntimePrebuilds({
      aggregate: staged.aggregate,
      storeRoot: store,
      addonRoot: addon,
      result,
    }).then(
      () => assert.fail("expected digest drift to be rejected"),
      () => undefined,
    );
    assert.isTrue(
      fs.existsSync(
        path.join(addon, "linux-arm", "synthesis-sidecar", "synthesis-sidecar"),
      ),
    );
    assert.equal(fs.readFileSync(siblingBinary, "utf8"), "host-bridge");
    const initialReceipt = createSynthesisSidecarRuntimeReleaseReceipt({
      releaseSet: {
        schema: "synthesis-sidecar-runtime-release-set.v1",
        releaseSetId: "ssrs-test",
        sourceCommit: "b".repeat(40),
        prebuild: { aggregate: staged.aggregate },
      } as never,
      workflowRun: "test",
      releasePipelineRevision: "test",
    });
    assert.throws(() =>
      advanceSynthesisSidecarRuntimeReleaseReceipt(
        initialReceipt,
        "finalize",
        "complete",
      ),
    );
  });
});

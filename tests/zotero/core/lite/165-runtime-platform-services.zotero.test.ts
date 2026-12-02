import { assert } from "chai";
import { joinNativePath } from "../../../../src/platform/path";
import { detectRuntimePlatform } from "../../../../src/platform/runtimePlatform";
import {
  getCachedRuntimeCommand,
  getRuntimeCommandRegistrySnapshot,
  preflightRuntimeCommandsOnStartup,
  resetRuntimeCommandRegistryForTests,
} from "../../../../src/platform/command";
import { executeOneShotSubprocess } from "../../../../src/platform/subprocess";
import { startLongLivedProcess } from "../../../../src/platform/longLivedProcess";
import { shutdownWindowsStdioBridgeService } from "../../../../src/platform/windowsStdioBridgeService";
import { createCancellationController } from "../../../../src/utils/wait";
import { defaultAcpRuntimeDependencyProbe } from "../../../../src/modules/acp/skillRun/acpRuntimeDependencyWrapper";
import {
  runtimePathExists,
  setRuntimeFilePermissions,
  writeRuntimeTextFile,
  ensureRuntimeDirectoryStrict,
  copyRuntimeFile,
  appendRuntimeTextFile,
  replaceRuntimeTextFileAtomically,
  listRuntimeChildrenStrict,
  moveRuntimePath,
  readRuntimeTextFileStrict,
  readRuntimeTextRanges,
  removeRuntimePath,
  assertRuntimePathBudget,
  reserveRuntimeTemporaryDirectory,
} from "../../../../src/modules/runtimePersistence";
import {
  digestRuntimeFileSource,
  inspectRuntimeFileSource,
} from "../../../../src/modules/runtimeFileTransfer";
import { createWorkflowArchiveApi } from "../../../../src/workflows/archive";

function hasRealZoteroRuntime() {
  const runtime = globalThis as {
    Zotero?: {
      __parity?: {
        runtime?: string;
      };
      getTempDirectory?: unknown;
    };
  };
  return (
    !!runtime.Zotero &&
    runtime.Zotero.__parity?.runtime !== "node-mock" &&
    typeof runtime.Zotero.getTempDirectory === "function"
  );
}

function getZoteroTempDirectoryPath() {
  const runtime = globalThis as {
    Zotero?: {
      getTempDirectory?: () => { path?: string };
    };
  };
  const path = String(runtime.Zotero?.getTempDirectory?.().path || "").trim();
  if (!path) {
    throw new Error("Zotero temp directory is unavailable");
  }
  return path;
}

describe("runtime platform services in Zotero", function () {
  after(async function () {
    if (detectRuntimePlatform() === "win32")
      await shutdownWindowsStdioBridgeService();
  });

  before(function () {
    if (!hasRealZoteroRuntime()) {
      this.skip();
    }
  });

  afterEach(function () {
    resetRuntimeCommandRegistryForTests();
  });

  it("refuses non-native absolute runtime writes before touching the filesystem", async function () {
    if (detectRuntimePlatform() === "win32") {
      this.skip();
    }
    const target = "C:\\zs-non-native-runtime\\file.txt";
    try {
      await writeRuntimeTextFile(target, "content");
      assert.fail("expected non-native runtime path write to fail");
    } catch (error) {
      assert.include(String((error as Error).message || error), "non-native");
    }
    assert.isFalse(await runtimePathExists(target));
  });

  it("writes native runtime files through Zotero filesystem APIs", async function () {
    this.timeout(10000);
    const root = joinNativePath(
      getZoteroTempDirectoryPath(),
      `zs-platform-runtime-${Date.now()}`,
    );
    const target = joinNativePath(root, "readonly.txt");
    await writeRuntimeTextFile(target, "ok");
    assert.isTrue(await runtimePathExists(target));
    assert.isTrue(await setRuntimeFilePermissions(target, 0o444));
    try {
      assert.isTrue(await removeRuntimePath(root));
      assert.isFalse(await runtimePathExists(root));
    } finally {
      if (await runtimePathExists(target)) {
        await setRuntimeFilePermissions(target, 0o600);
        await removeRuntimePath(root);
      }
    }
  });

  it("supports ordinary Windows long paths through native I/O and compatible ZIP staging", async function () {
    if (detectRuntimePlatform() !== "win32") this.skip();
    this.timeout(120000);
    const root = joinNativePath(
      getZoteroTempDirectoryPath(),
      `zs-long-${Date.now()}`,
    );
    const directory = joinNativePath(
      root,
      "a".repeat(90),
      "b".repeat(90),
      "研究😀".repeat(15),
    );
    const source = joinNativePath(directory, "source.txt");
    const target = joinNativePath(directory, "target.txt");
    const moved = joinNativePath(directory, "moved.txt");
    const zip = joinNativePath(directory, "result.zip");
    try {
      await ensureRuntimeDirectoryStrict(directory);
      await writeRuntimeTextFile(source, "source 甲😀");
      assert.isAbove(source.length, 259);
      await copyRuntimeFile({ sourcePath: source, targetPath: target });
      await replaceRuntimeTextFileAtomically(target, "new 甲😀");
      await appendRuntimeTextFile(target, " tail");
      assert.equal(await readRuntimeTextFileStrict(target), "new 甲😀 tail");
      assert.deepEqual(
        await readRuntimeTextRanges(target, [{ offset: 0, length: 3 }]),
        ["new"],
      );
      const sourceDigest = await digestRuntimeFileSource(
        await inspectRuntimeFileSource(source),
      );
      assert.match(sourceDigest.sha256, /^sha256:[a-f0-9]{64}$/);
      assert.include(await listRuntimeChildrenStrict(directory), target);
      await moveRuntimePath({ sourcePath: target, targetPath: moved });
      assert.equal(await readRuntimeTextFileStrict(moved), "new 甲😀 tail");
      const archive = createWorkflowArchiveApi();
      await archive.writeZipAtomic({
        targetPath: zip,
        entries: [
          {
            name: "payload.txt",
            content: { kind: "file", sourcePath: source },
          },
        ],
      });
      await archive.withExtractedZip(
        { sourcePath: zip },
        {},
        async (extracted) => {
          assert.equal(
            new TextDecoder().decode(await extracted.readBytes("payload.txt")),
            "source 甲😀",
          );
          assertRuntimePathBudget(extracted.rootPath);
        },
      );
      Zotero.debug(
        `Native long path acceptance: Zotero ${Zotero.version}; path=${source.length} UTF-16; passed`,
      );
    } finally {
      await removeRuntimePath(root);
    }
  });

  it("initializes the startup command registry without requiring every command", async function () {
    this.timeout(120000);
    const snapshot = await preflightRuntimeCommandsOnStartup();
    assert.equal(snapshot.initialized, true);
    for (const command of [
      "uv",
      "python",
      "python3",
      "py",
      "node",
      "npm",
      "npx",
    ]) {
      assert.property(snapshot.commands, command);
      assert.isArray((snapshot.commands as any)[command].checkedCandidates);
    }
    assert.deepEqual(
      getRuntimeCommandRegistrySnapshot().commands.uv?.checkedCandidates,
      snapshot.commands.uv?.checkedCandidates,
    );
  });

  it("executes a resolved one-shot command through the live Zotero adapter", async function () {
    this.timeout(120000);
    await preflightRuntimeCommandsOnStartup();
    const windows = detectRuntimePlatform() === "win32";
    const resolved = windows
      ? getCachedRuntimeCommand("powershell") || getCachedRuntimeCommand("pwsh")
      : getCachedRuntimeCommand("sh");
    if (!resolved?.available || !resolved.resolvedPath) {
      this.skip();
    }
    const stdoutMarker = "zotero-one-shot-stdout";
    const stderrMarker = "zotero-one-shot-stderr";
    const result = await executeOneShotSubprocess({
      command: resolved.resolvedPath,
      args: windows
        ? [
            "-NoLogo",
            "-NoProfile",
            "-Command",
            `[Console]::Out.Write('${stdoutMarker}'); [Console]::Error.Write('${stderrMarker}'); exit 2`,
          ]
        : [
            "-c",
            `printf '${stdoutMarker}'; printf '${stderrMarker}' >&2; exit 2`,
          ],
      cwd: getZoteroTempDirectoryPath(),
      environment: { ZOTERO_ONE_SHOT_TEST: "1" },
      timeoutMs: 30000,
      hidden: windows,
    });

    assert.equal(result.outcome, "exited");
    assert.equal(result.exitCode, 2);
    assert.equal(result.adapter, "mozilla");
    assert.include(result.stdout, stdoutMarker);
    assert.include(result.stderr, stderrMarker);
  });

  it("streams long-lived stdio and preserves subprocess output on cancellation or timeout", async function () {
    this.timeout(120000);
    await preflightRuntimeCommandsOnStartup();
    const windows = detectRuntimePlatform() === "win32";
    const resolved = windows
      ? getCachedRuntimeCommand("powershell") || getCachedRuntimeCommand("pwsh")
      : getCachedRuntimeCommand("sh");
    if (!resolved?.available || !resolved.resolvedPath) this.skip();
    const child = await startLongLivedProcess({
      executable: resolved.resolvedPath,
      argv: windows
        ? [
            "-NoLogo",
            "-NoProfile",
            "-Command",
            "$output = [Console]::OpenStandardOutput(); [Console]::OpenStandardInput().CopyTo($output); $output.Flush(); [Console]::Error.Write('zotero-stderr'); exit 3",
          ]
        : ["-c", "cat; printf 'zotero-stderr' >&2; exit 3"],
      cwd: getZoteroTempDirectoryPath(),
      environment: { ZOTERO_LONG_LIVED_TEST: "1" },
    });
    const writer = child.stdin.getWriter();
    await writer.write(new TextEncoder().encode("hello-stdio-文"));
    await writer.close();
    writer.releaseLock();
    const readAll = async (stream: typeof child.stdout) => {
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let text = "";
      try {
        while (true) {
          const result = await reader.read();
          if (result.done) break;
          if (result.value)
            text += decoder.decode(result.value, { stream: true });
        }
      } finally {
        reader.releaseLock();
      }
      return text + decoder.decode();
    };
    const [stdout, stderr, exit] = await Promise.all([
      readAll(child.stdout),
      readAll(child.stderr),
      child.wait(),
    ]);
    assert.equal(stdout, "hello-stdio-文");
    assert.equal(stderr, "zotero-stderr");
    assert.equal(exit.outcome, "exited");
    assert.equal(exit.exitCode, 3);
    assert.equal(exit.adapter, windows ? "websocket-bridge" : "mozilla");

    if (!resolved?.available || !resolved.resolvedPath) {
      this.skip();
    }

    const fixture = await reserveRuntimeTemporaryDirectory({
      category: "subprocess-test",
      relativePaths: [{ path: "ready" }],
    });
    try {
      for (const control of ["timeout", "cancel"] as const) {
        const cancellation = createCancellationController();
        const stdoutMarker = `zotero-${control}-stdout`;
        const stderrMarker = `zotero-${control}-stderr`;
        const resultPromise = executeOneShotSubprocess({
          command: resolved.resolvedPath,
          args: windows
            ? [
                "-NoLogo",
                "-NoProfile",
                "-Command",
                `[Console]::Out.Write('${stdoutMarker}'); [Console]::Error.Write('${stderrMarker}'); if ('${control}' -eq 'cancel') { New-Item -ItemType File ready | Out-Null }; Start-Sleep -Seconds 20`,
              ]
            : [
                "-c",
                `printf '${stdoutMarker}'; printf '${stderrMarker}' >&2; if [ '${control}' = cancel ]; then : > ready; fi; sleep 20`,
              ],
          cwd: fixture.path,
          timeoutMs: control === "cancel" ? 10000 : 1500,
          terminationGraceMs: 500,
          outputLimitChars: 4096,
          signal: control === "cancel" ? cancellation.signal : undefined,
          hidden: windows,
        });
        if (control === "cancel") {
          const ready = joinNativePath(fixture.path, "ready");
          const deadline = Date.now() + 8000;
          while (Date.now() < deadline) {
            if (await runtimePathExists(ready)) {
              cancellation.abort();
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
        }
        const result = await resultPromise;

        assert.equal(
          result.outcome,
          control === "cancel" ? "canceled" : "timed_out",
        );
        assert.include(result.stdout, stdoutMarker);
        assert.include(result.stderr, stderrMarker);
      }
    } finally {
      await fixture.cleanup();
    }
  });

  it("resolves an ACP runtime dependency strategy through live Zotero subprocess", async function () {
    this.timeout(180000);
    const registry = await preflightRuntimeCommandsOnStartup();
    if (!registry.commands.uv?.available && !registry.primaryPython) {
      this.skip();
    }
    const result = await defaultAcpRuntimeDependencyProbe({
      dependencies: [],
      cwd: getZoteroTempDirectoryPath(),
      env: {},
      timeoutMs: 120000,
    });
    assert.equal(
      result.ok,
      true,
      result.summary || "runtime dependency probe failed",
    );
  });
});

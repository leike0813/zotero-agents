import { strict as assert } from "node:assert";

import {
  buildOdArgs,
  createOdClient,
  mapOdFailure,
  parseOdJson,
  resolveOdCliEntry,
  type OdRunOutput,
  type OdRunner,
} from "../../scripts/ui-annotation/od";

const FAKE_CLI_ENTRY = "C:/fake/open-design/daemon-cli.mjs";

type RecordedCall = { args: string[]; stdin?: string };

function createFakeRunner(outputs: OdRunOutput[]): {
  calls: RecordedCall[];
  runner: OdRunner;
} {
  const calls: RecordedCall[] = [];
  let index = 0;
  const runner: OdRunner = async (args, options) => {
    calls.push({ args: [...args], stdin: options?.stdin });
    const output = outputs[Math.min(index, outputs.length - 1)];
    index += 1;
    return output;
  };
  return { calls, runner };
}

describe("Open Design CLI client", function () {
  describe("buildOdArgs", function () {
    it("keeps the command untouched when no flags are given", function () {
      assert.deepEqual(buildOdArgs(["project", "list"]), ["project", "list"]);
    });

    it("emits bare flags for true, valued flags for strings and skips the rest", function () {
      assert.deepEqual(
        buildOdArgs(["project", "import-folder", "C:/tmp/design"], {
          name: "Demo",
          json: true,
        }),
        [
          "project",
          "import-folder",
          "C:/tmp/design",
          "--name",
          "Demo",
          "--json",
        ],
      );
      assert.deepEqual(
        buildOdArgs(["status"], {
          json: false,
          "daemon-url": undefined,
          verbose: true,
        }),
        ["status", "--verbose"],
      );
    });
  });

  describe("resolveOdCliEntry", function () {
    it("prefers the OD_CLI_ENTRY override when the entry exists", function () {
      const entry = resolveOdCliEntry({
        env: { OD_CLI_ENTRY: "C:/custom/daemon-cli.mjs" },
        platform: "win32",
        exists: (candidate) => candidate === "C:/custom/daemon-cli.mjs",
      });
      assert.equal(entry, "C:/custom/daemon-cli.mjs");
    });

    it("finds the Windows install candidate", function () {
      const localAppData = "C:\\Users\\leike\\AppData\\Local";
      const expected =
        localAppData +
        "\\Programs\\Open Design\\resources\\app\\prebundled" +
        "\\daemon\\daemon-cli.mjs";
      const entry = resolveOdCliEntry({
        env: { LOCALAPPDATA: localAppData },
        platform: "win32",
        exists: (candidate) => candidate === expected,
      });
      assert.equal(entry, expected);
    });

    it("returns null when no candidate exists", function () {
      assert.equal(
        resolveOdCliEntry({
          env: {},
          platform: "win32",
          exists: () => false,
        }),
        null,
      );
    });
  });

  describe("mapOdFailure", function () {
    it("prefers the JSON error envelope over the exit code table", function () {
      const failure = mapOdFailure({
        exitCode: 64,
        stdout: JSON.stringify({
          error: { code: "desktop-auth-pending", message: "sign in first" },
        }),
        stderr: "",
      });
      assert.equal(failure.code, "desktop-auth-pending");
      assert.equal(failure.message, "sign in first");
      assert.equal(failure.exitCode, 64);
    });

    it("recognises the error envelope on stderr", function () {
      const failure = mapOdFailure({
        exitCode: 67,
        stdout: "",
        stderr: JSON.stringify({
          error: { code: "missing-input", message: "no source" },
        }),
      });
      assert.equal(failure.code, "missing-input");
      assert.equal(failure.message, "no source");
      assert.equal(failure.exitCode, 67);
    });

    it("maps known exit codes", function () {
      assert.equal(
        mapOdFailure({ exitCode: 64, stdout: "", stderr: "" }).code,
        "daemon-not-running",
      );
      assert.equal(
        mapOdFailure({ exitCode: 68, stdout: "", stderr: "" }).code,
        "project-not-found",
      );
      assert.equal(
        mapOdFailure({ exitCode: 75, stdout: "", stderr: "" }).code,
        "desktop-import-token-rejected",
      );
    });

    it("falls back to od-unknown for unknown exit codes", function () {
      const failure = mapOdFailure({ exitCode: 42, stdout: "", stderr: "" });
      assert.equal(failure.code, "od-unknown");
      assert.equal(failure.exitCode, 42);
    });
  });

  describe("parseOdJson", function () {
    it("parses JSON stdout", function () {
      const result = parseOdJson<{ ready: boolean }>('{"ready":true}');
      assert.equal(result.ok, true);
      assert.deepEqual(result.ok ? result.data : null, { ready: true });
    });

    it("returns a failure result instead of throwing on invalid JSON", function () {
      const result = parseOdJson("not json");
      assert.equal(result.ok, false);
      assert.equal(result.ok ? null : result.failure.code, "od-invalid-json");
    });
  });

  describe("createOdClient", function () {
    it("builds the expected argv for every command", async function () {
      const { calls, runner } = createFakeRunner([
        { exitCode: 0, stdout: "{}", stderr: "" },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      await client.status();
      await client.projectList();
      await client.projectInfo("proj-1");
      await client.importFolder("C:/tmp/design", { name: "Demo" });
      await client.conversationList("proj-1");
      await client.conversationNew("proj-1", { title: "Review" });
      await client.commentPull("proj-1", "conv-1");
      await client.commentStatus("proj-1", "conv-1", "comment-1", "attached");

      assert.deepEqual(
        calls.map((call) => call.args),
        [
          ["status"],
          ["project", "list", "--json"],
          ["project", "info", "proj-1", "--json"],
          [
            "project",
            "import-folder",
            "C:/tmp/design",
            "--name",
            "Demo",
            "--json",
          ],
          ["conversation", "list", "proj-1", "--json"],
          ["conversation", "new", "proj-1", "--title", "Review", "--json"],
          ["comment", "pull", "proj-1", "conv-1", "--json"],
          [
            "comment",
            "status",
            "proj-1",
            "conv-1",
            "comment-1",
            "--status",
            "attached",
            "--json",
          ],
        ],
      );
    });

    it("passes the expected source through stdin with --prompt-file -", async function () {
      const { calls, runner } = createFakeRunner([
        { exitCode: 0, stdout: "{}", stderr: "" },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      await client.filesPrepareComments(
        "proj-1",
        "index.html",
        "<html>expected</html>",
      );

      assert.deepEqual(calls[0].args, [
        "files",
        "prepare-comments",
        "proj-1",
        "index.html",
        "--prompt-file",
        "-",
        "--json",
      ]);
      assert.equal(calls[0].stdin, "<html>expected</html>");
    });

    it("appends --daemon-url to every invocation", async function () {
      const { calls, runner } = createFakeRunner([
        { exitCode: 0, stdout: "{}", stderr: "" },
      ]);
      const client = createOdClient({
        runner,
        cliEntry: FAKE_CLI_ENTRY,
        daemonUrl: "http://127.0.0.1:7456",
      });

      await client.projectList();

      assert.deepEqual(calls[0].args, [
        "project",
        "list",
        "--json",
        "--daemon-url",
        "http://127.0.0.1:7456",
      ]);
    });

    it("parses pulled comments", async function () {
      const { runner } = createFakeRunner([
        {
          exitCode: 0,
          stdout: JSON.stringify({
            comments: [{ id: "comment-1", filePath: "index.html" }],
          }),
          stderr: "",
        },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      const result = await client.commentPull("proj-1", "conv-1");

      assert.equal(result.ok, true);
      const comments = result.ok ? result.data.comments : undefined;
      assert.equal(comments?.[0]?.id, "comment-1");
      assert.equal(comments?.[0]?.filePath, "index.html");
    });

    it("exposes project info from the CLI payload", async function () {
      const { runner } = createFakeRunner([
        {
          exitCode: 0,
          stdout: JSON.stringify({
            project: { id: "proj-1", resolvedDir: "C:/tmp/design" },
          }),
          stderr: "",
        },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      const result = await client.projectInfo("proj-1");

      assert.equal(result.ok, true);
      const data = result.ok ? result.data : null;
      assert.equal(data?.id, "proj-1");
      assert.equal(data?.resolvedDir, "C:/tmp/design");
      assert.equal(data?.project?.id, "proj-1");
    });

    it("normalizes list payloads that arrive as arrays", async function () {
      const { runner } = createFakeRunner([
        { exitCode: 0, stdout: JSON.stringify([{ id: "proj-1" }]), stderr: "" },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      const result = await client.projectList();

      assert.equal(result.ok, true);
      const projects = result.ok ? result.data.projects : undefined;
      assert.equal(projects?.[0]?.id, "proj-1");
    });

    it("keeps non-JSON status output as raw text", async function () {
      const { runner } = createFakeRunner([
        { exitCode: 0, stdout: "daemon: running", stderr: "" },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      const result = await client.status();

      assert.equal(result.ok, true);
      assert.equal(result.ok ? result.data : null, "daemon: running");
    });

    it("reports invalid JSON payloads as failures", async function () {
      const { runner } = createFakeRunner([
        { exitCode: 0, stdout: "not json", stderr: "" },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      const result = await client.projectList();

      assert.equal(result.ok, false);
      assert.equal(result.ok ? null : result.failure.code, "od-invalid-json");
    });

    it("maps a daemon-not-running payload to a failure", async function () {
      const { runner } = createFakeRunner([
        {
          exitCode: 64,
          stdout: JSON.stringify({
            error: { code: "daemon-not-running", message: "daemon offline" },
          }),
          stderr: "",
        },
      ]);
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      const result = await client.status();

      assert.equal(result.ok, false);
      assert.equal(
        result.ok ? null : result.failure.code,
        "daemon-not-running",
      );
    });

    it("converts runner rejections into od-spawn-failed", async function () {
      const runner: OdRunner = async () => {
        throw new Error("spawn ENOENT");
      };
      const client = createOdClient({ runner, cliEntry: FAKE_CLI_ENTRY });

      const result = await client.status();

      assert.equal(result.ok, false);
      assert.equal(result.ok ? null : result.failure.code, "od-spawn-failed");
    });

    it("fails with od-cli-not-found without invoking the runner", async function () {
      let invoked = false;
      const runner: OdRunner = async () => {
        invoked = true;
        return { exitCode: 0, stdout: "{}", stderr: "" };
      };
      const client = createOdClient({ runner, cliEntry: null });

      const result = await client.projectList();

      assert.equal(result.ok, false);
      assert.equal(result.ok ? null : result.failure.code, "od-cli-not-found");
      assert.equal(invoked, false);
    });
  });
});

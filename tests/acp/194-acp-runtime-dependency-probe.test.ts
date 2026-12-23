import { assert } from "chai";
import { mock } from "node:test";
import {
  buildAcpRuntimeDependencyPlan,
  defaultAcpRuntimeDependencyProbe,
  prepareSkillPythonRuntime,
} from "../../src/modules/acp/skillRun/acpRuntimeDependencyWrapper";
import { createCancellationController } from "../../src/utils/wait";
import {
  seedRuntimeCommandRegistryForTests,
  resetRuntimeCommandRegistryForTests,
} from "../../src/platform/command";

function readOnce(value: string) {
  let emitted = false;
  return {
    readString: async () => {
      if (emitted) return "";
      emitted = true;
      return value;
    },
  };
}

function mockPythonSubprocess(stdout: string) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "ChromeUtils");
  let request: { arguments: string[]; workdir?: string } | undefined;
  Object.defineProperty(globalThis, "ChromeUtils", {
    configurable: true,
    value: {
      importESModule: () => ({
        Subprocess: {
          call: async (args: typeof request) => {
            request = args;
            return {
              stdout: readOnce(stdout),
              stderr: { readString: async () => "" },
              wait: async () => ({ exitCode: 0 }),
              kill() {},
            };
          },
        },
      }),
    },
  });
  return {
    request: () => request,
    restore() {
      if (previous) Object.defineProperty(globalThis, "ChromeUtils", previous);
      else Reflect.deleteProperty(globalThis, "ChromeUtils");
    },
  };
}

describe("ACP dependency probe coordination", function () {
  afterEach(() => resetRuntimeCommandRegistryForTests());

  it("keeps a nonzero-exit retry inside the original preparation budget", async function () {
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: true,
          resolvedPath: "/uv",
          source: "path",
          checkedCandidates: [],
        },
      },
    });
    const previous = Object.getOwnPropertyDescriptor(globalThis, "ChromeUtils");
    let calls = 0;
    let killed = false;
    let startRetry!: () => void;
    let finishRetry!: (result: { exitCode: number }) => void;
    const retryStarted = new Promise<void>((resolve) => {
      startRetry = resolve;
    });
    const retryExit = new Promise<{ exitCode: number }>((resolve) => {
      finishRetry = resolve;
    });
    Object.defineProperty(globalThis, "ChromeUtils", {
      configurable: true,
      value: {
        importESModule: () => ({
          Subprocess: {
            call: async () => {
              const attempt = ++calls;
              let emitted = false;
              return {
                stdout: { readString: async () => "" },
                stderr: {
                  readString: async () => {
                    if (emitted) return "";
                    emitted = true;
                    return attempt === 1
                      ? "resolution failed"
                      : "retry download";
                  },
                },
                wait: async () => {
                  if (attempt === 1) {
                    mock.timers.tick(40);
                    return { exitCode: 1 };
                  }
                  startRetry();
                  return retryExit;
                },
                kill() {
                  killed = true;
                  finishRetry({ exitCode: 1 });
                },
              };
            },
          },
        }),
      },
    });
    try {
      mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
      const probing = defaultAcpRuntimeDependencyProbe({
        dependencies: ["jinja2"],
        cwd: "/retry",
        env: {},
        timeoutMs: 70,
      });
      await Promise.race([retryStarted, probing]);
      assert.equal(calls, 2);
      mock.timers.tick(29);
      assert.isFalse(killed);
      mock.timers.tick(1);
      const result = await probing;
      assert.isTrue(killed);
      assert.isFalse(result.ok);
      const attempts = result.details?.probeAttempts as {
        stderrTail: string;
      }[];
      assert.lengthOf(attempts, 2);
      assert.include(attempts[0].stderrTail, "resolution failed");
      assert.include(attempts[1].stderrTail, "retry download");
    } finally {
      mock.timers.reset();
      if (previous) Object.defineProperty(globalThis, "ChromeUtils", previous);
      else Reflect.deleteProperty(globalThis, "ChromeUtils");
    }
  });

  it("cancels a custom preparation without waiting for its unresolved result", async function () {
    const controller = createCancellationController();
    const plan = buildAcpRuntimeDependencyPlan({
      backend: { id: "test", type: "acp", baseUrl: "", command: "omp" },
      cwd: "/run",
      mode: "probe-and-wrap",
      runnerJson: { runtime: { dependencies: ["jinja2"] } },
      signal: controller.signal,
      probe: () => new Promise(() => undefined),
    }).catch((error) => error.kind);
    controller.abort();
    assert.equal(await plan, "canceled");
  });

  it("preserves partial stderr when a real Mozilla probe times out", async function () {
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: true,
          resolvedPath: "/uv",
          source: "path",
          checkedCandidates: [],
        },
      },
    });
    const previous = Object.getOwnPropertyDescriptor(globalThis, "ChromeUtils");
    let killed = false;
    Object.defineProperty(globalThis, "ChromeUtils", {
      configurable: true,
      value: {
        importESModule: () => ({
          Subprocess: {
            call: async () => {
              let emitted = false;
              return {
                stdout: { readString: () => new Promise(() => undefined) },
                stderr: {
                  readString: () => {
                    if (!emitted) {
                      emitted = true;
                      return Promise.resolve(
                        "Downloading pymupdf-layout (40.9MiB)\n",
                      );
                    }
                    return new Promise(() => undefined);
                  },
                },
                wait: () => new Promise(() => undefined),
                kill: () => {
                  killed = true;
                },
              };
            },
          },
        }),
      },
    });
    try {
      const result = await defaultAcpRuntimeDependencyProbe({
        dependencies: ["jinja2"],
        cwd: "/run",
        env: {},
        timeoutMs: 30,
      });
      assert.isFalse(result.ok);
      assert.isTrue(killed);
      assert.include(
        JSON.stringify(result.details),
        "Downloading pymupdf-layout",
      );
    } finally {
      if (previous) Object.defineProperty(globalThis, "ChromeUtils", previous);
      else Reflect.deleteProperty(globalThis, "ChromeUtils");
    }
  });

  it("gives normal preparation a fifteen-minute total budget", async function () {
    let timeoutMs = 0;
    await buildAcpRuntimeDependencyPlan({
      backend: {
        id: "acp-test",
        type: "acp",
        baseUrl: "",
        command: "omp",
        acp: { agentFamily: "hermes" },
      },
      cwd: "/run",
      mode: "probe-and-wrap",
      runnerJson: { runtime: { dependencies: ["jinja2"] } },
      probe: async (args) => {
        timeoutMs = args.timeoutMs;
        return { ok: true };
      },
    });
    assert.equal(timeoutMs, 900000);
  });

  it("does not resolve a Python runtime for a non-Python skill", async function () {
    assert.isUndefined(
      await prepareSkillPythonRuntime({
        runnerJson: { runtime: { language: "node", dependencies: ["jinja2"] } },
        cwd: "/run",
      }),
    );
  });

  for (const scenario of [
    {
      name: "uv cache",
      command: {
        uv: {
          command: "uv",
          available: true,
          resolvedPath: "/uv",
          source: "path",
          checkedCandidates: [],
        },
      },
      executable: "/uv/cache/python-3.11/bin/python",
      verify(args: string[]) {
        assert.notInclude(args, "--isolated");
        assert.includeMembers(args, [
          "--no-project",
          "--python",
          "3.11",
          "--with",
          "jsonschema>=4",
          "packaging",
        ]);
      },
    },
    {
      name: "system Python",
      command: {
        python: {
          command: "python",
          available: true,
          resolvedPath: "/usr/bin/python3",
          source: "path",
          checkedCandidates: [],
        },
      },
      executable: "/usr/bin/python3.11",
      verify(args: string[]) {
        const command = args.join(" ");
        assert.include(args, "-c");
        assert.include(command, "sys.version_info");
        assert.include(command, "jsonschema>=4");
      },
    },
  ]) {
    it(`resolves a declared Python runtime through ${scenario.name}`, async function () {
      seedRuntimeCommandRegistryForTests({
        initialized: true,
        commands: scenario.command,
      });
      const subprocess = mockPythonSubprocess(
        JSON.stringify({ executable: scenario.executable }),
      );
      try {
        const executable = await prepareSkillPythonRuntime({
          runnerJson: {
            runtime: {
              language: "python",
              version: "3.11",
              dependencies: ["jsonschema>=4"],
            },
          },
          cwd: "/run",
        });
        assert.equal(executable, scenario.executable);
        assert.equal(subprocess.request()?.workdir, "/run");
        scenario.verify(subprocess.request()?.arguments || []);
      } finally {
        subprocess.restore();
      }
    });
  }

  it("throws one stable error without runner details on failure", async function () {
    const error = await prepareSkillPythonRuntime({
      runnerJson: {
        runtime: {
          language: "python",
          dependencies: ["private-dependency"],
        },
      },
      cwd: "/private/runner/path",
    }).catch((value) => value);
    assert.instanceOf(error, Error);
    assert.equal(error.name, "SkillPythonRuntimeError");
    assert.equal(error.code, "skill_python_runtime_unavailable");
    assert.equal(
      error.message,
      "Unable to prepare the declared Python runtime",
    );
    assert.notInclude(String(error), "/private/runner/path");
    assert.notInclude(String(error), "private-dependency");
  });

  it("shares one actual execution for equivalent dependency sets and isolates warmup launch flags", async function () {
    seedRuntimeCommandRegistryForTests({
      initialized: true,
      commands: {
        uv: {
          command: "uv",
          available: true,
          resolvedPath: "/uv",
          source: "path",
          checkedCandidates: [],
        },
      },
    });
    const previous = Object.getOwnPropertyDescriptor(globalThis, "ChromeUtils");
    const launches: { arguments: string[] }[] = [];
    let finish!: (result: { exitCode: number }) => void;
    const pending = new Promise<{ exitCode: number }>((resolve) => {
      finish = resolve;
    });
    Object.defineProperty(globalThis, "ChromeUtils", {
      configurable: true,
      value: {
        importESModule: () => ({
          Subprocess: {
            call: async (request: { arguments: string[] }) => {
              launches.push(request);
              return {
                stdout: { readString: async () => "" },
                stderr: { readString: async () => "" },
                wait: () => pending,
                kill() {},
              };
            },
          },
        }),
      },
    });
    try {
      const args = { cwd: "/run", env: {}, timeoutMs: 1000 };
      const first = defaultAcpRuntimeDependencyProbe({
        ...args,
        dependencies: ["jinja2", "jsonschema", "jinja2"],
      });
      const second = defaultAcpRuntimeDependencyProbe({
        ...args,
        dependencies: ["jsonschema", "jinja2"],
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.lengthOf(launches, 1);
      finish({ exitCode: 0 });
      assert.isTrue((await first).ok);
      assert.isTrue((await second).ok);
      await defaultAcpRuntimeDependencyProbe({
        ...args,
        dependencies: ["jinja2", "jsonschema"],
        background: true,
        noProject: true,
      });
      assert.lengthOf(launches, 2);
      assert.notInclude(launches[0].arguments, "--no-project");
      assert.include(launches[1].arguments, "--no-project");
    } finally {
      if (previous) Object.defineProperty(globalThis, "ChromeUtils", previous);
      else Reflect.deleteProperty(globalThis, "ChromeUtils");
    }
  });
});

import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createNodeSqliteAdapter } from "../../tests/helpers/pluginStateNodeSqliteAdapter";

const BASELINE_COMMIT = "b761719550c616e24451c6e810fb16b0a2c7c0dc";
const MEASURED_FILES = [
  "src/modules/piOwnerPersistence.ts",
  "src/modules/piTranscriptStore.ts",
] as const;
const HISTORY_SIZES = [1_000, 10_000];
const OPERATIONS = ["append", "commit"] as const;
const RESULT_MARKER = "__PI_OWNER_BENCH_RESULT__";
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "../..");
const TSX_CLI = path.join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const ZOTERO_MOCK = path.join(REPO_ROOT, "tests", "setup", "zotero-mock.ts");

type Operation = (typeof OPERATIONS)[number];
type Variant = "baseline" | "current";

type WorkerArgs = {
  worker: true;
  moduleRoot: string;
  history: number;
  operation: Operation;
};

type WorkerResult = {
  elapsedMs: number;
  seedMs: number;
  history: number;
  operation: Operation;
  transcriptBytesBefore: number;
  transcriptBytesAfter: number;
  indexBytesBefore: number;
  indexBytesAfter: number;
  indexInodeBefore: number;
  indexInodeAfter: number;
  entriesAfter: number;
};

type SourceSnapshot = {
  current: Record<(typeof MEASURED_FILES)[number], string>;
  baseline: Record<(typeof MEASURED_FILES)[number], string>;
  hashes: Record<Variant, Record<string, string>>;
};

type Sample = {
  variant: Variant;
  history: number;
  operation: Operation;
  sample: number;
  result: WorkerResult;
};

type Aggregate = {
  variant: Variant;
  history: number;
  operation: Operation;
  samples: number;
  medianMs: number;
  minMs: number;
  maxMs: number;
  transcriptBytesBefore: number;
  transcriptBytesAfter: number;
  indexBytesBefore: number;
  indexBytesAfter: number;
  indexBytesWritten: number;
  indexReplacements: number;
  entriesAfter: number;
};

function argValue(args: string[], name: string) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function sha256(content: string) {
  return createHash("sha256").update(content).digest("hex");
}

function median(values: number[]) {
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2
    ? ordered[middle]
    : (ordered[middle - 1] + ordered[middle]) / 2;
}

function readBaseline(file: (typeof MEASURED_FILES)[number]) {
  return execFileSync("git", ["show", `${BASELINE_COMMIT}:${file}`], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}

function gitHead() {
  return execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim();
}

async function prepareSnapshots(tempRoot: string): Promise<SourceSnapshot> {
  const current = Object.fromEntries(
    await Promise.all(
      MEASURED_FILES.map(async (file) => [
        file,
        await fs.readFile(path.join(REPO_ROOT, file), "utf8"),
      ]),
    ),
  ) as SourceSnapshot["current"];
  const baseline = Object.fromEntries(
    MEASURED_FILES.map((file) => [file, readBaseline(file)]),
  ) as SourceSnapshot["baseline"];

  await fs.cp(path.join(REPO_ROOT, "src"), path.join(tempRoot, "current-src"), {
    recursive: true,
  });
  await fs.cp(
    path.join(REPO_ROOT, "src"),
    path.join(tempRoot, "baseline-src"),
    {
      recursive: true,
    },
  );
  await fs.symlink(
    path.join(REPO_ROOT, "node_modules"),
    path.join(tempRoot, "node_modules"),
    "dir",
  );
  await fs.copyFile(
    path.join(REPO_ROOT, "package.json"),
    path.join(tempRoot, "package.json"),
  );

  for (const file of MEASURED_FILES) {
    await fs.writeFile(
      path.join(tempRoot, "current-src", file.slice(4)),
      current[file],
    );
    await fs.writeFile(
      path.join(tempRoot, "baseline-src", file.slice(4)),
      baseline[file],
    );
  }

  return {
    current,
    baseline,
    hashes: {
      current: Object.fromEntries(
        MEASURED_FILES.map((file) => [file, sha256(current[file])]),
      ),
      baseline: Object.fromEntries(
        MEASURED_FILES.map((file) => [file, sha256(baseline[file])]),
      ),
    },
  };
}

async function runWorker(args: WorkerArgs) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-owner-bench-root-"));
  process.env.ZOTERO_SKILLS_RUNTIME_ROOT = root;
  try {
    const core = await import(
      pathToFileURL(path.join(args.moduleRoot, "pluginStateStore/core.ts")).href
    );
    core.configurePluginStateTestAdapterFactory(createNodeSqliteAdapter);

    const stateStore = await import(
      pathToFileURL(path.join(args.moduleRoot, "pluginStateStore.ts")).href
    );
    await stateStore.initializePiStateTables();
    const persistence = await import(
      pathToFileURL(path.join(args.moduleRoot, "piOwnerPersistence.ts")).href
    );
    const transcript = await import(
      pathToFileURL(path.join(args.moduleRoot, "piTranscriptStore.ts")).href
    );

    const ownerId = `bench-${process.pid}`;
    const owner = { kind: "conversation" as const, ownerId };
    await persistence.createPiConversationOwner(
      { conversationId: ownerId },
      root,
    );

    const seed = Array.from({ length: args.history }, (_, index) => ({
      entryId: `seed-${index + 1}`,
      kind: "message",
      payload: { role: "assistant", text: "seed-history-payload-0000000000" },
    }));
    const seedStarted = performance.now();
    await persistence.commitPiOwnerFacts(owner, () => seed, root);
    const seedMs = performance.now() - seedStarted;

    const seeded = await persistence.inspectPiOwner(owner, root);
    if (seeded.status !== "valid" || seeded.entries.length !== args.history)
      throw new Error(
        `seed verification failed: ${seeded.status}/${seeded.entries.length}`,
      );

    const paths = transcript.piOwnerPaths(owner, root);
    const transcriptBefore = await fs.stat(paths.log);
    const indexBefore = await fs.stat(paths.index);
    const input = {
      entryId: `measured-${args.operation}`,
      kind: "message",
      payload: { role: "assistant", text: "measured-payload-000000000000" },
    };

    const started = performance.now();
    if (args.operation === "append") {
      await persistence.appendPiConversationFact(owner, input, root);
    } else {
      await persistence.commitPiOwnerFacts(owner, () => [input], root);
    }
    const elapsedMs = performance.now() - started;

    const transcriptAfter = await fs.stat(paths.log);
    const indexAfter = await fs.stat(paths.index);
    const after = await persistence.inspectPiOwner(owner, root);
    if (after.status !== "valid" || after.entries.length !== args.history + 1)
      throw new Error(
        `measurement verification failed: ${after.status}/${after.entries.length}`,
      );

    const result: WorkerResult = {
      elapsedMs,
      seedMs,
      history: args.history,
      operation: args.operation,
      transcriptBytesBefore: transcriptBefore.size,
      transcriptBytesAfter: transcriptAfter.size,
      indexBytesBefore: indexBefore.size,
      indexBytesAfter: indexAfter.size,
      indexInodeBefore: Number(indexBefore.ino),
      indexInodeAfter: Number(indexAfter.ino),
      entriesAfter: after.entries.length,
    };
    process.stdout.write(`${RESULT_MARKER}${JSON.stringify(result)}\n`);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

function parseWorkerResult(stdout: string): WorkerResult {
  const line = stdout
    .split(/\r?\n/)
    .find((entry) => entry.startsWith(RESULT_MARKER));
  if (!line) throw new Error(`worker result missing:\n${stdout}`);
  return JSON.parse(line.slice(RESULT_MARKER.length)) as WorkerResult;
}

function runSample(
  moduleRoot: string,
  history: number,
  operation: Operation,
): Promise<WorkerResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        TSX_CLI,
        "--import",
        ZOTERO_MOCK,
        SCRIPT_PATH,
        "--worker",
        "--module-root",
        moduleRoot,
        "--history",
        String(history),
        "--operation",
        operation,
      ],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, ZOTERO_SKILLS_RUNTIME_ROOT: "" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `worker exited ${code} (${history}/${operation}):\n${stderr}`,
          ),
        );
        return;
      }
      try {
        resolve(parseWorkerResult(stdout));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function aggregate(samples: Sample[]) {
  const byKey = new Map<string, Sample[]>();
  for (const sample of samples) {
    const key = `${sample.variant}\n${sample.history}\n${sample.operation}`;
    byKey.set(key, [...(byKey.get(key) ?? []), sample]);
  }
  return [...byKey.values()].map((group): Aggregate => {
    const first = group[0];
    const times = group.map((sample) => sample.result.elapsedMs);
    return {
      variant: first.variant,
      history: first.history,
      operation: first.operation,
      samples: group.length,
      medianMs: median(times),
      minMs: Math.min(...times),
      maxMs: Math.max(...times),
      transcriptBytesBefore: first.result.transcriptBytesBefore,
      transcriptBytesAfter: first.result.transcriptBytesAfter,
      indexBytesBefore: first.result.indexBytesBefore,
      indexBytesAfter: first.result.indexBytesAfter,
      indexBytesWritten:
        first.result.indexInodeBefore !== first.result.indexInodeAfter
          ? first.result.indexBytesAfter
          : first.result.indexBytesAfter - first.result.indexBytesBefore,
      indexReplacements: group.filter(
        (sample) =>
          sample.result.indexInodeBefore !== sample.result.indexInodeAfter,
      ).length,
      entriesAfter: first.result.entriesAfter,
    };
  });
}

function formatMs(value: number) {
  return value.toFixed(3);
}

function renderMarkdown(args: {
  head: string;
  snapshots: SourceSnapshot;
  samples: Sample[];
  aggregates: Aggregate[];
  sampleCount: number;
}) {
  const rows = args.aggregates
    .sort(
      (left, right) =>
        left.history - right.history ||
        left.operation.localeCompare(right.operation) ||
        left.variant.localeCompare(right.variant),
    )
    .map((row) => {
      const scanCount = row.variant === "baseline" ? 2 : 1;
      const indexWrite = row.indexReplacements
        ? `replace (${row.indexReplacements}/${row.samples})`
        : "append-in-place";
      return `| ${row.history} | ${row.operation} | ${row.variant} | ${formatMs(row.medianMs)} | ${formatMs(row.minMs)} | ${formatMs(row.maxMs)} | ${row.samples} | ${scanCount} | ${indexWrite} | ${row.transcriptBytesAfter - row.transcriptBytesBefore} | ${row.indexBytesWritten} | ${row.indexBytesBefore} → ${row.indexBytesAfter} |`;
    })
    .join("\n");

  return `# Pi owner persistence benchmark

- Repository HEAD: \`${args.head}\`; the current column is the working-tree snapshot captured when this run started (hashes below identify it)
- Baseline commit: \`${BASELINE_COMMIT}\`
- Samples per cell: ${args.sampleCount} (fresh process and fresh seed per sample)
- Timed work: one \`appendPiConversationFact\` or one one-fact \`commitPiOwnerFacts\` call after ${HISTORY_SIZES.join(" / ")} entry seed histories
- Seed and final verification are excluded from elapsed time
- Runtime: Node ${process.version}, ${process.platform}/${process.arch}
- Baseline tree: current \`src\` mirror with only the two measured files replaced by their baseline versions

## Measured source files

| File | Baseline SHA-256 | Current SHA-256 |
| --- | --- | --- |
${MEASURED_FILES.map(
  (file) =>
    `| ${file} | \`${args.snapshots.hashes.baseline[file]}\` | \`${args.snapshots.hashes.current[file]}\` |`,
).join("\n")}

## Results

The scan column is the full transcript inspection count in the measured call, derived from the measured module snapshots. The index column is observed from file identity: \`replace\` means the index inode changed (atomic whole-file replacement); \`append-in-place\` means it did not.

| History | Operation | Variant | Median ms | Min ms | Max ms | n | Full scans | Index write | transcript Δ bytes | index bytes written | index bytes before → after |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- |
${rows}

The transcript delta is the canonical JSONL append size. Index bytes written is the whole index size for an atomic replacement and only the appended rows for an in-place append; index bytes before/after report the actual file sizes.
`;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--worker")) {
    const moduleRoot = argValue(args, "--module-root");
    const history = Number(argValue(args, "--history"));
    const operation = argValue(args, "--operation") as Operation | undefined;
    if (!moduleRoot || !Number.isSafeInteger(history) || !operation)
      throw new Error("worker arguments are invalid");
    if (!OPERATIONS.includes(operation))
      throw new Error("worker operation is invalid");
    await runWorker({ worker: true, moduleRoot, history, operation });
    return;
  }

  const sampleCount = Number(argValue(args, "--samples") || 5);
  if (!Number.isSafeInteger(sampleCount) || sampleCount < 1)
    throw new Error("--samples must be a positive integer");

  const tempRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "pi-owner-bench-snapshots-"),
  );
  try {
    const snapshots = await prepareSnapshots(tempRoot);
    const head = gitHead();
    const samples: Sample[] = [];
    for (let sample = 1; sample <= sampleCount; sample += 1) {
      for (const history of HISTORY_SIZES) {
        for (const operation of OPERATIONS) {
          for (const variant of ["baseline", "current"] as const) {
            const moduleRoot = path.join(tempRoot, `${variant}-src`, "modules");
            const result = await runSample(moduleRoot, history, operation);
            samples.push({ variant, history, operation, sample, result });
            process.stderr.write(
              `sample ${sample}/${sampleCount} ${history} ${operation} ${variant}: ${formatMs(result.elapsedMs)} ms\n`,
            );
          }
        }
      }
    }

    const aggregates = aggregate(samples);
    const markdown = renderMarkdown({
      head,
      snapshots,
      samples,
      aggregates,
      sampleCount,
    });
    const outputDir = path.resolve(
      argValue(args, "--output-dir") ||
        path.join(REPO_ROOT, "artifacts/pi-audit"),
    );
    await fs.mkdir(outputDir, { recursive: true });
    await fs.writeFile(
      path.join(outputDir, "pi-owner-persistence-results.md"),
      markdown,
      "utf8",
    );
    await fs.writeFile(
      path.join(outputDir, "pi-owner-persistence-results.json"),
      `${JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          head,
          baselineCommit: BASELINE_COMMIT,
          sampleCount,
          measuredFiles: MEASURED_FILES,
          hashes: snapshots.hashes,
          aggregates,
          samples,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    process.stdout.write(markdown);
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

await main();

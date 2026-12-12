import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { checkGeneratedPages } from "./check";
import { generateAnnotationPages, type GenerateOutcome } from "./generate";
import { createOdClient } from "./od";
import { FIXTURE_ROOT, OUTPUT_ROOT } from "./paths";
import { pullComments, renderPullMarkdown } from "./pull";
import { readWorkspaceState, writeWorkspaceState } from "./state";
import {
  annotationSurfaceIds,
  getAnnotationSurface,
  type AnnotationSurfaceId,
} from "./surfaces";

const DEFAULT_PROJECT_NAME = "Zotero Agents UI annotation";

type Flags = {
  surfaces: AnnotationSurfaceId[];
  root: string;
  fixtureRoot: string;
  project?: string;
  conversation?: string;
  name?: string;
  fromLocalDb: boolean;
  json: boolean;
};

const USAGE = [
  "Usage: tsx scripts/ui-annotation/cli.ts <command> [options]",
  "",
  "Commands:",
  "  generate   Build the annotation pages from source and recorded fixtures.",
  "  refresh    Regenerate the pages and re-prepare comment identities in Open Design.",
  "  import     Register the output folder as an Open Design project (daemon must run).",
  "  link       Record an existing Open Design project/conversation for this workspace.",
  "  pull       Read comments back and map them to authoring source locations.",
  "  status     Show the generated workspace and the Open Design link.",
  "  check      Validate the generated output offline.",
  "  capture    Record read-only harness traffic into fixtures.",
  "",
  "Options:",
  "  --surface <id>        Limit to one surface (repeatable).",
  "  --root <path>         Output root (default .scaffold/ui-annotation).",
  "  --fixture-root <path> Fixture root (default tests/fixtures/ui-annotation).",
  "  --project <id>        Open Design project id.",
  "  --conversation <id>   Open Design conversation id.",
  "  --name <title>        Project title used by import.",
  "  --from-local-db       Keep recorded data as-is and write it under the output root.",
  "  --json                Print machine-readable JSON.",
].join("\n");

function parseFlags(argv: string[]): Flags | { error: string } {
  const flags: Flags = {
    surfaces: [],
    root: OUTPUT_ROOT,
    fixtureRoot: FIXTURE_ROOT,
    fromLocalDb: false,
    json: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const next = () => {
      index += 1;
      return argv[index];
    };
    if (argument === "--surface") {
      const value = next();
      if (!value || !getAnnotationSurface(value)) {
        return { error: "Unknown surface: " + String(value) };
      }
      flags.surfaces.push(value as AnnotationSurfaceId);
      continue;
    }
    if (argument === "--root") {
      const value = next();
      if (!value) return { error: "--root needs a path" };
      flags.root = path.resolve(value);
      continue;
    }
    if (argument === "--fixture-root") {
      const value = next();
      if (!value) return { error: "--fixture-root needs a path" };
      flags.fixtureRoot = path.resolve(value);
      continue;
    }
    if (argument === "--project") {
      flags.project = next();
      continue;
    }
    if (argument === "--conversation") {
      flags.conversation = next();
      continue;
    }
    if (argument === "--name") {
      flags.name = next();
      continue;
    }
    if (argument === "--from-local-db") {
      flags.fromLocalDb = true;
      continue;
    }
    if (argument === "--json") {
      flags.json = true;
      continue;
    }
    return { error: "Unknown option: " + argument };
  }
  return flags;
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function reportGenerate(outcome: GenerateOutcome, asJson: boolean): void {
  if (asJson) {
    printJson(outcome);
    return;
  }
  if (outcome.aborted) {
    console.error(
      "aborted (" + outcome.aborted.code + "): " + outcome.aborted.message,
    );
    return;
  }
  for (const result of outcome.results) {
    if (result.ok) {
      const stats = result.stats
        ? " anchors=" +
          result.stats.anchors +
          " adopted=" +
          result.stats.adopted +
          " minted=" +
          result.stats.minted
        : "";
      console.log("ok   " + result.surface + " -> " + result.page + stats);
      for (const warning of result.warnings) {
        console.log("     warning: " + warning);
      }
      continue;
    }
    console.error(
      "fail " +
        result.surface +
        " (" +
        (result.error?.code ?? "unknown") +
        "): " +
        (result.error?.message ?? ""),
    );
  }
}

function generateFailed(outcome: GenerateOutcome): boolean {
  return (
    Boolean(outcome.aborted) || outcome.results.some((result) => !result.ok)
  );
}

async function runGenerate(flags: Flags): Promise<number> {
  const outcome = await generateAnnotationPages({
    surfaces: flags.surfaces.length > 0 ? flags.surfaces : undefined,
    root: flags.root,
    fixtureRoot: flags.fixtureRoot,
  });
  reportGenerate(outcome, flags.json);
  return generateFailed(outcome) ? 1 : 0;
}

async function runRefresh(flags: Flags): Promise<number> {
  const outcome = await generateAnnotationPages({
    surfaces: flags.surfaces.length > 0 ? flags.surfaces : undefined,
    root: flags.root,
    fixtureRoot: flags.fixtureRoot,
  });
  reportGenerate(outcome, flags.json);
  if (generateFailed(outcome)) {
    return 1;
  }

  const state = await readWorkspaceState(flags.root);
  const projectId = flags.project ?? state?.od?.projectId;
  if (!projectId) {
    console.log(
      "No Open Design project is linked; comments were not re-prepared. Run `import` first.",
    );
    return 0;
  }

  const client = createOdClient();
  let failed = false;
  for (const result of outcome.results) {
    if (!result.ok || !result.page) {
      continue;
    }
    const html = await readFile(path.join(flags.root, result.page), "utf8");
    const prepared = await client.filesPrepareComments(
      projectId,
      result.page,
      html,
    );
    if (prepared.ok) {
      console.log(
        "prepared " +
          result.page +
          " targets=" +
          String(prepared.data.preparedTargets ?? 0) +
          " changed=" +
          String(prepared.data.changed ?? false),
      );
      continue;
    }
    failed = true;
    console.error(
      "prepare-comments failed for " +
        result.page +
        " (" +
        prepared.failure.code +
        "): " +
        prepared.failure.message,
    );
    if (prepared.failure.code === "daemon-not-running") {
      console.error(
        "Open Design is not running. Start the Open Design desktop app and retry; nothing was started for you.",
      );
    }
  }
  return failed ? 1 : 0;
}

async function runImport(flags: Flags): Promise<number> {
  const client = createOdClient();
  const status = await client.status();
  if (!status.ok) {
    console.error(
      "Open Design is unavailable (" +
        status.failure.code +
        "): " +
        status.failure.message,
    );
    if (status.failure.code === "daemon-not-running") {
      console.error(
        "Start the Open Design desktop app first; this command never launches it.",
      );
    }
    return 1;
  }

  const imported = await client.importFolder(flags.root, {
    name: flags.name ?? DEFAULT_PROJECT_NAME,
  });
  if (!imported.ok) {
    console.error(
      "import-folder failed (" +
        imported.failure.code +
        "): " +
        imported.failure.message,
    );
    console.error(
      "The folder was not copied anywhere; fix the cause and retry.",
    );
    return 1;
  }
  const projectId = imported.data.project?.id;
  if (!projectId) {
    console.error("import-folder returned no project id.");
    return 1;
  }

  const state = (await readWorkspaceState(flags.root)) ?? null;
  if (!state) {
    console.error("No annotation workspace state; run generate first.");
    return 1;
  }
  state.od = {
    projectId,
    conversationId: imported.data.conversationId,
    name: flags.name ?? DEFAULT_PROJECT_NAME,
    baseDir: flags.root,
  };
  await writeWorkspaceState(state, flags.root);
  console.log("linked project " + projectId);
  return 0;
}

async function runLink(flags: Flags): Promise<number> {
  if (!flags.project) {
    console.error("--project is required.");
    return 2;
  }
  const state = await readWorkspaceState(flags.root);
  if (!state) {
    console.error("No annotation workspace state; run generate first.");
    return 1;
  }
  state.od = {
    projectId: flags.project,
    conversationId: flags.conversation,
    name: flags.name,
    baseDir: flags.root,
  };
  await writeWorkspaceState(state, flags.root);
  console.log("linked project " + flags.project);
  return 0;
}

async function runPull(flags: Flags): Promise<number> {
  const report = await pullComments({
    projectId: flags.project,
    conversationId: flags.conversation,
    root: flags.root,
  });
  if (!report.ok) {
    console.error(
      "pull failed (" + report.failure.code + "): " + report.failure.message,
    );
    if (report.failure.code === "daemon-not-running") {
      console.error(
        "Open Design is not running. Start the Open Design desktop app and retry.",
      );
    }
    return 1;
  }

  const stamp = report.data.pulledAt.replace(/[:.]/g, "-");
  const directory = path.join(flags.root, "pull");
  await mkdir(directory, { recursive: true });
  const jsonPath = path.join(directory, stamp + ".json");
  const markdownPath = path.join(directory, stamp + ".md");
  await writeFile(
    jsonPath,
    JSON.stringify(report.data, null, 2) + "\n",
    "utf8",
  );
  await writeFile(markdownPath, renderPullMarkdown(report.data), "utf8");

  if (flags.json) {
    printJson(report.data);
  } else {
    const summary = report.data.summary;
    console.log(
      "comments=" +
        summary.total +
        " resolved=" +
        summary.resolved +
        " needs_reanchor=" +
        summary.needsReanchor +
        " unresolved=" +
        summary.unresolved,
    );
    console.log("work list: " + markdownPath);
    console.log("report:    " + jsonPath);
  }
  return 0;
}

async function runStatus(flags: Flags): Promise<number> {
  const state = await readWorkspaceState(flags.root);
  const client = createOdClient();
  const daemon = await client.status();
  if (flags.json) {
    printJson({
      root: flags.root,
      state,
      daemon: daemon.ok ? daemon.data : daemon.failure,
    });
    return 0;
  }
  console.log("output root: " + flags.root);
  if (!state) {
    console.log("state: not generated");
  } else {
    console.log("updated: " + state.updatedAt);
    for (const surface of Object.values(state.surfaces)) {
      console.log(
        "  " +
          surface.surface +
          " anchors=" +
          surface.stats.anchors +
          " warnings=" +
          surface.warnings.length,
      );
    }
    console.log(
      "open design: " +
        (state.od?.projectId ? "project " + state.od.projectId : "not linked"),
    );
  }
  console.log("daemon: " + (daemon.ok ? "reachable" : daemon.failure.code));
  return 0;
}

async function runCheck(flags: Flags): Promise<number> {
  const report = await checkGeneratedPages(flags.root);
  if (flags.json) {
    printJson(report);
    return report.ok ? 0 : 1;
  }
  for (const surface of report.surfaces) {
    console.log(
      surface.surface +
        " bytes=" +
        surface.bytes +
        " anchors=" +
        surface.anchors +
        " exact=" +
        surface.exact +
        " nearest=" +
        surface.nearestAncestor +
        " structural=" +
        surface.structural,
    );
  }
  for (const problem of report.problems) {
    console.error(
      "problem " +
        problem.surface +
        " (" +
        problem.code +
        "): " +
        problem.message,
    );
  }
  return report.ok ? 0 : 1;
}

async function runCapture(flags: Flags): Promise<number> {
  const { captureFixtures } = await import("./capture");
  const outcome = await captureFixtures({
    surfaces: flags.surfaces.length > 0 ? flags.surfaces : undefined,
    fromLocalDb: flags.fromLocalDb,
  });
  if (flags.json) {
    printJson(outcome);
  } else {
    if (outcome.aborted) {
      console.error(
        "aborted (" + outcome.aborted.code + "): " + outcome.aborted.message,
      );
    }
    for (const result of outcome.results) {
      if (result.ok) {
        console.log("ok   " + result.surface + " -> " + result.fixturePath);
        continue;
      }
      console.error(
        "fail " +
          result.surface +
          " (" +
          (result.error?.code ?? "unknown") +
          "): " +
          (result.error?.message ?? ""),
      );
    }
  }
  const failed =
    Boolean(outcome.aborted) || outcome.results.some((result) => !result.ok);
  return failed ? 1 : 0;
}

export async function main(argv: string[]): Promise<number> {
  const command = argv[0];
  if (!command || command === "--help" || command === "-h") {
    console.log(USAGE);
    return command ? 0 : 2;
  }
  const parsed = parseFlags(argv.slice(1));
  if ("error" in parsed) {
    console.error(parsed.error);
    console.error(USAGE);
    return 2;
  }
  switch (command) {
    case "generate":
      return runGenerate(parsed);
    case "refresh":
      return runRefresh(parsed);
    case "import":
      return runImport(parsed);
    case "link":
      return runLink(parsed);
    case "pull":
      return runPull(parsed);
    case "status":
      return runStatus(parsed);
    case "check":
      return runCheck(parsed);
    case "capture":
      return runCapture(parsed);
    default:
      console.error("Unknown command: " + command);
      console.error(USAGE);
      return 2;
  }
}

const invoked = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : "";
if (invoked === import.meta.url) {
  process.exitCode = await main(process.argv.slice(2));
}

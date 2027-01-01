import { assert } from "chai";
import Ajv from "ajv";
import { execFileSync, spawnSync } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { parse as parseYaml } from "yaml";
import {
  rebuildSynthesisTopicContextResult,
  rebuildSynthesisTopicResolverRequest,
} from "../../packages/synthesis-contracts/src";
import {
  assembleTopicArtifact,
  validateTopicAnalysisManifest,
  validateTopicSynthesisArtifact,
} from "../../packages/synthesis-engine/src/topicStructuredArtifact";
import {
  startHostBridgeCliFixtureHarness,
  type HostBridgeCliFixtureHarness,
} from "../helpers/hostBridgeCliHarness";
import {
  startSynthesisProductionRouteHarness,
  type SynthesisProductionRouteHarness,
} from "../helpers/synthesisProductionRouteHarness";
import { loadWorkflowManifests } from "../../src/workflows/loader";
import { executeApplyResult } from "../../src/workflows/runtime";
import { collectOutputBundleArtifactPaths } from "../../src/modules/workflowExecution/artifactManifest";
import { createWorkflowHostApi } from "../../src/workflows/hostApi";
import { createWorkflowSynthesisHostApi } from "../../src/modules/synthesisClient/workflowHostClient";
import { narrowTopicDetail } from "../../src/synthesis/components/reader/narrowing";
import { pythonRuntimeCommand } from "../helpers/pythonRuntime";

const packages = {
  prepare: path.resolve("skills_builtin", "create-topic-synthesis-prepare"),
  updatePrepare: path.resolve(
    "skills_builtin",
    "update-topic-synthesis-prepare",
  ),
  core: path.resolve("skills_builtin", "topic-synthesis-core-enrichment"),
  finalize: path.resolve("skills_builtin", "topic-synthesis-finalize"),
};
const sourceRuntimeScripts = path.resolve(
  "skills_src",
  "topic-synthesis",
  "runtime",
  "topic_synthesis_runtime",
  "common",
);
const activeHarnesses = new Set<HostBridgeCliFixtureHarness>();
let activeHarness: HostBridgeCliFixtureHarness | undefined;

async function materializeSourceRuntimePackages(root: string) {
  const result: typeof packages = { ...packages };
  for (const name of [
    "prepare",
    "updatePrepare",
    "core",
    "finalize",
  ] as const) {
    const target = path.join(root, path.basename(packages[name]));
    await fs.cp(packages[name], target, { recursive: true });
    for (const script of ["gate.py", "topic_synthesis_db.py", "host_rest.py"]) {
      await fs.copyFile(
        script === "host_rest.py"
          ? path.resolve("skills_src/shared/host_rest.py")
          : path.join(sourceRuntimeScripts, script),
        path.join(target, "scripts", script),
      );
    }
    result[name] = target;
  }
  return result;
}

function plannedTopicSnapshot() {
  return {
    topic_id: "planned-detr",
    lifecycle: "planned",
    topic_definition: {
      id: "planned-detr",
      title: "Planned DETR",
      definition: "Query-based object detectors.",
      aliases: ["DETR family"],
      scope_include: ["object detection"],
      scope_exclude: ["language modeling"],
    },
    topic_resolver: {
      paper_refs: ["1:DETR", "1:DINO"],
      combine: "union",
    },
    planning: { lifecycle: "planned", revision: 2 },
  };
}

function explicitPlannedInput(snapshot = plannedTopicSnapshot()) {
  return {
    planned_topic: snapshot,
    parameter: {
      usePlannedTopic: true,
      plannedTopicId: snapshot.topic_id,
      language: "en-US",
    },
  };
}

async function writeJson(filePath: string, value: unknown) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
}

async function readJson<T = any>(filePath: string): Promise<T> {
  return JSON.parse(await fs.readFile(filePath, "utf8")) as T;
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function portablePath(filePath: string) {
  return path.resolve(filePath).replace(/\\/g, "/");
}

function absRunPath(runRoot: string, relativePath: string) {
  return portablePath(path.join(runRoot, relativePath));
}

async function readBridgeCalls(runRoot: string): Promise<any[]> {
  if (activeHarness) return activeHarness.readRequests();
  const callsPath = path.join(runRoot, "runtime", "bridge-calls.jsonl");
  if (!(await exists(callsPath))) {
    return [];
  }
  return (await fs.readFile(callsPath, "utf8"))
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

async function writeDownloadedPaperArtifactManifest(
  runRoot: string,
  paperRefs: string[],
) {
  const artifactDir = path.join(runRoot, "runtime", "payloads", "artifacts");
  await fs.mkdir(artifactDir, { recursive: true });
  const papers = [];
  for (const paperRef of paperRefs) {
    const safe = paperRef.replace(/[^A-Za-z0-9._-]/g, "_");
    const digest = path.join(
      "runtime",
      "payloads",
      "artifacts",
      `${safe}-digest.md`,
    );
    const references = path.join(
      "runtime",
      "payloads",
      "artifacts",
      `${safe}-references.json`,
    );
    const citation = path.join(
      "runtime",
      "payloads",
      "artifacts",
      `${safe}-citation-analysis.json`,
    );
    await fs.writeFile(
      path.join(runRoot, digest),
      `# Downloaded Digest\n\n${paperRef} digest.\n`,
      "utf8",
    );
    await fs.writeFile(
      path.join(runRoot, references),
      JSON.stringify(
        {
          references: [
            {
              id: `ref-${safe}`,
              year: 2024,
              authors: ["Downloaded Author"],
              title: `Downloaded reference for ${paperRef}`,
            },
          ],
        },
        null,
        2,
      ),
      "utf8",
    );
    await fs.writeFile(
      path.join(runRoot, citation),
      JSON.stringify(
        {
          report_md: `Downloaded citation analysis for ${paperRef}.`,
        },
        null,
        2,
      ),
      "utf8",
    );
    papers.push({
      paper_ref: paperRef,
      artifacts: [
        {
          artifact_type: "digest",
          payload_type: "digest-markdown",
          content_file: digest,
          status: "available",
        },
        {
          artifact_type: "references",
          payload_type: "references-json",
          content_file: references,
          status: "available",
        },
        {
          artifact_type: "citation_analysis",
          payload_type: "citation-analysis-json",
          content_file: citation,
          status: "available",
        },
      ],
    });
  }
  await writeJson(
    path.join(runRoot, "runtime", "payloads", "paper-artifacts-manifest.json"),
    {
      exported_by: "paper_artifacts.export_filtered.downloaded",
      papers,
    },
  );
}

async function readGuidanceExample(
  stageId: string,
): Promise<Record<string, any>> {
  const guidance = parseYaml(
    await fs.readFile(
      path.join(
        "skills_src",
        "topic-synthesis",
        "contracts",
        "stage-guidance.yaml",
      ),
      "utf8",
    ),
  ) as any;
  const example = guidance?.stages?.[stageId]?.example;
  assert.isObject(example, `missing guidance example for ${stageId}`);
  return example;
}

function assertStage30HardRules(gateInstruction: any) {
  assert.equal(gateInstruction.stage, "stage_30_prepare_analysis_context");
  const requiredReads = gateInstruction.required_reads.map((entry: string) =>
    entry.replace(/\\/g, "/"),
  );
  assert.isTrue(
    requiredReads.some((entry: string) =>
      entry.endsWith("/runtime/payloads/paper-artifacts-manifest-batch-1.json"),
    ),
  );
  assert.isTrue(
    requiredReads.some((entry: string) => entry.endsWith("/.host_exports")),
  );
  assert.notInclude(
    gateInstruction.required_reads,
    "runtime/views/filtered-paper-artifacts/",
  );
  assert.isArray(gateInstruction.hard_rules);
  const hardRules = gateInstruction.hard_rules.join("\n");
  assert.include(hardRules, "逐篇阅读 runtime 导出的 paper artifacts");
  assert.include(hardRules, "不得编写或运行脚本");
  assert.include(hardRules, "relevance、core_digest 和 caveats");
  assert.include(hardRules, "literature_quality");
  assert.isObject(gateInstruction.subagent_delegation);
  assert.include(
    gateInstruction.subagent_delegation.recommendation,
    "推荐把 paper triage 按 paper_ref 分批委派",
  );
  assert.include(
    gateInstruction.subagent_delegation.constraints.join("\n"),
    "subagent 只返回 assessment row 草案",
  );
  assert.include(
    gateInstruction.subagent_delegation.prompt,
    "只返回 JSON 数组",
  );
}

async function assertRichPrepareContexts(runRoot: string) {
  const cross = await fs.readFile(
    path.join(runRoot, "runtime/views/cross-paper-context.md"),
    "utf8",
  );
  const external = await fs.readFile(
    path.join(runRoot, "runtime/views/external-literature-context.md"),
    "utf8",
  );
  const manifest = await readJson<Record<string, any>>(
    path.join(runRoot, "runtime/views/cross-paper-context.manifest.json"),
  );
  const evidence = await readJson<Record<string, any>>(
    path.join(runRoot, "runtime/views/source-paper-evidence-index.json"),
  );

  assert.include(cross, "Filtered Digest");
  assert.include(cross, "Paper Triage");
  assert.include(cross, "Citation Graph Metrics");
  assert.include(cross, "End-to-end object detection with transformers");
  assert.include(cross, "DETR digest section one");
  assert.include(external, "Compact References");
  assert.include(external, "| id | year | authors | title |");
  assert.include(external, "Citation Analysis Report");
  assert.include(external, "External citation signal for 1:DETR");
  assert.notInclude(
    external,
    "No external network literature was fetched by the split runtime",
  );
  assert.equal(
    manifest.context_paths.main,
    "runtime/views/cross-paper-context.md",
  );
  assert.equal(
    manifest.context_paths.external_literature,
    "runtime/views/external-literature-context.md",
  );
  assert.include(manifest.selected_core_refs, "1:DETR");
  assert.include(manifest.selected_external_refs, "1:DETR");
  assert.equal(manifest.papers[0].digest_status, "available");
  assert.equal(manifest.papers[0].references_status, "available");
  assert.equal(manifest.papers[0].citation_analysis_status, "available");
  assert.lengthOf(evidence.items, 2);
  assert.containsAllKeys(evidence.items[0], [
    "paper_ref",
    "short_evidence",
    "digest_ref",
  ]);
}

async function assertFlatHandoffManifest(
  runRoot: string,
  relativePath: string,
  expectedKeys: string[],
) {
  const manifest = await readJson<Record<string, unknown>>(
    path.join(runRoot, relativePath),
  );
  for (const removedKey of [
    "schema_id",
    "schema_version",
    "handoff",
    "stage",
    "artifacts",
  ]) {
    assert.notProperty(manifest, removedKey);
  }
  assert.containsAllKeys(manifest, expectedKeys);
  for (const [key, value] of Object.entries(manifest)) {
    assert.isString(value, `${relativePath}.${key} should be a path string`);
    const artifactPath = value as string;
    assert.isTrue(path.isAbsolute(artifactPath), `${key} should be absolute`);
    assert.isTrue(
      portablePath(artifactPath).startsWith(portablePath(runRoot) + "/"),
      `${artifactPath} should stay under the run root`,
    );
    await fs.access(artifactPath);
  }
}

async function managedDelivery(
  skill: string,
  root: string,
  env: NodeJS.ProcessEnv,
) {
  const db = path.join(root, "runtime/topic-synthesis.sqlite");
  const { output, managed_output: result } = runGate(
    skill,
    root,
    ["--db", db],
    env,
  );
  assert.isObject(result);
  assert.notProperty(result, "__SKILL_DONE__");
  assert.equal(result.operation, output.operation);
  const schema = await readJson(path.join(skill, "assets/output.schema.json"));
  const fields = await collectOutputBundleArtifactPaths({
    output: result,
    outputSchema: schema,
    readArtifactText: (file) => fs.readFile(path.join(root, file), "utf8"),
  });
  assert.isTrue(fields.ok, JSON.stringify(fields.diagnostics));
  assert.isNotEmpty(fields.paths);
  for (const file of fields.paths) await fs.access(path.join(root, file));
  if (output.db_path) {
    assert.equal(absRunPath(root, result.db_path), output.db_path);
    assert.isTrue(path.isAbsolute(output.handoff_manifest_path));
  }
  return { result, paths: fields.paths };
}

function pythonArgs(scriptPath: string, args: string[]) {
  return pythonRuntimeCommand([scriptPath, ...args]);
}

function runGate(
  skillRoot: string,
  runRoot: string,
  args: string[],
  env: NodeJS.ProcessEnv,
) {
  const scriptPath = path.join(skillRoot, "scripts", "gate.py");
  const command = pythonArgs(scriptPath, args);
  let output: string;
  try {
    output = execFileSync(command.command, command.args, {
      cwd: runRoot,
      encoding: "utf8",
      env: { ...process.env, ...env },
      stdio: "pipe",
    });
  } catch (error) {
    const failure = error as Error & { stdout?: string; stderr?: string };
    throw new Error(failure.stdout || failure.stderr || failure.message);
  }
  return JSON.parse(output);
}

function runGateStatus(
  skillRoot: string,
  runRoot: string,
  args: string[],
  env: NodeJS.ProcessEnv,
) {
  const scriptPath = path.join(skillRoot, "scripts", "gate.py");
  const command = pythonArgs(scriptPath, args);
  return spawnSync(command.command, command.args, {
    cwd: runRoot,
    encoding: "utf8",
    env: { ...process.env, ...env },
    stdio: "pipe",
  }).status;
}

function runGateProcess(
  skillRoot: string,
  runRoot: string,
  args: string[],
  env: NodeJS.ProcessEnv,
) {
  const scriptPath = path.join(skillRoot, "scripts", "gate.py");
  const command = pythonArgs(scriptPath, args);
  return spawnSync(command.command, command.args, {
    cwd: runRoot,
    encoding: "utf8",
    env: { ...process.env, ...env },
    stdio: "pipe",
  });
}

function runGateInCwd(
  skillRoot: string,
  cwd: string,
  args: string[],
  env: NodeJS.ProcessEnv,
) {
  const scriptPath = path.join(skillRoot, "scripts", "gate.py");
  const command = pythonArgs(scriptPath, args);
  const output = execFileSync(command.command, command.args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
    stdio: "pipe",
  });
  return JSON.parse(output);
}

async function createBridgeHarness(
  runRoot: string,
  options: {
    resolverPageSize?: number;
    resolverRepeatCursor?: boolean;
    resolverErrorWithCandidates?: boolean;
    resolverEmptyResult?: boolean;
    metricsFailure?: boolean;
    updateResolver?: Record<string, unknown>;
  } = {},
) {
  const fixtureRoot = path.join(runRoot, "runtime", "test-fixtures");
  await fs.mkdir(fixtureRoot, { recursive: true });
  const provider = path.join(fixtureRoot, "host-bridge-provider.mjs");
  await fs.writeFile(
    provider,
    String.raw`
import fs from "fs";
import path from "path";

const { command, input } = JSON.parse(process.argv[2]);
const resolverPageSize = ${JSON.stringify(options.resolverPageSize || 0)};
const resolverRepeatCursor = ${JSON.stringify(options.resolverRepeatCursor === true)};
const resolverErrorWithCandidates = ${JSON.stringify(options.resolverErrorWithCandidates === true)};
const resolverEmptyResult = ${JSON.stringify(options.resolverEmptyResult === true)};
const metricsFailure = ${JSON.stringify(options.metricsFailure === true)};
const updateResolver = ${JSON.stringify(options.updateResolver ?? null)};
function reply(data) {
  console.log(JSON.stringify(data));
}
fs.mkdirSync(path.join(process.cwd(), "runtime"), { recursive: true });
fs.appendFileSync(path.join(process.cwd(), "runtime", "bridge-calls.jsonl"), JSON.stringify({ command, input }) + "\n");
const papers = (input.paper_refs || ["1:DETR", "1:DINO"]).map((ref) => ({
  paper_ref: ref,
  item_key: ref.split(":")[1],
  title: ref === "1:DETR" ? "End-to-end object detection with transformers" : "DINO: DETR with improved DeNoising anchor boxes",
  year: ref === "1:DETR" ? "2020" : "2022",
  match_reasons: ["explicit"]
}));
if (command === "synthesis topic get-context") {
  if (input.topicId === "missing-topic") {
    reply({ ok: false, status: "not_found", topic_id: input.topicId });
  } else if (input.view === "semantic") {
    const planned = input.topicId === "planned-detr";
    reply({ schema_id: "synthesis.topic_context", view: "semantic", topic_id: input.topicId, semantic: {
      topic_id: input.topicId,
      lifecycle: planned ? "planned" : "materialized",
      topic_definition: {
        id: input.topicId,
        title: planned ? "Planned DETR" : "DETR-style Object Detection",
        definition: planned ? "Query-based object detectors." : "Query-based object detection methods derived from DETR.",
        aliases: planned ? ["DETR family"] : ["DETR"],
        scope_include: ["object detection"],
        scope_exclude: ["language modeling"]
      },
      topic_resolver: updateResolver || { paper_refs: ["1:DETR", "1:DINO"], combine: "union" },
      ...(planned ? { planning: { lifecycle: "planned", revision: 2 } } : {})
    } });
  } else if (input.view === "digest") {
    reply({ schema_id: "synthesis.topic_context", view: "digest", topic_id: input.topicId, digest: {
      topic_id: input.topicId,
      title: "DETR-style Object Detection",
      definition: "Query-based object detection methods derived from DETR.",
      language: "zh-CN",
      paper_count: 1
    } });
  } else if (input.view === "audit") {
    const linkedRefs = input.topicId === "partial-triage-topic" ? ["1:DETR", "1:DINO"] : ["1:DETR"];
    const linkedPapers = linkedRefs.map((ref) => ({
      paper_ref: ref,
      item_key: ref.split(":")[1],
      title: ref === "1:DETR" ? "End-to-end object detection with transformers" : "DINO: DETR with improved DeNoising anchor boxes",
      year: ref === "1:DETR" ? "2020" : "2022"
    }));
    const savedTriage = input.topicId === "no-triage-topic" ? {} : {
      "1:DETR": {
        paper_ref: "1:DETR",
        relevance_level: "core",
        relevance_reason: "Original topic anchor.",
        core_digest: "DETR remains the update anchor.",
        caveats: []
      }
    };
    const discoveryHints = input.topicId === "detr-topic"
      ? [
          { hint_id: "hint:dino", literature_item_id: "1:DINO", basis_hash: "basis:dino" },
          { hint_id: "hint:sam", literature_item_id: "1:SAM", basis_hash: "basis:sam" }
        ]
      : [{ hint_id: "hint:dino", literature_item_id: "1:DINO", basis_hash: "basis:dino" }];
    reply({ schema_id: "synthesis.topic_context", view: "audit", topic_id: input.topicId, audit: {
      topic_id: input.topicId,
      language: "zh-CN",
      current_hashes: {
        artifact: "sha256:artifact",
        manifest: "sha256:manifest",
        metadata: "sha256:metadata"
      },
      section_hashes: { summary: "sha256:summary" },
      topic_resolver: updateResolver || { paper_refs: linkedRefs, combine: "union" },
      resolved_paper_set: { papers: linkedPapers, returned: linkedPapers.length, total: linkedPapers.length },
      source_papers: linkedPapers.map((paper) => ({
        ...paper,
        summary: paper.paper_ref === "1:DETR" ? "DETR remains the update anchor." : "DINO was already linked but lacks saved triage.",
        synthesis_role: paper.paper_ref === "1:DETR" ? "core" : "supporting",
        quality: paper.paper_ref === "1:DETR" ? "high" : "unknown",
        caveats: []
      })),
      source_paper_triage: savedTriage,
      source_materials: { status: "complete", percent: 100 },
      freshness: { freshness: "stale", stale_reasons: ["topic_dependencies_changed"] },
      discovery: { status: "candidates", candidate_count: discoveryHints.length, hints: discoveryHints }
    } });
  } else {
    reply({ ok: false, status: "invalid_view" });
    process.exitCode = 1;
  }
} else if (command === "synthesis resolver resolve") {
  const cursor = Number(input.cursor || 0);
  const resultPapers = resolverEmptyResult ? [] : papers;
  const pageSize = resolverPageSize || resultPapers.length || 1;
  const end = Math.min(resultPapers.length, cursor + pageSize);
  const page = resultPapers.slice(cursor, end);
  const hasMore = resolverRepeatCursor || end < resultPapers.length;
  reply({ ok: !resolverErrorWithCandidates, errors: resolverErrorWithCandidates ? ["resolver rejected candidate"] : [], candidates: page, cursor: String(cursor), nextCursor: resolverRepeatCursor ? String(cursor) : hasMore ? String(end) : "", hasMore, returned: page.length, total: resultPapers.length, limit: Number(input.limit || 25), diagnostics: { final_count: resultPapers.length, total_candidates: resultPapers.length, rejected: false } });
} else if (command === "synthesis graph get-metrics") {
  if (metricsFailure) {
    reply({ ok: false, error: { code: "metrics_unavailable", message: "Metrics are unavailable in this fixture." } });
    process.exitCode = 1;
  } else {
  const refs = input.paperRefs || input.paper_refs || [];
  reply({ ok: true, status: "ready", metrics: refs.map((paper_ref) => ({
    paper_ref,
    status: "ready",
    foundation_score: 1,
    frontier_score: paper_ref.endsWith("DINO") ? 0.9 : 0.7,
    internal_pagerank: 0.5,
    internal_in_degree: 2,
    internal_out_degree: 3,
    external_reference_count: 2,
    unresolved_reference_count: 1,
    synthesis_role_hints: ["core", "external-heavy"]
  })), nextCursor: "", hasMore: false, returned: refs.length, total: refs.length, limit: Number(input.limit || 25) });
  }
} else if (command === "synthesis artifact export-filtered") {
  const refs = input.paper_refs || [];
  const viewRoot = path.join(process.cwd(), "runtime", "payloads", "artifacts");
  fs.mkdirSync(viewRoot, { recursive: true });
  const manifest = { exported_by: "paper_artifacts.export_filtered", papers: refs.map((paper_ref) => {
    const safe = paper_ref.replace(/[^A-Za-z0-9._-]/g, "_");
    const digest = path.posix.join("runtime", "payloads", "artifacts", safe + "-digest.md");
    const references = path.posix.join("runtime", "payloads", "artifacts", safe + "-references.json");
    const citation = path.posix.join("runtime", "payloads", "artifacts", safe + "-citation-analysis.json");
    fs.writeFileSync(path.join(process.cwd(), digest), "# Digest\n\n## Contribution\n\n" + paper_ref + " digest section one.\n\n## Method\n\nFiltered digest method evidence.\n");
    fs.writeFileSync(path.join(process.cwd(), references), JSON.stringify({ references: [
      { id: "ref-" + safe, year: 2024, authors: ["Author One", "Author Two"], title: "External citation signal for " + paper_ref }
    ] }, null, 2));
    fs.writeFileSync(path.join(process.cwd(), citation), JSON.stringify({ report_md: "External citation signal for " + paper_ref + " indicates related DETR-family literature." }, null, 2));
    return { paper_ref, artifacts: [
      { artifact_type: "digest", payload_type: "digest-markdown", content_file: digest, status: "available" },
      { artifact_type: "references", payload_type: "references-json", content_file: references, status: "available" },
      { artifact_type: "citation_analysis", payload_type: "citation-analysis-json", content_file: citation, status: "available" }
    ] };
  }) };
  manifest.schema_id = "synthesis.filtered_paper_artifacts_manifest";
  manifest.schema_version = "1.0.0";
  manifest.paper_refs = refs;
  manifest.exported_at = new Date().toISOString();
  manifest.diagnostics = [];
  for (const paper of manifest.papers) {
    paper.diagnostics = [];
    paper.literature_quality = {};
  }
  fs.writeFileSync(path.join(process.cwd(), "runtime", "payloads", "paper-artifacts-manifest.json"), JSON.stringify(manifest, null, 2));
  reply({ manifest_file: "runtime/payloads/paper-artifacts-manifest.json" });
} else {
  reply({ ok: false, status: "unknown_command", command });
  process.exitCode = 1;
}
`,
    "utf8",
  );
  const harness = await startHostBridgeCliFixtureHarness({
    restOnly: true,
    commands: [
      "synthesis topic get-context",
      "synthesis resolver resolve",
      "synthesis graph get-metrics",
      "synthesis artifact export-filtered",
    ],
    providerPath: provider,
    cwd: runRoot,
  });
  activeHarnesses.add(harness);
  activeHarness = harness;
  return harness;
}

describe("topic synthesis split skill runtime", function () {
  this.timeout(30000);
  let sourceRuntimeRoot = "";

  before(async function () {
    sourceRuntimeRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-source-runtime-"),
    );
    Object.assign(
      packages,
      await materializeSourceRuntimePackages(sourceRuntimeRoot),
    );
  });

  afterEach(async function () {
    await Promise.all(
      Array.from(activeHarnesses, async (harness) => {
        await harness.close();
        activeHarnesses.delete(harness);
      }),
    );
    activeHarness = undefined;
  });

  after(async function () {
    await fs.rm(sourceRuntimeRoot, { recursive: true, force: true });
  });

  for (const candidateLevel of ["external", "unknown"] as const) {
    it(`runs update prepare with ${candidateLevel} Discovery triage and preserves membership decisions`, async function () {
      this.timeout(120_000);
      const tempRoot = await fs.mkdtemp(
        path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
      );
      const runRoot = path.join(
        tempRoot,
        "runtime",
        "acp",
        "skill-runs",
        "acp-skill-split-runtime-update",
      );
      await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
        recursive: true,
      });
      const harness = await createBridgeHarness(runRoot);
      const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
      const env = harness.env;
      await writeJson(path.join(runRoot, "runtime/input.json"), {
        topicId: "detr-topic",
      });

      const gate0 = runGate(
        packages.updatePrepare,
        runRoot,
        ["--db", dbPath],
        env,
      );
      assert.equal(gate0.stage, "stage_00_runtime_setup");
      const preflightOutput = runGate(
        packages.updatePrepare,
        runRoot,
        ["--db", dbPath, "--action", "run"],
        env,
      );
      assert.equal(preflightOutput.result.status, "ready");
      assert.equal(preflightOutput.result.linked_paper_count, 1);
      assert.equal(preflightOutput.result.saved_triage_count, 1);
      assert.deepEqual(preflightOutput.result.base_hashes, {
        artifact: "sha256:artifact",
        manifest: "sha256:manifest",
        metadata: "sha256:metadata",
      });
      assert.deepEqual(
        (await readBridgeCalls(runRoot)).map((call) => call.command),
        [
          "synthesis topic get-context",
          "synthesis topic get-context",
          "synthesis topic get-context",
        ],
      );
      const updateAuditReport = await readJson<any>(
        path.join(runRoot, "runtime/payloads/update-audit-report.json"),
      );
      assert.notProperty(updateAuditReport, "baseline_resolve");
      assert.deepEqual(updateAuditReport.freshness, {
        freshness: "stale",
        stale_reasons: ["topic_dependencies_changed"],
      });
      assert.deepEqual(updateAuditReport.current_linked_papers.paper_refs, [
        "1:DETR",
      ]);
      assert.deepInclude(updateAuditReport.topic_definition, {
        id: "detr-topic",
        title: "DETR-style Object Detection",
        definition: "Query-based object detection methods derived from DETR.",
        aliases: ["DETR"],
        scope_include: ["object detection"],
        scope_exclude: ["language modeling"],
      });
      assert.deepEqual(updateAuditReport.saved_triage.missing_refs, []);

      await writeJson(
        path.join(runRoot, "runtime/payloads/update-topic-context.json"),
        {
          update_decision: {
            action: "continue",
            reason: "Fixture audit found one new candidate.",
            message: "Proceeding with update.",
          },
          resolver: { paper_refs: ["1:DETR"], combine: "union" },
          resolver_reasoning:
            "Fixture update resolver preserves the base set; discovery carries DINO separately.",
        },
      );
      const gate1 = runGate(
        packages.updatePrepare,
        runRoot,
        ["--db", dbPath],
        env,
      );
      assert.equal(gate1.stage, "stage_10_update_topic_context");
      assert.include(
        gate1.required_reads,
        'Host library_index.get {"limit":100}',
      );
      await writeJson(
        path.join(
          runRoot,
          "runtime/payloads/update-topic-context-invalid.json",
        ),
        {
          update_decision: {
            action: "continue",
            reason: "Invalid fixture removes the current resolver ref.",
            message: "Proceeding with update.",
          },
          resolver: { paper_refs: ["1:DINO"], combine: "union" },
          resolver_reasoning: "Invalid update resolver.",
        },
      );
      assert.equal(
        runGateStatus(
          packages.updatePrepare,
          runRoot,
          [
            "--db",
            dbPath,
            "--action",
            "submit",
            "--payload",
            "runtime/payloads/update-topic-context-invalid.json",
          ],
          env,
        ),
        2,
      );
      const updateContextOutput = runGate(
        packages.updatePrepare,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/update-topic-context.json",
        ],
        env,
      );
      assert.equal(updateContextOutput.stage, "stage_10_update_topic_context");
      assert.deepEqual(updateContextOutput.result.triage_required_refs, [
        "1:DINO",
        "1:SAM",
      ]);
      assert.equal(updateContextOutput.result.triage_mode, "missing_triage");

      const gate2 = runGate(
        packages.updatePrepare,
        runRoot,
        ["--db", dbPath],
        env,
      );
      assertStage30HardRules(gate2);
      assert.deepEqual(gate2.triage_required_refs, ["1:DINO", "1:SAM"]);
      const resolverManifest = await readJson<any>(
        path.join(runRoot, "runtime/payloads/resolver.json"),
      );
      assert.deepEqual(resolverManifest.base_hashes, {
        artifact: "sha256:artifact",
        manifest: "sha256:manifest",
        metadata: "sha256:metadata",
      });
      assert.deepEqual(resolverManifest.resolve_diff.added_refs, []);
      assert.deepEqual(
        resolverManifest.source_membership.discovery_candidate_refs,
        ["1:DINO", "1:SAM"],
      );

      const gate3 = runGate(
        packages.updatePrepare,
        runRoot,
        ["--db", dbPath],
        env,
      );
      assertStage30HardRules(gate3);
      await writeJson(
        path.join(runRoot, "runtime/payloads/prepare-analysis-context.json"),
        {
          assessments: [
            {
              paper_ref: "1:DINO",
              relevance_level: "related",
              relevance_reason: "Representative update candidate.",
              core_digest: "DINO adds update evidence.",
              caveats: [],
            },
            {
              paper_ref: "1:SAM",
              relevance_level: candidateLevel,
              relevance_reason:
                "Useful background but outside the topic scope.",
              core_digest: "SAM is external background evidence.",
              caveats: [],
            },
          ],
        },
      );
      const prepareOutput = runGate(
        packages.updatePrepare,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/prepare-analysis-context.json",
        ],
        env,
      );
      assert.equal(
        prepareOutput.result.handoff.kind,
        "topic_synthesis_handoff",
      );
      assert.equal(prepareOutput.result.handoff.operation, "update_full");
      await managedDelivery(packages.updatePrepare, runRoot, env);
      const finalizedResolverManifest = await readJson<any>(
        path.join(runRoot, "runtime/payloads/resolver.json"),
      );
      assert.deepEqual(
        finalizedResolverManifest.source_membership.accepted_added_refs,
        ["1:DINO"],
      );
      assert.deepEqual(
        finalizedResolverManifest.source_membership.effective_refs,
        ["1:DETR", "1:DINO"],
      );
      assert.deepInclude(
        finalizedResolverManifest.source_membership.discovery_candidates[0],
        {
          hint_id: "hint:dino",
          paper_ref: "1:DINO",
          basis_hash: "basis:dino",
          outcome: "accepted",
          relevance_level: "related",
        },
      );
      assert.deepInclude(
        finalizedResolverManifest.source_membership.discovery_candidates[1],
        {
          hint_id: "hint:sam",
          paper_ref: "1:SAM",
          basis_hash: "basis:sam",
          outcome: candidateLevel === "unknown" ? "pending" : "screened_out",
          relevance_level: candidateLevel,
        },
      );
      assert.deepEqual(
        finalizedResolverManifest.source_membership.screened_refs.map(
          (entry: any) => entry.paper_ref,
        ),
        candidateLevel === "unknown" ? [] : ["1:SAM"],
      );

      for (const filePath of [
        "runtime/payloads/resolver.json",
        "runtime/payloads/citation-graph-metrics-batch-1.json",
        "runtime/payloads/paper-artifacts-manifest-batch-1.json",
        "runtime/views/cross-paper-context.md",
        "runtime/views/external-literature-context.md",
        "runtime/views/cross-paper-context.manifest.json",
        "runtime/views/source-paper-evidence-index.json",
        "runtime/handoff/prepare-analysis-context.json",
      ]) {
        await fs.access(path.join(runRoot, filePath));
      }
      await assertRichPrepareContexts(runRoot);

      const auditStatus = runGateStatus(
        packages.updatePrepare,
        runRoot,
        ["--db", dbPath, "--action", "audit"],
        env,
      );
      assert.notEqual(auditStatus, 0);
    });
  }

  it("reads the update topic id from the ACP request parameter envelope", async function () {
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
    );
    const runRoot = path.join(
      tempRoot,
      "runtime",
      "acp",
      "skill-runs",
      "acp-skill-split-runtime-update-parameter",
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot);
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const env = harness.env;
    await writeJson(path.join(runRoot, "runtime/input.json"), {
      parameter: { topicId: "detr-topic" },
    });

    const gate0 = runGate(
      packages.updatePrepare,
      runRoot,
      ["--db", dbPath],
      env,
    );
    assert.equal(gate0.stage, "stage_00_runtime_setup");
    const preflightOutput = runGate(
      packages.updatePrepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(preflightOutput.result.status, "ready");
    assert.equal(preflightOutput.result.topic_id, "detr-topic");
    assert.notProperty(preflightOutput.result, "canceled_output");
  });

  it("locks the run root from an absolute db path even when cwd is the skill package", async function () {
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-absolute-db-"),
    );
    const runRoot = path.join(tempRoot, "workspace");
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const env = { PYTHONUTF8: "1" };

    const gate0 = runGateInCwd(
      packages.prepare,
      packages.prepare,
      ["--db", dbPath],
      env,
    );
    assert.equal(
      gate0.db_path,
      absRunPath(runRoot, "runtime/topic-synthesis.sqlite"),
    );

    const run0 = runGateInCwd(
      packages.prepare,
      packages.prepare,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(run0.result.run_root, absRunPath(runRoot, "."));
    await fs.access(path.join(runRoot, "runtime", "topic-synthesis.sqlite"));
  });

  it("reads the update topic id from the provider input manifest when runtime input is absent", async function () {
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
    );
    const runRoot = path.join(
      tempRoot,
      "runtime",
      "acp",
      "skill-runs",
      "acp-skill-split-runtime-update-input-manifest",
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot);
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const env = harness.env;
    for (const previous of [
      ".acp/update-topic-synthesis-prepare.1",
      ".audit/update-topic-synthesis-prepare.2",
    ])
      await writeJson(path.join(runRoot, previous, "input_manifest.json"), {
        parameter: { topicId: "obsolete" },
      });
    await writeJson(
      path.join(
        runRoot,
        ".audit/update-topic-synthesis-prepare.10/input_manifest.json",
      ),
      {
        kind: "acp.skill.run.v1",
        skill_id: "update-topic-synthesis-prepare",
        taskName: "Update synthesis: detr-topic / prepare",
        sourceAttachmentPaths: [],
        parameter: { topicId: "detr-topic" },
        runtime_options: {
          workspace: {
            mode: "new",
            workflow_run_id: "workflow-run",
          },
        },
        fetch_type: "result",
      },
    );
    assert.isFalse(await exists(path.join(runRoot, "runtime/input.json")));

    const gate0 = runGate(
      packages.updatePrepare,
      runRoot,
      ["--db", dbPath],
      env,
    );
    assert.equal(gate0.stage, "stage_00_runtime_setup");
    const preflightOutput = runGate(
      packages.updatePrepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(preflightOutput.result.status, "ready");
    assert.equal(preflightOutput.result.topic_id, "detr-topic");
    assert.notProperty(preflightOutput.result, "canceled_output");
  });

  it("preserves empty collection scope through update submit and full triage", async function () {
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
    );
    const runRoot = path.join(
      tempRoot,
      "runtime",
      "acp",
      "skill-runs",
      "acp-skill-split-runtime-update-no-triage",
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const resolver = {
      tag: { and: ["object-detection", "detr"] },
      paper_refs: ["1:DETR", "1:DINO"],
      collection_key: [],
      combine: "intersection",
    };
    const harness = await createBridgeHarness(runRoot, {
      updateResolver: resolver,
    });
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const env = harness.env;
    await writeJson(path.join(runRoot, "runtime/input.json"), {
      topicId: "no-triage-topic",
    });

    runGate(packages.updatePrepare, runRoot, ["--db", dbPath], env);
    const preflightOutput = runGate(
      packages.updatePrepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(preflightOutput.result.saved_triage_count, 0);

    const decision = {
      action: "continue",
      reason: "Fixture topic lacks reusable triage.",
      message: "Proceeding with full triage.",
    };
    const { collection_key: _collections, ...withoutCollections } = resolver;
    for (const invalidResolver of [
      withoutCollections,
      { ...resolver, combine: "union" },
    ]) {
      await writeJson(
        path.join(runRoot, "runtime/payloads/invalid-update.json"),
        {
          update_decision: decision,
          resolver: invalidResolver,
          resolver_reasoning: "Invalid scope change.",
        },
      );
      const rejected = runGateProcess(
        packages.updatePrepare,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/invalid-update.json",
        ],
        env,
      );
      assert.equal(
        rejected.status,
        2,
        String(rejected.stdout || rejected.stderr),
      );
    }
    assert.isEmpty(
      (await readBridgeCalls(runRoot)).filter(
        (call) => call.command === "synthesis resolver resolve",
      ),
    );

    await writeJson(
      path.join(runRoot, "runtime/payloads/update-topic-context.json"),
      {
        update_decision: decision,
        resolver,
        resolver_reasoning:
          "Preserve the current intersection without adding collection scope.",
      },
    );
    const updateOutput = runGate(
      packages.updatePrepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/update-topic-context.json",
      ],
      env,
    );
    assert.equal(updateOutput.result.triage_mode, "full");
    assert.deepEqual(updateOutput.result.triage_required_refs, [
      "1:DETR",
      "1:DINO",
    ]);
    const calls = (await readBridgeCalls(runRoot)).filter(
      (call) => call.command === "synthesis resolver resolve",
    );
    assert.deepEqual(rebuildSynthesisTopicResolverRequest(calls[0].input), {
      ...resolver,
      cursor: 0,
      limit: 100,
    });
    const manifest = await readJson<any>(
      path.join(runRoot, "runtime/payloads/resolver.json"),
    );
    assert.deepEqual(manifest.resolver, resolver);
    assert.deepEqual(manifest.paper_refs, ["1:DETR", "1:DINO"]);
    assert.equal(
      runGate(packages.updatePrepare, runRoot, ["--db", dbPath], env).stage,
      "stage_30_prepare_analysis_context",
    );
  });

  it("continues update prepare when stable changes exist without added papers", async function () {
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
    );
    const runRoot = path.join(
      tempRoot,
      "runtime",
      "acp",
      "skill-runs",
      "acp-skill-split-runtime-update-partial-triage",
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot);
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const env = harness.env;
    await writeJson(path.join(runRoot, "runtime/input.json"), {
      topicId: "partial-triage-topic",
    });

    runGate(packages.updatePrepare, runRoot, ["--db", dbPath], env);
    const preflightOutput = runGate(
      packages.updatePrepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(preflightOutput.result.linked_paper_count, 2);
    assert.equal(preflightOutput.result.saved_triage_count, 1);
    assert.equal(preflightOutput.result.saved_triage_missing_count, 1);

    await writeJson(
      path.join(runRoot, "runtime/payloads/update-topic-context.json"),
      {
        update_decision: {
          action: "continue",
          reason: "Fixture topic has incomplete persisted triage.",
          message: "Proceeding with gap triage.",
        },
        resolver: { paper_refs: ["1:DETR", "1:DINO"], combine: "union" },
        resolver_reasoning: "Fixture resolver keeps the persisted workset.",
      },
    );
    const updateOutput = runGate(
      packages.updatePrepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/update-topic-context.json",
      ],
      env,
    );
    assert.deepEqual(updateOutput.result.resolve_diff.added_refs, []);
    assert.equal(updateOutput.result.paper_count, 2);
    assert.equal(updateOutput.result.triage_mode, "missing_triage");
    assert.deepEqual(updateOutput.result.triage_required_refs, ["1:DINO"]);

    const nextOutput = runGate(
      packages.updatePrepare,
      runRoot,
      ["--db", dbPath],
      env,
    );
    assert.equal(nextOutput.stage, "stage_30_prepare_analysis_context");
    assert.isTrue(
      await exists(path.join(runRoot, "runtime/payloads/resolver.json")),
    );
    assert.isTrue(
      await exists(
        path.join(
          runRoot,
          "runtime/payloads/paper-artifacts-manifest-batch-1.json",
        ),
      ),
    );
    assert.deepEqual(
      (await readBridgeCalls(runRoot)).map((call) => call.command),
      [
        "synthesis topic get-context",
        "synthesis topic get-context",
        "synthesis topic get-context",
        "synthesis resolver resolve",
        "synthesis graph get-metrics",
        "synthesis artifact export-filtered",
      ],
    );
  });

  it("materializes an explicit Planned Topic snapshot without re-reading context", async function () {
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
    );
    const runRoot = path.join(
      tempRoot,
      "runtime",
      "acp",
      "skill-runs",
      "planned-create",
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot, {
      resolverPageSize: 1,
      metricsFailure: true,
    });
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(
      path.join(runRoot, "runtime/input.json"),
      explicitPlannedInput(),
    );

    runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env);
    const setup = runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      harness.env,
    );
    assert.equal(setup.result.mode, "planned_topic");
    assert.equal(setup.result.topic_id, "planned-detr");
    assert.equal(setup.result.planning_revision, 2);
    assert.deepEqual(setup.result.paper_refs, ["1:DETR", "1:DINO"]);
    const resolverManifest = await readJson<any>(
      path.join(runRoot, "runtime/payloads/resolver.json"),
    );
    assert.deepEqual(
      resolverManifest.resolved_paper_set.papers.map(
        (paper: any) => paper.paper_ref,
      ),
      ["1:DETR", "1:DINO"],
    );
    const metricsReceipt = await readJson<any>(
      path.join(
        runRoot,
        "runtime/payloads/citation-graph-metrics-batch-1.json",
      ),
    );
    assert.equal(metricsReceipt.result.status, "unavailable");

    const next = runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath],
      harness.env,
    );
    assert.equal(next.stage, "stage_30_prepare_analysis_context");
    assert.deepEqual(
      (await readJson(path.join(runRoot, "runtime/payloads/resolver.json")))
        .resolver,
      { paper_refs: ["1:DETR", "1:DINO"], combine: "union" },
    );
    assert.deepEqual(
      (await readBridgeCalls(runRoot)).map((call) => call.command),
      [
        "synthesis resolver resolve",
        "synthesis resolver resolve",
        "synthesis graph get-metrics",
        "synthesis artifact export-filtered",
      ],
    );
  });

  it("fails an explicit Planned Topic run when the semantic snapshot is missing", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-planned-snapshot-missing-"),
    );
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(path.join(runRoot, "runtime/input.json"), {
      parameter: { usePlannedTopic: true, plannedTopicId: "planned-detr" },
    });
    const env = { PYTHONUTF8: "1" };
    runGate(packages.prepare, runRoot, ["--db", dbPath], env);

    const result = runGateProcess(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(result.status, 2);
    const output = JSON.parse(String(result.stdout || "{}"));
    assert.match(output.error.message, /planned_topic/i);
    assert.isFalse(
      await exists(path.join(runRoot, "result/topic-synthesis-canceled.json")),
    );
  });

  it("rejects an explicit Planned Topic snapshot whose id differs from the parameter", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-planned-snapshot-mismatch-"),
    );
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const input = explicitPlannedInput();
    input.parameter.plannedTopicId = "other-topic";
    await writeJson(path.join(runRoot, "runtime/input.json"), input);
    const env = { PYTHONUTF8: "1" };
    runGate(packages.prepare, runRoot, ["--db", dbPath], env);

    const result = runGateProcess(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(result.status, 2);
    assert.match(
      JSON.parse(String(result.stdout || "{}")).error.message,
      /plannedTopicId/,
    );
    assert.deepEqual(await readBridgeCalls(runRoot), []);
  });

  it("stops resolver pagination when the cursor does not advance", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-resolver-cursor-"),
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot, {
      resolverRepeatCursor: true,
    });
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(
      path.join(runRoot, "runtime/input.json"),
      explicitPlannedInput(),
    );
    runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env);

    const result = runGateProcess(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      harness.env,
    );
    assert.equal(
      result.status,
      2,
      String(result.stdout || result.stderr || ""),
    );
    assert.match(
      JSON.parse(String(result.stdout || "{}")).error.message,
      /cursor did not advance/i,
    );
    assert.deepEqual(
      (await readBridgeCalls(runRoot)).map((call) => call.command),
      ["synthesis resolver resolve"],
    );
  });

  it("rejects malformed explicit resolver selectors without calling the bridge", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-resolver-selector-"),
    );
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const snapshot = plannedTopicSnapshot();
    (snapshot.topic_resolver as any).paper_refs = ["1:DETR", 42];
    await writeJson(
      path.join(runRoot, "runtime/input.json"),
      explicitPlannedInput(snapshot),
    );
    const env = { PYTHONUTF8: "1" };
    runGate(packages.prepare, runRoot, ["--db", dbPath], env);

    const result = runGateProcess(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    assert.equal(result.status, 2);
    assert.match(
      JSON.parse(String(result.stdout || "{}")).error.message,
      /paper_refs\[1\]/,
    );
    assert.deepEqual(await readBridgeCalls(runRoot), []);
  });

  it("fails the resolver cascade when a page reports an error with candidates", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-resolver-error-page-"),
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot, {
      resolverErrorWithCandidates: true,
    });
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(
      path.join(runRoot, "runtime/input.json"),
      explicitPlannedInput(),
    );
    runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env);

    const result = runGateProcess(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      harness.env,
    );
    assert.equal(result.status, 2);
    assert.match(
      JSON.parse(String(result.stdout || "{}")).error.message,
      /resolver host rejected response: resolver rejected candidate/,
    );
    assert.deepEqual(
      (await readBridgeCalls(runRoot)).map((call) => call.command),
      ["synthesis resolver resolve"],
    );
  });

  it("keeps a successful empty resolver result non-fatal", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-resolver-empty-"),
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot, {
      resolverEmptyResult: true,
    });
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(
      path.join(runRoot, "runtime/input.json"),
      explicitPlannedInput(),
    );
    runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env);

    const setup = runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      harness.env,
    );
    assert.equal(setup.result.status, "ready");
    assert.equal(setup.result.paper_count, 0);
  });

  it("prefers the selected same-identity Planned Topic for an ad-hoc seed", async function () {
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
    );
    const runRoot = path.join(
      tempRoot,
      "runtime",
      "acp",
      "skill-runs",
      "seed-matched-planned-create",
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot);
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(path.join(runRoot, "runtime/input.json"), {
      parameter: {
        usePlannedTopic: false,
        topicSeed: "query-based DETR object detectors",
        language: "en-US",
      },
    });

    runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env);
    const setup = runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      harness.env,
    );
    assert.equal(setup.result.mode, "ad_hoc");

    await writeJson(
      path.join(runRoot, "runtime/payloads/create-topic-context.json"),
      {
        topic_title: "DETR-style Object Detection",
        aliases: ["DETR"],
        definition: "Query-based object detectors derived from DETR.",
        scope_include: ["object detection"],
        scope_exclude: ["language modeling"],
        target_decision: {
          action: "use_planned_topic",
          selected_topic_id: "planned-detr",
          candidate_topic_ids: ["planned-detr-alt", "planned-detr"],
          reason:
            "The selected definition and scope are the best same-identity match.",
        },
      },
    );
    const selection = runGate(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/create-topic-context.json",
      ],
      harness.env,
    );
    assert.equal(selection.result.mode, "planned_topic");
    assert.equal(selection.result.topic_id, "planned-detr");
    assert.equal(selection.result.selection_source, "topic_seed_match");

    const next = runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath],
      harness.env,
    );
    assert.equal(next.stage, "stage_30_prepare_analysis_context");
    assert.deepEqual(
      (await readJson(path.join(runRoot, "runtime/payloads/resolver.json")))
        .resolver,
      { paper_refs: ["1:DETR", "1:DINO"], combine: "union" },
    );
  });

  it("cancels when a seed-selected Planned Topic changed before materialization", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-planned-race-"),
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot);
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(path.join(runRoot, "runtime/input.json"), {
      parameter: {
        usePlannedTopic: false,
        topicSeed: "missing planned topic",
      },
    });
    runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env);
    runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      harness.env,
    );
    await writeJson(
      path.join(runRoot, "runtime/payloads/create-topic-context.json"),
      {
        topic_title: "Missing Planned Topic",
        aliases: [],
        definition: "A topic whose matching plan changed concurrently.",
        scope_include: [],
        scope_exclude: [],
        target_decision: {
          action: "use_planned_topic",
          selected_topic_id: "missing-topic",
          candidate_topic_ids: ["missing-topic"],
          reason: "It was active in the topic inventory snapshot.",
        },
      },
    );

    const submitted = runGate(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/create-topic-context.json",
      ],
      harness.env,
    );
    assert.equal(submitted.result.status, "canceled");
    assert.equal(
      submitted.result.canceled_output.reason,
      "planned_topic_unavailable",
    );
    assert.isTrue(submitted.result.canceled_output.retryable);
    assert.equal(
      runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env).output
        .reason,
      "planned_topic_unavailable",
    );
    assert.deepEqual(
      (await readBridgeCalls(runRoot)).map((call) => call.command),
      ["synthesis topic get-context"],
    );
  });

  it("cancels an ad-hoc seed that duplicates a materialized topic", async function () {
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-materialized-duplicate-"),
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot);
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    await writeJson(path.join(runRoot, "runtime/input.json"), {
      parameter: {
        usePlannedTopic: false,
        topicSeed: "DETR",
      },
    });
    runGate(packages.prepare, runRoot, ["--db", dbPath], harness.env);
    runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      harness.env,
    );
    await writeJson(
      path.join(runRoot, "runtime/payloads/create-topic-context.json"),
      {
        topic_title: "DETR-style Object Detection",
        aliases: ["DETR"],
        definition: "Query-based object detection methods derived from DETR.",
        scope_include: ["object detection"],
        scope_exclude: [],
        target_decision: {
          action: "cancel_materialized_duplicate",
          selected_topic_id: "detr-topic",
          candidate_topic_ids: ["detr-topic", "planned-detr"],
          reason: "The materialized topic already represents this identity.",
        },
      },
    );

    const submitted = runGate(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/create-topic-context.json",
      ],
      harness.env,
    );
    assert.equal(submitted.result.status, "canceled");
    assert.equal(submitted.result.canceled_output.reason, "duplicate_topic");
    assert.equal(
      submitted.result.canceled_output.duplicate_topic_id,
      "detr-topic",
    );
    assert.equal(submitted.result.canceled_output.topic_seed, "DETR");
    assert.deepEqual(await readBridgeCalls(runRoot), []);
  });

  it("runs the create split-skill path through the minimal runtime contract", async function () {
    this.timeout(120_000);
    const tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-split-runtime-"),
    );
    const runRoot = path.join(
      tempRoot,
      "runtime",
      "acp",
      "skill-runs",
      "acp-skill-split-runtime-create",
    );
    await fs.mkdir(path.join(runRoot, "runtime", "payloads"), {
      recursive: true,
    });
    const harness = await createBridgeHarness(runRoot);
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");
    const env = harness.env;

    const gate0 = runGate(packages.prepare, runRoot, ["--db", dbPath], env);
    assert.equal(gate0.stage, "stage_00_runtime_setup");
    runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );

    await writeJson(
      path.join(runRoot, "runtime/payloads/create-topic-context-invalid.json"),
      {
        topic_title: "DETR-style Object Detection",
        aliases: ["DETR"],
        definition: "Query-based object detection methods derived from DETR.",
        scope_include: ["DETR"],
        scope_exclude: [],
        target_decision: {
          action: "use_planned_topic",
          selected_topic_id: "planned-detr",
          candidate_topic_ids: ["planned-detr-alt"],
          reason: "Selected topic is not one of the candidates.",
        },
      },
    );
    assert.equal(
      runGateStatus(
        packages.prepare,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/create-topic-context-invalid.json",
        ],
        env,
      ),
      2,
    );
    assert.equal(
      runGate(packages.prepare, runRoot, ["--db", dbPath], env).stage,
      "stage_10_create_topic_context",
    );

    for (const [name, targetDecision] of [
      [
        "unknown-action",
        {
          action: "guess",
          candidate_topic_ids: [],
          reason: "Invalid action fixture.",
        },
      ],
      [
        "missing-selection",
        {
          action: "use_planned_topic",
          candidate_topic_ids: ["planned-detr"],
          reason: "Missing selected topic fixture.",
        },
      ],
    ] as const) {
      const payloadPath = `runtime/payloads/create-topic-context-${name}.json`;
      await writeJson(path.join(runRoot, payloadPath), {
        topic_title: "DETR-style Object Detection",
        aliases: ["DETR"],
        definition: "Query-based object detection methods derived from DETR.",
        scope_include: ["DETR"],
        scope_exclude: [],
        target_decision: targetDecision,
      });
      assert.equal(
        runGateStatus(
          packages.prepare,
          runRoot,
          ["--db", dbPath, "--action", "submit", "--payload", payloadPath],
          env,
        ),
        2,
      );
    }

    await writeJson(
      path.join(runRoot, "runtime/payloads/create-topic-context.json"),
      {
        topic_title: "DETR-style Object Detection",
        aliases: ["DETR"],
        definition: "Query-based object detection methods derived from DETR.",
        scope_include: ["DETR"],
        scope_exclude: [],
        target_decision: {
          action: "create_new",
          candidate_topic_ids: [],
          reason: "No existing topic in fixture.",
        },
      },
    );
    const gate1 = runGate(packages.prepare, runRoot, ["--db", dbPath], env);
    assert.equal(gate1.stage, "stage_10_create_topic_context");
    assert.include(gate1.required_reads, "Host topics.list {}");
    runGate(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/create-topic-context.json",
      ],
      env,
    );

    await writeJson(
      path.join(runRoot, "runtime/payloads/resolver-and-workset-invalid.json"),
      {
        resolver: { paper_refs: [] },
        resolver_reasoning: "Invalid resolver fixture.",
        operation_intent: "update_full",
      },
    );
    assert.equal(
      runGateStatus(
        packages.prepare,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/resolver-and-workset-invalid.json",
        ],
        env,
      ),
      2,
    );
    assert.equal(
      runGate(packages.prepare, runRoot, ["--db", dbPath], env).stage,
      "stage_20_resolver_and_workset",
    );

    await writeJson(
      path.join(runRoot, "runtime/payloads/resolver-and-workset.json"),
      {
        resolver: { paper_refs: ["1:DETR", "1:DINO"], combine: "union" },
        resolver_reasoning: "Fixture resolver.",
        operation_intent: "create",
      },
    );
    const gate2 = runGate(packages.prepare, runRoot, ["--db", dbPath], env);
    assert.equal(gate2.stage, "stage_20_resolver_and_workset");
    assert.include(
      gate2.required_reads,
      'Host library_index.get {"limit":100}',
    );
    runGate(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/resolver-and-workset.json",
      ],
      env,
    );
    const resolverManifest = await readJson<any>(
      path.join(runRoot, "runtime/payloads/resolver.json"),
    );
    assert.deepEqual(
      resolverManifest.resolved_paper_set.papers,
      resolverManifest.resolution_result.candidates,
    );

    await writeJson(
      path.join(
        runRoot,
        "runtime/payloads/prepare-analysis-context-invalid.json",
      ),
      {
        assessments: [
          {
            paper_ref: "1:DETR",
            relevance_level: "primary",
            relevance_reason: "Invalid enum fixture.",
            core_digest: "DETR baseline.",
            caveats: [],
          },
        ],
      },
    );
    assert.equal(
      runGateStatus(
        packages.prepare,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/prepare-analysis-context-invalid.json",
        ],
        env,
      ),
      2,
    );
    await writeJson(
      path.join(
        runRoot,
        "runtime/payloads/prepare-analysis-context-duplicate.json",
      ),
      {
        assessments: [
          {
            paper_ref: "1:DETR",
            relevance_level: "core",
            relevance_reason: "Baseline.",
            core_digest: "DETR baseline.",
            caveats: [],
          },
          {
            paper_ref: "1:DETR",
            relevance_level: "related",
            relevance_reason: "Duplicate fixture.",
            core_digest: "Duplicate DETR.",
            caveats: [],
          },
        ],
      },
    );
    assert.equal(
      runGateStatus(
        packages.prepare,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/prepare-analysis-context-duplicate.json",
        ],
        env,
      ),
      2,
    );
    assertStage30HardRules(
      runGate(packages.prepare, runRoot, ["--db", dbPath], env),
    );

    await writeJson(
      path.join(runRoot, "runtime/payloads/prepare-analysis-context.json"),
      {
        assessments: [
          {
            paper_ref: "1:DETR",
            relevance_level: "core",
            relevance_reason: "Baseline.",
            core_digest: "DETR baseline.",
            caveats: [],
          },
          {
            paper_ref: "1:DINO",
            relevance_level: "core",
            relevance_reason: "Training improvement.",
            core_digest: "DINO improves DETR training.",
            caveats: [],
          },
        ],
      },
    );
    const gate3 = runGate(packages.prepare, runRoot, ["--db", dbPath], env);
    assertStage30HardRules(gate3);
    const prepareOutput = runGate(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/prepare-analysis-context.json",
      ],
      env,
    );
    assert.equal(prepareOutput.result.handoff.kind, "topic_synthesis_handoff");
    const handoff = prepareOutput.result.handoff.handoff_manifest_path;
    const original = await readJson(handoff);
    const outside = path.join(tempRoot, "outside.json");
    await writeJson(outside, {});
    for (const invalid of [outside, path.join(runRoot, "missing.json")]) {
      await writeJson(handoff, { ...original, extra: invalid });
      assert.equal(
        runGateStatus(packages.prepare, runRoot, ["--db", dbPath], env),
        2,
      );
    }
    await writeJson(handoff, original);
    const prepared = await managedDelivery(packages.prepare, runRoot, env);
    assert.deepEqual(
      runGate(packages.prepare, runRoot, ["--db", dbPath], env).managed_output,
      prepared.result,
    );
    assert.deepEqual(await readJson(handoff), original);
    await assertRichPrepareContexts(runRoot);

    runGate(packages.core, runRoot, ["--db", dbPath], env);
    runGate(packages.core, runRoot, ["--db", dbPath, "--action", "run"], env);
    await writeJson(
      path.join(runRoot, "runtime/payloads/core-synthesis-invalid.json"),
      {
        taxonomy: {
          summary: {
            text: "Invalid route fixture.",
          },
          nodes: [
            {
              id: "route-missing-source",
              title: "Missing source refs",
              definition: "A route without source refs.",
              core_problem: "Fixture.",
              mechanism: "Fixture.",
              strengths: ["Fixture."],
              limitations: ["Fixture."],
              maturity: "unknown",
            },
          ],
        },
        timeline_events: {
          summary: {},
          events: [
            {
              id: "event-detr",
              description: "Fixture event.",
              phase: "foundation",
              source_paper_refs: ["1:DETR"],
            },
          ],
        },
        claims: [
          {
            id: "claim-detr",
            text: "Fixture claim.",
            source_paper_refs: ["1:DETR"],
          },
        ],
        improvement_dimension_summary: {},
        improvement_dimensions: [
          {
            id: "dim-detr",
            source_paper_refs: ["1:DETR"],
          },
        ],
        concept_candidate_labels: ["DETR"],
        debates: [
          {
            id: "debate-detr",
            source_paper_refs: ["1:DETR"],
          },
        ],
        future_directions: [
          {
            id: "future-detr",
            title: "Efficient DETR training",
            direction_type: "method_limitation",
            current_limitation:
              "Training cost remains visible in the fixture evidence.",
            future_direction: "Future work can improve convergence objectives.",
            rationale:
              "The source paper fixture supports a training-efficiency direction.",
            source_paper_refs: ["1:DETR"],
          },
        ],
        review_outline: {
          topic_importance: "Fixture topic importance.",
          writing_strategies: [
            {
              id: "strategy-fixture",
              title: "Fixture writing strategy",
              review_thesis: "Fixture thesis.",
              writing_strategy: "Fixture strategy.",
              section_plan: ["Fixture section."],
              best_for: "Fixture review.",
              risks: "Fixture risk.",
              source_paper_refs: ["1:DETR"],
            },
          ],
          recommended_strategy_id: "strategy-fixture",
        },
      },
    );
    assert.equal(
      runGateStatus(
        packages.core,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/core-synthesis-invalid.json",
        ],
        env,
      ),
      2,
    );
    const validCorePayload = await readGuidanceExample(
      "stage_40_core_synthesis",
    );
    const invalidAxisPayload = JSON.parse(JSON.stringify(validCorePayload));
    invalidAxisPayload.taxonomy.axes[0].axis_type = "unsupported_axis";
    await writeJson(
      path.join(runRoot, "runtime/payloads/core-synthesis-invalid-axis.json"),
      invalidAxisPayload,
    );
    assert.equal(
      runGateStatus(
        packages.core,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/core-synthesis-invalid-axis.json",
        ],
        env,
      ),
      2,
    );
    const emptyAxesPayload = JSON.parse(JSON.stringify(validCorePayload));
    emptyAxesPayload.taxonomy.axes = [];
    await writeJson(
      path.join(runRoot, "runtime/payloads/core-synthesis-empty-axes.json"),
      emptyAxesPayload,
    );
    assert.equal(
      runGateStatus(
        packages.core,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/core-synthesis-empty-axes.json",
        ],
        env,
      ),
      2,
    );
    const axisWithoutNodesPayload = JSON.parse(
      JSON.stringify(validCorePayload),
    );
    axisWithoutNodesPayload.taxonomy.axes[0].nodes = [];
    await writeJson(
      path.join(runRoot, "runtime/payloads/core-synthesis-axis-no-nodes.json"),
      axisWithoutNodesPayload,
    );
    assert.equal(
      runGateStatus(
        packages.core,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/core-synthesis-axis-no-nodes.json",
        ],
        env,
      ),
      2,
    );
    const stillGate40 = runGate(packages.core, runRoot, ["--db", dbPath], env);
    assert.equal(stillGate40.stage, "stage_40_core_synthesis");
    await writeJson(
      path.join(runRoot, "runtime/payloads/core-synthesis.json"),
      validCorePayload,
    );
    runGate(
      packages.core,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/core-synthesis.json",
      ],
      env,
    );
    await writeJson(
      path.join(runRoot, "runtime/payloads/kg-enrichment-invalid.json"),
      {
        concept_details: [{ label: "DETR" }],
        existing_topic_relation_proposals: [
          {
            target_topic_id: "existing-topic",
            relation_type: "not_a_relation",
            confidence: 2,
            rationale: "Invalid relation fixture.",
            source_paper_refs: ["1:UNKNOWN"],
          },
        ],
        prospective_topic_relation_proposals: [
          {
            target_topic_seed: "query-centric object detection",
            relation_type: "related_topic_candidate",
            extra: "not allowed",
          },
        ],
        topic_matching_terms: {
          include_terms: ["DETR"],
          must_have_terms: ["DETR"],
          methods: [],
          exclude_terms: [],
        },
      },
    );
    assert.equal(
      runGateStatus(
        packages.core,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/kg-enrichment-invalid.json",
        ],
        env,
      ),
      2,
    );
    assert.equal(
      runGate(packages.core, runRoot, ["--db", dbPath], env).stage,
      "stage_50_kg_enrichment",
    );
    for (const [label, confidence] of [
      ["false", false],
      ["out-of-range", 2],
      ["unsupported", "certain"],
    ] as const) {
      const invalidConfidencePayload = JSON.parse(
        JSON.stringify(await readGuidanceExample("stage_50_kg_enrichment")),
      );
      invalidConfidencePayload.concept_details[0].confidence = confidence;
      const payloadName = `kg-enrichment-confidence-${label}.json`;
      await writeJson(
        path.join(runRoot, "runtime/payloads", payloadName),
        invalidConfidencePayload,
      );
      assert.equal(
        runGateStatus(
          packages.core,
          runRoot,
          [
            "--db",
            dbPath,
            "--action",
            "submit",
            "--payload",
            `runtime/payloads/${payloadName}`,
          ],
          env,
        ),
        2,
        label,
      );
    }
    await writeJson(
      path.join(runRoot, "runtime/payloads/kg-enrichment.json"),
      await readGuidanceExample("stage_50_kg_enrichment"),
    );
    const coreOutput = runGate(
      packages.core,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/kg-enrichment.json",
      ],
      env,
    );
    assert.equal(coreOutput.result.handoff.handoff, "core_enrichment");
    await managedDelivery(packages.core, runRoot, env);
    const existingRelationSidecar = await readJson<any>(
      path.join(runRoot, "result/sidecars/topic-graph-relation-proposals.json"),
    );
    const prospectiveRelationSidecar = await readJson<any>(
      path.join(
        runRoot,
        "result/sidecars/prospective-topic-relation-proposals.json",
      ),
    );
    assert.deepEqual(
      existingRelationSidecar.proposals,
      (await readGuidanceExample("stage_50_kg_enrichment"))
        .existing_topic_relation_proposals,
    );
    assert.deepEqual(
      prospectiveRelationSidecar.proposals,
      (await readGuidanceExample("stage_50_kg_enrichment"))
        .prospective_topic_relation_proposals,
    );

    const finalizeManifest = await readJson<any>(
      path.join(runRoot, "runtime/views/finalize-context.manifest.json"),
    );
    assert.equal(
      finalizeManifest.external_literature_context.path,
      "runtime/views/external-literature-context.md",
    );
    assert.equal(
      finalizeManifest.sidecars.prospective_topic_relation_proposals.path,
      "result/sidecars/prospective-topic-relation-proposals.json",
    );

    const finalizeGate0 = runGate(
      packages.finalize,
      runRoot,
      ["--db", dbPath],
      env,
    );
    assert.equal(finalizeGate0.stage, "stage_00_runtime_state_check");
    runGate(
      packages.finalize,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    const finalizeGate60 = runGate(
      packages.finalize,
      runRoot,
      ["--db", dbPath],
      env,
    );
    assert.equal(
      finalizeGate60.stage,
      "stage_60_coverage_and_collection_suggestions",
    );
    assert.isTrue(
      finalizeGate60.required_reads
        .map((entry: string) => entry.replace(/\\/g, "/"))
        .some((entry: string) =>
          entry.endsWith("/runtime/views/external-literature-context.md"),
        ),
    );
    await writeJson(
      path.join(
        runRoot,
        "runtime/payloads/coverage-and-collection-suggestions-invalid.json",
      ),
      {
        coverage_verdict: "mostly_good",
        coverage_reason: "",
        coverage_caveats: [],
        external_context_summary: "",
        suggested_collection_directions: [],
      },
    );
    assert.equal(
      runGateStatus(
        packages.finalize,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/coverage-and-collection-suggestions-invalid.json",
        ],
        env,
      ),
      2,
    );
    assert.equal(
      runGate(packages.finalize, runRoot, ["--db", dbPath], env).stage,
      "stage_60_coverage_and_collection_suggestions",
    );
    await writeJson(
      path.join(
        runRoot,
        "runtime/payloads/coverage-and-collection-suggestions-legacy.json",
      ),
      {
        coverage_verdict: "partial",
        coverage_reason: "当前库内材料覆盖核心路线。",
        reliability_summary: "旧字段不属于当前 payload。",
        coverage_caveats: [],
        external_context_summary: "外部 context 支撑后续补充方向。",
        suggested_collection_directions: [
          {
            direction: "补充效率导向文献。",
            reason: "改善部署覆盖。",
            example_titles_or_terms: ["Deformable DETR"],
            priority: "medium",
          },
        ],
      },
    );
    assert.equal(
      runGateStatus(
        packages.finalize,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/coverage-and-collection-suggestions-legacy.json",
        ],
        env,
      ),
      2,
    );
    await writeJson(
      path.join(
        runRoot,
        "runtime/payloads/coverage-and-collection-suggestions.json",
      ),
      await readGuidanceExample("stage_60_coverage_and_collection_suggestions"),
    );
    runGate(
      packages.finalize,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/coverage-and-collection-suggestions.json",
      ],
      env,
    );
    await writeJson(
      path.join(runRoot, "runtime/payloads/summary-invalid.json"),
      {
        summary_brief: "",
        summary_overview: "",
        key_takeaways: [],
      },
    );
    assert.equal(
      runGateStatus(
        packages.finalize,
        runRoot,
        [
          "--db",
          dbPath,
          "--action",
          "submit",
          "--payload",
          "runtime/payloads/summary-invalid.json",
        ],
        env,
      ),
      2,
    );
    assert.equal(
      runGate(packages.finalize, runRoot, ["--db", dbPath], env).stage,
      "stage_70_summary",
    );
    await writeJson(
      path.join(runRoot, "runtime/payloads/summary.json"),
      await readGuidanceExample("stage_70_summary"),
    );
    await writeJson(path.join(runRoot, "result/final-output.candidate.json"), {
      kind: "topic_synthesis_handoff",
      forged: true,
    });
    const finalOutput = runGate(
      packages.finalize,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/summary.json",
      ],
      env,
    );
    assert.equal(finalOutput.result.kind, "topic_synthesis");
    assert.equal(finalOutput.result.operation, "create");

    const nativeRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "topic-synthesis-native-"),
    );
    const { result: appliedCandidate, paths } = await managedDelivery(
      packages.finalize,
      runRoot,
      env,
    );
    let nativeHarness: SynthesisProductionRouteHarness | undefined;
    try {
      nativeHarness = await startSynthesisProductionRouteHarness({
        id: "topic-synthesis-python-bundle",
        root: nativeRoot,
      });
      const loadedWorkflows = await loadWorkflowManifests(
        path.resolve("workflows_builtin"),
      );
      const workflow = loadedWorkflows.workflows.find(
        (entry) => entry.manifest.id === "create-topic-synthesis",
      );
      assert.isOk(
        workflow,
        `create-topic-synthesis workflow not loaded: ${JSON.stringify(loadedWorkflows.errors)}`,
      );
      const hostApi = createWorkflowHostApi({
        synthesis: createWorkflowSynthesisHostApi({
          resolveClient: async () => nativeHarness!.client,
        }),
      });
      const bundleReader = {
        readText: async (entryPath: string) => {
          assert.include(paths, entryPath);
          return fs.readFile(path.join(runRoot, entryPath), "utf8");
        },
        getExtractedDir: async () => runRoot,
      };
      let applied: {
        ok: boolean;
        status: string;
        topicId: string;
        warnings: string[];
      };
      try {
        applied = (await executeApplyResult({
          workflow: workflow!,
          parent: null,
          bundleReader,
          runResult: { status: "succeeded", json: appliedCandidate },
          runtime: { hostApi },
        })) as typeof applied;
      } catch (error) {
        const detail = error as {
          code?: string;
          details?: unknown;
          structuredResult?: unknown;
        };
        throw new Error(
          `topic synthesis native apply failed: ${JSON.stringify({ code: detail.code, details: detail.details, result: detail.structuredResult })}`,
          { cause: error },
        );
      }
      assert.isTrue(applied.ok, JSON.stringify(applied));
      assert.equal(applied.status, "persisted");
      assert.isNotEmpty(applied.topicId);

      const stopped = await nativeHarness.stopProcess();
      assert.equal(stopped.exitCode, 0, nativeHarness.stderr());
      nativeHarness = await startSynthesisProductionRouteHarness({
        id: "topic-synthesis-python-bundle-reopen",
        root: nativeRoot,
      });

      let listed: Awaited<ReturnType<typeof nativeHarness.client.topics.list>>;
      try {
        listed = await nativeHarness.client.topics.list({
          cursor: "",
          limit: 20,
        });
      } catch (error) {
        const detail = error as { code?: string; details?: unknown };
        throw new Error(
          `topics.list failed after reopen: ${JSON.stringify({ code: detail.code, details: detail.details })}`,
        );
      }
      assert.include(
        listed.topics.map((topic) => topic.topic_id),
        applied.topicId,
      );

      const auditResult = await nativeHarness.client.topics.getContext({
        topicId: applied.topicId,
        view: "audit",
      });
      const audit = auditResult.audit as
        | { source_paper_triage?: Record<string, Record<string, unknown>> }
        | undefined;
      assert.isTrue(
        Object.keys(audit?.source_paper_triage || {}).length > 0,
        "audit must retain source paper triage",
      );

      const review = await nativeHarness.client.workflowReview.getInput({
        topicId: applied.topicId,
      });
      const structured = review.structured_topic as
        | {
            metadata?: {
              prospective_topic_relation_proposals?: Array<{
                target_topic_seed?: string;
                relation_type?: string;
              }>;
            };
            artifact?: { summary?: { summary?: string } };
            coverage?: {
              coverage_caveats?: Array<unknown>;
              suggested_collection_directions?: Array<unknown>;
            };
            source_papers?: Array<{
              triage?: { relevance_level?: string; core_digest?: string };
            }>;
          }
        | undefined;
      assert.isTrue(
        (structured?.metadata?.prospective_topic_relation_proposals?.length ||
          0) > 0,
        "default review must retain prospective relations",
      );
      assert.isTrue(
        structured?.metadata?.prospective_topic_relation_proposals?.every(
          (proposal) =>
            Boolean(proposal.target_topic_seed) &&
            Boolean(proposal.relation_type),
        ),
      );
      assert.isNotEmpty(structured?.artifact?.summary?.summary);
      const detail = await nativeHarness.client.workbench.readTopicDetail({
        topicId: applied.topicId,
      });
      const reader = narrowTopicDetail(detail, 1)!;
      assert.include(
        reader.overview.summaryBlocks,
        structured!.artifact!.summary!.summary!,
      );
      assert.isNotEmpty(reader.coverage.caveats);
      assert.isNotEmpty(reader.coverage.directions);
      assert.isTrue(
        (structured?.coverage?.coverage_caveats?.length || 0) > 0,
        "default review must retain structured coverage caveats",
      );
      assert.isTrue(
        (structured?.coverage?.suggested_collection_directions?.length || 0) >
          0,
      );
      assert.isTrue(
        (structured?.source_papers || []).some((paper) =>
          Boolean(paper.triage?.relevance_level && paper.triage.core_digest),
        ),
        "default review must retain source paper triage",
      );

      const semantic = await nativeHarness.client.topics.getContext({
        topicId: applied.topicId,
        view: "semantic",
      });
      assert.isNotEmpty(
        (semantic.semantic as { summary?: { summary?: string } } | undefined)
          ?.summary?.summary,
      );
      const report = await nativeHarness.client.topics.getTopicReport({
        topicId: applied.topicId,
      });
      assert.equal(report.status, "available");
      assert.isNotEmpty(report.markdown);
    } finally {
      await nativeHarness?.stop();
      await fs.rm(nativeRoot, { recursive: true, force: true });
    }

    for (const filePath of [
      "runtime/payloads/resolver.json",
      "runtime/payloads/citation-graph-metrics-batch-1.json",
      "runtime/payloads/paper-artifacts-manifest-batch-1.json",
      "runtime/handoff/prepare-analysis-context.json",
      "runtime/handoff/core-enrichment.json",
      "result/sidecars/concept-cards-proposal.json",
      "result/topic-analysis.json",
      "result/topic-synthesis-artifacts.json",
      "result/final-output.candidate.json",
    ]) {
      await fs.access(path.join(runRoot, filePath));
    }

    await assertFlatHandoffManifest(
      runRoot,
      "runtime/handoff/prepare-analysis-context.json",
      [
        "db_path",
        "resolver_manifest",
        "paper_artifacts_manifest_batch_1",
        "cross_paper_context",
        "external_literature_context",
        "cross_paper_context_manifest",
        "source_paper_evidence_index",
      ],
    );
    await assertFlatHandoffManifest(
      runRoot,
      "runtime/handoff/core-enrichment.json",
      [
        "db_path",
        "stage_40_core_synthesis_payload",
        "stage_50_kg_enrichment_payload",
        "concept_cards_proposal",
        "topic_graph_relation_proposals",
        "prospective_topic_relation_proposals",
        "topic_interest_metadata",
        "finalize_context_manifest",
      ],
    );

    for (const removedRuntimeArtifact of [
      "runtime/artifact-registry.json",
      "runtime/gate-transcript",
      "runtime/action-transcript",
      "runtime/stage-receipts",
      "runtime/views/synthesis-report.md",
      "runtime/views/synthesis-report.manifest.json",
    ]) {
      assert.isFalse(
        await exists(path.join(runRoot, removedRuntimeArtifact)),
        `${removedRuntimeArtifact} should not be generated`,
      );
    }

    const finalCandidate = await readJson(
      path.join(runRoot, "result/final-output.candidate.json"),
    );
    assert.notProperty(finalCandidate, "__SKILL_DONE__");
    assert.notProperty(finalCandidate, "forged");
    assert.notProperty(finalCandidate, "analysis_manifest_path");
    assert.notProperty(finalCandidate, "candidate_output_path");
    assert.equal(finalCandidate.kind, "topic_synthesis");
    assert.equal(
      finalCandidate.artifact_manifest_path,
      absRunPath(runRoot, "result/topic-synthesis-artifacts.json"),
    );
    const artifactManifest = await readJson<Record<string, string>>(
      path.join(runRoot, "result/topic-synthesis-artifacts.json"),
    );
    assert.equal(
      artifactManifest.topic_analysis,
      absRunPath(runRoot, "result/topic-analysis.json"),
    );
    assert.equal(
      artifactManifest.final_output_candidate,
      absRunPath(runRoot, "result/final-output.candidate.json"),
    );
    for (const artifactPath of Object.values(artifactManifest)) {
      assert.isTrue(path.isAbsolute(artifactPath));
      assert.isTrue(
        portablePath(artifactPath).startsWith(portablePath(runRoot) + "/"),
        `${artifactPath} should stay under the run root`,
      );
      await fs.access(artifactPath);
    }
    const finalSchema = await readJson(
      path.join(packages.finalize, "assets/output.schema.json"),
    );
    const ajv = new Ajv({ allErrors: true, strict: false });
    const validate = ajv.compile(finalSchema);
    assert.isTrue(validate(finalCandidate), ajv.errorsText(validate.errors));

    const analysisManifest = await readJson<Record<string, any>>(
      path.join(runRoot, "result/topic-analysis.json"),
    );
    const manifestValidation = validateTopicAnalysisManifest(analysisManifest);
    assert.isTrue(
      manifestValidation.ok,
      manifestValidation.ok
        ? ""
        : manifestValidation.errors.slice(0, 8).join("; "),
    );
    const sections: Record<string, unknown> = {};
    for (const [section, entry] of Object.entries(analysisManifest.sections)) {
      sections[section] = await readJson(path.join(runRoot, entry.path));
      assert.equal(entry.content_type, "json");
    }
    for (const view of ["semantic", "digest"] as const) {
      const content =
        view === "semantic"
          ? {
              topic_id: "generated",
              language: finalCandidate.language,
              topic_definition: sections.topic,
              topic: sections.topic,
              summary: sections.summary,
              topic_resolver: {
                paper_refs: [],
                collection_key: [],
                combine: "union",
              },
              resolved_paper_set: { papers: [] },
            }
          : {
              topic_id: "generated",
              title: "Generated Topic",
              definition: "Generated definition",
              language: finalCandidate.language,
              updated_at: "2026-10-16",
              summary: sections.summary,
              paper_count: 2,
              external_literature_count: 0,
            };
      const result = rebuildSynthesisTopicContextResult({
        schema_id: "synthesis.topic_context",
        schema_version: "2.0.0",
        topic_id: "generated",
        view,
        [view]: content,
      });
      assert.deepEqual(result[view]?.summary, sections.summary);
    }
    const synthesisReport = sections.synthesis_report as Record<string, any>;
    assert.include(synthesisReport.body, "# DETR-style Object Detection");
    assert.include(synthesisReport.body, "## 技术路线");
    assert.include(synthesisReport.body, "## 时间线");
    assert.include(synthesisReport.body, "## 核心结论");
    assert.include(synthesisReport.body, "## 文献列表");
    assert.include(
      synthesisReport.body,
      "[\\[1\\]](#ref-1), [\\[2\\]](#ref-2)",
    );
    assert.include(
      synthesisReport.body,
      '<a id="ref-1"></a>[1] *End-to-end object detection with transformers* (2020) {1:DETR}',
    );
    assert.notInclude(synthesisReport.body, "generated artifact");
    assert.notInclude(synthesisReport.body, "Host apply");
    assert.notInclude(synthesisReport.body, "sidecars");
    assert.notInclude(synthesisReport.body, "Runtime fallback");
    for (const entry of Object.values<any>(analysisManifest.sidecars)) {
      assert.equal(entry.content_type, "json");
      assert.isString(entry.schema_id);
    }
    assert.notProperty(sections, "paper_evidence");
    assert.notProperty(sections, "evidence_map");
    assert.notProperty(sections, "improvement_dimension_summary");
    assert.notProperty(sections, "external_literature_analysis");
    assert.notProperty(sections, "gaps");
    assert.notProperty(sections, "positioning");
    assert.notProperty(analysisManifest.sections, "gaps");
    assert.notProperty(analysisManifest.sections, "positioning");
    assert.notProperty(sections.summary as any, "long_summary");
    assert.notProperty(
      analysisManifest.sections,
      "improvement_dimension_summary",
    );
    assert.notProperty(
      analysisManifest.sections,
      "external_literature_analysis",
    );
    assert.deepEqual(
      (sections.source_papers as any[]).map((row) => row.paper_ref).sort(),
      ["1:DETR", "1:DINO"],
    );
    assert.property(analysisManifest.sections, "future_directions");
    assert.isArray(sections.future_directions);
    assert.include(
      (sections.future_directions as any[])[0].source_paper_refs,
      "1:DETR",
    );
    assert.equal(
      (sections.future_directions as any[])[0].direction_type,
      "method_limitation",
    );
    assert.notInclude(
      JSON.stringify(sections.future_directions),
      JSON.stringify((sections.coverage as any).coverage_caveats || []),
    );
    assert.deepEqual(
      Object.fromEntries(
        (sections.source_papers as any[]).map((row) => [
          row.paper_ref,
          row.year,
        ]),
      ),
      {
        "1:DETR": "2020",
        "1:DINO": "2022",
      },
    );
    const detrSourcePaper = (sections.source_papers as any[]).find(
      (row) => row.paper_ref === "1:DETR",
    );
    assert.equal(detrSourcePaper?.summary, "DETR baseline.");
    assert.equal(detrSourcePaper?.synthesis_role, "core");
    assert.equal(detrSourcePaper?.literature_quality?.status, "missing");
    assert.equal(detrSourcePaper?.literature_quality?.quality_prior, 0.5);
    assert.notProperty(detrSourcePaper, "quality");
    assert.deepEqual(detrSourcePaper?.caveats, []);
    assert.deepInclude(detrSourcePaper?.triage, {
      paper_ref: "1:DETR",
      relevance_level: "core",
      relevance_reason: "Baseline.",
    });
    assert.deepEqual((sections.statistics as any).time_span, {
      earliest: "2020",
      latest: "2022",
    });
    assert.deepEqual((sections.claims as any[])[0].source_paper_refs, [
      "1:DETR",
      "1:DINO",
    ]);
    assert.deepEqual(
      (sections.timeline_events as any).events.map(
        (row: any) => row.source_paper_refs[0],
      ),
      ["1:DETR"],
    );
    assert.deepEqual(
      ((sections.taxonomy as any).nodes as any[]).map(
        (row) => row.source_paper_refs[0],
      ),
      ["1:DETR", "1:DINO"],
    );
    assert.isArray((sections.taxonomy as any).axes);
    assert.isAtLeast((sections.taxonomy as any).axes.length, 2);
    assert.include(
      (sections.taxonomy as any).axes.map((axis: any) => axis.axis_type),
      "research_route",
    );
    assert.deepEqual(
      (sections.taxonomy as any).axes[0].nodes.map(
        (row: any) => row.source_paper_refs[0],
      ),
      ["1:DETR", "1:DINO"],
    );
    assert.isObject((sections.improvement_dimensions as any).summary);
    assert.isArray((sections.improvement_dimensions as any).dimensions);
    assert.isString(
      (sections.improvement_dimensions as any).dimensions[0].analysis,
    );
    assert.notProperty(
      (sections.improvement_dimensions as any).dimensions[0],
      "summary",
    );
    assert.notProperty(
      (sections.improvement_dimensions as any).dimensions[0],
      "label",
    );
    assert.isString((sections.coverage as any).external_context_summary);
    assert.isArray((sections.coverage as any).suggested_collection_directions);
    assert.notProperty(sections.coverage as any, "external_literature");
    assert.notProperty(sections.coverage as any, "reliability_summary");
    assert.notProperty(sections.coverage as any, "route_coverage_summary");
    assert.notProperty(sections.coverage as any, "claim_coverage_summary");
    assert.notProperty(sections.coverage as any, "timeline_coverage_summary");
    assert.include(
      (sections.debates as any[])[0].current_judgment,
      "当前库内证据",
    );
    assert.notInclude(
      JSON.stringify(sections.debates),
      "Runtime-normalized topic synthesis row.",
    );
    assert.property(sections.review_outline as any, "topic_importance");
    assert.isArray((sections.review_outline as any).writing_strategies);
    assert.equal(
      (sections.review_outline as any).recommended_strategy_id,
      "strategy:method-evolution",
    );
    const artifact = assembleTopicArtifact({
      manifest: analysisManifest,
      sections,
    });
    const artifactValidation = validateTopicSynthesisArtifact(artifact, {
      expectedLanguage: finalCandidate.language,
    });
    assert.isTrue(
      artifactValidation.ok,
      artifactValidation.ok
        ? ""
        : artifactValidation.errors.slice(0, 8).join("; "),
    );
  });

  it("materializes remote artifact exports before settling stage 20", async function () {
    this.timeout(60_000);
    const runRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "zs-topic-remote-export-"),
    );
    const harness = await createBridgeHarness(runRoot);
    const env = harness.env;
    const dbPath = path.join(runRoot, "runtime", "topic-synthesis.sqlite");

    runGate(packages.prepare, runRoot, ["--db", dbPath], env);
    runGate(
      packages.prepare,
      runRoot,
      ["--db", dbPath, "--action", "run"],
      env,
    );
    await writeJson(
      path.join(runRoot, "runtime/payloads/create-topic-context.json"),
      {
        topic_title: "Object Detection",
        definition:
          "Object detection identifies and localizes object instances in images.",
        aliases: ["Detection"],
        scope_include: ["DETR"],
        scope_exclude: ["segmentation"],
        target_decision: {
          action: "create_new",
          candidate_topic_ids: [],
          reason: "No existing topic in fixture.",
        },
      },
    );
    runGate(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/create-topic-context.json",
      ],
      env,
    );
    await writeJson(
      path.join(runRoot, "runtime/payloads/resolver-and-workset.json"),
      {
        resolver: { paper_refs: ["1:DETR"], combine: "union" },
        resolver_reasoning: "Fixture resolver.",
        operation_intent: "create",
      },
    );

    const result = runGateProcess(
      packages.prepare,
      runRoot,
      [
        "--db",
        dbPath,
        "--action",
        "submit",
        "--payload",
        "runtime/payloads/resolver-and-workset.json",
      ],
      env,
    );
    const combinedOutput = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.status, 0, combinedOutput);
    assert.equal(
      runGate(packages.prepare, runRoot, ["--db", dbPath], env).stage,
      "stage_30_prepare_analysis_context",
    );
    const recoveredManifest = await readJson<Record<string, any>>(
      path.join(
        runRoot,
        "runtime/payloads/paper-artifacts-manifest-batch-1.json",
      ),
    );
    assert.equal(recoveredManifest.papers?.[0]?.paper_ref, "1:DETR");
    const recoveredArtifacts = recoveredManifest.papers?.[0]?.artifacts || [];
    assert.lengthOf(recoveredArtifacts, 3);
    for (const artifact of recoveredArtifacts) {
      assert.isTrue(path.isAbsolute(artifact.content_file));
      assert.isTrue(
        portablePath(artifact.content_file).startsWith(
          portablePath(runRoot) + "/",
        ),
      );
      await fs.access(artifact.content_file);
    }
    const calls = await harness.readRequests();
    assert.equal(
      calls.filter(
        (entry) => entry.command === "synthesis artifact export-filtered",
      ).length,
      1,
    );
  });
});

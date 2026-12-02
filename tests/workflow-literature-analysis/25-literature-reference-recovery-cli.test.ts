import { assert } from "chai";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pythonRuntimeCommand } from "../helpers/pythonRuntime";

const scripts = path.resolve("skills_builtin/literature-analysis/scripts");
const repository = "L. Example. Latex-ocr. GitHub repository, 2024.";
const organization =
  "Example Archive. Example Archive. https://example.invalid, 2024.";
const first =
  "R. Author, J. Example, and A. Editor. Introducing useful models, 2023.";
const url = "URL https://example.invalid/models.";
const prefix = "A. Author, J. Example, P. Editor,";
const suffix = "M. Writer, and L. Researcher. Open foundation models, 2024.";

function invoke(cwd: string, args: string[], input?: string) {
  const command = pythonRuntimeCommand(["-B", ...args]);
  const result = spawnSync(command.command, command.args, {
    encoding: "utf8",
    cwd,
    env: { ...process.env, PYTHONUTF8: "1" },
    input,
  });
  assert.isUndefined(result.error);
  return result;
}

async function fixture(source: string[], broken?: string[]) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "za-ref-recovery-"));
  const db = path.join(root, "analysis.db");
  const sourceText = ["# References", ...source].join("\n");
  const seeded = invoke(
    root,
    ["-", scripts, db, sourceText, JSON.stringify(broken ?? [])],
    `
from pathlib import Path
import hashlib
import json
import sys

sys.path.insert(0, sys.argv[1])
from analysis_runtime import runtime_db as db

database = Path(sys.argv[2])
source = sys.argv[3]
broken = json.loads(sys.argv[4])
db.initialize_database(database)
with db.connect_db(database) as conn:
    db.store_source_document(conn, doc_key="normalized_source", content=source, metadata={})
    db.store_section_scope(conn, scope_key="references_scope", section_title="References",
                           line_start=1, line_end=len(source.splitlines()))
    db.store_literature_classification(conn, {
        "source_hash": hashlib.sha256(source.encode()).hexdigest(),
        "classification": {"profile_id": "general", "disciplines": [], "confidence": "low", "reason": "Fixture"},
        "profile": {},
        "rubric": {},
    })
    db.store_action_receipt(conn, action_name="persist_literature_classification", stage="stage_1_classification")
    if broken:
        db.store_reference_entries(conn, [{"entry_index": i, "raw": raw, "metadata": {}}
                                          for i, raw in enumerate(broken)])
        db.store_action_receipt(conn, action_name="persist_reference_entry_splits", stage="stage_5_references")
        db.replace_reference_quality_issues(conn, [{"entry_index": i, "ref_index": i,
            "severity": "hard_block", "reason_code": "bare_identifier_or_url_title" if raw.startswith("URL ") else "author_only_title"}
            for i, raw in enumerate(broken) if raw.startswith("URL ") or raw.endswith(",")])
        db.set_workflow_state(conn, current_stage="stage_5_references", current_substep="persist_references",
                              stage_gate="ready", next_action="persist_references",
                              status_summary="reference quality hard blocks require a corrected submission",
                              last_error_code="reference_quality_hard_block")
`,
  );
  assert.equal(seeded.status, 0, seeded.stderr);
  return {
    async run(action: string, payload?: unknown) {
      const args = [
        path.join(scripts, "run_analysis.py"),
        action,
        "--db-path",
        db,
      ];
      if (payload) {
        const payloadPath = path.join(root, "payload.json");
        await fs.writeFile(payloadPath, JSON.stringify(payload));
        args.push("--payload-file", payloadPath);
      }
      const result = invoke(root, args);
      assert.isNotNull(result.status, result.stderr);
      assert.isNotEmpty(result.stdout, result.stderr);
      return { status: result.status, result: JSON.parse(result.stdout) };
    },
    close: () => fs.rm(root, { recursive: true, force: true }),
  };
}

describe("literature-analysis reference recovery CLI", function () {
  this.timeout(45_000);

  it("accepts source-backed software and organization titles", async function () {
    const cli = await fixture([repository, organization]);
    try {
      const prepared = await cli.run("persist_references");
      assert.equal(prepared.status, 0);
      const rows = [
        {
          reference_key: "reference-0",
          authors: ["L. Example"],
          title: "Latex-ocr",
        },
        {
          reference_key: "reference-1",
          authors: ["Example Archive"],
          title: "Example Archive",
        },
      ].map((row) => ({
        ...row,
        selected_parse_pattern: "authors_period_title_period_venue_year",
        publication_year: 2024,
      }));
      const rejected = await cli.run("persist_references", {
        reference_reviews: [
          { ...rows[0], title: "L. Example" },
          { ...rows[1], title: "https://example.invalid" },
        ],
      });
      assert.equal(rejected.result.error?.code, "reference_quality_hard_block");
      assert.equal(
        rejected.result.quality_directives?.repair_kind,
        "reference_reviews",
      );
      assert.includeMembers(
        rejected.result.quality_directives.issues.map(
          (issue: { reason_code: string }) => issue.reason_code,
        ),
        ["author_only_title", "bare_identifier_or_url_title"],
      );
      const reopened = await cli.run("persist_references");
      assert.equal(
        reopened.result.quality_directives?.repair_kind,
        "reference_reviews",
      );
      const submitted = await cli.run("persist_references", {
        reference_reviews: rows,
      });
      assert.equal(submitted.status, 0, JSON.stringify(submitted.result.error));
    } finally {
      await cli.close();
    }
  });

  it("reopens a blocked legacy split and permits only complete reference boundaries", async function () {
    const cli = await fixture(
      [first + " " + url, prefix, suffix],
      [first, url, prefix, suffix],
    );
    try {
      const state = await cli.run("status");
      assert.equal(
        state.result.quality_directives.repair_kind,
        "split_reviews",
      );
      const prepared = await cli.run("persist_references");
      assert.equal(prepared.status, 0);
      const split = JSON.parse(
        await fs.readFile(prepared.result.split_review_packages_path, "utf8"),
      );
      const packs: Array<{
        block_key: string;
        source_text: string;
        current_fragments: string[];
      }> = split.split_review_packages;
      assert.isNotEmpty(packs);
      const payload = (repair: boolean) => ({
        review_generation_id: prepared.result.review_generation_id,
        split_reviews: packs.map((pack) => ({
          block_key: pack.block_key,
          action: "replace_with_corrected_reference_texts",
          corrected_reference_texts: repair
            ? [pack.source_text]
            : pack.current_fragments,
        })),
      });
      const stale = await cli.run("persist_references", {
        ...payload(true),
        review_generation_id: "stale",
      });
      assert.equal(stale.result.error?.code, "reference_split_review_invalid");
      const invalid = await cli.run("persist_references", payload(false));
      assert.equal(
        invalid.result.error?.code,
        "reference_split_review_invalid",
      );
      assert.isNotEmpty(invalid.result.error.details.fragments);
      const afterInvalid = await cli.run("status");
      assert.equal(
        afterInvalid.result.quality_directives.repair_kind,
        "split_reviews",
      );
      const fixed = await cli.run("persist_references", payload(true));
      assert.equal(fixed.status, 0, JSON.stringify(fixed.result.error));
      assert.equal(fixed.result.stored_reference_entries, 2);
      const replayed = await cli.run("persist_references", payload(true));
      assert.equal(
        replayed.result.error?.code,
        "reference_split_review_already_applied",
      );
      const resumed = await cli.run("persist_references");
      assert.lengthOf(resumed.result.reference_core_required_coverage_keys, 2);
    } finally {
      await cli.close();
    }
  });
});

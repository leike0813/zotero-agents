import { assert } from "chai";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { config } from "../../package.json";
import {
  scanPluginSkillRegistry,
  resolvePluginSkillRoots,
} from "../../src/modules/workflow/catalog/pluginSkillRegistry";
import { buildSkillRunnerSkillPackageBundle } from "../../src/providers/skillrunner/skillPackageBundler";
import {
  collectRuntimeFiles,
  copyRuntimeDirectory,
  ensureRuntimeDirectory,
} from "../../src/modules/runtimePersistence";
import {
  compileSkillJsonSchema,
  validateSkillSchemaAnnotations,
} from "../../src/modules/acp/skillRun/acpSkillSchemaAssets";
import { setDebugModeOverrideForTests } from "../../src/modules/debugMode";
import { clearPref, setPref } from "../../src/utils/prefs";

async function makeTempRoot() {
  return fs.mkdtemp(path.join(os.tmpdir(), "zs-plugin-skills-"));
}

async function writeSkill(args: {
  root: string;
  dirName: string;
  skillId: string;
  skillMd?: string;
  runnerJson?: Record<string, unknown>;
}) {
  const skillDir = path.join(args.root, args.dirName);
  await fs.mkdir(path.join(skillDir, "assets"), { recursive: true });
  await fs.writeFile(
    path.join(skillDir, "SKILL.md"),
    args.skillMd ||
      [
        "---",
        `name: ${args.skillId}`,
        `description: ${args.skillId} description`,
        "---",
        "",
        `# ${args.skillId}`,
        "",
      ].join("\n"),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "output.schema.json"),
    JSON.stringify({ type: "object" }, null, 2),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "runner.json"),
    JSON.stringify(
      args.runnerJson || {
        id: args.skillId,
        execution_modes: ["auto"],
        schemas: { output: "assets/output.schema.json" },
      },
      null,
      2,
    ),
    "utf8",
  );
  return skillDir;
}

function readZipEntryNames(bytes: Uint8Array) {
  const names: string[] = [];
  const decoder = new TextDecoder();
  for (let offset = 0; offset <= bytes.length - 30; ) {
    const signature =
      bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24);
    if (signature !== 0x04034b50) {
      offset += 1;
      continue;
    }
    const compressedSize =
      bytes[offset + 18] |
      (bytes[offset + 19] << 8) |
      (bytes[offset + 20] << 16) |
      (bytes[offset + 21] << 24);
    const nameLength = bytes[offset + 26] | (bytes[offset + 27] << 8);
    const extraLength = bytes[offset + 28] | (bytes[offset + 29] << 8);
    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLength;
    names.push(decoder.decode(bytes.slice(nameStart, nameEnd)));
    offset = nameEnd + extraLength + compressedSize;
  }
  return names;
}

describe("plugin skill registry", function () {
  this.timeout(10000);

  it("revalidates changed schema content and keeps schema categories independent", function () {
    const schema: Record<string, unknown> = {
      type: "object",
      properties: { value: { type: "string" } },
    };
    assert.isEmpty(compileSkillJsonSchema({ schema, schemaKey: "output" }));
    assert.isEmpty(
      compileSkillJsonSchema({
        schema: structuredClone(schema),
        schemaKey: "output",
      }),
    );
    schema.properties = { value: { type: "not-a-json-type" } };
    assert.isNotEmpty(compileSkillJsonSchema({ schema, schemaKey: "output" }));
    schema.properties = { value: { type: "string" } };
    assert.isEmpty(compileSkillJsonSchema({ schema, schemaKey: "output" }));
  });

  let tempRoot = "";

  beforeEach(async function () {
    tempRoot = await makeTempRoot();
  });

  afterEach(async function () {
    setDebugModeOverrideForTests();
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("resolves default skill roots from cwd", function () {
    const roots = resolvePluginSkillRoots({ cwd: "repo-root" });

    assert.match(roots.userRoot.replace(/\\/g, "/"), /repo-root\/skills$/);
    assert.match(
      roots.builtinRoot.replace(/\\/g, "/"),
      /repo-root\/skills_builtin$/,
    );
  });

  it("resolves user skill root from preference or workflow sibling default", function () {
    const workflowDirPrefKey = `${config.prefsPrefix}.workflowDir`;
    const skillDirPrefKey = `${config.prefsPrefix}.skillDir`;
    const previousWorkflowDir = Zotero.Prefs.get(workflowDirPrefKey, true);
    const previousSkillDir = Zotero.Prefs.get(skillDirPrefKey, true);

    try {
      setPref("workflowDir", path.join(tempRoot, "workflows"));
      clearPref("skillDir");

      const defaultRoots = resolvePluginSkillRoots();
      assert.equal(defaultRoots.userRoot, path.join(tempRoot, "skills"));

      setPref("skillDir", path.join(tempRoot, "custom-skills"));
      const explicitRoots = resolvePluginSkillRoots();
      assert.equal(
        explicitRoots.userRoot,
        path.join(tempRoot, "custom-skills"),
      );
    } finally {
      if (typeof previousWorkflowDir === "undefined") {
        Zotero.Prefs.clear(workflowDirPrefKey, true);
      } else {
        Zotero.Prefs.set(workflowDirPrefKey, previousWorkflowDir, true);
      }
      if (typeof previousSkillDir === "undefined") {
        Zotero.Prefs.clear(skillDirPrefKey, true);
      } else {
        Zotero.Prefs.set(skillDirPrefKey, previousSkillDir, true);
      }
    }
  });

  it("discovers valid official and user skills", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "builtin-demo",
      skillId: "builtin-demo",
      runnerJson: {
        id: "builtin-demo",
        name: "🧪 Builtin Demo",
        execution_modes: ["auto"],
        schemas: { output: "assets/output.schema.json" },
      },
    });
    await writeSkill({
      root: userRoot,
      dirName: "user-demo",
      skillId: "user-demo",
    });

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.sameMembers(
      registry.entries.map((entry) => entry.skillId),
      ["builtin-demo", "user-demo"],
    );
    assert.equal(registry.entriesById["builtin-demo"].sourceKind, "official");
    assert.equal(
      registry.entriesById["builtin-demo"].skillName,
      "🧪 Builtin Demo",
    );
    assert.equal(registry.entriesById["user-demo"].sourceKind, "user");
    assert.equal(
      registry.entriesById["user-demo"].description,
      "user-demo description",
    );
    assert.match(registry.entriesById["user-demo"].checksum, /^sha256:/);
  });

  it("discovers the Zotero Bridge CLI access skill with task-oriented triggers", async function () {
    const registry = await scanPluginSkillRegistry({
      cwd: process.cwd(),
      xpiBundledRoot: path.join(
        process.cwd(),
        "addon/content/host-bridge-skills",
      ),
    });
    const entry = registry.entriesById["zotero-bridge-cli"];

    assert.isOk(entry);
    assert.equal(entry.sourceKind, "xpi-bundled");
    assert.include(
      entry.sourceDir.replace(/\\/g, "/"),
      "addon/content/host-bridge-skills/zotero-bridge-cli",
    );
    assert.include(entry.description, "Zotero Bridge CLI");
    assert.include(entry.description, "Zotero library");
    assert.include(entry.description, "workflow");
    assert.include(entry.description, "Synthesis");
    assert.notInclude(entry.description, "Host Bridge");
    assert.match(entry.checksum, /^sha256:/);
  });

  it("hides debug-only skills when debug mode is disabled", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "normal-demo",
      skillId: "normal-demo",
    });
    await writeSkill({
      root: builtinRoot,
      dirName: "debug-demo",
      skillId: "debug-demo",
      runnerJson: {
        id: "debug-demo",
        debug_only: true,
        execution_modes: ["auto"],
        schemas: { output: "assets/output.schema.json" },
      },
    });

    setDebugModeOverrideForTests(false);
    const hidden = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    assert.deepEqual(
      hidden.entries.map((entry) => entry.skillId),
      ["normal-demo"],
    );

    setDebugModeOverrideForTests(true);
    const visible = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    assert.sameMembers(
      visible.entries.map((entry) => entry.skillId),
      ["debug-demo", "normal-demo"],
    );
    assert.equal(visible.entriesById["debug-demo"].debugOnly, true);
  });

  it("preserves native descriptions across quoted, literal and folded YAML and isolates invalid entries", async function () {
    const userRoot = path.join(tempRoot, "skills");
    const variants = [
      ["a-demo", ">-\n  读文献\n  and notes", "读文献 and notes"],
      ["b-demo", "[unfinished", ""],
      ["e-demo", "42", ""],
      ["f-demo", "false", ""],
      ["c-demo", "|\n  line 1\n  line 2", "line 1\nline 2\n"],
      ["d-demo", '"literal\\n# text" # comment', "literal\n# text"],
    ];
    for (const [id, description] of variants)
      await writeSkill({
        root: userRoot,
        dirName: id,
        skillId: id,
        skillMd: [
          "---",
          "name: " + id,
          "meta:",
          "  description: nested",
          "description: " + description,
          "---",
          "body",
        ].join("\n"),
      });
    const registry = await scanPluginSkillRegistry({ cwd: tempRoot });
    for (const [id, , value] of variants) {
      if (id === "b-demo") assert.isUndefined(registry.entriesById[id]);
      else assert.equal(registry.entriesById[id].description, value);
    }
  });

  it("keeps skills valid when frontmatter description is missing", async function () {
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: userRoot,
      dirName: "no-description",
      skillId: "no-description",
      skillMd: "---\nname: no-description\n---\n\n# no-description\n",
    });

    const registry = await scanPluginSkillRegistry({
      builtinRoot: path.join(tempRoot, "skills_builtin"),
      userRoot,
    });

    assert.equal(registry.entriesById["no-description"].description, "");
  });

  it("lets user skills override built-in skills with the same id", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "shared-skill",
      skillId: "shared-skill",
      skillMd: "---\nname: shared-skill\n---\n\n# built-in\n",
    });
    await writeSkill({
      root: userRoot,
      dirName: "shared-skill",
      skillId: "shared-skill",
      skillMd: "---\nname: shared-skill\n---\n\n# user\n",
    });

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.lengthOf(registry.entries, 1);
    assert.equal(registry.entries[0].skillId, "shared-skill");
    assert.equal(registry.entries[0].sourceKind, "user");
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_shadowed" &&
          entry.skillId === "shared-skill",
      ),
    );
  });

  it("reserves Host Bridge Skill IDs for the validated XPI source", async function () {
    const xpiBundledRoot = path.join(tempRoot, "xpi");
    const builtinRoot = path.join(tempRoot, "official");
    const devLocalRoot = path.join(tempRoot, "dev-local");
    const userRoot = path.join(tempRoot, "user");
    for (const root of [xpiBundledRoot, builtinRoot, devLocalRoot, userRoot]) {
      await writeSkill({
        root,
        dirName: "zotero-bridge-cli",
        skillId: "zotero-bridge-cli",
      });
    }

    const registry = await scanPluginSkillRegistry({
      xpiBundledRoot,
      builtinRoot,
      devLocalRoot,
      userRoot,
      reservedSkillIds: ["zotero-bridge-cli"],
      hostBridgePluginSkillBundleIdentity: {
        cli: {
          version: "1.2.3",
          buildFingerprint: "b".repeat(64),
          commandCatalogChecksum: "c".repeat(64),
        },
        aggregateSha256: "a".repeat(64),
      },
    });

    assert.equal(
      registry.entriesById["zotero-bridge-cli"].sourceKind,
      "xpi-bundled",
    );
    assert.lengthOf(
      registry.diagnostics.filter(
        (entry) => entry.category === "skill_reserved_source_rejected",
      ),
      3,
    );
    assert.deepEqual(registry.hostBridgePluginSkillBundle?.reservedSkillIds, [
      "zotero-bridge-cli",
    ]);
  });

  it("does not fall back when a reserved XPI Skill is unavailable", async function () {
    const builtinRoot = path.join(tempRoot, "official");
    const userRoot = path.join(tempRoot, "user");
    for (const root of [builtinRoot, userRoot]) {
      await writeSkill({
        root,
        dirName: "zotero-bridge-cli",
        skillId: "zotero-bridge-cli",
      });
    }

    const registry = await scanPluginSkillRegistry({
      builtinRoot,
      userRoot,
      reservedSkillIds: ["zotero-bridge-cli"],
    });

    assert.notProperty(registry.entriesById, "zotero-bridge-cli");
    assert.lengthOf(
      registry.diagnostics.filter(
        (entry) => entry.category === "skill_reserved_source_rejected",
      ),
      2,
    );
  });

  it("loads dev-local skills and uses debug mode only for debug-only visibility", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const devLocalRoot = path.join(tempRoot, "skills_dev_local");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "shared-dev-skill",
      skillId: "shared-dev-skill",
      skillMd: "---\nname: shared-dev-skill\n---\n\n# built-in\n",
    });
    await writeSkill({
      root: devLocalRoot,
      dirName: "shared-dev-skill",
      skillId: "shared-dev-skill",
      skillMd: "---\nname: shared-dev-skill\n---\n\n# dev-local\n",
      runnerJson: {
        id: "shared-dev-skill",
        debug_only: true,
        execution_modes: ["auto"],
        schemas: { output: "assets/output.schema.json" },
      },
    });

    setDebugModeOverrideForTests(false);
    const hidden = await scanPluginSkillRegistry({
      builtinRoot,
      devLocalRoot,
      userRoot,
    });
    assert.equal(hidden.entriesById["shared-dev-skill"].sourceKind, "official");

    setDebugModeOverrideForTests(true);
    const visible = await scanPluginSkillRegistry({
      builtinRoot,
      devLocalRoot,
      userRoot,
    });
    assert.equal(
      visible.entriesById["shared-dev-skill"].sourceKind,
      "dev-local",
    );
    assert.equal(visible.entriesById["shared-dev-skill"].debugOnly, true);

    await writeSkill({
      root: userRoot,
      dirName: "shared-dev-skill",
      skillId: "shared-dev-skill",
      skillMd: "---\nname: shared-dev-skill\n---\n\n# user\n",
    });
    const overridden = await scanPluginSkillRegistry({
      builtinRoot,
      devLocalRoot,
      userRoot,
    });
    assert.equal(overridden.entriesById["shared-dev-skill"].sourceKind, "user");
    assert.isTrue(
      overridden.diagnostics.some(
        (entry) =>
          entry.category === "skill_shadowed" &&
          entry.skillId === "shared-dev-skill" &&
          entry.sourceKind === "dev-local",
      ),
    );
  });

  it("excludes invalid candidates and reports diagnostics", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    const invalidDir = path.join(userRoot, "invalid");
    await fs.mkdir(invalidDir, { recursive: true });
    await fs.writeFile(
      path.join(invalidDir, "SKILL.md"),
      "# invalid\n",
      "utf8",
    );

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.lengthOf(registry.entries, 0);
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_candidate_invalid" &&
          entry.reason === "missing_runner_json",
      ),
    );
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_root_missing" &&
          entry.sourceKind === "official",
      ),
    );
  });

  it("ignores helper directories marked with skill ignore files", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    const helperDir = path.join(builtinRoot, "runtime-helper");
    const packagedHelperDir = path.join(builtinRoot, "packaged-runtime-helper");
    await fs.mkdir(helperDir, { recursive: true });
    await fs.mkdir(packagedHelperDir, { recursive: true });
    await fs.writeFile(
      path.join(helperDir, ".skillignore"),
      "not a runnable skill\n",
      "utf8",
    );
    await fs.writeFile(
      path.join(packagedHelperDir, "skill.ignore"),
      "not a runnable skill\n",
      "utf8",
    );
    await fs.writeFile(path.join(helperDir, "README.md"), "# helper\n", "utf8");
    await fs.writeFile(
      path.join(packagedHelperDir, "README.md"),
      "# packaged helper\n",
      "utf8",
    );

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.lengthOf(registry.entries, 0);
    assert.isFalse(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_candidate_invalid" &&
          entry.path === helperDir,
      ),
    );
    assert.isFalse(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_candidate_invalid" &&
          entry.path === packagedHelperDir,
      ),
    );
  });

  it("computes stable checksums and changes when content changes", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    const skillDir = await writeSkill({
      root: builtinRoot,
      dirName: "checksum-demo",
      skillId: "checksum-demo",
      skillMd: "---\nname: checksum-demo\n---\n\n# first\n",
    });

    const first = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    const second = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    assert.equal(
      first.entriesById["checksum-demo"].checksum,
      second.entriesById["checksum-demo"].checksum,
    );

    await fs.writeFile(
      path.join(skillDir, "SKILL.md"),
      "---\nname: checksum-demo\n---\n\n# changed\n",
      "utf8",
    );
    const changed = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    assert.notEqual(
      first.entriesById["checksum-demo"].checksum,
      changed.entriesById["checksum-demo"].checksum,
    );
    const binary = path.join(skillDir, "assets", "data.bin");
    await fs.writeFile(binary, new Uint8Array([0xff]));
    const before = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    await fs.writeFile(binary, new Uint8Array([0xfe]));
    const after = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    assert.notEqual(
      before.entriesById["checksum-demo"].checksum,
      after.entriesById["checksum-demo"].checksum,
    );
  });

  it("ignores generated Python cache files when scanning skills", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    const skillDir = await writeSkill({
      root: builtinRoot,
      dirName: "python-cache-demo",
      skillId: "python-cache-demo",
      skillMd: "---\nname: python-cache-demo\n---\n\n# python cache demo\n",
    });
    const cacheDir = path.join(skillDir, "scripts", "__pycache__");
    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(
      path.join(cacheDir, "runtime_db.cpython-311.pyc"),
      Buffer.from([0xff, 0xfe, 0x00, 0x01, 0x02, 0x03]),
    );

    const first = await scanPluginSkillRegistry({ builtinRoot, userRoot });
    const files = await collectRuntimeFiles(skillDir);

    assert.property(first.entriesById, "python-cache-demo");
    assert.isFalse(
      files.some((file) => file.replace(/\\/g, "/").includes("__pycache__")),
      "runtime file collection should ignore __pycache__ directories",
    );

    await fs.writeFile(
      path.join(cacheDir, "runtime_db.cpython-311.pyc"),
      Buffer.from([0x00, 0x01, 0x02, 0x03, 0xff, 0xfe]),
    );
    const second = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.equal(
      first.entriesById["python-cache-demo"].checksum,
      second.entriesById["python-cache-demo"].checksum,
      "generated Python cache bytes must not affect skill checksum or ACP dispatch",
    );
  });

  it("isolates packages that link outside the managed inventory", async function () {
    const root = path.join(tempRoot, "skills");
    const dir = await writeSkill({
      root,
      dirName: "linked",
      skillId: "linked",
    });
    const sibling = await writeSkill({
      root,
      dirName: "sibling",
      skillId: "sibling",
    });
    await fs.symlink(
      sibling,
      path.join(dir, "private"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const snapshot = await scanPluginSkillRegistry({ cwd: tempRoot });
    assert.isUndefined(snapshot.entriesById.linked);
    assert.exists(snapshot.entriesById.sibling);
    assert.isTrue(
      snapshot.diagnostics.some(
        (d) => d.category === "skill_scan_error" && d.path === dir,
      ),
    );
  });

  it("rejects identity mismatches before making a skill effective", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "actual-directory",
      skillId: "declared-skill",
    });

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.lengthOf(registry.entries, 0);
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_identity_mismatch" &&
          entry.reason?.includes("identity_mismatch_directory"),
      ),
    );
  });

  it("rejects SKILL.md frontmatter names that do not match the skill directory", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "frontmatter-demo",
      skillId: "frontmatter-demo",
      skillMd: "---\nname: other-skill\n---\n\n# frontmatter-demo\n",
    });

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.lengthOf(registry.entries, 0);
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_identity_mismatch" &&
          entry.reason?.includes("identity_mismatch_frontmatter"),
      ),
    );
  });

  it("rejects invalid runner execution modes and schema annotations", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "bad-mode",
      skillId: "bad-mode",
      runnerJson: {
        id: "bad-mode",
        execution_modes: ["batch"],
        schemas: { output: "assets/output.schema.json" },
      },
    });
    const badSchemaDir = await writeSkill({
      root: builtinRoot,
      dirName: "bad-schema",
      skillId: "bad-schema",
    });
    await fs.writeFile(
      path.join(badSchemaDir, "assets", "output.schema.json"),
      JSON.stringify({
        type: "object",
        properties: {
          report: { type: "string", "x-type": "binary" },
        },
      }),
      "utf8",
    );

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.lengthOf(registry.entries, 0);
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_runner_json_invalid" &&
          (entry.reason?.includes("invalid_execution_modes") ||
            entry.reason?.includes("meta_schema")),
      ),
    );
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_schema_invalid" &&
          entry.reason?.includes("x-type"),
      ),
    );
  });

  it("rejects schemas that violate Skill Runner meta-schema shape", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    const badOutputDir = await writeSkill({
      root: builtinRoot,
      dirName: "bad-output-schema",
      skillId: "bad-output-schema",
    });
    await fs.writeFile(
      path.join(badOutputDir, "assets", "output.schema.json"),
      JSON.stringify(
        {
          oneOf: [{ type: "object" }],
        },
        null,
        2,
      ),
      "utf8",
    );
    await writeSkill({
      root: builtinRoot,
      dirName: "bad-runner-schema",
      skillId: "bad-runner-schema",
      runnerJson: {
        id: "bad-runner-schema",
        execution_modes: "auto",
        schemas: { output: "assets/output.schema.json" },
      },
    });

    const registry = await scanPluginSkillRegistry({ builtinRoot, userRoot });

    assert.lengthOf(registry.entries, 0);
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_schema_invalid" &&
          entry.reason?.includes(
            "output schema violates Skill Runner meta-schema",
          ),
      ),
    );
    assert.isTrue(
      registry.diagnostics.some(
        (entry) =>
          entry.category === "skill_runner_json_invalid" &&
          entry.reason?.includes("meta_schema"),
      ),
    );
  });

  it("accepts artifact-manifest as an output schema x-type", function () {
    const schema = {
      type: "object",
      properties: {
        artifact_manifest_path: {
          type: "string",
          "x-type": "artifact-manifest",
          "x-role": "artifact-manifest",
        },
      },
    };

    assert.deepEqual(
      [
        ...compileSkillJsonSchema({ schema, schemaKey: "output" }),
        ...validateSkillSchemaAnnotations({ schema, schemaKey: "output" }),
      ],
      [],
    );
  });

  it("accepts all built-in skill packages under full debug visibility", async function () {
    setDebugModeOverrideForTests(true);

    const builtinRoot = path.join(process.cwd(), "skills_builtin");
    const registry = await scanPluginSkillRegistry({ cwd: process.cwd() });
    const candidates = await fs.readdir(builtinRoot, { withFileTypes: true });
    const expectedSkillIds: string[] = [];
    for (const candidate of candidates) {
      if (!candidate.isDirectory()) {
        continue;
      }
      const skillDir = path.join(builtinRoot, candidate.name);
      const hasSkillMd = await fs
        .access(path.join(skillDir, "SKILL.md"))
        .then(() => true)
        .catch(() => false);
      const runnerJsonPath = path.join(skillDir, "assets", "runner.json");
      const hasRunner = await fs
        .access(runnerJsonPath)
        .then(() => true)
        .catch(() => false);
      if (!hasSkillMd || !hasRunner) {
        continue;
      }
      const runnerJson = JSON.parse(await fs.readFile(runnerJsonPath, "utf8"));
      expectedSkillIds.push(String(runnerJson.id || ""));
    }

    assert.includeMembers(Object.keys(registry.entriesById), expectedSkillIds);
    assert.deepEqual(
      registry.diagnostics.filter(
        (entry) =>
          entry.category === "skill_schema_invalid" ||
          entry.category === "skill_runner_json_invalid" ||
          entry.category === "skill_identity_mismatch",
      ),
      [],
    );
  });

  it("does not fall back to whole-file read/write when native copy fails", async function () {
    const sourceDir = path.join(tempRoot, "source-skill");
    const targetDir = path.join(tempRoot, "target-skill");
    await fs.mkdir(path.join(sourceDir, "assets", "nested"), {
      recursive: true,
    });
    await fs.writeFile(path.join(sourceDir, "SKILL.md"), "# demo\n", "utf8");
    await fs.writeFile(
      path.join(sourceDir, "assets", "nested", "config.json"),
      JSON.stringify({ ok: true }),
      "utf8",
    );
    await fs.mkdir(targetDir, { recursive: true });
    await fs.writeFile(path.join(targetDir, "existing.txt"), "keep", "utf8");

    const runtime = globalThis as { IOUtils?: unknown };
    const previousIOUtils = runtime.IOUtils;
    let readCalls = 0;
    let writeCalls = 0;
    runtime.IOUtils = {
      copy: async () => {
        throw new Error("native copy unavailable");
      },
      read: async () => {
        readCalls += 1;
        return new Uint8Array();
      },
      write: async () => {
        writeCalls += 1;
      },
    };
    let message = "";
    try {
      await copyRuntimeDirectory({ sourceDir, targetDir });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    } finally {
      runtime.IOUtils = previousIOUtils;
    }

    assert.include(message, "native copy unavailable");
    assert.equal(readCalls, 0);
    assert.equal(writeCalls, 0);
    assert.equal(
      await fs.readFile(path.join(targetDir, "existing.txt"), "utf8"),
      "keep",
    );
  });

  it("promotes a staged runtime tree over an existing target", async function () {
    const sourceDir = path.join(tempRoot, "atomic-source");
    const targetDir = path.join(tempRoot, "atomic-target");
    await fs.mkdir(path.join(sourceDir, "nested"), { recursive: true });
    await fs.writeFile(
      path.join(sourceDir, "nested", "current.txt"),
      "current",
      "utf8",
    );
    await fs.mkdir(targetDir, { recursive: true });
    await fs.writeFile(path.join(targetDir, "stale.txt"), "stale", "utf8");

    await copyRuntimeDirectory({ sourceDir, targetDir });

    assert.equal(
      await fs.readFile(path.join(targetDir, "nested", "current.txt"), "utf8"),
      "current",
    );
    let staleExists = true;
    try {
      await fs.access(path.join(targetDir, "stale.txt"));
    } catch {
      staleExists = false;
    }
    assert.isFalse(staleExists);
  });

  it("normalizes slash-form Windows drive paths before Zotero directory fallback", async function () {
    const runtime = globalThis as typeof globalThis & {
      IOUtils?: unknown;
      Services?: { appinfo?: { OS?: string } };
    };
    const processDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "process",
    );
    const previousIOUtils = runtime.IOUtils;
    const previousServices = runtime.Services;
    const previousPathToFile = Zotero.File.pathToFile;
    const observedPaths: string[] = [];
    const assertNativeWindowsPath = (targetPath: string) => {
      observedPaths.push(targetPath);
      if (/^[A-Za-z]:\//.test(targetPath)) {
        throw new Error(`Unexpected path value '${targetPath}'`);
      }
    };

    Object.defineProperty(globalThis, "process", {
      configurable: true,
      writable: true,
      value: undefined,
    });
    runtime.Services = {
      ...previousServices,
      appinfo: {
        ...previousServices?.appinfo,
        OS: "WINNT",
      },
    };
    runtime.IOUtils = {
      exists: async () => true,
      makeDirectory: async (targetPath: string) => {
        assertNativeWindowsPath(targetPath);
      },
    };
    Zotero.File.pathToFile = ((targetPath: string) => {
      assertNativeWindowsPath(targetPath);
      return {
        exists: () => true,
      };
    }) as typeof Zotero.File.pathToFile;

    try {
      await ensureRuntimeDirectory(
        "C:/Users/leike/Zotero_Side/ZhengLeiJie/zotero-agents/runtime/acp/chat/workspace/.qwen/skills/zotero-research-synthesis.tmp-tree-1",
      );
    } finally {
      if (processDescriptor) {
        Object.defineProperty(globalThis, "process", processDescriptor);
      }
      runtime.IOUtils = previousIOUtils;
      runtime.Services = previousServices;
      Zotero.File.pathToFile = previousPathToFile;
    }

    assert.isNotEmpty(observedPaths);
    assert.isTrue(
      observedPaths.every((targetPath) =>
        targetPath.startsWith(
          "C:\\Users\\leike\\Zotero_Side\\ZhengLeiJie\\zotero-agents\\runtime\\acp\\chat\\workspace",
        ),
      ),
    );
  });

  it("builds deterministic local skill package zip from effective registry entry", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");
    await writeSkill({
      root: builtinRoot,
      dirName: "bundle-demo",
      skillId: "bundle-demo",
      skillMd: "---\nname: bundle-demo\n---\n\n# built-in\n",
    });
    const userSkillDir = await writeSkill({
      root: userRoot,
      dirName: "bundle-demo",
      skillId: "bundle-demo",
      skillMd: "---\nname: bundle-demo\n---\n\n# user\n",
    });
    await fs.mkdir(path.join(userSkillDir, ".git"), { recursive: true });
    await fs.writeFile(
      path.join(userSkillDir, ".git", "config"),
      "ignored",
      "utf8",
    );
    await fs.writeFile(path.join(userSkillDir, ".DS_Store"), "ignored", "utf8");
    await fs.mkdir(path.join(userSkillDir, "references"), { recursive: true });
    await fs.writeFile(
      path.join(userSkillDir, "references", "guide.md"),
      "# guide\n",
      "utf8",
    );

    const bundle = await buildSkillRunnerSkillPackageBundle({
      skillId: "bundle-demo",
      builtinRoot,
      userRoot,
    });
    const names = readZipEntryNames(bundle.zipBytes);

    assert.equal(bundle.sourceDir, userSkillDir);
    assert.includeMembers(names, [
      "bundle-demo/SKILL.md",
      "bundle-demo/assets/runner.json",
      "bundle-demo/assets/output.schema.json",
      "bundle-demo/references/guide.md",
    ]);
    assert.isFalse(names.some((name) => name.includes(".git/")));
    assert.isFalse(names.some((name) => name.includes(".DS_Store")));
  });

  it("reports missing local skill package with installed-source guidance", async function () {
    const builtinRoot = path.join(tempRoot, "skills_builtin");
    const userRoot = path.join(tempRoot, "skills");

    let thrown: unknown = null;
    try {
      await buildSkillRunnerSkillPackageBundle({
        skillId: "missing-skill",
        builtinRoot,
        userRoot,
      });
    } catch (error) {
      thrown = error;
    }

    assert.isOk(thrown);
    assert.match(String(thrown), /missing-skill/);
    assert.match(String(thrown), /skill_source='installed'/);
  });
});

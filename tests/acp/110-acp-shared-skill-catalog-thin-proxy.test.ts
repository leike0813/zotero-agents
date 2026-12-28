import { assert } from "chai";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildAcpSkillInjectionPlan,
  resolveAcpAgentFamily,
} from "../../src/modules/acp/skillRun/acpAgentFamilyResolver";
import { buildAcpSharedSkillCatalog } from "../../src/modules/acp/skillRun/acpSharedSkillCatalog";
import { materializeAcpSkill } from "../../src/modules/acp/skillRun/acpSkillMaterializer";
import { materializeAcpRunExecutionInstructions } from "../../src/modules/acp/skillRun/acpSkillRunPromptBuilder";
import { createAcpSkillRunnerWorkspace } from "../../src/modules/acp/skillRun/acpSkillRunnerWorkspace";
import { scanPluginSkillRegistry } from "../../src/modules/workflow/catalog/pluginSkillRegistry";
import { rewriteAcpSkillReferences } from "../../src/modules/acp/skillRun/acpSkillReferenceRewriter";

async function mkTempRoot() {
  return fs.mkdtemp(path.join(os.tmpdir(), "zs-acp-thin-proxy-"));
}

async function createSkill(args: {
  root: string;
  rootKind: "skills" | "skills_builtin";
  skillId: string;
  skillMd?: string;
}) {
  const skillDir = path.join(args.root, args.rootKind, args.skillId);
  await fs.mkdir(path.join(skillDir, "assets", "templates"), {
    recursive: true,
  });
  await fs.mkdir(path.join(skillDir, "scripts"), { recursive: true });
  await fs.mkdir(path.join(skillDir, "references"), { recursive: true });
  await fs.writeFile(
    path.join(skillDir, "SKILL.md"),
    args.skillMd ||
      [
        "---",
        `name: ${args.skillId}`,
        `description: ${args.skillId} catalog description`,
        "---",
        "",
        `# ${args.skillId}`,
        "",
        "Run `python scripts/stage_runtime.py`.",
        "Read `assets/templates/report.j2` and references/guide.md.",
        `Also check ${args.skillId}/scripts/helper.py.`,
      ].join("\n"),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "scripts", "stage_runtime.py"),
    "print('ok')\n",
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "scripts", "helper.py"),
    "print('helper')\n",
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "references", "guide.md"),
    "# Guide\n",
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "templates", "report.j2"),
    "Report\n",
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "output.schema.json"),
    JSON.stringify({ type: "object" }),
    "utf8",
  );
  await fs.writeFile(
    path.join(skillDir, "assets", "runner.json"),
    JSON.stringify({
      id: args.skillId,
      execution_modes: ["auto"],
      runtime: { dependencies: ["jinja2"] },
      schemas: { output: "assets/output.schema.json" },
    }),
    "utf8",
  );
  return skillDir;
}

describe("ACP shared skill catalog thin proxy overlay", function () {
  it("resolves Hermes as a known ACP agent family without skill roots", async function () {
    const root = await mkTempRoot();
    try {
      const backend = {
        id: "acp-hermes",
        displayName: "Hermes ACP",
        type: "acp",
        baseUrl: "local://acp-hermes",
        command: "hermes",
        args: ["acp"],
        acp: { agentFamily: "hermes" as const },
      };
      const plan = buildAcpSkillInjectionPlan({
        backend,
        workspaceDir: root,
      });

      assert.equal(resolveAcpAgentFamily(backend), "hermes");
      assert.equal(plan.family, "hermes");
      assert.deepEqual(plan.skillRoots, []);
      assert.isFalse(
        plan.diagnostics.some(
          (entry) => entry.code === "acp_agent_family_unknown",
        ),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("builds a shared catalog from effective plugin skills with user override", async function () {
    const root = await mkTempRoot();
    try {
      await createSkill({ root, rootKind: "skills_builtin", skillId: "demo" });
      await createSkill({
        root,
        rootKind: "skills",
        skillId: "demo",
        skillMd: "---\nname: demo\n---\n\n# User Demo\n",
      });
      await createSkill({ root, rootKind: "skills_builtin", skillId: "aux" });
      const registry = await scanPluginSkillRegistry({ cwd: root });
      assert.equal(registry.entriesById.demo.sourceKind, "user");
      assert.sameMembers(
        registry.entries.map((entry) => entry.skillId),
        ["aux", "demo"],
      );

      const catalog = await buildAcpSharedSkillCatalog({
        registry,
        catalogRootDir: path.join(root, "catalog"),
      });
      assert.equal(catalog.entriesById.demo.sourceKind, "user");
      assert.equal(catalog.entriesById.demo.description, "");
      assert.equal(
        catalog.entriesById.aux.description,
        "aux catalog description",
      );
      assert.isString(catalog.entriesById.demo.resourceManifest.assetsDir);
      assert.isAtLeast(
        catalog.entriesById.demo.resourceManifest.files.length,
        1,
      );
      assert.include(
        catalog.entriesById.demo.catalogSkillRoot,
        path.join("catalog"),
      );
      const runner = catalog.entriesById.demo.runnerJsonPath;
      await fs.unlink(runner);
      await buildAcpSharedSkillCatalog({
        registry,
        catalogRootDir: path.join(root, "catalog"),
      });
      assert.equal(JSON.parse(await fs.readFile(runner, "utf8")).id, "demo");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("changes catalog identity when the Host Bridge plugin bundle changes", async function () {
    const root = await mkTempRoot();
    try {
      await createSkill({ root, rootKind: "skills_builtin", skillId: "demo" });
      const registry = await scanPluginSkillRegistry({ cwd: root });
      const withIdentity = (aggregateSha256: string) => ({
        ...registry,
        hostBridgePluginSkillBundle: {
          identity: {
            cli: {
              version: "1.2.3",
              buildFingerprint: "b".repeat(64),
              commandCatalogChecksum: "c".repeat(64),
            },
            aggregateSha256,
          },
          reservedSkillIds: ["zotero-bridge-cli"],
        },
      });
      const first = await buildAcpSharedSkillCatalog({
        registry: withIdentity("a".repeat(64)),
        catalogRootDir: path.join(root, "catalog"),
      });
      const second = await buildAcpSharedSkillCatalog({
        registry: withIdentity("d".repeat(64)),
        catalogRootDir: path.join(root, "catalog"),
      });

      assert.notEqual(first.catalogId, second.catalogId);
      assert.strictEqual(
        first.hostBridgePluginSkillBundle?.identity.aggregateSha256,
        "a".repeat(64),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("rewrites stable skill resource references to absolute catalog paths", function () {
    const result = rewriteAcpSkillReferences({
      skillId: "demo",
      skillRoot: "C:\\catalog\\skills\\demo",
      skillMdContent:
        "---\nname: demo\n---\n\nUse scripts/a.py, assets/b.json, references/c.md, demo/scripts/d.py and {{ skill_dir }}/scripts/e.py.",
    });
    assert.include(result.content, "C:/catalog/skills/demo/scripts/a.py");
    assert.include(result.content, "C:/catalog/skills/demo/assets/b.json");
    assert.include(result.content, "C:/catalog/skills/demo/references/c.md");
    assert.include(result.content, "C:/catalog/skills/demo/scripts/d.py");
    assert.include(result.content, "C:/catalog/skills/demo/scripts/e.py");
    assert.isTrue(result.content.startsWith("---\nname: demo\n---"));
  });

  it("materializes all effective skills as run-local thin proxies", async function () {
    const root = await mkTempRoot();
    try {
      await createSkill({ root, rootKind: "skills", skillId: "demo" });
      await createSkill({ root, rootKind: "skills_builtin", skillId: "aux" });
      const registry = await scanPluginSkillRegistry({ cwd: root });
      const workspaceDir = path.join(root, "run");
      const result = await materializeAcpSkill({
        registry,
        requestedSkillId: "demo",
        injectionPlan: {
          family: "codex",
          skillRoots: [path.join(workspaceDir, ".agents", "skills")],
          diagnostics: [],
        },
        workspaceDir,
        resultJsonPath: path.join(workspaceDir, "result", "result.json"),
        inputManifestPath: path.join(workspaceDir, "input.json"),
        catalogRootDir: path.join(root, "catalog"),
      });

      assert.equal(result.skillId, "demo");
      assert.equal(result.proxySkillCount, 2);
      assert.equal(
        result.runnerJson.runtime &&
          (result.runnerJson.runtime as any).dependencies?.[0],
        "jinja2",
      );
      assert.include(result.primarySkillDir, path.join("catalog"));
      const proxyDir = path.join(workspaceDir, ".agents", "skills", "demo");
      const proxySkill = await fs.readFile(
        path.join(proxyDir, "SKILL.md"),
        "utf8",
      );
      assert.include(proxySkill, "zotero-skills-acp-thin-proxy:start");
      assert.include(proxySkill, "zotero-skills-acp-runtime-patch:start");
      assert.include(proxySkill, result.primarySkillDir.replace(/\\/g, "/"));
      assert.include(proxySkill, "scripts/stage_runtime.py");
      assert.isFalse(
        await fs
          .stat(path.join(proxyDir, "scripts"))
          .then(() => true)
          .catch(() => false),
      );
      assert.isFalse(
        await fs
          .stat(path.join(proxyDir, "assets"))
          .then(() => true)
          .catch(() => false),
      );
      assert.isTrue(
        await fs
          .stat(path.join(proxyDir, "zotero-skill-proxy.json"))
          .then(() => true)
          .catch(() => false),
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("renders skill feedback patch with concrete run result paths", async function () {
    const root = await mkTempRoot();
    try {
      await createSkill({ root, rootKind: "skills", skillId: "demo" });
      const registry = await scanPluginSkillRegistry({ cwd: root });
      const workspaceDir = path.join(root, "run");
      const resultJsonPath = path.join(
        workspaceDir,
        "result",
        "demo.1",
        "result.json",
      );
      await materializeAcpSkill({
        registry,
        requestedSkillId: "demo",
        injectionPlan: {
          family: "codex",
          skillRoots: [path.join(workspaceDir, ".agents", "skills")],
          diagnostics: [],
        },
        workspaceDir,
        resultJsonPath,
        inputManifestPath: path.join(
          workspaceDir,
          ".acp",
          "demo.1",
          "input_manifest.json",
        ),
        catalogRootDir: path.join(root, "catalog"),
        collectSkillRunFeedback: true,
      });

      const proxySkill = await fs.readFile(
        path.join(workspaceDir, ".agents", "skills", "demo", "SKILL.md"),
        "utf8",
      );
      assert.include(proxySkill, "## Skill Run Feedback Sidecar");
      assert.include(
        proxySkill,
        `${path.dirname(resultJsonPath).replace(/\\/g, "/")}/_skill_run_feedback.md`,
      );
      assert.notInclude(proxySkill, "{feedback_path}");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("uses shared catalog instructions instead of proxy skills for Hermes", async function () {
    const root = await mkTempRoot();
    try {
      await createSkill({ root, rootKind: "skills", skillId: "demo" });
      await createSkill({ root, rootKind: "skills_builtin", skillId: "aux" });
      const registry = await scanPluginSkillRegistry({ cwd: root });
      const workspace = await createAcpSkillRunnerWorkspace({
        backendId: "acp-hermes",
        skillId: "demo",
        rootDir: path.join(root, "runs"),
      });
      const result = await materializeAcpSkill({
        registry,
        requestedSkillId: "demo",
        injectionPlan: {
          family: "hermes",
          skillRoots: [],
          diagnostics: [],
        },
        workspaceDir: workspace.workspaceDir,
        resultJsonPath: workspace.resultJsonPath,
        inputManifestPath: workspace.inputManifestPath,
        catalogRootDir: path.join(root, "catalog"),
      });

      assert.equal(result.proxySkillCount, 0);
      assert.deepEqual(result.proxySkillRoots, []);
      assert.isUndefined(result.requestedSkillProxyPath);
      assert.include(result.primarySkillDir, path.join("catalog"));

      const instructionPath = await materializeAcpRunExecutionInstructions({
        context: {
          skillId: "demo",
          workspace,
          backend: {
            id: "acp-hermes",
            type: "acp",
            baseUrl: "local://acp-hermes",
            command: "hermes",
            args: ["acp"],
            acp: { agentFamily: "hermes" },
          },
          agentFamily: "hermes",
          proxySkillRoots: result.proxySkillRoots,
          sharedSkillCatalogPath: result.sharedSkillCatalogPath,
          sharedSkillCatalog: result.sharedSkillCatalog,
        },
      });
      const instructions = await fs.readFile(instructionPath, "utf8");

      assert.match(instructionPath.replace(/\\/g, "/"), /\/HERMES\.md$/);
      assert.include(instructions, "Agent Skills");
      assert.include(instructions, "Current skill to execute:");
      assert.include(instructions, "ID: demo");
      assert.include(instructions, "demo catalog description");
      assert.include(instructions, result.primarySkillDir.replace(/\\/g, "/"));
      assert.notInclude(instructions, "Requested skill proxy");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

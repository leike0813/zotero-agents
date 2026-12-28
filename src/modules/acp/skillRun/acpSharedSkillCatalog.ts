import type {
  PluginSkillRegistryEntry,
  PluginSkillRegistrySnapshot,
} from "../../workflow/catalog/pluginSkillRegistry";
import {
  ACP_SKILL_CACHE_DIR,
  ACP_SKILL_CACHE_INDEX,
  RUNTIME_TREE_POLICIES,
  copyRuntimeDirectory,
  copyRuntimeTree,
  getRuntimePersistencePaths,
  readRuntimeTextFile,
  scanRuntimeTree,
  writeRuntimeTextFile,
} from "../../runtimePersistence";
import { joinPath } from "../../../utils/path";
import {
  buildAcpSkillResourceManifest,
  type AcpSkillResourceManifest,
} from "./acpSkillResourceManifest";

export type AcpSharedSkillCatalogEntry = {
  skillId: string;
  skillName?: string;
  description: string;
  sourceKind: PluginSkillRegistryEntry["sourceKind"];
  checksum: string;
  sourceDir: string;
  catalogSkillRoot: string;
  skillMdPath: string;
  runnerJsonPath: string;
  resourceManifest: AcpSkillResourceManifest;
  diagnostics: PluginSkillRegistryEntry["diagnostics"];
};

export type AcpSharedSkillCatalog = {
  catalogId: string;
  catalogRoot: string;
  skillsRoot: string;
  entries: AcpSharedSkillCatalogEntry[];
  entriesById: Record<string, AcpSharedSkillCatalogEntry>;
  diagnostics: Array<{
    level: "info" | "warning" | "error";
    code: string;
    message: string;
  }>;
  hostBridgePluginSkillBundle?: PluginSkillRegistrySnapshot["hostBridgePluginSkillBundle"];
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function fnv1a32(input: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function buildCatalogId(
  entries: PluginSkillRegistryEntry[],
  hostBridgePluginSkillBundle?: PluginSkillRegistrySnapshot["hostBridgePluginSkillBundle"],
) {
  const key = entries
    .map((entry) => `${entry.skillId}:${entry.sourceKind}:${entry.checksum}`)
    .sort()
    .concat(
      hostBridgePluginSkillBundle
        ? [
            `host-bridge:${hostBridgePluginSkillBundle.identity.aggregateSha256}:${hostBridgePluginSkillBundle.identity.cli.version}:${hostBridgePluginSkillBundle.identity.cli.buildFingerprint}:${hostBridgePluginSkillBundle.identity.cli.commandCatalogChecksum}`,
          ]
        : [],
    )
    .join("|");
  return `catalog-${fnv1a32(key)}`;
}

async function readJsonFile(path: string) {
  const text = await readRuntimeTextFile(path);
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function buildAcpSharedSkillCatalogImpl(args: {
  registry: PluginSkillRegistrySnapshot;
  catalogRootDir?: string;
}): Promise<AcpSharedSkillCatalog> {
  const effectiveEntries = [...args.registry.entries].sort((left, right) =>
    left.skillId.localeCompare(right.skillId),
  );
  const baseRoot =
    normalizeString(args.catalogRootDir) ||
    joinPath(getRuntimePersistencePaths().cacheDir, ACP_SKILL_CACHE_DIR);
  const catalogId = buildCatalogId(
    effectiveEntries,
    args.registry.hostBridgePluginSkillBundle,
  );
  const catalogRoot = joinPath(baseRoot, catalogId);
  const skillsRoot = joinPath(catalogRoot, "skills");
  const indexPath = joinPath(catalogRoot, ACP_SKILL_CACHE_INDEX);
  const existingIndex = await readJsonFile(indexPath);
  const canReuse =
    existingIndex?.catalogId === catalogId &&
    Array.isArray(existingIndex.entries);
  const diagnostics: AcpSharedSkillCatalog["diagnostics"] = [];
  const entries: AcpSharedSkillCatalogEntry[] = [];
  let reused = canReuse;
  for (const entry of effectiveEntries) {
    const catalogSkillRoot = joinPath(skillsRoot, entry.skillId);
    const expected = entry.runtimeTreeManifest?.entries;
    let catalogTree =
      canReuse && expected
        ? await scanRuntimeTree(catalogSkillRoot, RUNTIME_TREE_POLICIES.skill)
        : undefined;
    if (
      !catalogTree ||
      catalogTree.issues.length ||
      !expected ||
      catalogTree.entries.length !== expected.length ||
      catalogTree.entries.some(
        (file, i) =>
          file.relativePath !== expected[i].relativePath ||
          file.kind !== expected[i].kind ||
          file.size !== expected[i].size,
      )
    ) {
      reused = false;
      catalogTree = entry.runtimeTreeManifest
        ? await copyRuntimeTree({
            manifest: entry.runtimeTreeManifest,
            targetDir: catalogSkillRoot,
          })
        : await copyRuntimeDirectory({
            sourceDir: entry.sourceDir,
            targetDir: catalogSkillRoot,
          });
    }
    const catalogEntry: PluginSkillRegistryEntry = {
      ...entry,
      sourceDir: catalogSkillRoot,
      skillMdPath: joinPath(catalogSkillRoot, "SKILL.md"),
      runnerJsonPath: joinPath(catalogSkillRoot, "assets", "runner.json"),
      runtimeTreeManifest: catalogTree,
    };
    const resourceManifest = await buildAcpSkillResourceManifest(
      catalogEntry,
      catalogTree,
    );
    entries.push({
      skillId: entry.skillId,
      skillName: entry.skillName,
      description: entry.description,
      sourceKind: entry.sourceKind,
      checksum: entry.checksum,
      sourceDir: entry.sourceDir,
      catalogSkillRoot,
      skillMdPath: catalogEntry.skillMdPath,
      runnerJsonPath: catalogEntry.runnerJsonPath,
      resourceManifest,
      diagnostics: entry.diagnostics,
    });
  }
  const index = {
    schema: "zotero-skills.acp.shared-skill-catalog.v1",
    catalogId,
    generatedAt: new Date().toISOString(),
    ...(args.registry.hostBridgePluginSkillBundle
      ? {
          hostBridgePluginSkillBundle:
            args.registry.hostBridgePluginSkillBundle,
        }
      : {}),
    entries: entries.map((entry) => ({
      skillId: entry.skillId,
      skillName: entry.skillName,
      description: entry.description,
      sourceKind: entry.sourceKind,
      checksum: entry.checksum,
      sourceDir: entry.sourceDir,
      catalogSkillRoot: entry.catalogSkillRoot,
      resourceManifest: entry.resourceManifest,
    })),
  };
  await writeRuntimeTextFile(indexPath, JSON.stringify(index, null, 2));
  diagnostics.push({
    level: "info",
    code: reused
      ? "acp_shared_skill_catalog_reused"
      : "acp_shared_skill_catalog_built",
    message: `ACP shared skill catalog ${catalogId} contains ${entries.length} skill(s).`,
  });
  return {
    catalogId,
    catalogRoot,
    skillsRoot,
    entries,
    entriesById: Object.fromEntries(
      entries.map((entry) => [entry.skillId, entry]),
    ),
    diagnostics,
    ...(args.registry.hostBridgePluginSkillBundle
      ? {
          hostBridgePluginSkillBundle:
            args.registry.hostBridgePluginSkillBundle,
        }
      : {}),
  };
}

const catalogBuildInflight = new Map<string, Promise<AcpSharedSkillCatalog>>();

export function buildAcpSharedSkillCatalog(args: {
  registry: PluginSkillRegistrySnapshot;
  catalogRootDir?: string;
}): Promise<AcpSharedSkillCatalog> {
  const key = JSON.stringify({
    catalogRootDir: normalizeString(args.catalogRootDir),
    entries: args.registry.entries.map((entry) => [
      entry.skillId,
      entry.sourceKind,
      entry.checksum,
    ]),
    hostBridgePluginSkillBundle: args.registry.hostBridgePluginSkillBundle,
  });
  const existing = catalogBuildInflight.get(key);
  if (existing) return existing;
  const promise = buildAcpSharedSkillCatalogImpl(args).finally(() => {
    if (catalogBuildInflight.get(key) === promise) {
      catalogBuildInflight.delete(key);
    }
  });
  catalogBuildInflight.set(key, promise);
  return promise;
}

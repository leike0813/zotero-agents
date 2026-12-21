import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { isHostBridgeCliBuildInputPath } from "./host-bridge-cli-release-governance.mjs";
import { isWorkflowCatalogInput } from "./host-bridge-workflow-catalog";
import {
  hostBridgeSkillGeneratedRoot,
  loadHostBridgeSurfaceDefinitions,
  resolveHostBridgeSurface,
  type HostBridgeSurfaceDefinition,
} from "./host-bridge-surface-model";
import {
  assertHostBridgePublicationScope,
  hostBridgeChannelForVersion,
  hostBridgePublicationTargets,
  resolveHostBridgeChannel,
} from "./host-bridge-release-channels.mjs";

export type HostBridgeReleaseChangePlan = {
  schema: "host-bridge.release-plan.v1";
  changedFiles: string[];
  cliBinaryInputs: boolean;
  installers: boolean;
  surfaces: {
    cliBundle: boolean;
    libraryAgent: boolean;
    librarianProfile: boolean;
  };
  patchCandidates: HostBridgeReleaseChangePlan["surfaces"];
  generatedOnly: string[];
};

export type HostBridgeCliIdentity = {
  schema:
    | "host-bridge.surface-identity.v1"
    | "host-bridge.surface-identity.v2"
    | "host-bridge.surface-identity.v3"
    | "host-bridge.surface-identity.v5"
    | "host-bridge.surface-identity.v6";
  protocol: string;
  cliSchema: string;
  version: string;
  buildFingerprint: string;
  commandCatalogChecksum: string;
};

export type HostBridgeReleaseSetInput = {
  channel?: string;
  sourceCommit: string;
  protocol: string;
  cliSchema: string;
  cli: {
    version: string;
    binariesVersion?: string;
    buildFingerprint: string;
    commandCatalogChecksum: string;
    binaryAggregateSha256: string;
    binariesBuildFingerprint: string;
    binaries: Array<{
      platform: string;
      binary: string;
      sha256: string;
      bytes?: number;
    }>;
  };
  surfaces: Record<
    "cliBundle" | "libraryAgent" | "librarianProfile",
    {
      version: string;
      contentDigest: string;
      repository: string;
      mutableRef?: string;
    }
  >;
};

export type HostBridgeReleaseSet = ReturnType<typeof buildHostBridgeReleaseSet>;

const GENERATED_PREFIXES = [
  "addon/content/host-bridge-skills/",
  "profiles/hermes/zotero-librarian/",
];
const GENERATED_EXACT = new Set([
  "docs/host-bridge-cli.md",
  "releases/host-bridge/release-set.json",
  "skills_src/topic-synthesis/templates/fragments/zotero-bridge-cli.md.j2",
]);

function normalize(path: string) {
  return path.replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

function uniqueSorted(paths: string[]) {
  return [...new Set(paths.map(normalize).filter(Boolean))].sort(
    (left, right) => left.localeCompare(right),
  );
}

function isGenerated(path: string) {
  return (
    GENERATED_EXACT.has(path) ||
    GENERATED_PREFIXES.some((prefix) => path.startsWith(prefix))
  );
}

const PIPELINE_ONLY_PATHS = new Set([
  ".github/workflows/release-host-bridge.yml",
  "scripts/host-bridge/check-zotero-bridge-cli-binary-identity.mjs",
  "scripts/host-bridge/check-plugin-host-bridge-assets.ts",
  "scripts/host-bridge/host-bridge-release-set.ts",
  "scripts/host-bridge/host-bridge-semantic-review-context.ts",
  "scripts/host-bridge/materialize-host-bridge-surfaces.ts",
  "scripts/host-bridge/dispatch-host-bridge-release.ts",
  "scripts/host-bridge/host-bridge-cli-release-governance.mjs",
  "scripts/host-bridge/host-bridge-release-plan.ts",
  "scripts/host-bridge/host-bridge-version-intent.ts",
  "scripts/host-bridge/prepare-host-bridge-release.ts",
  "scripts/host-bridge/render-host-bridge-release-set.ts",
  "scripts/host-bridge/stage-host-bridge-cli-prebuilds.ts",
  "scripts/host-bridge/sync-host-bridge-cli-prebuilds.ts",
]);

export function classifyHostBridgeReleaseChanges(
  changedFiles: string[],
): HostBridgeReleaseChangePlan {
  const files = uniqueSorted(changedFiles).filter(
    (path) =>
      isWorkflowCatalogInput(path) ||
      isHostBridgeCliBuildInputPath(path) ||
      [
        ".github/workflows/release-host-bridge.yml",
        "package.json",
        "contracts/host-bridge/",
        "releases/host-bridge/",
        "rust/zotero-bridge/",
        "skills_src/zotero-bridge-cli/",
        "skills_src/zotero-library-agent/",
        "addon/content/host-bridge-skills/",
        "profiles_src/hermes/zotero-librarian/",
        "profiles/hermes/zotero-librarian/",
        "workflows_builtin/",
        "scripts/host-bridge/",
      ].some((prefix) => path === prefix || path.startsWith(prefix)),
  );
  const sourceFiles = files.filter(
    (path) => !isGenerated(path) && !PIPELINE_ONLY_PATHS.has(path),
  );
  const cliBinaryInputs = files.some(isHostBridgeCliBuildInputPath);
  const installers = sourceFiles.some(
    (path) =>
      path.startsWith("rust/zotero-bridge/scripts/") ||
      path.includes("host-bridge-cli-installer"),
  );
  const cliBundle = sourceFiles.some(
    (path) =>
      path.startsWith("skills_src/zotero-bridge-cli/") ||
      (path.startsWith("scripts/host-bridge/") &&
        !isHostBridgeCliBuildInputPath(path) &&
        !isWorkflowCatalogInput(path)),
  );
  const libraryAgent = sourceFiles.some(
    (path) =>
      isWorkflowCatalogInput(path) ||
      path.startsWith("skills_src/zotero-library-agent/") ||
      path.startsWith("skills_src/zotero-bridge-cli/"),
  );
  const librarianProfile = sourceFiles.some(
    (path) =>
      path.startsWith("profiles_src/hermes/zotero-librarian/") ||
      path === "scripts/host-bridge/render-host-bridge-surfaces.ts",
  );
  const patchCandidates = {
    cliBundle: cliBundle || installers,
    libraryAgent: libraryAgent || installers,
    librarianProfile: librarianProfile || libraryAgent,
  };
  return {
    schema: "host-bridge.release-plan.v1",
    changedFiles: files,
    cliBinaryInputs,
    installers,
    patchCandidates,
    surfaces: cliBinaryInputs
      ? { cliBundle: true, libraryAgent: true, librarianProfile: true }
      : patchCandidates,
    generatedOnly: files.filter(isGenerated),
  };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function buildHostBridgeReleaseSet(input: HostBridgeReleaseSetInput) {
  const channel = resolveHostBridgeChannel(
    input.channel || hostBridgeChannelForVersion(input.cli.version),
  );
  const targets = hostBridgePublicationTargets(channel);
  const surfaceInputs = Object.fromEntries(
    Object.entries(input.surfaces).map(([name, surface]) => [
      name,
      {
        ...surface,
        mutableRef:
          surface.mutableRef || targets[name as keyof typeof input.surfaces],
      },
    ]),
  ) as HostBridgeReleaseSetInput["surfaces"];
  assertHostBridgePublicationScope(channel, targets.ref, {
    channel,
    cli: input.cli,
    surfaces: surfaceInputs,
  });
  if ((input.cli.binariesVersion || input.cli.version) !== input.cli.version) {
    throw new Error(
      "Host Bridge release set requires binaries built with the exact CLI version",
    );
  }
  const expectedPlatforms = [
    "darwin-arm64",
    "darwin-x64",
    "linux-arm",
    "linux-arm64",
    "linux-x64",
    "linux-x86",
    "win32-x64",
  ];
  const actualPlatforms = input.cli.binaries
    .map((entry) => entry.platform)
    .sort((left, right) => left.localeCompare(right));
  if (
    actualPlatforms.length !== expectedPlatforms.length ||
    actualPlatforms.some(
      (platform, index) => platform !== expectedPlatforms[index],
    ) ||
    input.cli.binaries.some(
      (entry) =>
        !entry.sha256 ||
        !Number.isInteger(entry.bytes) ||
        Number(entry.bytes) <= 0,
    )
  ) {
    throw new Error(
      "Host Bridge release set requires the exact seven-platform prebuild with byte counts",
    );
  }
  if (input.cli.binariesBuildFingerprint !== input.cli.buildFingerprint) {
    throw new Error(
      "Host Bridge release set requires a verified prebuild for the current CLI fingerprint",
    );
  }
  const cliIdentity: HostBridgeCliIdentity = {
    schema: "host-bridge.surface-identity.v6",
    protocol: input.protocol,
    cliSchema: input.cliSchema,
    version: input.cli.version,
    buildFingerprint: input.cli.buildFingerprint,
    commandCatalogChecksum: input.cli.commandCatalogChecksum,
  };
  const identityInput = {
    channel,
    protocol: input.protocol,
    cliSchema: input.cliSchema,
    cli: {
      version: input.cli.version,
      buildFingerprint: input.cli.buildFingerprint,
      commandCatalogChecksum: input.cli.commandCatalogChecksum,
      binaryAggregateSha256: input.cli.binaryAggregateSha256,
      binaries: input.cli.binaries.map(
        ({ platform, binary, sha256, bytes }) => ({
          platform,
          binary,
          sha256,
          bytes,
        }),
      ),
    },
    surfaces: surfaceInputs,
  };
  const payloadDigest = `sha256:${sha256(stableJson(identityInput))}`;
  const releaseSetId = `hbrs-${sha256(stableJson(identityInput)).slice(0, 24)}`;
  const surfaces = Object.fromEntries(
    Object.entries(surfaceInputs).map(([name, surface]) => [
      name,
      {
        ...surface,
        immutableTag: `host-bridge/${releaseSetId}`,
        cliIdentity: { ...cliIdentity },
      },
    ]),
  ) as Record<keyof HostBridgeReleaseSetInput["surfaces"], unknown>;
  return {
    schema: "host-bridge.release-set.v4" as const,
    channel,
    releaseSetId,
    status: "planned" as const,
    payloadDigest,
    source: {
      repository: "leike0813/zotero-agents",
      commit: input.sourceCommit,
    },
    protocol: input.protocol,
    cliSchema: input.cliSchema,
    cli: {
      schema: "zotero-bridge-cli-release.v1" as const,
      version: input.cli.version,
      binariesVersion: input.cli.binariesVersion || input.cli.version,
      buildFingerprint: input.cli.buildFingerprint,
      binariesBuildFingerprint: input.cli.binariesBuildFingerprint,
      commandCatalogChecksum: input.cli.commandCatalogChecksum,
      binaryAggregateSha256: input.cli.binaryAggregateSha256,
      binaries: input.cli.binaries.map(
        ({ platform, binary, sha256, bytes }) => ({
          platform,
          binary,
          sha256,
          bytes,
        }),
      ),
      identity: cliIdentity,
      prebuild: {
        verified: true as const,
        branch: "host-bridge-cli-prebuilds" as const,
        buildFingerprint: input.cli.binariesBuildFingerprint,
        binaryAggregateSha256: input.cli.binaryAggregateSha256,
      },
    },
    surfaces,
  };
}

export function verifyHostBridgeReleaseSetSurfaces(
  releaseSet: ReturnType<typeof buildHostBridgeReleaseSet>,
  manifests: Array<{
    releaseSetId: string;
    cliIdentity: HostBridgeCliIdentity;
  }>,
) {
  for (const manifest of manifests) {
    if (manifest.cliIdentity.version !== releaseSet.cli.identity.version) {
      throw new Error("Host Bridge surface CLI version mismatch");
    }
    if (manifest.releaseSetId !== releaseSet.releaseSetId) {
      throw new Error("Host Bridge surface release set id mismatch");
    }
    if (
      manifest.cliIdentity.buildFingerprint !==
      releaseSet.cli.identity.buildFingerprint
    ) {
      throw new Error("Host Bridge surface CLI build fingerprint mismatch");
    }
    if (
      manifest.cliIdentity.commandCatalogChecksum !==
      releaseSet.cli.identity.commandCatalogChecksum
    ) {
      throw new Error("Host Bridge surface command catalog checksum mismatch");
    }
  }
  return true;
}

function listFiles(root: string, relativePath: string): string[] {
  const absolute = join(root, relativePath);
  if (!existsSync(absolute)) return [];
  if (statSync(absolute).isFile()) return [normalize(relativePath)];
  return readdirSync(absolute, { withFileTypes: true })
    .filter((entry) => entry.name !== "__pycache__")
    .flatMap((entry) => listFiles(root, join(relativePath, entry.name)));
}

export function contentDigest(root: string, paths: string[]) {
  const files = uniqueSorted(paths.flatMap((path) => listFiles(root, path)));
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(`${normalize(relative(root, join(root, file)))}\0`);
    hash.update(readFileSync(join(root, file)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

const surfaceDefinitions = loadHostBridgeSurfaceDefinitions();

function resolvedGeneratedSkillRoots(surfaceId: string) {
  const resolved = resolveHostBridgeSurface(surfaceDefinitions, surfaceId);
  const owners = new Map<string, HostBridgeSurfaceDefinition>();
  for (const layer of resolved.lineage) {
    for (const skill of layer.skills) owners.set(skill.id, layer);
  }
  return resolved.skills.map((skill) => {
    const owner = owners.get(skill.id);
    if (!owner)
      throw new Error(`Missing owner for Host Bridge Skill ${skill.id}`);
    return hostBridgeSkillGeneratedRoot(owner, skill).replace(/\\/g, "/");
  });
}

export const HOST_BRIDGE_PUBLIC_CONTENT = {
  cliBundle: [
    ...resolvedGeneratedSkillRoots("zotero-bridge-cli"),
    "rust/zotero-bridge/scripts",
  ],
  libraryAgent: [
    ...resolvedGeneratedSkillRoots("zotero-library-agent"),
    "rust/zotero-bridge/scripts",
  ],
  librarianProfile: ["profiles/hermes/zotero-librarian"],
} as const;

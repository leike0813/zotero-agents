import { joinPath } from "../../../utils/path";
import {
  assertRuntimePathBudget,
  ensureRuntimeDirectory,
  getRuntimePersistencePaths,
  listRuntimeChildren,
  statRuntimePath,
  writeRuntimeTextFile,
} from "../../runtimePersistence";

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function safeSegment(value: unknown, fallback: string) {
  const normalized = normalizeString(value)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
}

function baseName(value: string) {
  return (
    normalizeString(value)
      .replace(/\\/g, "/")
      .split("/")
      .filter(Boolean)
      .pop() || ""
  );
}

export const SKILL_RUN_PREPARED_FILENAME = "prepared-skill-run.json";

export type AcpSkillRunnerWorkspace = {
  requestId: string;
  workspaceDir: string;
  runtimeDir: string;
  auditDir?: string;
  resultDir: string;
  resultJsonPath: string;
  inputManifestPath: string;
};

/** Backend-neutral workspace shape shared by ACP and the Built-in Pi runtime. */
export type SkillRunWorkspace = AcpSkillRunnerWorkspace;

export type AcpSkillRunnerWorkflowWorkspaceIntent = {
  mode: "new" | "reuse";
  workflowRunId: string;
};

type AcpSkillRunnerWorkflowWorkspaceRecord = Pick<
  AcpSkillRunnerWorkspace,
  "workspaceDir"
> & {
  namespaceCountsBySkillId: Map<string, number>;
};

const workflowWorkspacesByRunId = new Map<
  string,
  AcpSkillRunnerWorkflowWorkspaceRecord
>();

function allocateRunnerFileNamespace(args: {
  skillId: string;
  namespaceCountsBySkillId: Map<string, number>;
}) {
  const skillSegment = safeSegment(args.skillId, "skill");
  const index = (args.namespaceCountsBySkillId.get(skillSegment) || 0) + 1;
  args.namespaceCountsBySkillId.set(skillSegment, index);
  return `${skillSegment}.${index}`;
}

function recordExistingNamespace(args: {
  name: string;
  namespaceCountsBySkillId: Map<string, number>;
}) {
  const match = /^(.+)\.(\d+)$/.exec(baseName(args.name));
  if (!match) {
    return;
  }
  const skillSegment = safeSegment(match[1], "skill");
  const index = Math.floor(Number(match[2]));
  if (!Number.isFinite(index) || index <= 0) {
    return;
  }
  const current = args.namespaceCountsBySkillId.get(skillSegment) || 0;
  if (index > current) {
    args.namespaceCountsBySkillId.set(skillSegment, index);
  }
}

async function scanRunnerFileNamespaces(args: { workspaceDir: string }) {
  const namespaceCountsBySkillId = new Map<string, number>();
  for (const parent of [
    joinPath(args.workspaceDir, "result"),
    joinPath(args.workspaceDir, ".audit"),
    joinPath(args.workspaceDir, ".acp"),
  ]) {
    const parentStat = await statRuntimePath(parent);
    if (!parentStat.exists || !parentStat.isDir) {
      continue;
    }
    for (const child of await listRuntimeChildren(parent)) {
      const childStat = await statRuntimePath(child);
      if (!childStat.exists || !childStat.isDir) {
        continue;
      }
      recordExistingNamespace({
        name: child,
        namespaceCountsBySkillId,
      });
    }
  }
  return namespaceCountsBySkillId;
}

async function createWorkspacePaths(args: {
  backendId: string;
  workspaceDir: string;
  fileNamespace: string;
}) {
  const auditDir = joinPath(args.workspaceDir, ".audit", args.fileNamespace);
  const runtimeDir =
    args.backendId === "builtin-pi"
      ? auditDir
      : joinPath(args.workspaceDir, ".acp", args.fileNamespace);
  const resultDir = joinPath(args.workspaceDir, "result", args.fileNamespace);
  const paths = {
    workspaceDir: args.workspaceDir,
    auditDir,
    runtimeDir,
    resultDir,
    resultJsonPath: joinPath(resultDir, "result.json"),
    inputManifestPath: joinPath(auditDir, "input_manifest.json"),
  };
  assertRuntimePathBudget(paths.inputManifestPath);
  assertRuntimePathBudget(
    joinPath(auditDir, SKILL_RUN_PREPARED_FILENAME),
    "file",
    "native",
  );
  assertRuntimePathBudget(paths.resultJsonPath);
  assertRuntimePathBudget(runtimeDir, "directory");
  await ensureRuntimeDirectory(resultDir);
  await ensureRuntimeDirectory(auditDir);
  if (runtimeDir !== auditDir) await ensureRuntimeDirectory(runtimeDir);
  return paths;
}

async function assertReusableWorkspace(args: {
  workflowRunId: string;
  workspaceDir: string;
}) {
  const stat = await statRuntimePath(args.workspaceDir);
  if (!stat.exists || !stat.isDir) {
    throw new Error(
      `ACP workflow workspace is not reusable: workflow_run_id=${args.workflowRunId}`,
    );
  }
}

export async function registerAcpWorkflowWorkspaceForReuse(args: {
  workflowRunId: string;
  workspaceDir: string;
}) {
  const workflowRunId = normalizeString(args.workflowRunId);
  const workspaceDir = normalizeString(args.workspaceDir);
  if (!workflowRunId) {
    throw new Error("ACP workflow workspace restore requires workflow_run_id");
  }
  if (!workspaceDir) {
    throw new Error(
      `ACP workflow workspace restore requires workspaceDir: workflow_run_id=${workflowRunId}`,
    );
  }
  await assertReusableWorkspace({ workflowRunId, workspaceDir });
  workflowWorkspacesByRunId.set(workflowRunId, {
    workspaceDir,
    namespaceCountsBySkillId: await scanRunnerFileNamespaces({ workspaceDir }),
  });
}

export function resetAcpWorkflowWorkspaceRegistryForTests() {
  workflowWorkspacesByRunId.clear();
}

export async function createAcpSkillRunnerWorkspace(args: {
  backendId: string;
  skillId: string;
  requestId?: string;
  workflowId?: string;
  jobId?: string;
  rootDir?: string;
  workflowWorkspace?: AcpSkillRunnerWorkflowWorkspaceIntent;
}) {
  const requestId =
    normalizeString(args.requestId) ||
    `acp-skill-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
  const root =
    normalizeString(args.rootDir) ||
    getRuntimePersistencePaths().acpSkillRunsDir;
  const workflowRunId = normalizeString(args.workflowWorkspace?.workflowRunId);
  if (args.workflowWorkspace?.mode === "reuse") {
    if (!workflowRunId) {
      throw new Error("ACP workflow workspace reuse requires workflow_run_id");
    }
    const existing = workflowWorkspacesByRunId.get(workflowRunId);
    if (!existing) {
      throw new Error(
        `ACP workflow workspace reuse target not found: workflow_run_id=${workflowRunId}`,
      );
    }
    await assertReusableWorkspace({
      workflowRunId,
      workspaceDir: existing.workspaceDir,
    });
    const fileNamespace = allocateRunnerFileNamespace({
      skillId: args.skillId,
      namespaceCountsBySkillId: existing.namespaceCountsBySkillId,
    });
    const paths = await createWorkspacePaths({
      backendId: args.backendId,
      workspaceDir: existing.workspaceDir,
      fileNamespace,
    });
    return {
      requestId,
      ...paths,
    } satisfies AcpSkillRunnerWorkspace;
  }
  const workspaceDir = joinPath(root, safeSegment(requestId, "run"));
  const namespaceCountsBySkillId = new Map<string, number>();
  const fileNamespace = allocateRunnerFileNamespace({
    skillId: args.skillId,
    namespaceCountsBySkillId,
  });
  const paths = await createWorkspacePaths({
    backendId: args.backendId,
    workspaceDir,
    fileNamespace,
  });
  if (args.workflowWorkspace?.mode === "new" && workflowRunId) {
    workflowWorkspacesByRunId.set(workflowRunId, {
      workspaceDir: paths.workspaceDir,
      namespaceCountsBySkillId,
    });
  }
  return {
    requestId,
    ...paths,
  } satisfies AcpSkillRunnerWorkspace;
}

export async function writeAcpSkillRunnerInputManifest(args: {
  workspace: AcpSkillRunnerWorkspace;
  request: unknown;
}) {
  await writeRuntimeTextFile(
    args.workspace.inputManifestPath,
    JSON.stringify(args.request, null, 2),
  );
}

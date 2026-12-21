import { repository } from "../../package.json";
import {
  buildRuntimeCommandLaunchPlan,
  resolveRuntimeCommand,
} from "../platform/command";
import { buildSubprocessEnvironment } from "../platform/env";
import { executeOneShotSubprocess } from "../platform/subprocess";

const GITHUB_HTTPS_PREFIX = "https://github.com/";
const CONFIGURED_REPOSITORY_PREFIX = `git+${GITHUB_HTTPS_PREFIX}`;
const CONFIGURED_REPOSITORY_SUFFIX = ".git";
const RELEASE_REPOSITORY_PATH = repository.url.slice(
  CONFIGURED_REPOSITORY_PREFIX.length,
  -CONFIGURED_REPOSITORY_SUFFIX.length,
);

export const RELEASE_REPOSITORY_URL = `${GITHUB_HTTPS_PREFIX}${RELEASE_REPOSITORY_PATH}`;
const RELEASE_STAR_ENDPOINT = `/user/starred/${RELEASE_REPOSITORY_PATH}`;
const STAR_TIMEOUT_MS = 10_000;

export async function resolveAnnouncementStar(): Promise<
  null | ((signal: AbortSignal) => Promise<boolean>)
> {
  try {
    const resolution = await resolveRuntimeCommand("gh");
    if (!resolution.available || !resolution.resolvedPath) {
      return null;
    }
    const launchPlan = buildRuntimeCommandLaunchPlan({
      command: "gh",
      resolvedCommand: resolution.resolvedPath,
      commandArgs: [
        "api",
        "--hostname",
        "github.com",
        "--method",
        "PUT",
        RELEASE_STAR_ENDPOINT,
      ],
      resolution,
    });
    const environment = buildSubprocessEnvironment({
      ...(launchPlan.environment || {}),
      GH_PROMPT_DISABLED: "1",
      GH_NO_UPDATE_NOTIFIER: "1",
      GIT_TERMINAL_PROMPT: "0",
    });

    return async (signal) => {
      try {
        const result = await executeOneShotSubprocess({
          command: launchPlan.command,
          args: launchPlan.args,
          environment,
          timeoutMs: STAR_TIMEOUT_MS,
          terminationGraceMs: 250,
          outputLimitChars: 0,
          signal,
          hidden: true,
        });
        return result.outcome === "exited" && result.exitCode === 0;
      } catch {
        return false;
      }
    };
  } catch {
    return null;
  }
}

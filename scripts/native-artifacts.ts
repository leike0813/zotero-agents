import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function ensureNativeArchives(
  directory: string,
  repo: string,
  runId: number,
  aggregate: string,
  archives: readonly { file: string; sha256: string }[],
  download = (args: string[], dest: string) => {
    execFileSync("gh", [...args, "--repo", repo, "--dir", dest], {
      stdio: "inherit",
    });
  },
) {
  if (
    !/^[a-f0-9]{64}$/.test(aggregate) ||
    !Number.isSafeInteger(runId) ||
    runId <= 0 ||
    !/^[\w.-]+\/[\w.-]+$/.test(repo)
  )
    throw new Error("Invalid native candidate identity");
  for (const { file } of archives)
    if (!/^[\w.-]+\.(zip|tar\.gz|pdb\.gz)$/.test(file))
      throw new Error("Invalid native archive name");
  const missing = archives.filter(
    ({ file }) => !fs.existsSync(path.join(directory, file)),
  );
  if (!missing.length) return;
  const temp = fs.mkdtempSync(path.join(directory, ".download-"));
  try {
    let dest = path.join(temp, "candidate");
    fs.mkdirSync(dest);
    try {
      download(
        ["run", "download", String(runId), "--name", "native-" + aggregate],
        dest,
      );
    } catch {
      dest = path.join(temp, "release");
      fs.mkdirSync(dest);
      download(
        [
          "release",
          "download",
          "native-" + aggregate,
          ...missing.flatMap(({ file }) => ["--pattern", file]),
        ],
        dest,
      );
    }
    for (const { file, sha256 } of missing) {
      const source = path.join(dest, file);
      if (
        !fs.lstatSync(source).isFile() ||
        createHash("sha256").update(fs.readFileSync(source)).digest("hex") !==
          sha256
      )
        throw new Error("Native archive digest mismatch: " + file);
    }
    for (const { file } of missing)
      fs.linkSync(path.join(dest, file), path.join(directory, file));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

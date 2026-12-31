import { assert } from "chai";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("native artifact Git policy", function () {
  it("rejects an intermediate executable even if removed before the tip", function () {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "za-range-"));
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        [
          "-c",
          "user.name=Test",
          "-c",
          "user.email=test@example.invalid",
          "-c",
          "commit.gpgsign=false",
          ...args,
        ],
        { cwd },
      );
    const check = (...args: string[]) =>
      spawnSync(
        process.execPath,
        [path.resolve("scripts/check-native-git.mjs"), ...args],
        { cwd },
      );
    try {
      git("init", "-q");
      const name = "addon/bin/linux-x64/zotero-bridge";
      fs.mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true });
      fs.writeFileSync(path.join(cwd, name + ".sha256"), "identity");
      git("add", ".");
      git("commit", "-qm", "metadata");
      assert.equal(check().status, 0);
      fs.writeFileSync(path.join(cwd, name), "binary");
      git("add", ".");
      assert.equal(check().status, 1);
      git("commit", "-qm", "candidate");
      git("rm", name);
      git("commit", "-qm", "remove");
      assert.equal(check("HEAD~1").status, 0);
      assert.equal(check("HEAD~2").status, 1);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
});

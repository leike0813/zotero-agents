import { assert } from "chai";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createZipFromNamedFiles } from "../../src/providers/skillrunner/zipTransport";
import { restoreFromXpi } from "../../scripts/restore-native";
import { ensureNativeArchives } from "../../scripts/native-artifacts";

describe("native executable recovery", function () {
  it("recovers expired candidates from release assets and checks archive digests", function () {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "za-archives-"));
    const bytes = Buffer.from("candidate");
    const file = "zotero-bridge-linux-x64.zip";
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    try {
      const restore = (digest: string) =>
        ensureNativeArchives(
          dir,
          "owner/repo",
          123,
          "a".repeat(64),
          [{ file, sha256: digest }],
          (args, dest) => {
            if (args[0] === "run") throw new Error("expired");
            fs.writeFileSync(path.join(dest, file), bytes);
          },
        );
      assert.throws(() => restore("b".repeat(64)));
      assert.isFalse(fs.existsSync(path.join(dir, file)));
      restore(sha256);
      assert.deepEqual(fs.readFileSync(path.join(dir, file)), bytes);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("checks the entire selection before installing and preserves existing files", function () {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "za-native-"));
    try {
      const file = path.join(dir, "plugin.xpi");
      const data = Buffer.from("verified");
      const sha256 = createHash("sha256").update(data).digest("hex");
      const names = [
        "linux-x64/zotero-bridge",
        "win32-x64/zotero-stdio-bridge.exe",
      ];
      for (const name of names)
        fs.mkdirSync(path.dirname(path.join(dir, name)));
      fs.writeFileSync(
        file,
        createZipFromNamedFiles(
          names.map((name) => ({ name: "bin/" + name, data })),
        ),
      );
      const entries = names.map((name) => ({ name, sha256 }));
      assert.throws(() =>
        restoreFromXpi(file, dir, [
          entries[0],
          { ...entries[1], sha256: "0".repeat(64) },
        ]),
      );
      assert.isFalse(fs.existsSync(path.join(dir, names[0])));
      restoreFromXpi(file, dir, entries);
      assert.deepEqual(fs.readFileSync(path.join(dir, names[1])), data);
      if (process.platform !== "win32")
        fs.accessSync(path.join(dir, names[0]), fs.constants.X_OK);
      fs.writeFileSync(path.join(dir, names[0]), "local");
      assert.throws(() => restoreFromXpi(file, dir, entries));
      assert.equal(fs.readFileSync(path.join(dir, names[0]), "utf8"), "local");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

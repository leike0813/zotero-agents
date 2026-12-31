import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readZipArchiveEntries } from "./zip-archive";
import { EXPECTED_PREBUILDS } from "./host-bridge/host-bridge-cli-release-governance.mjs";
import {
  STDIO_BRIDGE_PLATFORM,
  STDIO_BRIDGE_BINARY,
} from "./stdio-bridge/stdio-bridge-build.mjs";

type Entry = { name: string; sha256: string };

export function restoreFromXpi(file: string, root: string, entries: Entry[]) {
  const selectedEntries = new Set(entries.map(({ name }) => "bin/" + name));
  const archive = readZipArchiveEntries(file, { selectedEntries });
  const verified = entries.map(({ name, sha256 }) => {
    const data = archive.selectedEntries.get("bin/" + name);
    if (!data || createHash("sha256").update(data).digest("hex") !== sha256)
      throw new Error("Missing or mismatched native asset: " + name);
    return { name, data };
  });
  for (const { name, data } of verified) {
    const target = path.join(root, name);
    const tmp = fs.mkdtempSync(path.join(path.dirname(target), ".restore-"));
    try {
      const source = path.join(tmp, "binary");
      fs.writeFileSync(source, data, { mode: 0o755, flag: "wx" });
      fs.linkSync(source, target);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

function restore(file?: string) {
  const root = path.resolve("addon/bin");
  const checksum = (name: string) =>
    fs
      .readFileSync(path.join(root, name + ".sha256"), "utf8")
      .trim()
      .split(/\s+/)[0];
  const bridge: Entry[] = [],
    sidecar: Entry[] = [];
  for (const { platform, binary } of EXPECTED_PREBUILDS) {
    const name = platform + "/" + binary;
    bridge.push({ name, sha256: checksum(name) });
    const dir = platform + "/synthesis-sidecar/";
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, dir, "manifest.json"), "utf8"),
    );
    const executable = manifest.files.find(
      (item: { executable: boolean }) => item.executable,
    );
    if (!/^synthesis-sidecar(?:\.exe)?$/.test(executable?.path))
      throw new Error("Invalid executable for " + platform);
    sidecar.push({ name: dir + executable.path, sha256: executable.sha256 });
  }
  const stdio = STDIO_BRIDGE_PLATFORM + "/" + STDIO_BRIDGE_BINARY;
  const groups = [
    {
      id: JSON.parse(
        fs.readFileSync("releases/host-bridge/cli-release.json", "utf8"),
      ).binaryAggregateSha256,
      entries: bridge,
    },
    {
      id: JSON.parse(
        fs.readFileSync("releases/synthesis-sidecar/release-set.json", "utf8"),
      ).prebuild.aggregate,
      entries: sidecar,
    },
    {
      id: checksum(stdio),
      entries: [{ name: stdio, sha256: checksum(stdio) }],
    },
  ];
  const missing = groups
    .map(({ id, entries }) => ({
      id,
      entries: entries.filter(
        ({ name }) => !fs.existsSync(path.join(root, name)),
      ),
    }))
    .filter((group) => group.entries.length);
  if (!missing.length) return;
  if (file)
    return restoreFromXpi(
      file,
      root,
      missing.flatMap((group) => group.entries),
    );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "za-native-"));
  try {
    const download = (tag: string, name: string) => {
      const dest = path.join(tmp, tag + "-" + name);
      execFileSync(
        "gh",
        [
          "release",
          "download",
          ...(tag ? [tag] : []),
          "--repo",
          "leike0813/zotero-agents",
          "--pattern",
          name,
          "--output",
          dest,
        ],
        { stdio: "inherit" },
      );
      return dest;
    };
    const { version } = JSON.parse(fs.readFileSync("package.json", "utf8"));
    if (!/^[0-9]+\.[0-9]+\.[0-9]+[a-zA-Z0-9.+-]*$/.test(version))
      throw new Error("Invalid plugin version");
    let xpi;
    for (const tag of ["v" + version, ""]) {
      try {
        xpi = download(tag, "zotero-agents.xpi");
        break;
      } catch {
        console.warn("Plugin XPI unavailable:", tag || "latest");
      }
    }
    const failures: unknown[] = [];
    for (const { id, entries } of missing) {
      try {
        if (xpi) {
          try {
            restoreFromXpi(xpi, root, entries);
            continue;
          } catch (error) {
            console.warn("Cannot restore from plugin XPI:", error);
          }
        }
        if (!/^[a-f0-9]{64}$/.test(id))
          throw new Error("Invalid component identity");
        restoreFromXpi(download("native-" + id, "native.zip"), root, entries);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length)
      throw new AggregateError(failures, "Native recovery incomplete");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  restore(process.argv[2]);

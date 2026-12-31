import { execFileSync } from "node:child_process";

const [base, head = "HEAD"] = process.argv.slice(2);
const paths = ["addon/bin", "sets", "symbols"];
const args = base
  ? [
      "log",
      "--full-history",
      "-m",
      "--no-renames",
      "--diff-filter=AMT",
      "--name-only",
      "--format=",
      "-z",
      base + ".." + head,
    ]
  : ["ls-files", "-z"];
const files = execFileSync("git", [...args, "--", ...paths], {
  encoding: "utf8",
  maxBuffer: 32 << 20,
});
const blocked = new Set(
  files
    .split("\0")
    .filter(
      (file) =>
        /^addon\/bin\/[^/]+\/(?:zotero-(?:stdio-|acp-)?bridge|synthesis-sidecar\/synthesis-sidecar)(?:\.exe)?$/.test(
          file,
        ) || /\.(?:tar\.gz|zip|pdb(?:\.gz)?|xpi)$/i.test(file),
    ),
);
if (blocked.size) {
  console.error("Native artifacts cannot be tracked:", ...blocked);
  process.exitCode = 1;
}

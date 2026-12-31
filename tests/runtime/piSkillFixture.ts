import fs from "node:fs/promises";
import path from "node:path";

export async function writePiSkill(
  root: string,
  id: string,
  body: string,
  description = "",
) {
  const dir = path.join(root, "skills", id);
  await fs.mkdir(path.join(dir, "assets"), { recursive: true });
  await fs.writeFile(
    path.join(dir, "SKILL.md"),
    [
      "---",
      "name: " + id,
      "description: " + JSON.stringify(description),
      "---",
      body,
    ].join("\n"),
  );
  await fs.writeFile(
    path.join(dir, "assets", "runner.json"),
    JSON.stringify({
      id,
      description: "WRONG RUNNER DESCRIPTION",
      execution_modes: ["auto"],
      schemas: { output: "assets/output.schema.json" },
    }),
  );
  await fs.writeFile(
    path.join(dir, "assets", "output.schema.json"),
    '{"type":"object"}',
  );
  await fs.writeFile(path.join(dir, "assets", "guide.txt"), "package guide");
  return dir;
}

import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = path.resolve(here, "..", "..");
export const CONTENT_ROOT = path.join(REPO_ROOT, "addon", "content");
export const ANNOTATION_SOURCE_ROOT = path.join(
  REPO_ROOT,
  "src",
  "modules",
  "harness",
  "annotation",
);
export const OUTPUT_ROOT = path.join(REPO_ROOT, ".scaffold", "ui-annotation");
export const FIXTURE_ROOT = path.join(
  REPO_ROOT,
  "tests",
  "fixtures",
  "ui-annotation",
);

/** Deterministic namespace for comment identities of one annotation workspace. */
export const IDENTITY_NAMESPACE = "9f2c1a54-6d3b-4c8e-9a17-5b0d7e4f2a61";

export const ANNOTATION_LOCALES = ["en-US", "zh-CN"] as const;

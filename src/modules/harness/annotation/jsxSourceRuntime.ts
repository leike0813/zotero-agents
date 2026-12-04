import type { VNode } from "preact";
import { Fragment, jsx, jsxs } from "preact/jsx-runtime";

export { Fragment };

type JsxSource = {
  fileName?: string;
  lineNumber?: number;
  columnNumber?: number;
};

const SOURCE_ROOT_GLOBAL = "__ZS_ANNOTATION_SOURCE_ROOT__";

let moduleSourceRoot = "";

function currentSourceRoot(): string {
  const globalRoot = (globalThis as Record<string, unknown>)[
    SOURCE_ROOT_GLOBAL
  ];
  if (typeof globalRoot === "string" && globalRoot) {
    return globalRoot;
  }
  return moduleSourceRoot;
}

/**
 * The annotation bundle and the surface bundle are separate bundles, so the
 * root is published on globalThis as well as in this module.
 */
export function setAnnotationSourceRoot(root: string): void {
  moduleSourceRoot = String(root || "")
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
  (globalThis as Record<string, unknown>)[SOURCE_ROOT_GLOBAL] =
    moduleSourceRoot;
}

export function relativizeSourcePath(fileName: string): string {
  const normalized = String(fileName || "").replace(/\\/g, "/");
  const root = currentSourceRoot();
  if (root && normalized.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
    return normalized.slice(root.length + 1);
  }
  const packageIndex = normalized.lastIndexOf("/packages/");
  if (packageIndex >= 0) {
    return normalized.slice(packageIndex + 1);
  }
  const srcIndex = normalized.lastIndexOf("/src/");
  if (srcIndex >= 0) {
    return normalized.slice(srcIndex + 1);
  }
  const slashIndex = normalized.lastIndexOf("/");
  return slashIndex >= 0 ? normalized.slice(slashIndex + 1) : normalized;
}

export function formatSourceAttribute(
  fileName: string,
  line: number,
  column: number,
): string {
  return `${relativizeSourcePath(fileName)}:${line}:${column}`;
}

/**
 * Drop-in replacement for preact/jsx-dev-runtime's jsxDEV that stamps the
 * authoring source location onto host elements.
 */
export function jsxDEV(
  type: unknown,
  props: Record<string, unknown> | null,
  key: unknown,
  isStaticChildren: boolean,
  source: JsxSource | undefined,
  self?: unknown,
): VNode {
  let nextProps = props;
  if (
    typeof type === "string" &&
    source &&
    props &&
    !("data-zs-src" in props) &&
    typeof source.fileName === "string" &&
    source.fileName
  ) {
    nextProps = {
      ...props,
      "data-zs-src": formatSourceAttribute(
        source.fileName,
        Number(source.lineNumber ?? 0),
        Number(source.columnNumber ?? 0),
      ),
    };
  }
  void self;
  const create = (isStaticChildren ? jsxs : jsx) as unknown as (
    type: unknown,
    props: Record<string, unknown> | null,
    key: unknown,
  ) => VNode;
  return create(type, nextProps, key);
}

import { computeAnchor, queryElements } from "./anchorStamper";

export const SOURCE_ATTRIBUTE = "data-zs-src";

export type SourceLocation = {
  file: string;
  line: number;
  column: number;
};

export type SourcePrecision = "exact" | "nearest-ancestor" | "structural";

export type ResolvedSource = {
  anchor: string;
  precision: SourcePrecision;
  location: SourceLocation | null;
  fallbackAnchor: string | null;
  structuralPath: string;
  textSample: string;
};

export function parseSourceAttribute(
  value: string | null | undefined,
): SourceLocation | null {
  if (!value) {
    return null;
  }
  const match = /^(.*):(\d+):(\d+)$/.exec(value);
  if (!match || !match[1]) {
    return null;
  }
  return {
    file: match[1],
    line: Number(match[2]),
    column: Number(match[3]),
  };
}

function textSampleOf(element: Element): string {
  return (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function anchorOf(element: Element, root: Element): string {
  return element.getAttribute("data-zs-anchor") || computeAnchor(element, root);
}

export function resolveElementSource(
  element: Element,
  root: Element,
): ResolvedSource {
  const anchor = anchorOf(element, root);
  const structuralPath = computeAnchor(element, root) || anchor;
  const own = parseSourceAttribute(element.getAttribute(SOURCE_ATTRIBUTE));
  if (own) {
    return {
      anchor,
      precision: "exact",
      location: own,
      fallbackAnchor: null,
      structuralPath,
      textSample: textSampleOf(element),
    };
  }

  let ancestor: Element | null = element.parentElement;
  while (ancestor && ancestor !== root) {
    const location = parseSourceAttribute(
      ancestor.getAttribute(SOURCE_ATTRIBUTE),
    );
    if (location) {
      return {
        anchor,
        precision: "nearest-ancestor",
        location,
        fallbackAnchor: anchorOf(ancestor, root),
        structuralPath,
        textSample: textSampleOf(element),
      };
    }
    ancestor = ancestor.parentElement;
  }

  return {
    anchor,
    precision: "structural",
    location: null,
    fallbackAnchor: null,
    structuralPath,
    textSample: textSampleOf(element),
  };
}

/** Source resolution for every stamped element, keyed by anchor. */
export function buildSourceMap(root: Element): Record<string, ResolvedSource> {
  const map: Record<string, ResolvedSource> = {};
  for (const element of queryElements(root, "[data-zs-anchor]")) {
    const resolved = resolveElementSource(element, root);
    if (resolved.anchor) {
      map[resolved.anchor] = resolved;
    }
  }
  return map;
}

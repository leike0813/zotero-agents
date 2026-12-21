import { JSDOM } from "jsdom";

export type AssetKind =
  | "script"
  | "style"
  | "image"
  | "frame"
  | "font"
  | "other";

export type AssetMapper = (url: string, kind: AssetKind) => string | null;

export type RewriteHtmlInput = {
  html: string;
  mapAsset: AssetMapper;
  /** Script URLs injected before vendor scripts and the surface bundle. */
  injectedScripts: string[];
  /** File name of the surface bundle script inside the source page. */
  bundleAssetName: string;
  /** Original iframe src -> generated page path. */
  frameRewrites?: Record<string, string>;
};

export type RewriteHtmlResult = {
  html: string;
  warnings: string[];
  scripts: string[];
};

export type RewriteCssResult = {
  css: string;
  unmapped: string[];
};

function basename(url: string): string {
  const clean = url.split("?")[0].split("#")[0];
  const index = clean.lastIndexOf("/");
  return index >= 0 ? clean.slice(index + 1) : clean;
}

/**
 * Rewrites one surface page for standalone annotation use: assets are mapped
 * into the page's own assets directory, iframe sources can be pointed at
 * generated sibling pages, and scripts are re-appended in a deterministic
 * order (fixtures, page config, annotation host, vendor, surface bundle).
 */
export function rewriteSurfaceHtml(input: RewriteHtmlInput): RewriteHtmlResult {
  const dom = new JSDOM(input.html);
  const doc = dom.window.document;
  const warnings: string[] = [];

  for (const element of Array.from(doc.querySelectorAll("link[href]"))) {
    const href = element.getAttribute("href") ?? "";
    const rel = (element.getAttribute("rel") ?? "").toLowerCase();
    const kind: AssetKind = rel.includes("stylesheet") ? "style" : "other";
    const mapped = input.mapAsset(href, kind);
    if (mapped === null) {
      element.remove();
      continue;
    }
    element.setAttribute("href", mapped);
  }

  for (const element of Array.from(doc.querySelectorAll("img[src]"))) {
    const mapped = input.mapAsset(element.getAttribute("src") ?? "", "image");
    if (mapped === null) {
      element.remove();
      continue;
    }
    element.setAttribute("src", mapped);
  }

  for (const element of Array.from(
    doc.querySelectorAll("source[src], video[src], audio[src]"),
  )) {
    const mapped = input.mapAsset(element.getAttribute("src") ?? "", "other");
    if (mapped === null) {
      element.remove();
      continue;
    }
    element.setAttribute("src", mapped);
  }

  for (const element of Array.from(doc.querySelectorAll("iframe[src]"))) {
    const src = element.getAttribute("src") ?? "";
    const rewritten =
      input.frameRewrites?.[src] ?? input.mapAsset(src, "frame");
    if (rewritten === null || rewritten === undefined) {
      element.remove();
      continue;
    }
    element.setAttribute("src", rewritten);
  }

  const scriptSources: string[] = [];
  for (const element of Array.from(doc.querySelectorAll("script[src]"))) {
    scriptSources.push(element.getAttribute("src") ?? "");
    element.remove();
  }

  let bundleIndex = scriptSources.findIndex(
    (src) => basename(src) === input.bundleAssetName,
  );
  if (bundleIndex < 0) {
    warnings.push(
      `surface bundle ${input.bundleAssetName} not found in source html; using the last script`,
    );
    bundleIndex = scriptSources.length - 1;
  }

  const vendor: string[] = [];
  scriptSources.forEach((src, index) => {
    if (index === bundleIndex) {
      return;
    }
    const mapped = input.mapAsset(src, "script");
    if (mapped === null) {
      warnings.push(`dropped script ${src}`);
      return;
    }
    vendor.push(mapped);
  });

  const bundleSource = bundleIndex >= 0 ? scriptSources[bundleIndex] : "";
  const mappedBundle = bundleSource
    ? input.mapAsset(bundleSource, "script")
    : null;
  if (bundleSource && mappedBundle === null) {
    warnings.push(`dropped bundle script ${bundleSource}`);
  }

  const ordered = [
    ...input.injectedScripts,
    ...vendor,
    ...(mappedBundle ? [mappedBundle] : []),
  ];

  const body = doc.body ?? doc.createElement("body");
  if (!doc.body) {
    doc.documentElement.append(body);
  }
  for (const src of ordered) {
    const script = doc.createElement("script");
    script.setAttribute("src", src);
    body.append(script);
  }

  return { html: dom.serialize(), warnings, scripts: ordered };
}

/** Rewrites url() references inside a stylesheet. */
export function rewriteCssUrls(
  css: string,
  mapAsset: AssetMapper,
): RewriteCssResult {
  const unmapped: string[] = [];
  const next = css.replace(
    /url\(\s*(['"]?)([^'")]+)\1\s*\)/g,
    (match: string, _quote: string, rawUrl: string) => {
      const url = rawUrl.trim();
      if (url.startsWith("data:") || url.startsWith("#")) {
        return match;
      }
      const kind: AssetKind = /\.(woff2?|ttf|otf|eot)$/i.test(url)
        ? "font"
        : "other";
      const mapped = mapAsset(url, kind);
      if (mapped === null) {
        unmapped.push(url);
        return match;
      }
      return `url(${mapped})`;
    },
  );
  return { css: next, unmapped };
}

import { deriveAnchorUuid, isCommentUuid } from "./identityDerivation";

export const ANCHOR_ATTRIBUTE = "data-zs-anchor";
export const COMMENT_ID_ATTRIBUTE = "data-od-comment-id";
export const ANNOTATION_IGNORE_ATTRIBUTE = "data-zs-annotation-ignore";

const EXCLUDED_TAGS = new Set([
  "html",
  "head",
  "body",
  "base",
  "link",
  "meta",
  "noscript",
  "script",
  "style",
  "template",
  "title",
]);

const STABLE_ATTRIBUTES = [
  "data-role",
  "data-tab",
  "data-surface",
  "data-key",
  "data-panel",
  "data-region",
  "data-testid",
  "name",
];

const GENERATED_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Elements under `root` matching `selector`.
 *
 * The Zotero typings widen query results to `Node | null`, so the result is
 * narrowed here once instead of at every call site.
 */
export function queryElements(root: Element, selector: string): Element[] {
  return Array.from(root.querySelectorAll(selector) as unknown as Element[]);
}

export function isAnnotatableElement(element: Element): boolean {
  if (EXCLUDED_TAGS.has(element.tagName.toLowerCase())) {
    return false;
  }
  if (element.hasAttribute(ANNOTATION_IGNORE_ATTRIBUTE)) {
    return false;
  }
  return !element.closest(`[${ANNOTATION_IGNORE_ATTRIBUTE}]`);
}

function isGeneratedId(id: string): boolean {
  return id.startsWith("cmt:") || GENERATED_ID_PATTERN.test(id);
}

function segmentFor(element: Element): string {
  let segment = element.tagName.toLowerCase();
  const id = element.getAttribute("id");
  if (id && !isGeneratedId(id)) {
    segment += `#${id}`;
  }
  for (const attribute of STABLE_ATTRIBUTES) {
    const value = element.getAttribute(attribute);
    if (value) {
      segment += `[${attribute}=${value}]`;
    }
  }
  return segment;
}

/**
 * Structural anchor from the surface root down to the element.
 *
 * The anchor depends on tag names, stable identifying attributes and sibling
 * occurrence only, so text and style edits keep the anchor (and therefore the
 * comment identity) stable.
 */
export function computeAnchor(element: Element, root: Element): string {
  if (element === root) {
    return "";
  }
  const segments: string[] = [];
  let current: Element | null = element;
  while (current && current !== root) {
    const parent: Element | null = current.parentElement;
    if (!parent) {
      return "";
    }
    const base = segmentFor(current);
    let occurrence = 0;
    for (const sibling of Array.from(parent.children)) {
      if (segmentFor(sibling) === base) {
        occurrence += 1;
      }
      if (sibling === current) {
        break;
      }
    }
    segments.unshift(`${base}:${occurrence}`);
    current = parent;
  }
  return current === root ? segments.join("/") : "";
}

export type StampOptions = {
  root: Element;
  namespace: string;
  /** anchor -> identity harvested from a previous generation of the page. */
  adopted?: Record<string, string>;
};

export type StampResult = {
  anchors: string[];
  identities: Record<string, string>;
  minted: number;
  reused: number;
  adopted: number;
};

function claimsFromAdopted(adopted: Record<string, string> | undefined) {
  const claims = new Map<string, string>();
  for (const [anchor, uuid] of Object.entries(adopted ?? {})) {
    if (isCommentUuid(uuid) && !claims.has(uuid)) {
      claims.set(uuid, anchor);
    }
  }
  return claims;
}

function claimsFromDom(root: Element) {
  const claims = new Map<string, string>();
  for (const element of queryElements(root, `[${COMMENT_ID_ATTRIBUTE}]`)) {
    const uuid = element.getAttribute(COMMENT_ID_ATTRIBUTE);
    const anchor = element.getAttribute(ANCHOR_ATTRIBUTE);
    if (uuid && anchor && isCommentUuid(uuid) && !claims.has(uuid)) {
      claims.set(uuid, anchor);
    }
  }
  return claims;
}

function usableIdentity(
  uuid: string | null | undefined,
  anchor: string,
  claims: Map<string, string>,
): uuid is string {
  if (!uuid || !isCommentUuid(uuid)) {
    return false;
  }
  const owner = claims.get(uuid);
  return owner === undefined || owner === anchor;
}

function stampElements(
  elements: Element[],
  options: StampOptions,
  claims: Map<string, string>,
): StampResult {
  const anchors: string[] = [];
  const identities: Record<string, string> = {};
  const seenAnchors = new Map<string, number>();
  let minted = 0;
  let reused = 0;
  let adopted = 0;

  for (const element of elements) {
    let anchor = computeAnchor(element, options.root);
    if (!anchor) {
      continue;
    }
    const seen = seenAnchors.get(anchor) ?? 0;
    seenAnchors.set(anchor, seen + 1);
    if (seen > 0) {
      anchor = `${anchor}~${seen + 1}`;
    }

    const previous = element.getAttribute(COMMENT_ID_ATTRIBUTE);
    const adoptedIdentity = options.adopted?.[anchor];
    let uuid: string;
    if (usableIdentity(adoptedIdentity, anchor, claims)) {
      uuid = adoptedIdentity;
      adopted += 1;
    } else if (usableIdentity(previous, anchor, claims)) {
      uuid = previous;
      adopted += 1;
    } else {
      let salt = 0;
      uuid = deriveAnchorUuid(options.namespace, anchor, salt);
      while (claims.has(uuid) && salt < 64) {
        salt += 1;
        uuid = deriveAnchorUuid(options.namespace, anchor, salt);
      }
      minted += 1;
    }

    element.setAttribute(ANCHOR_ATTRIBUTE, anchor);
    element.setAttribute(COMMENT_ID_ATTRIBUTE, uuid);
    claims.set(uuid, anchor);
    anchors.push(anchor);
    identities[anchor] = uuid;
    if (previous === uuid) {
      reused += 1;
    }
  }

  return { anchors, identities, minted, reused, adopted };
}

/** Full stamping pass over the surface root. */
export function stampAnchors(options: StampOptions): StampResult {
  const elements = queryElements(options.root, "*").filter(
    isAnnotatableElement,
  );
  return stampElements(elements, options, claimsFromAdopted(options.adopted));
}

/** Stamps nodes added after the initial pass without renumbering existing nodes. */
export function observeAnchors(
  options: StampOptions & { onStamp?: (result: StampResult) => void },
): { disconnect: () => void } {
  const view = options.root.ownerDocument?.defaultView as
    | (Window & typeof globalThis)
    | null
    | undefined;
  const Observer =
    view?.MutationObserver ??
    (globalThis as { MutationObserver?: typeof MutationObserver })
      .MutationObserver;
  if (!Observer) {
    return { disconnect: () => undefined };
  }
  const observer = new Observer((records) => {
    const added: Element[] = [];
    for (const record of records) {
      for (const node of Array.from(record.addedNodes) as unknown as Node[]) {
        if (!node || node.nodeType !== 1) {
          continue;
        }
        const element = node as Element;
        added.push(element, ...queryElements(element, "*"));
      }
    }
    const candidates = added.filter(isAnnotatableElement);
    if (candidates.length === 0) {
      return;
    }
    const claims = claimsFromAdopted(options.adopted);
    for (const [uuid, anchor] of claimsFromDom(options.root)) {
      if (!claims.has(uuid)) {
        claims.set(uuid, anchor);
      }
    }
    const result = stampElements(candidates, options, claims);
    options.onStamp?.(result);
  });
  observer.observe(options.root, { childList: true, subtree: true });
  return {
    disconnect: () => {
      observer.disconnect();
    },
  };
}

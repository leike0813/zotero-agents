import { observeAnchors, queryElements, stampAnchors } from "./anchorStamper";
import type { AnnotationPageFixtures } from "./fixtureTypes";
import { setAnnotationSourceRoot } from "./jsxSourceRuntime";
import { buildSourceMap, type ResolvedSource } from "./sourceMap";
import {
  createAnnotationStaticHost,
  type AnnotationBridgeSpec,
  type AnnotationChildSurface,
  type AnnotationStaticHost,
} from "./staticHost";

export type AnnotationPageConfig = {
  surface: string;
  fixtures: AnnotationPageFixtures;
  namespace: string;
  bridges?: AnnotationBridgeSpec[];
  messageTypes?: string[];
  children?: AnnotationChildSurface[];
  adopted?: Record<string, string>;
  sourceRoot?: string;
  locale?: string;
  rootSelector?: string;
  /** Embedded child pages leave hosting to the page that embeds them. */
  selfHost?: boolean;
};

export type AnnotationPageCollection = {
  identities: Record<string, string>;
  sourceMap: Record<string, ResolvedSource>;
};

export type AnnotationPageApi = {
  host: AnnotationStaticHost | null;
  /** Reads the stamped anchors, identities and source map from the live DOM. */
  collect: () => AnnotationPageCollection;
  stop: () => void;
};

/**
 * Starts the in-page host and the anchor/identity stamper for one generated
 * annotation page.
 */
export function bootstrapAnnotationPage(
  config: AnnotationPageConfig,
  win: Window & typeof globalThis = globalThis.window,
): AnnotationPageApi {
  if (config.sourceRoot) {
    setAnnotationSourceRoot(config.sourceRoot);
  }
  const host =
    config.selfHost === false
      ? null
      : createAnnotationStaticHost({
          surface: config.surface,
          fixtures: config.fixtures,
          bridges: config.bridges,
          messageTypes: config.messageTypes,
          children: config.children,
          window: win,
          locale: config.locale,
        });
  host?.start();

  const root =
    win.document.querySelector(config.rootSelector ?? "body") ??
    win.document.body;
  const stampOptions = {
    root,
    namespace: config.namespace,
    adopted: config.adopted,
  };
  stampAnchors(stampOptions);
  const observer = observeAnchors(stampOptions);

  const collect = (): AnnotationPageCollection => {
    const identities: Record<string, string> = {};
    for (const element of queryElements(root, "[data-zs-anchor]")) {
      const anchor = element.getAttribute("data-zs-anchor");
      const uuid = element.getAttribute("data-od-comment-id");
      if (anchor && uuid) {
        identities[anchor] = uuid;
      }
    }
    return { identities, sourceMap: buildSourceMap(root) };
  };

  const api: AnnotationPageApi = {
    host,
    collect,
    stop() {
      observer.disconnect();
      host?.stop();
    },
  };
  (win as unknown as Record<string, unknown>).__zsAnnotation = api;
  return api;
}

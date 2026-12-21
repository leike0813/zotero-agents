import {
  bootstrapAnnotationPage,
  type AnnotationPageConfig,
} from "./annotationPage";

const config = (globalThis as Record<string, unknown>)
  .__ZS_ANNOTATION_PAGE__ as AnnotationPageConfig | undefined;

/**
 * Generated child pages are opened with this marker by the page that embeds
 * them; the embedding page hosts them exactly like the real host does.
 */
const EMBEDDED_PATTERN = /[?&]zs-annotation-embedded=1(?:&|$)/;

if (config) {
  const search = String(
    (globalThis as { location?: { search?: string } }).location?.search ?? "",
  );
  bootstrapAnnotationPage({
    ...config,
    selfHost: config.selfHost ?? !EMBEDDED_PATTERN.test(search),
  });
}

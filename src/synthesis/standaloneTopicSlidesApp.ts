import { Fragment, h, render } from "preact";
import { useEffect, useState } from "preact/hooks";

import {
  SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES,
  formatSynthesisWorkbenchMessage,
} from "../shared/synthesisWorkbenchI18nContract";
import type { SynthesisWorkbenchTopicSlidesExportEnvelope } from "../shared/synthesisWorkbenchWireContract";
import {
  DigestModal,
  type DigestModalState,
} from "./components/reader/DigestModal";
import {
  narrowReaderConcepts,
  narrowStandaloneDigests,
  narrowTopicDetail,
  type ReaderConceptsProjection,
  type ReaderDigestResultView,
  type ReaderEvidenceRow,
  type TopicDetailProjection,
} from "./components/reader/narrowing";
import { TopicSlidesView } from "./components/reader/slides/TopicSlidesView";
import type { ReaderText } from "./components/reader/values";

function StandaloneTopicSlidesShell(props: {
  detail: TopicDetailProjection;
  concepts: ReaderConceptsProjection;
  digestsByKey?: Record<string, ReaderDigestResultView>;
  t: ReaderText;
}) {
  const { detail, concepts, digestsByKey, t } = props;
  const [digest, setDigest] = useState<DigestModalState | null>(null);

  const openDigest = (row: ReaderEvidenceRow) => {
    const found = row.standaloneDigestKeys
      .map((key) => digestsByKey?.[key])
      .find(Boolean);
    setDigest({
      evidence: row,
      loading: false,
      result:
        found ||
        ({
          ok: false,
          status: t("synthesis-standalone-digest-unavailable"),
          markdown: "",
          sourceChanged: false,
        } as const),
    });
  };

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && digest) {
        event.preventDefault();
        setDigest(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [digest]);

  return h(
    Fragment,
    null,
    h(TopicSlidesView, {
      detail,
      concepts,
      standalone: true,
      pendingCommands: [],
      t,
      onAction: () => {},
      onOpenDigest: openDigest,
    }),
    digest
      ? h(DigestModal, {
          t,
          concepts,
          state: digest,
          onClose: () => setDigest(null),
        })
      : null,
  );
}

export function mountStandaloneTopicSlides(
  root: HTMLElement,
  envelope: SynthesisWorkbenchTopicSlidesExportEnvelope,
) {
  const detail = narrowTopicDetail(
    envelope.topicDetail,
    Number(envelope.libraryId) || 1,
  );
  if (!detail) return () => {};
  const addedBodyClass =
    typeof document !== "undefined" &&
    document.body &&
    !document.body.classList.contains("synthesis-standalone-slides-export");
  if (addedBodyClass) {
    document.body.classList.add("synthesis-standalone-slides-export");
  }
  root.classList.add("standalone-topic-slides-export-root");
  const messages = {
    ...SYNTHESIS_WORKBENCH_DEFAULT_MESSAGES,
    ...envelope.i18n?.messages,
  };
  const t: ReaderText = (key, args) =>
    formatSynthesisWorkbenchMessage(messages[key], args);
  const concepts = narrowReaderConcepts(envelope.concepts);
  const digestsByKey = narrowStandaloneDigests(envelope.digestsByKey);

  render(
    h(StandaloneTopicSlidesShell, {
      detail,
      concepts,
      digestsByKey,
      t,
    }),
    root,
  );

  const dispose = () => {
    render(null, root);
    root.classList.remove("standalone-topic-slides-export-root");
    if (addedBodyClass && typeof document !== "undefined") {
      document.body?.classList.remove("synthesis-standalone-slides-export");
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", dispose);
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", dispose);
  }
  return dispose;
}

const envelope =
  typeof window === "undefined"
    ? undefined
    : (
        window as Window & {
          __zoteroSkillsSynthesisTopicSlidesExport?: SynthesisWorkbenchTopicSlidesExportEnvelope;
        }
      ).__zoteroSkillsSynthesisTopicSlidesExport;
const root =
  typeof document === "undefined" ? null : document.getElementById("app");
if (root && envelope) mountStandaloneTopicSlides(root, envelope);

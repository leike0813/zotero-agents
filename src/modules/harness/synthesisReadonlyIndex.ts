import type { SynthesisClient } from "../../../packages/synthesis-contracts/src/index";
import { SYNTHESIS_WORKBENCH_INDEX_PAGE_SIZE as pageSize } from "../../shared/synthesisWorkbenchWireContract";
import { synthesisIndexHasNextPage } from "../synthesis/uiModel";
import type {
  SynthesisUiRegistryRow,
  SynthesisUiState,
  SynthesisUiSnapshotInput,
} from "../synthesis/uiModel";
import {
  toSynthesisUiSnapshotInput,
  toSynthesisWorkbenchReadState,
} from "../synthesisClient/workbenchUiAdapter";

async function hydrateExpanded(
  client: SynthesisClient,
  state: SynthesisUiState,
  rows: SynthesisUiRegistryRow[],
  basis: string | undefined,
) {
  const refs = rows
    .filter(
      (row) =>
        row.references === undefined &&
        row.reference_count &&
        (state.registry.scope === "referenced" ||
          state.registry.expandedSourceRefs.includes(row.paper_ref)),
    )
    .map((row) => row.paper_ref);
  const details = new Map<string, SynthesisUiRegistryRow>();
  for (let i = 0; i < refs.length; i += 25) {
    const result = await client.workbench.readSurface({
      surface: "index",
      state: toSynthesisWorkbenchReadState(state, {
        indexProjection: "references",
        indexSourceRefs: refs.slice(i, i + 25),
        indexExpectedBasis: basis,
      }),
    });
    for (const row of toSynthesisUiSnapshotInput(result).registry?.rows ?? [])
      details.set(row.paper_ref, row);
  }
  return rows.map((row) => {
    const detail = details.get(row.paper_ref);
    return detail
      ? {
          ...row,
          reference_count: detail.reference_count,
          references: detail.references,
        }
      : row;
  });
}

// Retain only the visible page. An immutable snapshot makes a bounded rescan
// sufficient to locate any other page without retaining the full directory.
export async function* readHarnessIndexPage(
  client: SynthesisClient,
  state: SynthesisUiState,
  pageIndex: number,
  knownTotal: number | null,
  current: () => boolean,
  cached?: SynthesisUiSnapshotInput,
) {
  if (cached?.registry?.window && cached.registry.rows) {
    const rows = await hydrateExpanded(
      client,
      state,
      cached.registry.rows,
      undefined,
    );
    yield {
      libraryId: cached.libraryId,
      registry: { ...cached.registry, window: cached.registry.window, rows },
    };
    return;
  }
  let cursor = "";
  let basis: string | undefined;
  let count = 0;
  let publishedHasNext = false;
  const offset = pageIndex * pageSize;
  const rows: SynthesisUiRegistryRow[] = [];
  const read = (options: Parameters<typeof toSynthesisWorkbenchReadState>[1]) =>
    client.workbench.readSurface({
      surface: "index",
      state: toSynthesisWorkbenchReadState(state, {
        indexExpectedBasis: basis,
        ...options,
      }),
    });
  while (current()) {
    const matches = await read({
      indexProjection: "matches",
      indexCursor: cursor,
      indexLimit: 25,
    });
    if (!current()) return;
    const page = matches.registry.page;
    if (
      !page ||
      (basis && page.basis !== basis) ||
      (page.hasMore && (!page.nextCursor || page.nextCursor === cursor))
    ) {
      throw new Error("Invalid Index page continuation");
    }
    basis = page.basis;
    const refs =
      matches.registry.matchedSourceRefs ??
      matches.registry.rows.map((row) => row.paper_ref);
    const selected = refs.slice(
      Math.max(0, offset - count),
      Math.max(0, offset + pageSize - count),
    );
    count += refs.length;
    const total = !page.hasMore ? count : knownTotal;
    const hasNext = synthesisIndexHasNextPage(
      pageIndex,
      count,
      total ?? page.total,
    );
    const cacheStatus =
      toSynthesisUiSnapshotInput(matches).registry?.cacheStatus;
    const projection = (filled: boolean) => ({
      libraryId: matches.libraryId,
      registry: {
        rows: rows.slice(),
        cacheStatus,
        window: {
          number: pageIndex + 1,
          offset,
          total,
          hasNext,
          hasPrevious: pageIndex > 0,
          status: filled ? ("ready" as const) : ("loading" as const),
          queryStatus:
            total === null ? ("loading" as const) : ("ready" as const),
        },
      },
    });
    for (let start = 0; start < selected.length && current(); start += 5) {
      const sourceRefs = selected.slice(start, start + 5);
      const summary = await read({
        indexProjection: "summary",
        indexSourceRefs: sourceRefs,
      });
      const summaryRows =
        toSynthesisUiSnapshotInput(summary).registry?.rows ?? [];
      const byRef = new Map(summaryRows.map((row) => [row.paper_ref, row]));
      const ordered = sourceRefs.map((ref) => {
        const row = byRef.get(ref);
        if (!row)
          throw new Error("Index summary unavailable for a matched source");
        return row;
      });
      if (!current()) return;
      rows.push(...(await hydrateExpanded(client, state, ordered, basis)));
      if (rows.length <= 5 && start + 5 < selected.length)
        yield projection(false);
    }
    const filled = !page.hasMore || count >= offset + pageSize;
    if (!page.hasMore || selected.length || publishedHasNext !== hasNext) {
      yield projection(filled);
      publishedHasNext = hasNext;
    }
    if (!page.hasMore || (knownTotal !== null && filled)) return;
    cursor = page.nextCursor!;
    // Snapshot reads are synchronous SQLite calls. Let a tab change cancel a sparse scan.
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

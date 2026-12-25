import { selectAcpToolCallDisplay } from "../shared/acpToolCallDisplay.js";
import { copyTextToClipboard } from "./components/clipboard";

const transcriptNodeMaps = new WeakMap();

function transcriptNodeMap(container, provided) {
  if (
    provided &&
    typeof provided.get === "function" &&
    typeof provided.set === "function"
  ) {
    return provided;
  }
  if (!container) return null;
  let nodes = transcriptNodeMaps.get(container);
  if (!nodes) {
    nodes = new Map();
    transcriptNodeMaps.set(container, nodes);
  }
  return nodes;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text !== "undefined") node.textContent = String(text || "");
  return node;
}

function clearNode(node) {
  if (!node) return;
  while (node.firstChild && typeof node.removeChild === "function") {
    node.removeChild(node.firstChild);
  }
  node.textContent = "";
}

const VIRTUAL_PAGE_SIZE = 80;
const VIRTUAL_PAGE_CACHE_LIMIT = 5;
const VIRTUAL_RENDER_WINDOW_LIMIT = 120;
const VIRTUAL_RENDER_BUFFER = 20;
const VIRTUAL_ESTIMATED_ROW_HEIGHT = 88;
const VIRTUAL_PAGE_LOAD_THRESHOLD_PX = 320;
const VIRTUAL_ROW_HEIGHT_CHANGE_THRESHOLD = 0.01;
const virtualTranscriptStates = new WeakMap();
const transcriptBottomStickStates = new WeakMap();

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function positiveInteger(value, fallback) {
  return Math.max(1, Math.floor(finiteNumber(value, fallback)));
}

function positiveHeight(value, fallback) {
  return Math.max(1, finiteNumber(value, fallback));
}

function nonNegativeInteger(value, fallback) {
  return Math.max(0, Math.floor(finiteNumber(value, fallback)));
}

function transcriptAnimationFrame(callback) {
  const raf =
    typeof window !== "undefined" &&
    typeof window.requestAnimationFrame === "function"
      ? window.requestAnimationFrame.bind(window)
      : function (handler) {
          return setTimeout(handler, 0);
        };
  return raf(callback);
}

function getVirtualTranscriptState(container) {
  let state = virtualTranscriptStates.get(container);
  if (!state) {
    const plainHeights = new Map();
    const bubbleHeights = new Map();
    state = {
      ownerKey: "",
      pages: new Map(),
      loadingCursors: new Set(),
      renderScheduled: false,
      renderToken: 0,
      scrollInstalled: false,
      resizeObserverInstalled: false,
      resizeRaf: null,
      resizeRafUsesTimeout: false,
      lastMeasuredWidth: 0,
      anchorScroll: null,
      latestOptions: null,
      lastVirtual: null,
      lastAnchor: null,
      rowHeightsByMode: {
        plain: plainHeights,
        bubble: bubbleHeights,
      },
      rowHeights: plainHeights,
      itemLocations: new Map(),
      virtualSourceMode: "page",
      totalVisibleItemCount: 0,
      sourceEventSeq: 0,
    };
    virtualTranscriptStates.set(container, state);
  }
  return state;
}

function virtualRowHeightsForMode(state, mode) {
  if (!state) return null;
  const normalized = mode === "bubble" ? "bubble" : "plain";
  if (!state.rowHeightsByMode) {
    const existing =
      state.rowHeights instanceof Map ? state.rowHeights : new Map();
    state.rowHeightsByMode = {
      plain: normalized === "plain" ? existing : new Map(),
      bubble: normalized === "bubble" ? existing : new Map(),
    };
  }
  const bucket = state.rowHeightsByMode[normalized];
  state.rowHeights = bucket;
  return bucket;
}

function clearVirtualTranscriptRowHeights(state) {
  if (!state) return;
  if (state.rowHeightsByMode) {
    state.rowHeightsByMode.plain.clear();
    state.rowHeightsByMode.bubble.clear();
  }
  if (state.rowHeights && typeof state.rowHeights.clear === "function") {
    state.rowHeights.clear();
  }
}

function cloneVirtualTranscriptState(source) {
  const pages = new Map();
  source.pages.forEach(function (page, cursor) {
    pages.set(
      cursor,
      Object.assign({}, page, {
        items: Array.isArray(page.items) ? page.items.slice() : [],
      }),
    );
  });
  const itemLocations = new Map();
  pages.forEach(function (page) {
    page.items.forEach(function (item, index) {
      const itemId = String(item && item.itemId ? item.itemId : "").trim();
      if (itemId) itemLocations.set(itemId, { page, index });
    });
  });
  const plainHeights = new Map(
    source.rowHeightsByMode && source.rowHeightsByMode.plain
      ? source.rowHeightsByMode.plain
      : source.rowHeights,
  );
  const bubbleHeights = new Map(
    source.rowHeightsByMode && source.rowHeightsByMode.bubble
      ? source.rowHeightsByMode.bubble
      : [],
  );
  const activeIsBubble =
    source.rowHeightsByMode &&
    source.rowHeights === source.rowHeightsByMode.bubble;
  return {
    ownerKey: source.ownerKey,
    pages,
    loadingCursors: new Set(source.loadingCursors),
    scrollInstalled: source.scrollInstalled,
    resizeObserverInstalled: source.resizeObserverInstalled,
    lastMeasuredWidth: source.lastMeasuredWidth || 0,
    lastVirtual: source.lastVirtual,
    lastAnchor: source.lastAnchor,
    rowHeightsByMode: {
      plain: plainHeights,
      bubble: bubbleHeights,
    },
    rowHeights: activeIsBubble ? bubbleHeights : plainHeights,
    itemLocations,
    virtualSourceMode: source.virtualSourceMode,
    totalVisibleItemCount: source.totalVisibleItemCount,
    sourceEventSeq: source.sourceEventSeq,
  };
}

function commitVirtualTranscriptState(target, source) {
  target.ownerKey = source.ownerKey;
  target.pages = source.pages;
  target.loadingCursors = source.loadingCursors;
  target.lastVirtual = source.lastVirtual;
  target.lastAnchor = source.lastAnchor;
  target.rowHeightsByMode = source.rowHeightsByMode;
  target.rowHeights = source.rowHeights;
  target.itemLocations = source.itemLocations;
  target.virtualSourceMode = source.virtualSourceMode;
  target.totalVisibleItemCount = source.totalVisibleItemCount;
  target.sourceEventSeq = source.sourceEventSeq;
}

function resetTranscriptScrollState(container) {
  if (!container) return;
  cancelAssistantTranscriptBottomStick(container);
  container.removeAttribute("data-assistant-transcript-programmatic-scroll");
  container.removeAttribute("data-assistant-transcript-anchor-scroll");
  container.setAttribute("data-assistant-transcript-stick", "true");
  container.setAttribute("data-assistant-transcript-last-scroll-top", "0");
  syncScrollToBottomButton(container);
}

function resetVirtualTranscriptState(state, ownerKey) {
  const plainHeights = new Map();
  const bubbleHeights = new Map();
  state.ownerKey = ownerKey || "";
  state.pages = new Map();
  state.loadingCursors = new Set();
  state.renderScheduled = false;
  state.renderToken += 1;
  state.anchorScroll = null;
  state.latestOptions = null;
  state.lastVirtual = null;
  state.lastAnchor = null;
  state.rowHeightsByMode = {
    plain: plainHeights,
    bubble: bubbleHeights,
  };
  state.rowHeights = plainHeights;
  state.itemLocations = new Map();
  state.virtualSourceMode = "page";
  state.totalVisibleItemCount = 0;
  state.sourceEventSeq = 0;
}

function resetAssistantTranscriptVirtualState(container, ownerKey) {
  if (!container) return;
  const state = getVirtualTranscriptState(container);
  const normalizedOwnerKey = String(ownerKey || "").trim();
  resetVirtualTranscriptState(state, normalizedOwnerKey);
  resetTranscriptScrollState(container);
  container.setAttribute(
    "data-assistant-transcript-owner-key",
    normalizedOwnerKey,
  );
}

function normalizeVirtualTranscriptPage(page, ownerKey, fallbackLimit) {
  if (!page || typeof page !== "object" || !Array.isArray(page.items)) {
    return null;
  }
  const pageOwnerKey = String(page.ownerKey || "").trim();
  if (pageOwnerKey && ownerKey && pageOwnerKey !== ownerKey) {
    return null;
  }
  const pageKey = String(page.pageKey || "").trim();
  if (!pageOwnerKey || !pageKey.startsWith(pageOwnerKey + "\n")) {
    return null;
  }
  const startCursor = nonNegativeInteger(page.startCursor, 0);
  return {
    ownerKey: pageOwnerKey,
    pageKey,
    startCursor,
    items: page.items.slice(),
    previousCursor:
      typeof page.previousCursor === "number"
        ? nonNegativeInteger(page.previousCursor, 0)
        : null,
    nextCursor:
      typeof page.nextCursor === "number"
        ? nonNegativeInteger(page.nextCursor, 0)
        : null,
    totalVisibleItemCount: nonNegativeInteger(
      page.totalVisibleItemCount,
      page.items.length,
    ),
    sourceEventSeq: nonNegativeInteger(page.sourceEventSeq, 0),
    transcriptRevision: nonNegativeInteger(page.transcriptRevision, 0),
    limit: positiveInteger(page.limit, fallbackLimit),
  };
}

function mergeVirtualTranscriptPage(state, page, options) {
  const ownerKey =
    String(options.ownerKey || "").trim() ||
    String(page && page.ownerKey ? page.ownerKey : "").trim();
  if (state.ownerKey !== ownerKey || state.virtualSourceMode !== "page") {
    resetVirtualTranscriptState(state, ownerKey);
  }
  state.virtualSourceMode = "page";
  const normalized = normalizeVirtualTranscriptPage(
    page,
    state.ownerKey,
    positiveInteger(options.pageSize, VIRTUAL_PAGE_SIZE),
  );
  if (!normalized) return null;
  if (normalized.sourceEventSeq >= state.sourceEventSeq) {
    state.sourceEventSeq = normalized.sourceEventSeq;
    state.totalVisibleItemCount = normalized.totalVisibleItemCount;
  }
  normalized.totalVisibleItemCount = state.totalVisibleItemCount;
  state.loadingCursors.delete(normalized.startCursor);
  reconcileVirtualTranscriptPageRanges(state, normalized);
  state.pages.set(normalized.startCursor, normalized);
  trimVirtualTranscriptPages(state, options);
  rebuildVirtualTranscriptItemLocations(state);
  if (/\ntail:\d+$/.test(normalized.pageKey)) {
    pruneVirtualTranscriptRowHeights(state);
  }
  return normalized;
}

function virtualTranscriptPageEnd(page) {
  return (
    nonNegativeInteger(page && page.startCursor, 0) +
    (Array.isArray(page && page.items) ? page.items.length : 0)
  );
}

function virtualTranscriptPageFragment(page, start, end, edge) {
  const pageStart = nonNegativeInteger(page.startCursor, 0);
  const from = Math.max(0, start - pageStart);
  const to = Math.max(from, end - pageStart);
  return Object.assign({}, page, {
    startCursor: start,
    items: page.items.slice(from, to),
    previousCursor: edge === "prefix" ? page.previousCursor : null,
    nextCursor: edge === "suffix" ? page.nextCursor : null,
  });
}

function reconcileVirtualTranscriptPageRanges(state, incoming) {
  const incomingStart = incoming.startCursor;
  const incomingEnd = virtualTranscriptPageEnd(incoming);
  const total = incoming.totalVisibleItemCount;
  const replacements = [];
  state.pages.forEach(function (cached, cursor) {
    const cachedStart = nonNegativeInteger(cached.startCursor, cursor);
    const cachedEnd = Math.min(total, virtualTranscriptPageEnd(cached));
    const samePage =
      cached.pageKey === incoming.pageKey || cachedStart === incomingStart;
    const overlaps = cachedStart < incomingEnd && incomingStart < cachedEnd;
    if (!samePage && !overlaps && cachedStart < total) {
      if (cachedEnd < virtualTranscriptPageEnd(cached)) {
        replacements.push({
          cursor,
          pages: [
            virtualTranscriptPageFragment(
              cached,
              cachedStart,
              cachedEnd,
              "prefix",
            ),
          ],
        });
      }
      return;
    }
    const fragments = [];
    if (!samePage && cachedStart < incomingStart) {
      fragments.push(
        virtualTranscriptPageFragment(
          cached,
          cachedStart,
          Math.min(cachedEnd, incomingStart),
          "prefix",
        ),
      );
    }
    if (!samePage && cachedEnd > incomingEnd) {
      fragments.push(
        virtualTranscriptPageFragment(
          cached,
          Math.max(cachedStart, incomingEnd),
          cachedEnd,
          "suffix",
        ),
      );
    }
    replacements.push({ cursor, pages: fragments });
  });
  replacements.forEach(function (replacement) {
    state.pages.delete(replacement.cursor);
    replacement.pages.forEach(function (fragment) {
      if (fragment.items.length > 0) {
        state.pages.set(fragment.startCursor, fragment);
      }
    });
  });
  state.pages.forEach(function (page) {
    page.totalVisibleItemCount = total;
  });
}

function rebuildVirtualTranscriptItemLocations(state) {
  state.itemLocations = new Map();
  state.pages.forEach(function (page) {
    page.items.forEach(function (item, index) {
      const itemId = String(item && item.itemId ? item.itemId : "").trim();
      if (itemId) state.itemLocations.set(itemId, { page, index });
    });
  });
}

function setVirtualTranscriptItemsSource(state, items, options) {
  const ownerKey = String(options.ownerKey || "").trim();
  if (state.ownerKey !== ownerKey || state.virtualSourceMode !== "items") {
    resetVirtualTranscriptState(state, ownerKey);
  }
  state.virtualSourceMode = "items";
  const sourceItems = Array.isArray(items) ? items.slice() : [];
  state.loadingCursors.clear();
  state.totalVisibleItemCount = sourceItems.length;
  state.sourceEventSeq = nonNegativeInteger(options.transcriptRevision, 0);
  state.pages.set(0, {
    ownerKey,
    pageKey: ownerKey ? ownerKey + "\ntail:" + sourceItems.length : "",
    startCursor: 0,
    items: sourceItems,
    totalVisibleItemCount: sourceItems.length,
    sourceEventSeq: nonNegativeInteger(options.transcriptRevision, 0),
    transcriptRevision: nonNegativeInteger(options.transcriptRevision, 0),
    limit: Math.max(1, sourceItems.length || 1),
  });
  pruneVirtualTranscriptRowHeights(state);
}

function trimVirtualTranscriptPages(state, options) {
  const limit = positiveInteger(
    options.pageCacheLimit,
    VIRTUAL_PAGE_CACHE_LIMIT,
  );
  if (state.pages.size <= limit) return;
  const anchor = state.lastVirtual
    ? nonNegativeInteger(state.lastVirtual.startIndex, Number.MAX_SAFE_INTEGER)
    : Number.MAX_SAFE_INTEGER;
  while (state.pages.size > limit) {
    let removeCursor = Array.from(state.pages.keys())[0];
    let removeDistance = -1;
    state.pages.forEach(function (_page, cursor) {
      const distance = Math.abs(Number(cursor) - anchor);
      if (distance > removeDistance) {
        removeDistance = distance;
        removeCursor = cursor;
      }
    });
    state.pages.delete(removeCursor);
  }
  rebuildVirtualTranscriptItemLocations(state);
  pruneVirtualTranscriptRowHeights(state);
}

function virtualTranscriptEntryKey(entry) {
  const source = (entry && entry.item) || {};
  const itemId = String(source.itemId || "").trim();
  if (itemId) return "item:" + itemId;
  return [
    "index",
    String(nonNegativeInteger(entry && entry.index, 0)),
    String(source.itemKind || ""),
    String(source.role || ""),
  ].join(":");
}

function virtualTranscriptRowPositions(item, index, virtual) {
  if (!virtual || !Array.isArray(virtual.positions)) return [];
  const itemIds = Array.isArray(item && item.itemIds)
    ? item.itemIds.map(String).filter(Boolean)
    : [];
  if (itemIds.length > 0) {
    const idSet = new Set(itemIds);
    const matched = virtual.positions.filter(function (position) {
      const itemId = String(
        position && position.entry && position.entry.item
          ? position.entry.item.itemId || ""
          : "",
      );
      return itemId && idSet.has(itemId);
    });
    if (matched.length > 0) return matched;
  }
  const fallbackKey =
    Array.isArray(virtual.rowKeys) &&
    Array.isArray(virtual.items) &&
    virtual.rowKeys.length === virtual.items.length &&
    index < virtual.rowKeys.length
      ? virtual.rowKeys[index]
      : "";
  if (fallbackKey) {
    const fallback = virtual.positions.find(function (position) {
      return position.key === fallbackKey;
    });
    if (fallback) return [fallback];
  }
  return [];
}

function virtualTranscriptRenderedRowKey(item, index, virtual) {
  const source = item || {};
  const matched = virtualTranscriptRowPositions(source, index, virtual);
  if (matched.length > 0) {
    return matched[0].key;
  }
  if (Array.isArray(source.itemIds) && source.itemIds.length > 0) {
    const firstId = String(source.itemIds[0] || "").trim();
    if (firstId) return "item:" + firstId;
  }
  const rowKey = String(source.rowKey || "").trim();
  if (rowKey) return rowKey;
  return [
    "rendered",
    String(nonNegativeInteger(index, 0)),
    String(source.rowKind || ""),
    String(source.role || ""),
  ].join(":");
}

function applyVirtualTranscriptRowMetadata(row, item, index, virtual) {
  if (!row || !virtual) return;
  const matched = virtualTranscriptRowPositions(item, index, virtual);
  const rowKey =
    matched.length > 0
      ? matched[0].key
      : virtualTranscriptRenderedRowKey(item, index, virtual);
  const memberKeys =
    matched.length > 0
      ? matched.map(function (position) {
          return position.key;
        })
      : Array.isArray(item && item.itemIds) && item.itemIds.length > 0
        ? item.itemIds
            .map(function (id) {
              const normalized = String(id || "").trim();
              return normalized ? "item:" + normalized : "";
            })
            .filter(Boolean)
        : rowKey
          ? [rowKey]
          : [];
  row.setAttribute("data-assistant-virtual-row-key", rowKey);
  row.setAttribute(
    "data-assistant-virtual-member-keys",
    memberKeys.join("\u001f"),
  );
  row.setAttribute(
    "data-assistant-virtual-row-index",
    String(
      matched.length > 0
        ? matched[0].index
        : nonNegativeInteger(virtual.startIndex, 0) + index,
    ),
  );
}

function pruneVirtualTranscriptRowHeights(state) {
  if (!state) return;
  const buckets = [];
  if (state.rowHeightsByMode) {
    if (state.rowHeightsByMode.plain)
      buckets.push(state.rowHeightsByMode.plain);
    if (state.rowHeightsByMode.bubble) {
      buckets.push(state.rowHeightsByMode.bubble);
    }
  } else if (
    state.rowHeights &&
    typeof state.rowHeights.forEach === "function"
  ) {
    buckets.push(state.rowHeights);
  }
  if (buckets.length === 0) return;
  const keep = new Set();
  virtualTranscriptCacheEntries(state).entries.forEach(function (entry) {
    keep.add(virtualTranscriptEntryKey(entry));
  });
  buckets.forEach(function (bucket) {
    Array.from(bucket.keys()).forEach(function (key) {
      if (!keep.has(key)) bucket.delete(key);
    });
  });
}

function estimatedVirtualRowHeight(entry, estimatedHeight, options) {
  const item = entry.item || {};
  const kind = item.itemKind;
  if (kind === "permission" || kind === "status")
    return Math.min(estimatedHeight, 56);
  if (
    kind === "tool-call" ||
    (kind === "thought" && !options.expandedIds?.has(thoughtToggleKey(item)))
  ) {
    return Math.min(estimatedHeight, 44);
  }
  const textLength = String(item.text || "").length;
  if (textLength <= 160) return estimatedHeight;
  const estimatedLines = Math.ceil(textLength / 80);
  return Math.max(estimatedHeight, Math.min(4096, 44 + estimatedLines * 22));
}

function measuredVirtualRowHeight(
  state,
  entry,
  key,
  estimatedHeight,
  mode,
  isFoldedToolMember,
  options,
) {
  const heights = virtualRowHeightsForMode(state, mode);
  if (heights && heights.has(key)) {
    const stored = Number(heights.get(key));
    if (Number.isFinite(stored) && stored === 0) return 0;
    return positiveHeight(stored, estimatedHeight);
  }
  if (isFoldedToolMember) return 0;
  return estimatedVirtualRowHeight(entry, estimatedHeight, options);
}

function buildVirtualTranscriptLayout(entries, state, options, totalRows) {
  const estimatedHeight = positiveHeight(
    options.estimatedRowHeight,
    VIRTUAL_ESTIMATED_ROW_HEIGHT,
  );
  const mode = options && options.mode === "bubble" ? "bubble" : "plain";
  const positions = [];
  let currentIndex = 0;
  let currentTop = 0;
  entries.forEach(function (entry, entryIdx) {
    const index = nonNegativeInteger(entry.index, 0);
    if (index > currentIndex) {
      currentTop += (index - currentIndex) * estimatedHeight;
    }
    const previousEntry = entryIdx > 0 ? entries[entryIdx - 1] : null;
    const isFoldedToolMember =
      mode === "bubble" &&
      Boolean(
        previousEntry &&
        previousEntry.index === index - 1 &&
        entry.item &&
        entry.item.itemKind === "tool-call" &&
        previousEntry.item &&
        previousEntry.item.itemKind === "tool-call",
      );
    const isZeroHeightMember =
      isFoldedToolMember || isHiddenEmptyTranscriptItem(entry.item);
    const key = virtualTranscriptEntryKey(entry);
    const height = measuredVirtualRowHeight(
      state,
      entry,
      key,
      estimatedHeight,
      mode,
      isZeroHeightMember,
      options,
    );
    positions.push({
      entry,
      key,
      index,
      top: currentTop,
      bottom: currentTop + height,
      height,
    });
    currentTop += height;
    currentIndex = index + 1;
  });
  const rowCount = Math.max(nonNegativeInteger(totalRows, 0), currentIndex);
  const totalHeight =
    currentTop + Math.max(0, rowCount - currentIndex) * estimatedHeight;
  return {
    estimatedHeight,
    positions,
    rowCount,
    totalHeight,
  };
}

function buildVirtualTranscriptLoadingGap(args) {
  const container = args && args.container;
  const state = args && args.state;
  const options = args && args.options;
  const layout = args && args.layout;
  const cache = args && args.cache;
  const firstPosition = args && args.firstPosition;
  const lastPosition = args && args.lastPosition;
  if (
    !container ||
    !state ||
    !options ||
    !layout ||
    !cache ||
    !firstPosition ||
    !lastPosition
  ) {
    return null;
  }
  const viewportTop = finiteNumber(
    args.scrollTop,
    finiteNumber(container.scrollTop, 0),
  );
  const viewportBottom =
    viewportTop +
    Math.max(
      1,
      finiteNumber(
        args.viewportHeight,
        finiteNumber(container.clientHeight, 0),
      ),
    );
  const estimatedHeight = positiveHeight(
    options.estimatedRowHeight,
    VIRTUAL_ESTIMATED_ROW_HEIGHT,
  );
  // A moving tail can leave a hole between two cached pages.
  const positions = layout.positions;
  if (positions.at(-1).index - positions[0].index + 1 > positions.length) {
    for (let i = 1; i < positions.length; i++) {
      const before = positions[i - 1];
      const after = positions[i];
      if (before.bottom >= viewportBottom) break;
      if (after.index > before.index + 1 && after.top > viewportTop) {
        requestVirtualTranscriptPage(state, options, before.index + 1);
        break;
      }
    }
  }
  const sentinelHeight = Math.min(estimatedHeight, 96);
  const topGapHeight = Math.max(0, finiteNumber(firstPosition.top, 0));
  if (
    typeof cache.previousCursor === "number" &&
    topGapHeight > 0 &&
    viewportTop < topGapHeight &&
    viewportBottom > 0
  ) {
    requestVirtualTranscriptPage(state, options, cache.previousCursor);
    const height = Math.min(sentinelHeight, topGapHeight);
    const top = Math.max(
      0,
      Math.min(viewportTop, Math.max(0, topGapHeight - height)),
    );
    return {
      placement: "top",
      cursor: cache.previousCursor,
      before: top,
      height,
      after: Math.max(0, topGapHeight - top - height),
    };
  }
  const bottomGapStart = Math.max(0, finiteNumber(lastPosition.bottom, 0));
  const bottomGapHeight = Math.max(0, layout.totalHeight - bottomGapStart);
  if (
    typeof cache.nextCursor === "number" &&
    bottomGapHeight > 0 &&
    viewportBottom > bottomGapStart &&
    viewportTop < layout.totalHeight
  ) {
    requestVirtualTranscriptPage(state, options, cache.nextCursor);
    const height = Math.min(sentinelHeight, bottomGapHeight);
    const top = Math.max(
      bottomGapStart,
      Math.min(
        viewportTop,
        Math.max(bottomGapStart, layout.totalHeight - height),
      ),
    );
    return {
      placement: "bottom",
      cursor: cache.nextCursor,
      before: Math.max(0, top - bottomGapStart),
      height,
      after: Math.max(0, layout.totalHeight - top - height),
    };
  }
  return null;
}

function findVirtualPositionForScroll(positions, scrollTop) {
  if (!positions.length) return null;
  const top = finiteNumber(scrollTop, 0);
  for (let index = 0; index < positions.length; index += 1) {
    if (positions[index].bottom > top) return positions[index];
  }
  return positions[positions.length - 1];
}

function findVirtualAnchorForScroll(positions, scrollTop) {
  if (!positions.length) return null;
  const top = finiteNumber(scrollTop, 0);
  for (let index = 0; index < positions.length; index += 1) {
    const position = positions[index];
    if (top < position.top) {
      return {
        type: "spacer",
        scrollTop: Math.max(0, top),
      };
    }
    if (top < position.bottom) {
      return {
        type: "row",
        position,
      };
    }
  }
  return {
    type: "spacer",
    scrollTop: Math.max(0, top),
  };
}

function captureVirtualScrollAnchor(container, virtual) {
  if (!container || !virtual || !Array.isArray(virtual.positions)) {
    return null;
  }
  const scrollTop = finiteNumber(container.scrollTop, 0);
  const anchor = findVirtualAnchorForScroll(virtual.positions, scrollTop);
  if (!anchor) return null;
  if (anchor.type === "spacer") {
    return {
      type: "spacer",
      scrollTop: Math.max(0, scrollTop),
    };
  }
  const position = anchor.position;
  return {
    type: "row",
    key: position.key,
    index: position.index,
    offset: Math.max(0, scrollTop - position.top),
  };
}

function isVirtualSpacerAnchor(anchor) {
  return anchor && anchor.type === "spacer";
}

function setVirtualScrollTop(container, state, nextScrollTop) {
  if (!container) return;
  const target = Math.max(0, finiteNumber(nextScrollTop, 0));
  const current = finiteNumber(container.scrollTop, 0);
  if (Math.abs(current - target) < 1) {
    container.setAttribute(
      "data-assistant-transcript-last-scroll-top",
      String(current),
    );
    return;
  }
  container.scrollTop = target;
  const actual = finiteNumber(container.scrollTop, 0);
  container.setAttribute(
    "data-assistant-transcript-last-scroll-top",
    String(actual),
  );
  if (!state) return;
  const pending = { target: actual };
  state.anchorScroll = pending;
  container.setAttribute("data-assistant-transcript-anchor-scroll", "true");
  transcriptAnimationFrame(function () {
    if (state.anchorScroll === pending) {
      transcriptAnimationFrame(() =>
        clearAnchorScroll(container, state, pending),
      );
    }
  });
}

function clearAnchorScroll(container, state, pending) {
  if (state.anchorScroll !== pending) return;
  state.anchorScroll = null;
  container.removeAttribute("data-assistant-transcript-anchor-scroll");
}

function isProgrammaticAnchorScroll(container, state) {
  const pending = state && state.anchorScroll;
  if (!pending) return false;
  if (Math.abs(finiteNumber(container.scrollTop, 0) - pending.target) > 2) {
    clearAnchorScroll(container, state, pending);
    return false;
  }
  return true;
}

function captureDomScrollAnchor(container, virtual) {
  if (!container) return null;
  if (
    typeof container.getBoundingClientRect === "function" &&
    typeof container.querySelectorAll === "function"
  ) {
    const containerRect = container.getBoundingClientRect();
    const containerHeight = containerRect
      ? finiteNumber(containerRect.height, 0)
      : 0;
    if (containerHeight > 0) {
      const containerTop = finiteNumber(containerRect.top, 0);
      const rows = Array.from(
        container.querySelectorAll(":scope > .assistant-transcript-row") || [],
      );
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        if (!row || typeof row.getBoundingClientRect !== "function") continue;
        const rect = row.getBoundingClientRect();
        const height = rect ? finiteNumber(rect.height, 0) : 0;
        if (height <= 0) continue;
        if (finiteNumber(rect.bottom, 0) > containerTop) {
          const rowKey = String(
            row.getAttribute("data-assistant-row-key") || "",
          ).trim();
          const key = String(
            row.getAttribute("data-assistant-virtual-row-key") || "",
          ).trim();
          return {
            type: "dom-row",
            rowKey,
            key,
            index: nonNegativeInteger(
              row.getAttribute("data-assistant-virtual-row-index"),
              0,
            ),
            viewportDelta: finiteNumber(rect.top, 0) - containerTop,
            scrollTop: finiteNumber(container.scrollTop, 0),
          };
        }
      }
    }
  }
  return captureVirtualScrollAnchor(container, virtual);
}

function restoreVirtualScrollAnchor(
  container,
  virtual,
  anchor,
  state,
  nodeMap,
) {
  if (!container || !virtual || !anchor || !Array.isArray(virtual.positions)) {
    return false;
  }
  if (anchor.type === "dom-row") {
    const row =
      nodeMap && anchor.rowKey && typeof nodeMap.get === "function"
        ? nodeMap.get(anchor.rowKey)
        : null;
    if (
      row &&
      row.parentNode === container &&
      typeof container.getBoundingClientRect === "function" &&
      typeof row.getBoundingClientRect === "function"
    ) {
      const containerRect = container.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      if (
        finiteNumber(containerRect && containerRect.height, 0) > 0 &&
        finiteNumber(rowRect && rowRect.height, 0) > 0
      ) {
        const currentDelta =
          finiteNumber(rowRect.top, 0) - finiteNumber(containerRect.top, 0);
        const shift = currentDelta - finiteNumber(anchor.viewportDelta, 0);
        if (Math.abs(shift) >= 1) {
          setVirtualScrollTop(
            container,
            state,
            finiteNumber(container.scrollTop, 0) + shift,
          );
        }
        return true;
      }
    }
    const fallbackPosition =
      virtual.positions.find(function (entry) {
        return entry.key === anchor.key;
      }) ||
      virtual.positions.find(function (entry) {
        return entry.index === anchor.index;
      });
    if (!fallbackPosition) return false;
    let paddingTop = 0;
    if (typeof window !== "undefined" && window.getComputedStyle) {
      paddingTop =
        parseFloat(window.getComputedStyle(container).paddingTop) || 0;
    }
    setVirtualScrollTop(
      container,
      state,
      fallbackPosition.top + paddingTop - finiteNumber(anchor.viewportDelta, 0),
    );
    return true;
  }
  if (isVirtualSpacerAnchor(anchor)) {
    setVirtualScrollTop(
      container,
      state,
      finiteNumber(anchor.scrollTop, container.scrollTop || 0),
    );
    return true;
  }
  const position =
    virtual.positions.find(function (entry) {
      return entry.key === anchor.key;
    }) ||
    virtual.positions.find(function (entry) {
      return entry.index === anchor.index;
    });
  if (!position) return false;
  const offset = Math.max(0, finiteNumber(anchor.offset, 0));
  const targetTop = position.top + offset;
  const maxTop =
    finiteNumber(virtual.totalHeight, 0) > 0
      ? Math.max(0, virtual.totalHeight)
      : targetTop;
  setVirtualScrollTop(container, state, Math.min(targetTop, maxTop));
  return true;
}

function virtualTranscriptCacheEntries(state) {
  const pages = Array.from(state.pages.values()).sort(function (a, b) {
    return a.startCursor - b.startCursor;
  });
  const byIndex = new Map();
  const totalVisibleItemCount = nonNegativeInteger(
    state.totalVisibleItemCount,
    0,
  );
  let revision = 0;
  pages.forEach(function (page) {
    revision = Math.max(
      revision,
      nonNegativeInteger(page.transcriptRevision || page.sourceEventSeq, 0),
    );
    page.items.forEach(function (item, offset) {
      byIndex.set(page.startCursor + offset, item);
    });
  });
  const entries = Array.from(byIndex.entries())
    .sort(function (a, b) {
      return a[0] - b[0];
    })
    .map(function (entry) {
      return { index: entry[0], item: entry[1] };
    });
  const firstPage = pages[0] || null;
  const lastPage = pages[pages.length - 1] || null;
  return {
    entries,
    totalVisibleItemCount: Math.max(totalVisibleItemCount, entries.length),
    revision,
    previousCursor:
      firstPage && typeof firstPage.previousCursor === "number"
        ? firstPage.previousCursor
        : null,
    nextCursor:
      lastPage && typeof lastPage.nextCursor === "number"
        ? lastPage.nextCursor
        : null,
  };
}

function buildVirtualTranscriptWindow(container, state, options) {
  const cache = virtualTranscriptCacheEntries(state);
  const entries = cache.entries;
  if (entries.length === 0) {
    return {
      items: [],
      startIndex: 0,
      endIndex: 0,
      cachedStartIndex: 0,
      cachedEndIndex: 0,
      totalRowCount: 0,
      totalHeight: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      cachedTopBoundary: 0,
      cachedBottomBoundary: 0,
      positions: [],
      rowKeys: [],
      revision: 0,
      signature: "empty",
    };
  }
  const renderBuffer = nonNegativeInteger(
    options.renderBuffer,
    VIRTUAL_RENDER_BUFFER,
  );
  const renderLimit = positiveInteger(
    options.renderWindowLimit,
    VIRTUAL_RENDER_WINDOW_LIMIT,
  );
  const layout = buildVirtualTranscriptLayout(
    entries,
    state,
    options,
    Math.max(
      cache.totalVisibleItemCount,
      entries[entries.length - 1].index + 1,
    ),
  );
  const viewportHeight = Math.max(1, finiteNumber(container.clientHeight, 0));
  const scrollTop =
    options.stickToBottom === true
      ? Math.max(0, layout.totalHeight - viewportHeight)
      : finiteNumber(container.scrollTop, 0);
  const overscanPx = Math.max(
    layout.estimatedHeight,
    renderBuffer * layout.estimatedHeight,
  );
  const windowTop = Math.max(0, scrollTop - overscanPx);
  const windowBottom = scrollTop + viewportHeight + overscanPx;
  let windowPositions = layout.positions.filter(function (position) {
    return position.bottom >= windowTop && position.top <= windowBottom;
  });
  if (windowPositions.length > 0 && renderBuffer > 0) {
    const firstWindowIndex = layout.positions.indexOf(windowPositions[0]);
    const lastWindowIndex = layout.positions.indexOf(
      windowPositions[windowPositions.length - 1],
    );
    const start = Math.max(0, firstWindowIndex - renderBuffer);
    const end = Math.min(
      layout.positions.length,
      lastWindowIndex + renderBuffer + 1,
    );
    windowPositions = layout.positions.slice(start, end);
  }
  if (windowPositions.length === 0) {
    const firstVisibleIndex = layout.positions.indexOf(
      findVirtualPositionForScroll(layout.positions, scrollTop),
    );
    const start = Math.max(
      0,
      (firstVisibleIndex >= 0 ? firstVisibleIndex : layout.positions.length) -
        renderBuffer,
    );
    windowPositions = layout.positions.slice(start, start + renderLimit);
  }
  if (windowPositions.length > renderLimit) {
    const firstVisibleIndex = Math.max(
      0,
      layout.positions.indexOf(
        findVirtualPositionForScroll(layout.positions, scrollTop),
      ),
    );
    const start = Math.max(0, firstVisibleIndex - renderBuffer);
    windowPositions = layout.positions.slice(start, start + renderLimit);
  }
  if (windowPositions.length === 0) {
    windowPositions = layout.positions.slice(
      0,
      Math.min(layout.positions.length, renderLimit),
    );
  }
  if (
    options &&
    options.mode === "bubble" &&
    windowPositions.length > 0 &&
    layout.positions.length > windowPositions.length
  ) {
    let startPosIdx = layout.positions.indexOf(windowPositions[0]);
    let endPosIdx = layout.positions.indexOf(
      windowPositions[windowPositions.length - 1],
    );
    if (startPosIdx >= 0 && endPosIdx >= startPosIdx) {
      while (
        startPosIdx > 0 &&
        layout.positions[startPosIdx].entry.item &&
        layout.positions[startPosIdx].entry.item.itemKind === "tool-call" &&
        layout.positions[startPosIdx - 1].entry.item &&
        layout.positions[startPosIdx - 1].entry.item.itemKind === "tool-call" &&
        layout.positions[startPosIdx - 1].index ===
          layout.positions[startPosIdx].index - 1
      ) {
        startPosIdx -= 1;
      }
      while (
        endPosIdx + 1 < layout.positions.length &&
        layout.positions[endPosIdx].entry.item &&
        layout.positions[endPosIdx].entry.item.itemKind === "tool-call" &&
        layout.positions[endPosIdx + 1].entry.item &&
        layout.positions[endPosIdx + 1].entry.item.itemKind === "tool-call" &&
        layout.positions[endPosIdx + 1].index ===
          layout.positions[endPosIdx].index + 1
      ) {
        endPosIdx += 1;
      }
      windowPositions = layout.positions.slice(startPosIdx, endPosIdx + 1);
    }
  }
  const firstPosition = windowPositions[0];
  const lastPosition = windowPositions[windowPositions.length - 1];
  const startIndex = firstPosition.index;
  const endIndex = lastPosition.index + 1;
  const rowKeys = windowPositions.map(function (position) {
    return position.key;
  });
  const loadingGap = buildVirtualTranscriptLoadingGap({
    container,
    state,
    options,
    layout,
    cache,
    firstPosition,
    lastPosition,
    scrollTop,
    viewportHeight,
  });
  return {
    items: windowPositions.map(function (position) {
      return position.entry.item;
    }),
    rowKeys,
    startIndex,
    endIndex,
    cachedStartIndex: entries[0].index,
    cachedEndIndex: entries[entries.length - 1].index + 1,
    totalRowCount: layout.rowCount,
    totalHeight: layout.totalHeight,
    topSpacerHeight: firstPosition.top,
    bottomSpacerHeight: Math.max(0, layout.totalHeight - lastPosition.bottom),
    cachedTopBoundary: layout.positions[0].top,
    cachedBottomBoundary: layout.positions[layout.positions.length - 1].bottom,
    positions: layout.positions,
    revision: cache.revision,
    previousCursor: cache.previousCursor,
    nextCursor: cache.nextCursor,
    loadingGap,
    signature: [
      startIndex,
      endIndex,
      cache.totalVisibleItemCount,
      Math.round(firstPosition.top),
      Math.round(layout.totalHeight - lastPosition.bottom),
      loadingGap
        ? [
            "gap",
            loadingGap.placement,
            loadingGap.cursor,
            Math.round(loadingGap.before),
            Math.round(loadingGap.height),
            Math.round(loadingGap.after),
          ].join(":")
        : "",
      windowPositions
        .map(function (position) {
          return [
            position.key,
            Math.round(position.height),
            String(
              position.entry.item && position.entry.item.itemId
                ? position.entry.item.itemId
                : "",
            ),
          ].join(":");
        })
        .join(","),
    ].join("|"),
  };
}

function isVirtualPageCachedOrLoading(state, cursor) {
  const cursorKey = nonNegativeInteger(cursor, 0);
  return state.pages.has(cursorKey) || state.loadingCursors.has(cursorKey);
}

function requestVirtualTranscriptPage(state, options, cursor) {
  if (state.virtualSourceMode === "items") {
    return;
  }
  const cursorKey = nonNegativeInteger(cursor, 0);
  if (!state.ownerKey || isVirtualPageCachedOrLoading(state, cursorKey)) {
    return;
  }
  if (typeof options.onRequestPage !== "function") {
    return;
  }
  state.loadingCursors.add(cursorKey);
  const requestedOwnerKey = state.ownerKey;
  const requestedLoadingCursors = state.loadingCursors;
  options.onRequestPage({
    ownerKey: state.ownerKey,
    cursor: cursorKey,
    limit: positiveInteger(options.pageSize, VIRTUAL_PAGE_SIZE),
  });
  setTimeout(function () {
    if (
      state.ownerKey === requestedOwnerKey &&
      state.loadingCursors === requestedLoadingCursors
    ) {
      state.loadingCursors.delete(cursorKey);
    }
  }, 5000);
}

function maybeRequestVirtualTranscriptPages(
  container,
  state,
  virtual,
  options,
) {
  if (!container || !virtual) return;
  const threshold = positiveInteger(
    options.pageLoadThreshold,
    VIRTUAL_PAGE_LOAD_THRESHOLD_PX,
  );
  const topBoundary = finiteNumber(virtual.cachedTopBoundary, 0);
  const bottomBoundary = finiteNumber(virtual.cachedBottomBoundary, 0);
  if (
    typeof virtual.previousCursor === "number" &&
    finiteNumber(container.scrollTop, 0) - topBoundary < threshold
  ) {
    requestVirtualTranscriptPage(state, options, virtual.previousCursor);
  }
  if (
    typeof virtual.nextCursor === "number" &&
    bottomBoundary -
      (finiteNumber(container.scrollTop, 0) +
        finiteNumber(container.clientHeight, 0)) <
      threshold
  ) {
    requestVirtualTranscriptPage(state, options, virtual.nextCursor);
  }
}

function createVirtualTranscriptSpacer(key, kind) {
  const spacer = el("div", "assistant-transcript-virtual-spacer");
  spacer.setAttribute("aria-hidden", "true");
  spacer.setAttribute("data-assistant-virtual-key", key);
  spacer.setAttribute("data-assistant-virtual-spacer-kind", kind);
  return spacer;
}

function updateVirtualTranscriptSpacer(spacer, height, kind) {
  spacer.style.height = Math.max(0, Number(height) || 0) + "px";
  spacer.setAttribute("data-assistant-virtual-spacer-kind", kind);
}

function createVirtualTranscriptLoadingGap(key) {
  const loading = el("div", "assistant-transcript-virtual-loading", "");
  loading.setAttribute("data-assistant-virtual-key", key);
  return loading;
}

function updateVirtualTranscriptLoadingGap(loading, gap, options) {
  loading.textContent = transcriptLabel(
    options,
    "loading",
    "Loading transcript...",
  );
  loading.style.height = Math.max(24, Number(gap && gap.height) || 0) + "px";
  loading.setAttribute("role", "status");
  loading.setAttribute("aria-live", "polite");
  loading.setAttribute(
    "data-assistant-virtual-loading-cursor",
    String(nonNegativeInteger(gap && gap.cursor, 0)),
  );
  loading.setAttribute(
    "data-assistant-virtual-loading-placement",
    String((gap && gap.placement) || ""),
  );
}

function virtualTranscriptPresentationPosition(item, index, virtual) {
  if (!virtual || !Array.isArray(virtual.positions)) return null;
  const itemIds = new Set(
    (Array.isArray(item && item.itemIds) ? item.itemIds : []).map(String),
  );
  const positions = virtual.positions.filter(function (position) {
    const itemId = String(
      position && position.entry && position.entry.item
        ? position.entry.item.itemId || ""
        : "",
    );
    return itemId && itemIds.has(itemId);
  });
  if (positions.length === 0) {
    const fallback = virtual.positions.find(function (position) {
      return position.key === virtual.rowKeys[index];
    });
    return fallback
      ? {
          top: fallback.top,
          bottom: fallback.bottom,
          index: fallback.index,
          endIndex: fallback.index + 1,
        }
      : null;
  }
  return {
    top: positions[0].top,
    bottom: positions[positions.length - 1].bottom,
    index: positions[0].index,
    endIndex: positions[positions.length - 1].index + 1,
  };
}

function virtualTranscriptSpacerDescriptor(key, kind, height) {
  return { type: "spacer", key, kind, height };
}

function virtualTranscriptEdgeDescriptors(placement, height, virtual) {
  const gap = virtual && virtual.loadingGap;
  if (!gap || gap.placement !== placement) {
    return [
      virtualTranscriptSpacerDescriptor(
        "spacer:edge:" + placement,
        "edge",
        height,
      ),
    ];
  }
  return [
    virtualTranscriptSpacerDescriptor(
      "spacer:edge:" + placement + ":before",
      "edge",
      gap.before,
    ),
    {
      type: "loading",
      key: "loading:" + placement + ":" + gap.cursor,
      gap,
    },
    virtualTranscriptSpacerDescriptor(
      "spacer:edge:" + placement + ":after",
      "edge",
      gap.after,
    ),
  ];
}

function buildVirtualTranscriptDomDescriptors(rows, virtual) {
  if (!virtual) {
    return rows.map(function (row) {
      return { type: "row", row };
    });
  }
  const positioned = rows.map(function (row, index) {
    return {
      row,
      position: virtualTranscriptPresentationPosition(row, index, virtual),
    };
  });
  const descriptors = virtualTranscriptEdgeDescriptors(
    "top",
    positioned[0] && positioned[0].position
      ? positioned[0].position.top
      : virtual.topSpacerHeight,
    virtual,
  );
  positioned.forEach(function (entry, index) {
    if (index > 0) {
      const previous = positioned[index - 1].position;
      const current = entry.position;
      const height =
        previous && current ? Math.max(0, current.top - previous.bottom) : 0;
      if (height > 0) {
        descriptors.push(
          virtualTranscriptSpacerDescriptor(
            [
              "spacer:gap",
              previous ? previous.endIndex : index,
              current ? current.index : index + 1,
            ].join(":"),
            "inter-page",
            height,
          ),
        );
      }
    }
    descriptors.push({ type: "row", row: entry.row });
  });
  const last = positioned.at(-1);
  descriptors.push(
    ...virtualTranscriptEdgeDescriptors(
      "bottom",
      last && last.position
        ? Math.max(0, virtual.totalHeight - last.position.bottom)
        : virtual.bottomSpacerHeight,
      virtual,
    ),
  );
  return descriptors;
}

function reconcileVirtualTranscriptChildren(
  container,
  rows,
  nodeMap,
  virtual,
  options,
) {
  const first = container.firstElementChild;
  if (first?.classList.contains("assistant-transcript-empty")) first.remove();
  const descriptors = buildVirtualTranscriptDomDescriptors(rows, virtual);
  const chrome = new Map();
  Array.from(container.children || []).forEach(function (child) {
    const key = child.getAttribute("data-assistant-virtual-key");
    if (key) chrome.set(key, child);
  });
  const expected = [];
  const expectedChromeKeys = new Set();
  descriptors.forEach(function (descriptor) {
    if (descriptor.type === "row") {
      const row = nodeMap.get(String(descriptor.row.rowKey));
      if (row) expected.push(row);
      return;
    }
    expectedChromeKeys.add(descriptor.key);
    let node = chrome.get(descriptor.key);
    if (!node) {
      node =
        descriptor.type === "loading"
          ? createVirtualTranscriptLoadingGap(descriptor.key)
          : createVirtualTranscriptSpacer(descriptor.key, descriptor.kind);
    }
    if (descriptor.type === "loading") {
      updateVirtualTranscriptLoadingGap(node, descriptor.gap, options);
    } else {
      updateVirtualTranscriptSpacer(node, descriptor.height, descriptor.kind);
    }
    expected.push(node);
  });
  chrome.forEach(function (node, key) {
    if (!expectedChromeKeys.has(key) && node.parentNode === container) {
      container.removeChild(node);
    }
  });
  let anchor = null;
  for (let index = expected.length - 1; index >= 0; index -= 1) {
    const node = expected[index];
    const children = Array.from(container.children || []);
    const nodeIndex = children.indexOf(node);
    const next = nodeIndex >= 0 ? children[nodeIndex + 1] || null : null;
    if (nodeIndex < 0 || next !== anchor) container.insertBefore(node, anchor);
    anchor = node;
  }
}

function measuredElementHeight(node, fallback) {
  let height = 0;
  if (node && typeof node.getBoundingClientRect === "function") {
    const rect = node.getBoundingClientRect();
    height = rect && finiteNumber(rect.height, 0);
  }
  if (height <= 0 && node && finiteNumber(node.offsetHeight, 0) > 0) {
    height = finiteNumber(node.offsetHeight, 0);
  }
  if (height <= 0) return fallback;
  if (
    typeof window !== "undefined" &&
    typeof window.getComputedStyle === "function"
  ) {
    try {
      const style = window.getComputedStyle(node);
      const marginTop = parseFloat(style && style.marginTop) || 0;
      const marginBottom = parseFloat(style && style.marginBottom) || 0;
      if (Number.isFinite(marginTop) && marginTop > 0) height += marginTop;
      if (Number.isFinite(marginBottom) && marginBottom > 0) {
        height += marginBottom;
      }
    } catch (_error) {
      // Ignore computed-style errors on detached/mock nodes.
    }
  }
  return height;
}

function measureVirtualTranscriptRows(container, state, options, dirtyRowKeys) {
  if (!container || !state || finiteNumber(container.clientHeight, 0) <= 0)
    return false;
  const heights = virtualRowHeightsForMode(state, options && options.mode);
  if (!heights) return false;
  const estimatedHeight = positiveHeight(
    options.estimatedRowHeight,
    VIRTUAL_ESTIMATED_ROW_HEIGHT,
  );
  const rows =
    typeof container.querySelectorAll === "function"
      ? container.querySelectorAll(":scope > .assistant-transcript-row")
      : [];
  let changed = false;
  Array.from(rows || []).forEach(function (row) {
    if (!row || typeof row.getAttribute !== "function") return;
    const primaryKey = String(
      row.getAttribute("data-assistant-virtual-row-key") || "",
    ).trim();
    const rowKey = String(
      row.getAttribute("data-assistant-row-key") || "",
    ).trim();
    if (!primaryKey) return;
    if (
      dirtyRowKeys &&
      !dirtyRowKeys.has(rowKey) &&
      !dirtyRowKeys.has(primaryKey)
    ) {
      return;
    }
    const memberKeysRaw = String(
      row.getAttribute("data-assistant-virtual-member-keys") || "",
    ).trim();
    const memberKeys = memberKeysRaw
      ? memberKeysRaw.split("\u001f").filter(Boolean)
      : [primaryKey];
    const height = positiveHeight(
      measuredElementHeight(row, estimatedHeight),
      estimatedHeight,
    );
    const hasPrevious = heights.has(primaryKey);
    const previous = hasPrevious
      ? finiteNumber(heights.get(primaryKey), estimatedHeight)
      : 0;
    if (
      !hasPrevious ||
      Math.abs(previous - height) > VIRTUAL_ROW_HEIGHT_CHANGE_THRESHOLD
    ) {
      heights.set(primaryKey, height);
      changed = true;
    }
    for (let index = 1; index < memberKeys.length; index += 1) {
      const foldedKey = memberKeys[index];
      if (!heights.has(foldedKey) || heights.get(foldedKey) !== 0) {
        heights.set(foldedKey, 0);
        changed = true;
      }
    }
  });
  return changed;
}

function syncVirtualTranscriptWidthInvalidation(container, state) {
  if (!container || !state) return false;
  const nextWidth = Math.round(finiteNumber(container.clientWidth, 0));
  if (nextWidth <= 0) return false;
  const previousWidth = finiteNumber(state.lastMeasuredWidth, 0);
  state.lastMeasuredWidth = nextWidth;
  if (previousWidth > 0 && Math.abs(nextWidth - previousWidth) > 1) {
    clearVirtualTranscriptRowHeights(state);
    state.lastAnchor = null;
    return true;
  }
  return false;
}

function installVirtualTranscriptResizeObserver(container, state) {
  if (!container || !state || state.resizeObserverInstalled) return;
  state.resizeObserverInstalled = true;
  state.lastMeasuredWidth = Math.round(finiteNumber(container.clientWidth, 0));
  if (typeof ResizeObserver !== "function") return;
  try {
    const observer = new ResizeObserver(function () {
      if (state.resizeRaf !== null) return;
      const run = function () {
        state.resizeRaf = null;
        if (syncVirtualTranscriptWidthInvalidation(container, state)) {
          scheduleVirtualTranscriptRender(container, state);
        }
      };
      if (
        typeof window !== "undefined" &&
        typeof window.requestAnimationFrame === "function"
      ) {
        state.resizeRafUsesTimeout = false;
        state.resizeRaf = window.requestAnimationFrame(run);
      } else {
        state.resizeRafUsesTimeout = true;
        state.resizeRaf = setTimeout(run, 0);
      }
    });
    observer.observe(container);
  } catch (_error) {
    // Ignore unsupported ResizeObserver environments.
  }
}

function scheduleVirtualTranscriptRender(container, state) {
  if (state.renderScheduled || !state.latestOptions) return;
  state.renderScheduled = true;
  const scheduledToken = state.renderToken + 1;
  state.renderToken = scheduledToken;
  const scheduledOwnerKey = state.ownerKey;
  transcriptAnimationFrame(function () {
    if (scheduledToken !== state.renderToken) return;
    state.renderScheduled = false;
    if (!state.latestOptions) return;
    if (scheduledOwnerKey !== state.ownerKey) return;
    renderAssistantTranscript(
      Object.assign({}, state.latestOptions, {
        _virtualScrollRender: true,
      }),
    );
  });
}

function installVirtualTranscriptScrollHandler(container, state) {
  if (!container || state.scrollInstalled) return;
  state.scrollInstalled = true;
  container.addEventListener("scroll", function () {
    if (
      container.getAttribute(
        "data-assistant-transcript-programmatic-scroll",
      ) === "true"
    )
      return;
    if (isProgrammaticAnchorScroll(container, state)) {
      // Paging runs after the stickiness listener, so both ignore this scroll.
      clearAnchorScroll(container, state, state.anchorScroll);
      return;
    }
    state.lastAnchor = null;
    if (state.lastVirtual && state.latestOptions) {
      maybeRequestVirtualTranscriptPages(
        container,
        state,
        state.lastVirtual,
        state.latestOptions,
      );
    }
    scheduleVirtualTranscriptRender(container, state);
  });
}

function setMessageCopyButtonState(button, state, labels) {
  if (!button) return;
  const copyLabels =
    labels && typeof labels === "object"
      ? labels
      : button.__assistantTranscriptLabels || {};
  const normalized =
    state === "copied" ? "copied" : state === "failed" ? "failed" : "idle";
  if (button.__assistantMessageCopyResetTimer) {
    clearTimeout(button.__assistantMessageCopyResetTimer);
    button.__assistantMessageCopyResetTimer = null;
  }
  button.setAttribute("data-assistant-copy-state", normalized);
  const labelNode = button.querySelector(".assistant-message-copy-label");
  if (normalized === "copied") {
    const copiedText = transcriptText(copyLabels, "copied");
    if (labelNode) labelNode.textContent = copiedText;
    button.title = copiedText;
  } else if (normalized === "failed") {
    const failedText = transcriptText(copyLabels, "copyFailed");
    if (labelNode) labelNode.textContent = failedText;
    button.title = failedText;
  } else {
    const idleText = transcriptText(copyLabels, "copy");
    if (labelNode) labelNode.textContent = idleText;
    button.title = transcriptText(copyLabels, "copyMessage");
  }
  if (normalized !== "idle") {
    button.__assistantMessageCopyResetTimer = setTimeout(function () {
      setMessageCopyButtonState(button, "idle", copyLabels);
    }, 1400);
  }
}

function extractCleanMessageText(row) {
  if (!row) return "";
  if (typeof row.__assistantMessageCopyText === "string") {
    return row.__assistantMessageCopyText;
  }
  const body = row.querySelector("[data-assistant-transcript-body]");
  if (!body) return "";
  if (typeof body.cloneNode === "function") {
    const clone = body.cloneNode(true);
    if (typeof clone.querySelectorAll === "function") {
      const uiButtons = clone.querySelectorAll(".assistant-code-copy-button");
      for (let index = 0; index < uiButtons.length; index += 1) {
        const node = uiButtons[index];
        if (node && node.parentNode) node.parentNode.removeChild(node);
      }
    }
    return String(clone.textContent || "");
  }
  return String(body.textContent || "");
}

function installDelegatedTranscriptHandlers(container) {
  if (
    !container ||
    container.getAttribute("data-assistant-transcript-delegated") === "true"
  ) {
    return;
  }
  container.setAttribute("data-assistant-transcript-delegated", "true");
  container.addEventListener("click", function (event) {
    const target = event && event.target;
    if (!target || typeof target.closest !== "function") return;
    const copyButton = target.closest('[data-assistant-copy-message="true"]');
    if (copyButton && container.contains(copyButton)) {
      event.preventDefault();
      event.stopPropagation();
      const row = copyButton.closest(".assistant-transcript-row");
      const labels = container.__assistantTranscriptLabels || {};
      copyTextToClipboard(extractCleanMessageText(row)).then(
        function () {
          setMessageCopyButtonState(copyButton, "copied", labels);
        },
        function () {
          setMessageCopyButtonState(copyButton, "failed", labels);
        },
      );
      return;
    }
    const thoughtToggle = target.closest(
      '[data-assistant-thought-toggle="true"]',
    );
    if (thoughtToggle && container.contains(thoughtToggle)) {
      event.preventDefault();
      event.stopPropagation();
      const toggleKey = thoughtToggle.getAttribute(
        "data-assistant-thought-toggle-key",
      );
      if (
        toggleKey &&
        typeof container.__assistantOnToggleExpanded === "function"
      ) {
        container.__assistantOnToggleExpanded(toggleKey);
        return;
      }
      const row = thoughtToggle.closest(".assistant-transcript-row");
      if (row) {
        const nextCollapsed = !row.classList.contains("is-thought-collapsed");
        row.classList.toggle("is-thought-collapsed", nextCollapsed);
        row.classList.toggle("is-thought-expanded", !nextCollapsed);
        thoughtToggle.setAttribute(
          "aria-expanded",
          nextCollapsed ? "false" : "true",
        );
        const chevron = thoughtToggle.querySelector(
          ".assistant-transcript-thought-chevron",
        );
        if (chevron) chevron.textContent = nextCollapsed ? "▸" : "▾";
      }
    }
  });
}

function syncScrollToBottomButton(container) {
  if (!container) return;
  const parent = container.parentElement || container.parentNode;
  if (!parent || typeof parent.querySelector !== "function") return;
  const button = parent.querySelector('[data-role="scroll-to-bottom"]');
  if (!button) return;
  const labels = container.__assistantTranscriptLabels || {};
  const labelText = transcriptText(labels, "scrollToBottom");
  if (labelText) {
    button.setAttribute("aria-label", labelText);
    button.title = labelText;
  }
  if (button.getAttribute("data-assistant-scroll-bottom-bound") !== "true") {
    button.setAttribute("data-assistant-scroll-bottom-bound", "true");
    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      container.setAttribute("data-assistant-transcript-stick", "true");
      stickAssistantTranscriptToBottom(container);
      button.classList.add("hidden");
    });
  }
  const stuck =
    container.getAttribute("data-assistant-transcript-stick") === "true";
  const overflow =
    finiteNumber(container.scrollHeight, 0) -
    finiteNumber(container.clientHeight, 0) -
    finiteNumber(container.scrollTop, 0);
  const visible = !stuck && overflow > 48;
  button.classList.toggle("hidden", !visible);
}

function setCodeCopyButtonState(button, state, labels) {
  if (!button) return;
  const copyLabels =
    labels && typeof labels === "object"
      ? labels
      : button.__assistantTranscriptLabels || {};
  const normalized =
    state === "copied" ? "copied" : state === "failed" ? "failed" : "idle";
  if (button.__assistantCodeCopyResetTimer) {
    clearTimeout(button.__assistantCodeCopyResetTimer);
    button.__assistantCodeCopyResetTimer = null;
  }
  button.setAttribute("data-assistant-copy-state", normalized);
  if (normalized === "copied") {
    button.textContent = transcriptText(copyLabels, "copied");
    button.title = transcriptText(copyLabels, "copied");
  } else if (normalized === "failed") {
    button.textContent = transcriptText(copyLabels, "copyFailed");
    button.title = transcriptText(copyLabels, "copyFailed");
  } else {
    button.textContent = transcriptText(copyLabels, "copy");
    button.title = transcriptText(copyLabels, "copyCode");
  }
  if (normalized !== "idle") {
    button.__assistantCodeCopyResetTimer = setTimeout(function () {
      setCodeCopyButtonState(button, "idle", copyLabels);
    }, 1400);
  }
}

function decorateMarkdownCodeBlocks(body, options) {
  if (!body || typeof body.querySelectorAll !== "function") return;
  const labels = transcriptLabels(options);
  const codeBlocks = Array.prototype.slice.call(
    body.querySelectorAll("pre > code"),
  );
  codeBlocks.forEach(function (code) {
    const pre = code && (code.parentElement || code.parentNode);
    if (!pre || typeof pre.getAttribute !== "function") return;
    if (pre.getAttribute("data-assistant-code-copy") === "true") return;
    pre.setAttribute("data-assistant-code-copy", "true");
    if (pre.classList && typeof pre.classList.add === "function") {
      pre.classList.add("assistant-code-block-with-copy");
    }
    const button = el(
      "button",
      "assistant-code-copy-button",
      transcriptText(labels, "copy"),
    );
    button.type = "button";
    button.__assistantTranscriptLabels = labels;
    button.setAttribute("aria-label", transcriptText(labels, "copyCodeBlock"));
    button.setAttribute("data-assistant-copy-state", "idle");
    button.title = transcriptText(labels, "copyCode");
    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      copyTextToClipboard(code.textContent || "").then(
        function () {
          setCodeCopyButtonState(button, "copied", labels);
        },
        function () {
          setCodeCopyButtonState(button, "failed", labels);
        },
      );
    });
    pre.appendChild(button);
  });
}

function normalizeStatusToken(status) {
  return String(status || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function isAssistantTranscriptNearBottom(element, threshold) {
  if (!element) return true;
  const gap = element.scrollHeight - element.scrollTop - element.clientHeight;
  return gap < (Number(threshold) || 80);
}

function installAssistantTranscriptStickiness(container, threshold) {
  if (
    !container ||
    container.getAttribute("data-assistant-transcript-stick-installed") ===
      "true"
  ) {
    return;
  }
  container.setAttribute("data-assistant-transcript-stick-installed", "true");
  container.setAttribute(
    "data-assistant-transcript-stick",
    isAssistantTranscriptNearBottom(container, threshold) ? "true" : "false",
  );
  container.setAttribute(
    "data-assistant-transcript-last-scroll-top",
    String(finiteNumber(container.scrollTop, 0)),
  );
  container.addEventListener("scroll", function () {
    const previousScrollTop = finiteNumber(
      container.getAttribute("data-assistant-transcript-last-scroll-top"),
      finiteNumber(container.scrollTop, 0),
    );
    const currentScrollTop = finiteNumber(container.scrollTop, 0);
    if (
      isProgrammaticAnchorScroll(
        container,
        virtualTranscriptStates.get(container),
      )
    )
      return;
    if (
      container.getAttribute(
        "data-assistant-transcript-programmatic-scroll",
      ) === "true"
    ) {
      if (currentScrollTop < previousScrollTop) {
        cancelAssistantTranscriptBottomStick(container);
        container.removeAttribute(
          "data-assistant-transcript-programmatic-scroll",
        );
        container.setAttribute(
          "data-assistant-transcript-last-scroll-top",
          String(currentScrollTop),
        );
        container.setAttribute("data-assistant-transcript-stick", "false");
        syncScrollToBottomButton(container);
      }
      return;
    }
    container.setAttribute(
      "data-assistant-transcript-last-scroll-top",
      String(currentScrollTop),
    );
    if (
      currentScrollTop === previousScrollTop &&
      container.getAttribute("data-assistant-transcript-stick") === "false"
    )
      return;
    if (currentScrollTop < previousScrollTop) {
      container.setAttribute("data-assistant-transcript-stick", "false");
      syncScrollToBottomButton(container);
      return;
    }
    container.setAttribute(
      "data-assistant-transcript-stick",
      isAssistantTranscriptNearBottom(container, threshold) ? "true" : "false",
    );
    syncScrollToBottomButton(container);
  });
  container.addEventListener(
    "wheel",
    function (event) {
      if (event.deltaY >= 0 || container.scrollTop <= 0) return;
      cancelAssistantTranscriptBottomStick(container);
      container.setAttribute("data-assistant-transcript-stick", "false");
      container.removeAttribute(
        "data-assistant-transcript-programmatic-scroll",
      );
      syncScrollToBottomButton(container);
    },
    { passive: true },
  );
}

function shouldStickAssistantTranscript(container, threshold) {
  if (!container) return true;
  const stored = container.getAttribute("data-assistant-transcript-stick");
  if (stored === "true" || stored === "false") return stored === "true";
  const stick = isAssistantTranscriptNearBottom(container, threshold);
  container.setAttribute(
    "data-assistant-transcript-stick",
    stick ? "true" : "false",
  );
  return stick;
}

function stickAssistantTranscriptToBottom(container) {
  if (!container) return;
  let state = transcriptBottomStickStates.get(container);
  if (!state) {
    state = {
      generation: 0,
      scheduled: false,
      cancelled: false,
      ownerKey: "",
    };
    transcriptBottomStickStates.set(container, state);
  }
  state.cancelled = false;
  state.generation += 1;
  state.ownerKey = String(
    container.getAttribute("data-assistant-transcript-owner-key") || "",
  );
  container.setAttribute(
    "data-assistant-transcript-programmatic-scroll",
    "true",
  );
  finishAssistantTranscriptBottomStick(container);
  scheduleAssistantTranscriptBottomStick(container, state);
}

function finishAssistantTranscriptBottomStick(container) {
  container.scrollTop = container.scrollHeight;
  container.setAttribute(
    "data-assistant-transcript-last-scroll-top",
    String(finiteNumber(container.scrollTop, 0)),
  );
  syncScrollToBottomButton(container);
}

function cancelAssistantTranscriptBottomStick(container) {
  const state = transcriptBottomStickStates.get(container);
  if (!state) return;
  state.cancelled = true;
  state.generation += 1;
}

function scheduleAssistantTranscriptBottomStick(container, state) {
  if (state.scheduled || state.cancelled) return;
  state.scheduled = true;
  const scheduledGeneration = state.generation;
  const scheduledOwnerKey = state.ownerKey;
  transcriptAnimationFrame(function () {
    if (scheduledGeneration !== state.generation) {
      state.scheduled = false;
      scheduleAssistantTranscriptBottomStick(container, state);
      return;
    }
    if (
      state.cancelled ||
      scheduledOwnerKey !==
        String(
          container.getAttribute("data-assistant-transcript-owner-key") || "",
        ) ||
      container.getAttribute("data-assistant-transcript-stick") !== "true"
    ) {
      state.scheduled = false;
      state.cancelled = true;
      container.removeAttribute(
        "data-assistant-transcript-programmatic-scroll",
      );
      return;
    }
    finishAssistantTranscriptBottomStick(container);
    transcriptAnimationFrame(function () {
      if (scheduledGeneration !== state.generation) {
        state.scheduled = false;
        scheduleAssistantTranscriptBottomStick(container, state);
        return;
      }
      if (
        state.cancelled ||
        scheduledOwnerKey !==
          String(
            container.getAttribute("data-assistant-transcript-owner-key") || "",
          ) ||
        container.getAttribute("data-assistant-transcript-stick") !== "true"
      ) {
        state.scheduled = false;
        state.cancelled = true;
        container.removeAttribute(
          "data-assistant-transcript-programmatic-scroll",
        );
        return;
      }
      state.scheduled = false;
      container.removeAttribute(
        "data-assistant-transcript-programmatic-scroll",
      );
      container.setAttribute("data-assistant-transcript-stick", "true");
    });
  });
}

function assistantToolDisplaySelection(tool) {
  return selectAcpToolCallDisplay({
    toolName: tool && tool.toolName,
    title: tool && tool.title,
    kind: tool && tool.toolKind,
    inputSummary: tool && tool.inputSummary,
    resultSummary: tool && tool.resultSummary,
    summary: tool && tool.summary,
  });
}

function compactAssistantToolName(tool, fallback) {
  return (
    assistantToolDisplaySelection(tool).primary || String(fallback || "Tool")
  );
}

function transcriptLabels(options) {
  const labels =
    options && options.labels && typeof options.labels === "object"
      ? options.labels
      : {};
  return labels.transcript && typeof labels.transcript === "object"
    ? labels.transcript
    : labels;
}

function transcriptLabel(options, key, fallback) {
  const labels = transcriptLabels(options);
  return String((labels && labels[key]) || fallback || "");
}

const DEFAULT_TRANSCRIPT_TEXT = Object.freeze({
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Copy failed",
  copyCode: "Copy code",
  copyCodeBlock: "Copy code block",
  copyMessage: "Copy message",
  scrollToBottom: "Scroll to bottom",
  thinking: "Thought",
  collapse: "Collapse",
  expand: "Expand",
});

function transcriptText(labels, key) {
  return String((labels && labels[key]) || DEFAULT_TRANSCRIPT_TEXT[key] || key);
}

function compactAssistantToolSummary(tool) {
  return assistantToolDisplaySelection(tool).secondary || "";
}

function assistantTooltipText(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(function (line) {
      return line.replace(/[ \t]+/g, " ").trim();
    })
    .filter(Boolean)
    .join("\n")
    .trim();
}

function assistantToolCommandTooltip(tool, fallback) {
  const selection = assistantToolDisplaySelection(tool);
  const name =
    assistantTooltipText(selection.primary) || String(fallback || "Tool");
  const detail = assistantTooltipText(selection.secondary);
  return detail && detail !== name ? name + ": " + detail : name;
}

function setAssistantTooltip(node, text) {
  const value = assistantTooltipText(text);
  if (!node || !value) return;
  node.title = value;
  node.setAttribute("aria-label", value);
}

function toolToneClass(status) {
  switch (normalizeStatusToken(status)) {
    case "completed":
    case "succeeded":
      return "is-completed";
    case "failed":
    case "error":
      return "is-failed";
    case "in_progress":
    case "running":
      return "is-running";
    case "pending":
    default:
      return "is-pending";
  }
}

function createItemPresentationRow(item) {
  if (!item || !item.itemId || !item.itemKind) return null;
  return Object.assign({}, item, {
    rowKey: "item:" + String(item.itemId),
    itemIds: [String(item.itemId)],
    rowKind: String(item.itemKind),
  });
}

function isHiddenEmptyTranscriptItem(item) {
  if (!item || typeof item !== "object") return true;
  const kind = String(item.itemKind || item.rowKind || "");
  if (kind === "plan") return true;
  if (
    kind === "message" &&
    String(item.role || "assistant") === "assistant" &&
    String(item.status || "").trim() !== "streaming" &&
    !String(item.text || "").trim() &&
    !(item.revision && Number(item.revision.count || 0) > 0)
  ) {
    return true;
  }
  if (
    kind === "thought" &&
    String(item.status || "").trim() !== "streaming" &&
    !String(item.text || "").trim()
  ) {
    return true;
  }
  return false;
}

function buildPresentationItemRows(items) {
  return (Array.isArray(items) ? items : [])
    .filter(function (item) {
      return !isHiddenEmptyTranscriptItem(item);
    })
    .map(createItemPresentationRow)
    .filter(Boolean);
}

function toolActivitySummaryState(items) {
  const tools = Array.isArray(items) ? items : [];
  const states = tools.map(function (tool) {
    return normalizeStatusToken(tool && tool.status);
  });
  const completedCount = states.filter(function (state) {
    return state === "completed" || state === "succeeded";
  }).length;
  const failedCount = states.filter(function (state) {
    return state === "failed" || state === "error";
  }).length;
  if (tools.length > 0 && completedCount === tools.length) return "completed";
  if (tools.length > 0 && failedCount === tools.length) return "failed";
  if (failedCount > 0) return "failed";
  if (states.indexOf("in_progress") >= 0 || states.indexOf("running") >= 0) {
    return "in_progress";
  }
  if (states.indexOf("pending") >= 0) return "pending";
  return "completed";
}

function stableToolActivityGroupKey(run, fallbackIndex) {
  const first = run[0] || {};
  return (
    String(first.itemId || "").trim() || "unknown-" + String(fallbackIndex || 0)
  );
}

function createToolActivityGroup(run, expandedIds, fallbackIndex) {
  const first = run[0] || {};
  const last = run[run.length - 1] || first;
  const rowKey = "tool-run:" + stableToolActivityGroupKey(run, fallbackIndex);
  return {
    rowKey,
    itemIds: run.map(function (item) {
      return String(item.itemId);
    }),
    rowKind: "tool-activity-group",
    items: run,
    createdAt: first.createdAt,
    updatedAt: last.updatedAt || last.createdAt,
    status: last.status,
    expanded:
      expandedIds &&
      typeof expandedIds.has === "function" &&
      expandedIds.has(rowKey),
  };
}

const THOUGHT_PREVIEW_MAX_CHARS = 240;

function formatThoughtTailPreview(text) {
  const normalized = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return "";
  if (normalized.length <= THOUGHT_PREVIEW_MAX_CHARS) return normalized;
  return "…" + normalized.slice(-THOUGHT_PREVIEW_MAX_CHARS);
}

function thoughtToggleKey(item) {
  return "thought-expand:item:" + String(item.itemId);
}

function withThoughtExpansion(item, _mode, expandedIds) {
  if (!item || item.rowKind !== "thought") return item;
  const hasSet = expandedIds && typeof expandedIds.has === "function";
  const toggleKey = thoughtToggleKey(item);
  return Object.assign({}, item, {
    expanded: hasSet ? expandedIds.has(toggleKey) : false,
    thoughtToggleKey: toggleKey,
  });
}

function hasPriorAssistantMessageInTurn(virtual) {
  if (!virtual || !Array.isArray(virtual.positions)) return false;
  const startIndex = nonNegativeInteger(virtual.startIndex, 0);
  for (let index = virtual.positions.length - 1; index >= 0; index -= 1) {
    const position = virtual.positions[index];
    if (!position || position.index >= startIndex) continue;
    const item = position.entry && position.entry.item;
    if (isHiddenEmptyTranscriptItem(item)) continue;
    if (item.itemKind === "message") {
      return String(item.role || "assistant") === "assistant";
    }
  }
  return false;
}

function buildTranscriptRenderItems(items, mode, expandedIds, virtual) {
  let seenAssistantInTurn = hasPriorAssistantMessageInTurn(virtual);
  const presentationRows = buildPresentationItemRows(items).map(function (row) {
    const withThought = withThoughtExpansion(row, mode, expandedIds);
    if (withThought.rowKind === "message") {
      const role = String(withThought.role || "assistant");
      if (role === "assistant") {
        const assistantContinuation = seenAssistantInTurn;
        seenAssistantInTurn = true;
        return Object.assign({}, withThought, { assistantContinuation });
      }
      seenAssistantInTurn = false;
    }
    return withThought;
  });
  if (mode !== "bubble") return presentationRows;
  const entries = [];
  let toolRun = [];
  function flush() {
    if (toolRun.length === 1) entries.push(toolRun[0]);
    if (toolRun.length > 1)
      entries.push(
        createToolActivityGroup(toolRun, expandedIds, entries.length),
      );
    toolRun = [];
  }
  presentationRows.forEach(function (item) {
    if (item.rowKind === "tool-call") {
      toolRun.push(item);
      return;
    }
    flush();
    entries.push(item);
  });
  flush();
  return entries;
}

function itemRole(item) {
  if (item.rowKind === "message") return String(item.role || "assistant");
  if (item.rowKind === "tool-call" || item.rowKind === "tool-activity-group") {
    return "tool";
  }
  if (item.rowKind === "permission") return "permission";
  if (item.rowKind === "thought") return "process";
  return String(item.rowKind || "status");
}

function createTranscriptNode(item) {
  const row = el("article", "assistant-transcript-row");
  row.setAttribute("data-assistant-row-key", String(item.rowKey || ""));
  row.setAttribute(
    "data-assistant-item-ids",
    (Array.isArray(item.itemIds) ? item.itemIds : []).join("\u001f"),
  );
  if (item.itemIds && item.itemIds.length === 1) {
    row.setAttribute("data-assistant-item-id", String(item.itemIds[0]));
  }
  const meta = el("div", "assistant-transcript-meta");
  const body = el("div", "assistant-transcript-body");
  body.setAttribute("data-assistant-transcript-body", "true");
  row.appendChild(meta);
  row.appendChild(body);
  return row;
}

function updateTranscriptClasses(row, item, options) {
  const kind = String(item.rowKind || "status");
  const role = itemRole(item);
  const variant = String((options && options.variant) || "acp-chat");
  row.className = "assistant-transcript-row";
  row.setAttribute("data-assistant-panel-kind", variant);
  row.setAttribute("data-assistant-item-kind", kind);
  row.setAttribute("data-assistant-role", role);
  row.classList.toggle("is-tool", role === "tool");
  row.classList.toggle("is-process", kind === "process" || kind === "thought");
  row.classList.toggle("is-permission", kind === "permission");
  row.classList.toggle(
    "is-workspace-activity",
    kind === "status" && item.label === "workspace-activity",
  );
  row.classList.toggle(
    "is-status",
    kind !== "message" &&
      kind !== "process" &&
      kind !== "thought" &&
      role !== "tool",
  );
  row.classList.toggle(
    "level-warn",
    String(item.level || "").trim() === "warn",
  );
  row.classList.toggle(
    "level-error",
    String(item.level || "").trim() === "error",
  );
  row.classList.toggle(
    "is-streaming",
    String(item.status || "").trim() === "streaming",
  );
  row.classList.toggle(
    "is-error",
    String(item.status || "").trim() === "error",
  );
  row.classList.toggle(
    "is-assistant-continuation",
    kind === "message" &&
      role === "assistant" &&
      item.assistantContinuation === true,
  );
  row.classList.toggle(
    "has-revision",
    kind === "message" &&
      Boolean(item.revision && Number(item.revision.count || 0) > 0),
  );
  if (item.rowKind === "tool-activity-group") {
    row.classList.add("is-tool-activity-group");
    row.classList.toggle("is-expanded", item.expanded === true);
    row.classList.toggle("is-collapsed", item.expanded !== true);
  }
  if (item.rowKind === "thought") {
    const collapsed = item.expanded === false;
    row.classList.toggle("is-thought-collapsed", collapsed);
    row.classList.toggle("is-thought-expanded", !collapsed);
  }
}

function appendToolDisplay(parent, tool, options) {
  const fallback = transcriptLabel(options, "tool", "Tool");
  const tooltip = assistantToolCommandTooltip(tool, fallback);
  const badge = el(
    "span",
    "assistant-transcript-tool-badge",
    compactAssistantToolName(tool, fallback),
  );
  setAssistantTooltip(badge, tooltip);
  if (tool && tool.toolKind === "subagent")
    badge.textContent = transcriptLabel(options, "subagent", "Subagent");
  parent.appendChild(badge);
  if (Array.isArray(tool && tool.progressTasks) && tool.progressTasks.length) {
    const list = el("div", "assistant-transcript-subagent-tasks");
    const row = parent.closest && parent.closest("[data-assistant-item-kind]");
    const expandedTaskIds = row && row.__assistantSubagentExpandedTaskIds;
    tool.progressTasks.forEach(function (task) {
      const details = el("details", "assistant-transcript-subagent-task");
      details.setAttribute("data-task-id", String(task.id || ""));
      details.open = !!(
        expandedTaskIds && expandedTaskIds.has(String(task.id || ""))
      );
      details.addEventListener("toggle", function () {
        if (!row) return;
        if (!(row.__assistantSubagentExpandedTaskIds instanceof Set))
          row.__assistantSubagentExpandedTaskIds = new Set();
        if (details.open)
          row.__assistantSubagentExpandedTaskIds.add(String(task.id || ""));
        else
          row.__assistantSubagentExpandedTaskIds.delete(String(task.id || ""));
      });
      const statusLabel =
        {
          queued: "taskQueued",
          running: "taskRunning",
          completed: "taskCompleted",
          failed: "taskFailed",
          canceled: "taskCanceled",
          state_unknown: "taskUnknown",
        }[String(task.status || "")] || "taskUnknown";
      const summaryLine = el(
        "summary",
        "",
        transcriptLabel(options, statusLabel, String(task.status || "")) +
          " · " +
          String(task.model || "") +
          " · " +
          String(task.mode || "") +
          " · " +
          (Math.max(0, Number(task.elapsedMs) || 0) / 1000).toFixed(1) +
          "s",
      );
      summaryLine.setAttribute(
        "aria-label",
        transcriptLabel(options, "taskDetails", "Task details"),
      );
      details.appendChild(summaryLine);
      const text = [task.text, task.code].filter(Boolean).join("\n");
      if (text) details.appendChild(el("pre", "", text));
      list.appendChild(details);
    });
    parent.appendChild(list);
  }
  const summary = compactAssistantToolSummary(tool);
  if (summary) {
    const summaryNode = el(
      "span",
      "assistant-transcript-tool-summary",
      summary,
    );
    setAssistantTooltip(summaryNode, tooltip);
    parent.appendChild(summaryNode);
  }
}

function permissionToneClass(status) {
  switch (normalizeStatusToken(status)) {
    case "approved":
      return "is-completed";
    case "denied":
    case "cancelled":
    case "canceled":
      return "is-failed";
    case "pending":
    default:
      return "is-running";
  }
}

function permissionIcon(status) {
  switch (normalizeStatusToken(status)) {
    case "approved":
      return "✓";
    case "denied":
    case "cancelled":
    case "canceled":
      return "×";
    case "pending":
    default:
      return "!";
  }
}

function renderRevisionBadge(parent, revision, className, options) {
  if (!revision || Number(revision.count || 0) <= 0) return;
  const badge = el(
    "span",
    className || "assistant-transcript-revision-badge",
    transcriptLabel(options, "revised") + " " + String(revision.count) + "x",
  );
  badge.title =
    transcriptLabel(options, "latestRevision") +
    ": " +
    String(revision.status || "") +
    ", repair round " +
    String(Number(revision.repairRound || 0));
  parent.appendChild(badge);
}

function renderPresentationRow(row, item, options) {
  const renderMarkdown =
    options.renderMarkdown ||
    function (value) {
      return String(value || "");
    };
  const formatTime =
    typeof options.formatTime === "function"
      ? options.formatTime
      : function (value) {
          return String(value || "");
        };
  const formattedTime = function (value) {
    try {
      return formatTime(value);
    } catch (_error) {
      return String(value || "");
    }
  };
  const renderMarkdownBody = function (target, value) {
    try {
      target.innerHTML = renderMarkdown(String(value || ""));
      decorateMarkdownCodeBlocks(target, options);
    } catch (_error) {
      target.textContent = String(value || "");
    }
  };
  const meta = row.querySelector(".assistant-transcript-meta");
  const body = row.querySelector("[data-assistant-transcript-body]");
  updateTranscriptClasses(row, item, options);
  while (row.children.length > 2) row.removeChild(row.lastChild);
  clearNode(meta);
  clearNode(body);
  body.className = "assistant-transcript-body";
  row.onclick = null;
  row.onkeydown = null;
  if (item.rowKind === "message") {
    const role = String(item.role || "assistant");
    const isAssistantContinuation =
      role === "assistant" && item.assistantContinuation === true;
    row.__assistantMessageCopyText = String(item.text || "");
    if (!isAssistantContinuation) {
      meta.appendChild(
        el(
          "span",
          "assistant-transcript-role",
          transcriptLabel(options, role, role),
        ),
      );
    }
    renderRevisionBadge(meta, item.revision, undefined, options);
    if (!isAssistantContinuation) {
      meta.appendChild(
        el("span", "assistant-transcript-time", formattedTime(item.createdAt)),
      );
    }
    if (role === "user" || role === "assistant") {
      const labels = transcriptLabels(options);
      const copyBtn = el("button", "assistant-message-copy-button");
      copyBtn.type = "button";
      copyBtn.__assistantTranscriptLabels = labels;
      copyBtn.setAttribute("data-assistant-copy-message", "true");
      copyBtn.setAttribute("data-assistant-copy-state", "idle");
      copyBtn.setAttribute("aria-label", transcriptText(labels, "copyMessage"));
      copyBtn.title = transcriptText(labels, "copyMessage");
      const icon = el("span", "zs-icon zs-icon-sm zs-icon-content-copy");
      icon.setAttribute("aria-hidden", "true");
      copyBtn.appendChild(icon);
      copyBtn.appendChild(
        el(
          "span",
          "assistant-message-copy-label",
          transcriptText(labels, "copy"),
        ),
      );
      meta.appendChild(copyBtn);
    }
    if (String(item.status || "").trim() === "streaming") {
      body.textContent = String(item.text || "");
      return;
    }
    body.classList.add("assistant-transcript-markdown-body");
    renderMarkdownBody(body, item.text);
    return;
  }
  if (item.rowKind === "thought") {
    const labels = transcriptLabels(options);
    const expanded = item.expanded !== false;
    const thoughtLabel = String(
      item.label ||
        transcriptLabel(options, "thinking") ||
        transcriptText(labels, "thinking"),
    );
    const toggle = el("button", "assistant-transcript-thought-toggle");
    toggle.type = "button";
    toggle.setAttribute("data-assistant-thought-toggle", "true");
    if (item.thoughtToggleKey) {
      toggle.setAttribute(
        "data-assistant-thought-toggle-key",
        String(item.thoughtToggleKey),
      );
    }
    toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    const chevron = el(
      "span",
      "assistant-transcript-thought-chevron",
      expanded ? "▾" : "▸",
    );
    chevron.setAttribute("aria-hidden", "true");
    toggle.appendChild(chevron);
    toggle.appendChild(
      el("span", "assistant-transcript-thought-label", thoughtLabel),
    );
    const preview = el("span", "assistant-transcript-thought-preview");
    preview.setAttribute("aria-hidden", "true");
    preview.appendChild(
      el(
        "span",
        "assistant-transcript-thought-preview-track",
        formatThoughtTailPreview(item.text),
      ),
    );
    toggle.appendChild(preview);
    meta.appendChild(toggle);
    if (String(item.status || "").trim() === "streaming") {
      body.textContent = String(item.text || "");
      return;
    }
    body.classList.add("assistant-transcript-markdown-body");
    renderMarkdownBody(body, item.text);
    return;
  }
  if (item.rowKind === "permission") {
    meta.textContent = transcriptLabel(options, "permission");
    const led = el(
      "span",
      "assistant-transcript-tool-led " + permissionToneClass(item.status),
    );
    led.setAttribute("aria-hidden", "true");
    const icon = el(
      "span",
      "assistant-transcript-permission-icon",
      permissionIcon(item.status),
    );
    icon.setAttribute("aria-hidden", "true");
    body.appendChild(led);
    body.appendChild(icon);
    body.appendChild(
      el(
        "span",
        "assistant-transcript-permission-summary",
        String(item.summary || item.title || "Permission request"),
      ),
    );
    return;
  }
  if (item.rowKind === "tool-call") {
    meta.textContent = transcriptLabel(options, "tool");
    const led = el(
      "span",
      "assistant-transcript-tool-led " + toolToneClass(item.status),
    );
    led.setAttribute("aria-hidden", "true");
    body.appendChild(led);
    appendToolDisplay(body, item, options);
    return;
  }
  if (item.rowKind === "tool-activity-group") {
    const summaryState = toolActivitySummaryState(item.items);
    const summary = el("button", "assistant-transcript-tool-activity-summary");
    summary.type = "button";
    summary.setAttribute(
      "aria-expanded",
      item.expanded === true ? "true" : "false",
    );
    summary.setAttribute(
      "aria-label",
      (item.expanded === true
        ? transcriptLabel(options, "collapse")
        : transcriptLabel(options, "expand")) +
        " " +
        transcriptLabel(options, "toolActivity"),
    );
    const led = el(
      "span",
      "assistant-transcript-tool-led " + toolToneClass(summaryState),
    );
    led.setAttribute("aria-hidden", "true");
    const chevron = el(
      "span",
      "assistant-transcript-tool-activity-chevron",
      item.expanded === true ? "−" : "+",
    );
    chevron.setAttribute("aria-hidden", "true");
    meta.appendChild(
      el(
        "span",
        "assistant-transcript-role",
        transcriptLabel(options, "toolActivity") +
          " (" +
          String(item.items.length) +
          ")",
      ),
    );
    summary.appendChild(chevron);
    summary.appendChild(led);
    const activityTooltip = toolActivityTooltipText(item.items, options);
    setAssistantTooltip(summary, activityTooltip);
    const summaryText = el(
      "span",
      "assistant-transcript-tool-summary",
      toolGroupSummaryText(item.items, options),
    );
    setAssistantTooltip(summaryText, activityTooltip);
    summary.appendChild(summaryText);
    if (typeof options.onToggleExpanded === "function") {
      summary.addEventListener("click", function (event) {
        event.stopPropagation();
        options.onToggleExpanded(item.rowKey);
      });
    }
    body.appendChild(summary);
    if (item.expanded === true) {
      const list = el("div", "assistant-transcript-tool-activity-list");
      item.items.forEach(function (tool) {
        const entry = el(
          "div",
          "assistant-transcript-tool-activity-item " +
            toolToneClass(tool.status),
        );
        setAssistantTooltip(
          entry,
          assistantToolCommandTooltip(
            tool,
            transcriptLabel(options, "tool", "Tool"),
          ),
        );
        const toolLed = el(
          "span",
          "assistant-transcript-tool-led " + toolToneClass(tool.status),
        );
        toolLed.setAttribute("aria-hidden", "true");
        entry.appendChild(toolLed);
        appendToolDisplay(entry, tool, options);
        list.appendChild(entry);
      });
      row.appendChild(list);
    }
    return;
  }
  if (item.rowKind === "status" && item.label === "workspace-activity") {
    meta.textContent = transcriptLabel(options, "workspace");
    const relativePath =
      item.details &&
      typeof item.details === "object" &&
      item.details.relativePath
        ? item.details.relativePath
        : item.text;
    const fileIcon = el(
      "span",
      "assistant-transcript-workspace-file-icon zs-icon zs-icon-sm zs-icon-edit-document",
    );
    fileIcon.setAttribute("aria-hidden", "true");
    body.appendChild(fileIcon);
    body.appendChild(
      el(
        "span",
        "assistant-transcript-workspace-path",
        String(relativePath || ""),
      ),
    );
    return;
  }
  meta.textContent = String(item.label || transcriptLabel(options, "status"));
  body.textContent = String(item.text || "");
}

function toolGroupSummaryText(items, options) {
  const tools = Array.isArray(items) ? items : [];
  const failedCount = tools.filter(function (tool) {
    return normalizeStatusToken(tool.status) === "failed";
  }).length;
  const runningCount = tools.filter(function (tool) {
    const status = normalizeStatusToken(tool.status);
    return status === "in_progress" || status === "running";
  }).length;
  const pendingCount = tools.filter(function (tool) {
    return normalizeStatusToken(tool.status) === "pending";
  }).length;
  return [
    String(tools.length) + " " + transcriptLabel(options, "tools"),
    failedCount
      ? String(failedCount) + " " + transcriptLabel(options, "failed")
      : "",
    runningCount
      ? String(runningCount) + " " + transcriptLabel(options, "running")
      : "",
    pendingCount
      ? String(pendingCount) + " " + transcriptLabel(options, "pending")
      : "",
  ]
    .filter(Boolean)
    .join(" • ");
}

function toolActivityTooltipText(items, options) {
  const fallback = transcriptLabel(options, "tool", "Tool");
  return (Array.isArray(items) ? items : [])
    .map(function (tool) {
      return assistantToolCommandTooltip(tool, fallback);
    })
    .filter(Boolean)
    .join("\n");
}

function renderAssistantTranscriptItem(row, item, options) {
  renderPresentationRow(row, item || {}, options || {});
}

function createRow(item, options) {
  return createTranscriptNode(item || {}, options || {});
}

function transcriptItemSignature(item, options) {
  const source = item || {};
  const expanded =
    source.rowKind === "tool-activity-group"
      ? source.expanded === true
        ? "expanded"
        : "collapsed"
      : source.rowKind === "thought"
        ? source.expanded === false
          ? "collapsed"
          : "expanded"
        : "collapsed";
  return [
    options && options.variant,
    options && options.mode,
    source.rowKey,
    source.itemIds && source.itemIds.join(","),
    source.rowKind,
    source.role,
    source.assistantContinuation ? "cont" : "head",
    source.status,
    source.label,
    source.text,
    source.summary,
    source.title,
    source.createdAt,
    source.updatedAt,
    source.toolName,
    source.toolKind,
    source.inputSummary,
    source.resultSummary,
    JSON.stringify(source.progressTasks || []),
    expanded,
    source.revision && source.revision.count,
    source.revision && source.revision.status,
    Array.isArray(source.items)
      ? source.items
          .map(function (entry) {
            return [
              entry && entry.itemId,
              entry && entry.status,
              entry && entry.toolName,
              entry && entry.summary,
              entry && entry.resultSummary,
              JSON.stringify((entry && entry.progressTasks) || []),
            ].join(":");
          })
          .join("|")
      : "",
  ].join("\u001f");
}

function renderAssistantTranscriptItemIfChanged(row, item, options) {
  const signature = transcriptItemSignature(item || {}, options || {});
  if (row.getAttribute("data-assistant-render-signature") === signature) {
    return false;
  }
  const kind = String((item && item.rowKind) || "");
  const state = String((item && item.status) || "");
  const nextText = String((item && item.text) || "");
  const previousText = row.getAttribute("data-assistant-stream-text");
  const body = row.querySelector("[data-assistant-transcript-body]");
  if (
    (kind === "message" || kind === "thought") &&
    state === "streaming" &&
    previousText !== null &&
    nextText.startsWith(previousText) &&
    body
  ) {
    const suffix = nextText.slice(previousText.length);
    const textNode = body.firstChild;
    if (
      suffix &&
      textNode &&
      textNode === body.lastChild &&
      typeof textNode.appendData === "function"
    ) {
      textNode.appendData(suffix);
    } else if (suffix) {
      body.textContent = nextText;
    }
    updateTranscriptClasses(row, item, options || {});
    if (kind === "message") {
      row.__assistantMessageCopyText = nextText;
    } else if (kind === "thought") {
      const previewTrack = row.querySelector(
        ".assistant-transcript-thought-preview-track",
      );
      if (previewTrack) {
        previewTrack.textContent = formatThoughtTailPreview(nextText);
      }
    }
    row.setAttribute("data-assistant-stream-text", nextText);
    row.setAttribute("data-assistant-render-signature", signature);
    return true;
  }
  renderAssistantTranscriptItem(row, item, options);
  if (state === "streaming" && (kind === "message" || kind === "thought")) {
    row.setAttribute("data-assistant-stream-text", nextText);
  } else {
    row.removeAttribute("data-assistant-stream-text");
  }
  row.setAttribute("data-assistant-render-signature", signature);
  return true;
}

function applyAssistantTranscriptEffectsUnsafe(options) {
  const opts = options || {};
  const effect = opts.effect || {};
  const container = opts.container;
  const nodeMap = transcriptNodeMap(container, opts.nodeMap);
  if (
    effect.kind !== "mutations" ||
    effect.onSelectedPage !== true ||
    !container ||
    !nodeMap
  ) {
    return {
      ok: effect.kind === "mutations" && effect.onSelectedPage !== true,
      measuredChanged: false,
    };
  }
  const affected = new Map();
  (Array.isArray(opts.affectedItems) ? opts.affectedItems : []).forEach(
    function (item) {
      const itemId = String(item && item.itemId ? item.itemId : "").trim();
      if (itemId) affected.set(itemId, item);
    },
  );
  const operations = new Map();
  (Array.isArray(effect.mutations) ? effect.mutations : []).forEach(
    function (mutation) {
      const id = String(
        mutation && mutation.op === "upsert_item"
          ? mutation.item && mutation.item.itemId
          : mutation && mutation.itemId,
      ).trim();
      if (id) operations.set(id, mutation.op);
    },
  );
  const structural = Array.from(operations.values()).some(function (op) {
    return op === "upsert_item" || op === "delete_item";
  });
  const pageItems = Array.isArray(effect.pageItems) ? effect.pageItems : null;
  if (structural && !pageItems) {
    return { ok: false, measuredChanged: false };
  }
  let virtualState = null;
  let virtual = null;
  let rawItems = pageItems;
  if (opts.virtualized) {
    if (!opts.page || !Array.isArray(opts.page.items)) {
      return { ok: false, measuredChanged: false };
    }
    virtualState = opts.virtualState || getVirtualTranscriptState(container);
    const merged = mergeVirtualTranscriptPage(virtualState, opts.page, opts);
    if (!merged) return { ok: false, measuredChanged: false };
    virtual = buildVirtualTranscriptWindow(container, virtualState, opts);
    rawItems = virtual.items;
  }
  if (!rawItems) {
    operations.forEach(function (operation, itemId) {
      if (operation === "delete_item") return;
      const item = affected.get(itemId);
      const row = nodeMap.get("item:" + itemId);
      const presentation = createItemPresentationRow(item);
      if (!row || !presentation) return;
      renderAssistantTranscriptItemIfChanged(row, presentation, opts);
    });
    return { ok: true, measuredChanged: false };
  }
  const rows = buildTranscriptRenderItems(
    rawItems,
    opts.mode === "bubble" ? "bubble" : "plain",
    opts.expandedIds,
    virtual,
  );
  const desiredKeys = new Set(
    rows.map(function (row) {
      return row.rowKey;
    }),
  );
  const changedItemIds = new Set(operations.keys());
  (Array.isArray(effect.evictedItemIds) ? effect.evictedItemIds : []).forEach(
    function (itemId) {
      changedItemIds.add(String(itemId));
    },
  );
  const dirtyRowKeys = new Set();
  let removedRows = 0;
  nodeMap.forEach(function (row, rowKey) {
    if (desiredKeys.has(String(rowKey))) return;
    if (row && row.parentNode === container) container.removeChild(row);
    nodeMap.delete(rowKey);
    dirtyRowKeys.add(String(rowKey));
    removedRows += 1;
  });
  let insertedRows = 0;
  let updatedRows = 0;
  rows.forEach(function (presentation, index) {
    const rowKey = String(presentation.rowKey);
    let row = nodeMap.get(rowKey);
    const representedItemIds = presentation.itemIds.join("\u001f");
    const membershipChanged =
      !!row &&
      row.getAttribute("data-assistant-item-ids") !== representedItemIds;
    const touchesChangedItem = presentation.itemIds.some(function (itemId) {
      return changedItemIds.has(itemId);
    });
    const continuationChanged =
      !!row &&
      presentation.rowKind === "message" &&
      row.classList.contains("is-assistant-continuation") !==
        (presentation.assistantContinuation === true);
    if (!row) {
      row = createRow(presentation, { variant: opts.variant });
      nodeMap.set(rowKey, row);
      dirtyRowKeys.add(rowKey);
      insertedRows += 1;
    } else if (membershipChanged || touchesChangedItem || continuationChanged) {
      dirtyRowKeys.add(rowKey);
    }
    row.setAttribute("data-assistant-item-ids", representedItemIds);
    applyVirtualTranscriptRowMetadata(row, presentation, index, virtual);
    if (
      dirtyRowKeys.has(rowKey) &&
      renderAssistantTranscriptItemIfChanged(row, presentation, opts)
    ) {
      updatedRows += 1;
    }
  });
  if (
    rows.some(function (row) {
      return !nodeMap.get(String(row.rowKey));
    })
  ) {
    return { ok: false, measuredChanged: false };
  }
  reconcileVirtualTranscriptChildren(container, rows, nodeMap, virtual, opts);
  const measuredChanged =
    virtualState && opts.virtualized
      ? measureVirtualTranscriptRows(
          container,
          virtualState,
          opts,
          dirtyRowKeys,
        )
      : false;
  if (virtualState && virtual) virtualState.lastVirtual = virtual;
  if (typeof opts.onEffectRendered === "function") {
    opts.onEffectRendered({
      renderPath: "incremental",
      insertedRows,
      updatedRows,
      removedRows,
      measuredRows: dirtyRowKeys.size,
    });
  }
  return { ok: true, measuredChanged, virtual };
}

function applyAssistantTranscriptEffectsExact(options) {
  const opts = options || {};
  const effect = opts.effect || {};
  if (effect.kind !== "mutations" || effect.onSelectedPage !== true) {
    return {
      ok: effect.kind === "mutations" && effect.onSelectedPage !== true,
      renderPath: "incremental",
      failure:
        effect.kind === "mutations" && effect.onSelectedPage !== true
          ? null
          : { stage: "transcript", code: "effect-invalid" },
    };
  }
  if (!opts.container) {
    return {
      ok: false,
      renderPath: "incremental",
      failure: { stage: "transcript", code: "container-missing" },
    };
  }
  const liveNodeMap = transcriptNodeMap(opts.container, opts.nodeMap);
  if (!liveNodeMap) {
    return {
      ok: false,
      renderPath: "incremental",
      failure: { stage: "transcript", code: "node-map-missing" },
    };
  }
  const structural = (
    Array.isArray(effect.mutations) ? effect.mutations : []
  ).some(function (mutation) {
    return (
      mutation &&
      (mutation.op === "upsert_item" || mutation.op === "delete_item")
    );
  });
  if (structural && !Array.isArray(effect.pageItems)) {
    return {
      ok: false,
      renderPath: "incremental",
      failure: { stage: "transcript", code: "page-items-missing" },
    };
  }
  if (opts.virtualized && (!opts.page || !Array.isArray(opts.page.items))) {
    return {
      ok: false,
      renderPath: "incremental",
      failure: { stage: "transcript", code: "page-invalid" },
    };
  }
  const stagedNodeMap = new Map(liveNodeMap);
  const liveVirtualState = opts.virtualized
    ? getVirtualTranscriptState(opts.container)
    : null;
  const stagedVirtualState = liveVirtualState
    ? cloneVirtualTranscriptState(liveVirtualState)
    : null;
  const shouldStick = shouldStickAssistantTranscript(
    opts.container,
    opts.stickThreshold,
  );
  const preservedScrollTop = finiteNumber(opts.container.scrollTop, 0);
  const scrollAnchor =
    liveVirtualState && !shouldStick
      ? captureDomScrollAnchor(opts.container, liveVirtualState.lastVirtual)
      : null;
  try {
    const rendered = applyAssistantTranscriptEffectsUnsafe(
      Object.assign({}, opts, {
        nodeMap: stagedNodeMap,
        virtualState: stagedVirtualState,
        stickToBottom: shouldStick,
      }),
    );
    if (!rendered.ok) {
      return {
        ok: false,
        renderPath: "incremental",
        failure: {
          stage: "transcript",
          code: opts.virtualized
            ? "virtual-reconcile-failed"
            : "row-reconcile-failed",
        },
      };
    }
    liveNodeMap.clear();
    stagedNodeMap.forEach(function (row, rowKey) {
      liveNodeMap.set(rowKey, row);
    });
    if (liveVirtualState && stagedVirtualState) {
      commitVirtualTranscriptState(liveVirtualState, stagedVirtualState);
      const latestOptions = Object.assign({}, opts, {
        nodeMap: liveNodeMap,
      });
      delete latestOptions.virtualState;
      liveVirtualState.latestOptions = latestOptions;
    }
    if (shouldStick) {
      stickAssistantTranscriptToBottom(opts.container);
    } else if (
      liveVirtualState &&
      !restoreVirtualScrollAnchor(
        opts.container,
        rendered.virtual,
        scrollAnchor,
        liveVirtualState,
        liveNodeMap,
      )
    ) {
      setVirtualScrollTop(opts.container, liveVirtualState, preservedScrollTop);
    }
    if (liveVirtualState && stagedVirtualState) {
      if (rendered.measuredChanged) {
        liveVirtualState.lastAnchor = shouldStick
          ? null
          : captureDomScrollAnchor(opts.container, rendered.virtual) ||
            scrollAnchor;
        scheduleVirtualTranscriptRender(opts.container, liveVirtualState);
      } else {
        liveVirtualState.lastAnchor = null;
      }
    }
    opts.container.setAttribute(
      "data-assistant-transcript-last-scroll-top",
      String(finiteNumber(opts.container.scrollTop, 0)),
    );
    opts.container.__assistantTranscriptLabels = transcriptLabels(opts);
    installDelegatedTranscriptHandlers(opts.container);
    syncScrollToBottomButton(opts.container);
    return { ok: true, renderPath: "incremental", failure: null };
  } catch (_error) {
    return {
      ok: false,
      renderPath: "incremental",
      failure: { stage: "transcript", code: "dom-commit-failed" },
    };
  }
}

function applyAssistantTranscriptEffects(options) {
  return applyAssistantTranscriptEffectsExact(options).ok;
}

function renderAssistantTranscript(options) {
  const opts = options || {};
  const container = opts.container;
  if (!container) return;
  const variant = opts.variant || "acp-chat";
  const mode = opts.mode === "bubble" ? "bubble" : "plain";
  const virtualized = opts.virtualized === true;
  let virtualState = null;
  let virtual = null;
  let previousVirtual = null;
  let rawItems = opts.items || [];
  if (virtualized) {
    const nextOwnerKey =
      String(opts.ownerKey || "").trim() ||
      String(opts.page && opts.page.ownerKey ? opts.page.ownerKey : "").trim();
    virtualState = getVirtualTranscriptState(container);
    if (virtualState.ownerKey !== nextOwnerKey) {
      resetAssistantTranscriptVirtualState(container, nextOwnerKey);
      virtualState = getVirtualTranscriptState(container);
    }
    previousVirtual = virtualState.lastVirtual;
  }
  installAssistantTranscriptStickiness(container, opts.stickThreshold);
  container.__assistantTranscriptLabels = transcriptLabels(opts);
  if (typeof opts.onToggleExpanded === "function") {
    container.__assistantOnToggleExpanded = opts.onToggleExpanded;
  }
  installDelegatedTranscriptHandlers(container);
  const shouldStick = shouldStickAssistantTranscript(
    container,
    opts.stickThreshold,
  );
  const preservedScrollTop = finiteNumber(container.scrollTop, 0);
  const scrollAnchor =
    virtualized && virtualState && !shouldStick
      ? virtualState.lastAnchor ||
        captureDomScrollAnchor(container, previousVirtual)
      : null;
  if (shouldStick && virtualState) {
    virtualState.lastAnchor = null;
  }
  if (virtualized) {
    syncVirtualTranscriptWidthInvalidation(container, virtualState);
    const hasIncomingPage =
      opts.page &&
      typeof opts.page === "object" &&
      Array.isArray(opts.page.items);
    const hadCachedPages = virtualState.pages.size > 0;
    const mergedPage = hasIncomingPage
      ? mergeVirtualTranscriptPage(virtualState, opts.page, opts)
      : null;
    const pageRejected = hasIncomingPage && !mergedPage;
    if (pageRejected) {
      resetAssistantTranscriptVirtualState(container, opts.ownerKey);
      virtualState = getVirtualTranscriptState(container);
      rawItems = [];
    } else {
      if (!hasIncomingPage) {
        setVirtualTranscriptItemsSource(virtualState, rawItems, opts);
      }
      if (mergedPage && !hadCachedPages && opts._virtualScrollRender !== true) {
        resetTranscriptScrollState(container);
      }
      const latestOptions = Object.assign({}, opts);
      delete latestOptions._virtualScrollRender;
      virtualState.latestOptions = latestOptions;
      installVirtualTranscriptScrollHandler(container, virtualState);
      installVirtualTranscriptResizeObserver(container, virtualState);
      virtual = buildVirtualTranscriptWindow(
        container,
        virtualState,
        Object.assign({}, opts, { stickToBottom: shouldStick }),
      );
      rawItems = virtual.items.length ? virtual.items : rawItems;
    }
  }
  const items = buildTranscriptRenderItems(
    rawItems,
    mode,
    opts.expandedIds,
    virtual,
  );
  container.classList.add("assistant-transcript");
  container.classList.toggle("plain-mode", mode === "plain");
  container.classList.toggle("bubble-mode", mode === "bubble");
  container.setAttribute("data-assistant-panel-kind", variant);
  if (items.length === 0) {
    clearNode(container);
    const emptyNodeMap = transcriptNodeMap(container, opts.nodeMap);
    if (emptyNodeMap) emptyNodeMap.clear();
    container.appendChild(
      el(
        "div",
        "assistant-transcript-empty",
        opts.emptyText || transcriptLabel(opts, "empty"),
      ),
    );
    syncScrollToBottomButton(container);
    return;
  }
  const itemOrderKey = items
    .map(function (item) {
      return String(item.rowKind || "") + ":" + String(item.rowKey || "");
    })
    .join("|");
  const contextKey = [
    virtualized ? "virtual" : "items",
    variant,
    mode,
    virtualized ? String(opts.ownerKey || "") : "",
  ].join("|");
  const orderKey = contextKey + "\u001e" + itemOrderKey;
  const nodeMap = transcriptNodeMap(container, opts.nodeMap);
  const canDiff =
    nodeMap &&
    typeof nodeMap.get === "function" &&
    typeof nodeMap.set === "function";
  const previousOrder = String(
    opts.orderKey ||
      container.getAttribute("data-assistant-transcript-order-key") ||
      "",
  );
  const previousSeparator = previousOrder.indexOf("\u001e");
  const previousContext =
    previousSeparator >= 0 ? previousOrder.slice(0, previousSeparator) : "";
  const needsFullRender =
    previousContext !== contextKey ||
    String(
      opts.modeKey ||
        container.getAttribute("data-assistant-transcript-mode-key") ||
        "",
    ) !== mode ||
    !canDiff;
  if (needsFullRender) {
    clearNode(container);
    if (canDiff) nodeMap.clear();
    items.forEach(function (item, index) {
      const row = createRow(item, { variant });
      applyVirtualTranscriptRowMetadata(row, item, index, virtual);
      if (canDiff) nodeMap.set(String(item.rowKey || ""), row);
      renderAssistantTranscriptItemIfChanged(row, item, opts);
    });
    reconcileVirtualTranscriptChildren(
      container,
      items,
      nodeMap,
      virtualized ? virtual : null,
      opts,
    );
  } else {
    const desiredIds = new Set(
      items.map(function (item) {
        return String(item.rowKey || "");
      }),
    );
    nodeMap.forEach(function (row, id) {
      if (desiredIds.has(String(id))) return;
      if (row && row.parentNode === container) container.removeChild(row);
      nodeMap.delete(id);
    });
    items.forEach(function (item, index) {
      const rowKey = String(item.rowKey || "");
      let row = nodeMap.get(rowKey);
      if (!row) {
        row = createRow(item, { variant });
        nodeMap.set(rowKey, row);
      }
      applyVirtualTranscriptRowMetadata(row, item, index, virtual);
      renderAssistantTranscriptItemIfChanged(row, item, opts);
    });
    reconcileVirtualTranscriptChildren(
      container,
      items,
      nodeMap,
      virtualized ? virtual : null,
      opts,
    );
  }
  const measuredChanged =
    virtualized && virtualState && virtual
      ? measureVirtualTranscriptRows(container, virtualState, opts)
      : false;
  if (shouldStick) stickAssistantTranscriptToBottom(container);
  else if (virtualized) {
    const hasSpacerScrollAnchor = isVirtualSpacerAnchor(scrollAnchor);
    if (
      !restoreVirtualScrollAnchor(
        container,
        virtual,
        scrollAnchor,
        virtualState,
        nodeMap,
      ) &&
      !hasSpacerScrollAnchor &&
      !restoreVirtualScrollAnchor(
        container,
        virtual,
        virtualState.lastAnchor,
        virtualState,
        nodeMap,
      )
    ) {
      setVirtualScrollTop(container, virtualState, preservedScrollTop);
    }
    container.setAttribute(
      "data-assistant-transcript-last-scroll-top",
      String(finiteNumber(container.scrollTop, 0)),
    );
  }
  if (virtualized && virtualState && virtual) {
    virtualState.lastVirtual = virtual;
    if (measuredChanged) {
      virtualState.lastAnchor = shouldStick
        ? null
        : captureDomScrollAnchor(container, virtual) || scrollAnchor;
    } else {
      virtualState.lastAnchor = null;
    }
    maybeRequestVirtualTranscriptPages(container, virtualState, virtual, opts);
  }
  container.setAttribute("data-assistant-transcript-order-key", orderKey);
  container.setAttribute("data-assistant-transcript-mode-key", mode);
  syncScrollToBottomButton(container);
  if (typeof opts.onRendered === "function") {
    opts.onRendered({ orderKey, modeKey: mode, items, virtual });
  }
  if (virtualized && virtualState && virtual && measuredChanged) {
    scheduleVirtualTranscriptRender(container, virtualState);
  }
}

export {
  applyAssistantTranscriptEffects,
  applyAssistantTranscriptEffectsExact,
  buildTranscriptRenderItems,
  compactAssistantToolName,
  compactAssistantToolSummary,
  copyTextToClipboard,
  decorateMarkdownCodeBlocks,
  installAssistantTranscriptStickiness,
  isAssistantTranscriptNearBottom,
  renderAssistantTranscript,
  renderAssistantTranscriptItem,
  renderAssistantTranscriptItemIfChanged,
  resetAssistantTranscriptVirtualState,
  shouldStickAssistantTranscript,
  stickAssistantTranscriptToBottom,
};

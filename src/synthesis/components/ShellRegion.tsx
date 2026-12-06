/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";

import { equalBySignature } from "../../shared/regionEquality";
import type {
  SynthesisWorkbenchNavTab,
  SynthesisWorkbenchTab,
} from "../../shared/synthesisWorkbenchWireContract";

// Sidebar + topbar shell of the synthesis workbench page. All display strings
// are resolved by the panel model from the i18n envelope; this component only
// renders the selection and reports intents through callbacks.

export type SynthesisWorkbenchNavGroup = "knowledge" | "governance";

export type SynthesisWorkbenchNavTabView = {
  tab: SynthesisWorkbenchNavTab;
  group: SynthesisWorkbenchNavGroup;
  label: string;
  iconName: string;
  iconClass: string;
  active: boolean;
  badgeCount?: number;
  badgeTone?: "warn" | "neutral";
};

export type SynthesisWorkbenchShellSelection = {
  brandAlt: string;
  libraryLabel: string;
  expanded: boolean;
  collapseLabel: string;
  expandLabel: string;
  groups: Record<SynthesisWorkbenchNavGroup, string>;
  tabs: SynthesisWorkbenchNavTabView[];
};

const NAV_GROUP_ORDER: readonly SynthesisWorkbenchNavGroup[] = [
  "knowledge",
  "governance",
];

function formatNavBadgeCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

type ShellRegionProps = {
  selection: SynthesisWorkbenchShellSelection;
  onSelectTab: (tab: SynthesisWorkbenchTab) => void;
  onToggleSidebar: () => void;
};

export const ShellRegion = memo(
  function ShellRegion(props: ShellRegionProps) {
    const { selection, onSelectTab, onToggleSidebar } = props;
    return (
      <div class="synthesis-shell" data-region-content="synthesis-shell">
        <div class="brand sidebar-header-bar">
          <div
            class="sidebar-lib-context"
            title={selection.libraryLabel || selection.brandAlt}
          >
            <span
              class="zs-icon zs-icon-sm zs-icon-inventory-2 sidebar-lib-icon"
              aria-hidden="true"
            />
            <span class="sidebar-library">{selection.libraryLabel}</span>
          </div>
          <button
            type="button"
            class="sidebar-collapse-toggle icon-only"
            title={
              selection.expanded
                ? selection.collapseLabel
                : selection.expandLabel
            }
            aria-label={
              selection.expanded
                ? selection.collapseLabel
                : selection.expandLabel
            }
            aria-expanded={selection.expanded ? "true" : "false"}
            onClick={onToggleSidebar}
          >
            <span
              class={`zs-icon ${
                selection.expanded
                  ? "zs-icon-right-panel-open"
                  : "zs-icon-right-panel-close"
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
        <nav class="nav" aria-label={selection.brandAlt}>
          {NAV_GROUP_ORDER.map((groupKey) => {
            const groupTabs = selection.tabs.filter(
              (tab) => tab.group === groupKey,
            );
            if (!groupTabs.length) return null;
            return (
              <div key={groupKey} class="nav-group" data-nav-group={groupKey}>
                <div class="nav-group-label">{selection.groups[groupKey]}</div>
                {groupTabs.map((tab) => (
                  <button
                    key={tab.tab}
                    type="button"
                    class={tab.active ? "active" : ""}
                    data-synthesis-tab={tab.tab}
                    title={tab.label}
                    aria-label={tab.label}
                    aria-current={tab.active ? "page" : undefined}
                    onClick={() => onSelectTab(tab.tab)}
                  >
                    <span class={`nav-icon nav-icon-${tab.iconName}`}>
                      <span
                        class={`zs-icon ${tab.iconClass}`}
                        aria-hidden="true"
                      />
                    </span>
                    <span class="nav-label">{tab.label}</span>
                    {typeof tab.badgeCount === "number" &&
                    tab.badgeCount > 0 ? (
                      <span
                        class={`nav-badge${
                          tab.badgeTone === "neutral"
                            ? " nav-badge--neutral"
                            : ""
                        }`}
                        data-nav-badge={tab.tab}
                        aria-hidden="true"
                      >
                        {formatNavBadgeCount(tab.badgeCount)}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
      </div>
    );
  },
  (prev, next) =>
    prev.onSelectTab === next.onSelectTab &&
    prev.onToggleSidebar === next.onToggleSidebar &&
    equalBySignature(prev.selection, next.selection),
);

export type SynthesisWorkbenchTopbarSelection = {
  title: string;
};

type TopbarRegionProps = {
  selection: SynthesisWorkbenchTopbarSelection;
};

export const TopbarRegion = memo(
  function TopbarRegion(props: TopbarRegionProps) {
    return (
      <div class="synthesis-topbar" data-region-content="synthesis-topbar">
        <h1>{props.selection.title}</h1>
      </div>
    );
  },
  (prev, next) => equalBySignature(prev.selection, next.selection),
);

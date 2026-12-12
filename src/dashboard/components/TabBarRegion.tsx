/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useState } from "preact/hooks";

import { equalBySignature } from "../../shared/regionEquality";

// Sidebar tab strip of the dashboard page. Renders the prototype-aligned
// three-section flat navigation rail: fixed brand/collapse header, system
// workspace section with count pills, searchable & type-grouped backend list
// with health dots and active-count pills, and conditional collapsible Debug
// Diagnostics section (zero debug route literals in this module).

export type DashboardTabSection = "system" | "debug" | "backend";
export type DashboardBackendGroupKey = "acp" | "skillrunner" | "generic";
export type DashboardTabHealth = "online" | "degraded" | "offline" | "";

export type DashboardTabView = {
  key: string;
  label: string;
  displayLabel: string;
  group: "system" | "backend";
  section: DashboardTabSection;
  backendType: string;
  health: DashboardTabHealth;
  activeCount: number;
  badgeCount: number;
  badgeTone: "" | "accent" | "warn" | "danger";
  active: boolean;
  disabled: boolean;
  disabledReason: string;
  unavailableTag: string;
  iconClass: string;
};

export type DashboardTabBarSelection = {
  brandTitle: string;
  systemTitle: string;
  backendTitle: string;
  debugTitle: string;
  emptyText: string;
  collapseSidebarLabel: string;
  expandSidebarLabel: string;
  searchBackendsPlaceholder: string;
  noMatchingBackendsText: string;
  backendGroupLabels: Record<DashboardBackendGroupKey, string>;
  tabs: DashboardTabView[];
};

type TabBarRegionProps = {
  selection: DashboardTabBarSelection;
  onSelectTab: (tabKey: string) => void;
  onToggleSidebarCollapsed?: (collapsed: boolean) => void;
};

const BACKEND_GROUP_ORDER: readonly DashboardBackendGroupKey[] = [
  "acp",
  "skillrunner",
  "generic",
];

function normalizeBackendGroupKey(
  backendType: string,
): DashboardBackendGroupKey {
  const normalized = String(backendType || "")
    .trim()
    .toLowerCase();
  if (normalized === "acp") return "acp";
  if (normalized === "skillrunner") return "skillrunner";
  return "generic";
}

function TabButton(props: {
  tab: DashboardTabView;
  onSelectTab: (tabKey: string) => void;
}) {
  const { tab, onSelectTab } = props;
  const className = [
    "tab-btn",
    tab.active ? "active" : "",
    tab.disabled ? "disabled" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const isBackend = tab.section === "backend";
  const pillCount = isBackend ? tab.activeCount : tab.badgeCount;
  const pillTone = isBackend ? "" : tab.badgeTone;
  const titleText =
    tab.disabled && tab.disabledReason ? tab.disabledReason : tab.label;

  return (
    <button
      type="button"
      class={className}
      disabled={tab.disabled}
      title={titleText}
      aria-current={tab.active ? "page" : undefined}
      onClick={() => {
        if (tab.disabled) return;
        onSelectTab(tab.key);
      }}
    >
      <span class="tab-btn-content">
        {isBackend && tab.health ? (
          <span
            class={`status-dot ${tab.health}`}
            aria-hidden="true"
            data-health={tab.health}
          />
        ) : tab.iconClass ? (
          <span
            class={`zs-icon zs-icon-sm tab-btn-icon ${tab.iconClass}`}
            aria-hidden="true"
          />
        ) : null}
        <span class="tab-btn-label">{tab.displayLabel || tab.label}</span>
      </span>
      {tab.disabled ? (
        <span class="tab-disabled-tag">{tab.unavailableTag}</span>
      ) : pillCount > 0 ? (
        <span class="tab-btn-meta">
          <span
            class={`count-pill${pillTone ? ` ${pillTone}` : ""}`}
            data-role="tab-count-pill"
          >
            {String(pillCount)}
          </span>
        </span>
      ) : null}
    </button>
  );
}

export const TabBarRegion = memo(
  function TabBarRegion(props: TabBarRegionProps) {
    const { selection, onSelectTab, onToggleSidebarCollapsed } = props;
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [backendQuery, setBackendQuery] = useState("");
    const [collapsedBackendGroups, setCollapsedBackendGroups] = useState<
      Record<string, boolean>
    >({});
    const [debugGroupOpen, setDebugGroupOpen] = useState(true);

    const systemTabs = selection.tabs.filter((tab) => tab.section === "system");
    const backendTabs = selection.tabs.filter(
      (tab) => tab.section === "backend",
    );
    const debugTabs = selection.tabs.filter((tab) => tab.section === "debug");

    const needle = backendQuery.trim().toLowerCase();
    const filteredBackends = needle
      ? backendTabs.filter(
          (tab) =>
            tab.label.toLowerCase().includes(needle) ||
            tab.displayLabel.toLowerCase().includes(needle) ||
            tab.key.toLowerCase().includes(needle) ||
            tab.backendType.toLowerCase().includes(needle),
        )
      : backendTabs;

    const groupedBackends = BACKEND_GROUP_ORDER.map((groupKey) => ({
      groupKey,
      label: selection.backendGroupLabels[groupKey] || groupKey,
      tabs: filteredBackends.filter(
        (tab) => normalizeBackendGroupKey(tab.backendType) === groupKey,
      ),
    })).filter((entry) => entry.tabs.length > 0);

    const hasExplicitBackendTypes =
      backendTabs.some((tab) => tab.backendType.trim().length > 0) &&
      groupedBackends.length > 0;

    const toggleSidebar = () => {
      setSidebarCollapsed((prev) => {
        const next = !prev;
        onToggleSidebarCollapsed?.(next);
        return next;
      });
    };

    const toggleBackendGroup = (groupKey: DashboardBackendGroupKey) => {
      setCollapsedBackendGroups((prev) => ({
        ...prev,
        [groupKey]: !prev[groupKey],
      }));
    };

    const collapseLabel = sidebarCollapsed
      ? selection.expandSidebarLabel
      : selection.collapseSidebarLabel;

    const brandTitle = selection.brandTitle || "Task Dashboard";

    return (
      <div class="dashboard-tabbar" data-region-content="dashboard-tabbar">
        <div class="zs-sidebar-header">
          <div class="zs-sidebar-brand" title={brandTitle}>
            <img
              class="zs-sidebar-brand-icon"
              src="../icons/favicon.png"
              alt=""
              aria-hidden="true"
            />
            <span class="zs-sidebar-brand-title">{brandTitle}</span>
          </div>
          <button
            type="button"
            class="zs-sidebar-collapse-btn"
            data-role="sidebar-collapse-toggle"
            title={collapseLabel}
            aria-label={collapseLabel}
            aria-expanded={sidebarCollapsed ? "false" : "true"}
            onClick={toggleSidebar}
          >
            <span
              class={`zs-icon zs-icon-sm ${
                sidebarCollapsed
                  ? "zs-icon-right-panel-close"
                  : "zs-icon-right-panel-open"
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        <nav class="sidebar-scroll" aria-label={selection.brandTitle}>
          {selection.tabs.length === 0 ? (
            <>
              <h3 class="sidebar-title">{selection.systemTitle}</h3>
              <div class="empty">{selection.emptyText}</div>
            </>
          ) : (
            <>
              <section class="tab-group" data-tab-group="system">
                <h3 class="sidebar-title">{selection.systemTitle}</h3>
                {systemTabs.map((tab) => (
                  <TabButton
                    key={tab.key}
                    tab={tab}
                    onSelectTab={onSelectTab}
                  />
                ))}
              </section>
              <div class="tab-divider" />
              <section class="tab-group" data-tab-group="backend">
                <h3 class="sidebar-title">
                  <span>{selection.backendTitle}</span>
                  {backendTabs.length > 0 ? (
                    <span class="sidebar-group-count">
                      {String(backendTabs.length)}
                    </span>
                  ) : null}
                </h3>
                {backendTabs.length > 0 ? (
                  <div class="sidebar-search-wrap">
                    <span
                      class="zs-icon zs-icon-sm zs-icon-manage-search sidebar-search-icon"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      class="sidebar-search-input"
                      data-role="sidebar-backend-search"
                      value={backendQuery}
                      placeholder={selection.searchBackendsPlaceholder}
                      aria-label={selection.searchBackendsPlaceholder}
                      onInput={(event) =>
                        setBackendQuery(
                          (event.currentTarget as HTMLInputElement).value,
                        )
                      }
                    />
                  </div>
                ) : null}
                {backendTabs.length > 0 && filteredBackends.length === 0 ? (
                  <div class="sidebar-empty-hint">
                    {selection.noMatchingBackendsText}
                  </div>
                ) : hasExplicitBackendTypes ? (
                  groupedBackends.map((group) => {
                    const isCollapsed =
                      !needle &&
                      !sidebarCollapsed &&
                      collapsedBackendGroups[group.groupKey] === true;
                    return (
                      <div
                        key={group.groupKey}
                        class="sidebar-backend-subgroup"
                        data-backend-group={group.groupKey}
                      >
                        <button
                          type="button"
                          class="sidebar-backend-subhead"
                          aria-expanded={isCollapsed ? "false" : "true"}
                          onClick={() => toggleBackendGroup(group.groupKey)}
                        >
                          <span class="sidebar-backend-subhead-main">
                            <span
                              class="sidebar-group-caret"
                              aria-hidden="true"
                            >
                              ▸
                            </span>
                            <span>{group.label}</span>
                          </span>
                          <span class="sidebar-group-count">
                            {String(group.tabs.length)}
                          </span>
                        </button>
                        {!isCollapsed ? (
                          <div class="sidebar-subgroup-body">
                            {group.tabs.map((tab) => (
                              <TabButton
                                key={tab.key}
                                tab={tab}
                                onSelectTab={onSelectTab}
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                ) : (
                  filteredBackends.map((tab) => (
                    <TabButton
                      key={tab.key}
                      tab={tab}
                      onSelectTab={onSelectTab}
                    />
                  ))
                )}
              </section>
              {debugTabs.length > 0 ? (
                <>
                  <div class="tab-divider" />
                  <section
                    class="tab-group sidebar-debug-group"
                    data-tab-group="debug"
                  >
                    <button
                      type="button"
                      class="sidebar-group-toggle"
                      data-role="sidebar-debug-toggle"
                      aria-expanded={debugGroupOpen ? "true" : "false"}
                      onClick={() => setDebugGroupOpen((open) => !open)}
                    >
                      <span class="sidebar-backend-subhead-main">
                        <span class="sidebar-group-caret" aria-hidden="true">
                          ▸
                        </span>
                        <span>{selection.debugTitle}</span>
                        <span class="debug-pill">DEBUG</span>
                      </span>
                      <span class="sidebar-group-count">
                        {String(debugTabs.length)}
                      </span>
                    </button>
                    {debugGroupOpen || sidebarCollapsed ? (
                      <div class="sidebar-subgroup-body">
                        {debugTabs.map((tab) => (
                          <TabButton
                            key={tab.key}
                            tab={tab}
                            onSelectTab={onSelectTab}
                          />
                        ))}
                      </div>
                    ) : null}
                  </section>
                </>
              ) : null}
            </>
          )}
        </nav>
      </div>
    );
  },
  (prev, next) =>
    prev.onSelectTab === next.onSelectTab &&
    prev.onToggleSidebarCollapsed === next.onToggleSidebarCollapsed &&
    equalBySignature(prev.selection, next.selection),
);

/** @jsxRuntime automatic */
/** @jsxImportSource preact */
// Window chrome regions: left navigation, the page host, the status line and
// the dialog layer.
//
// Scroll ownership: the navigation column and the page header never scroll, and
// exactly one main content scroller exists per selected page (see
// addon/content/dashboard/zotero-agent-settings.css). Every region compares only
// its own selection, so a result arriving for one object never rebuilds another
// region's DOM.

import { memo } from "preact/compat";
import { equalBySignature } from "../../shared/regionEquality";
import type {
  NavSelection,
  SettingsPage,
  StatusSelection,
  ZoteroAgentSettingsHandlers,
  ZoteroAgentSettingsView,
} from "./ZoteroAgentSettingsView";
import { text } from "./ZoteroAgentSettingsControls";
import { OverviewRegion } from "./ZoteroAgentSettingsOnboardingRegion";
import { WorkbenchRegion } from "./ZoteroAgentSettingsWorkbenchRegion";
import { McpRegion, SearchRegion } from "./ZoteroAgentSettingsToolsRegions";
import { CatalogRegion } from "./ZoteroAgentSettingsCatalogRegion";
import { DialogRegion } from "./ZoteroAgentSettingsDialogRegion";

const NAV_ICON_CLASSES: Record<SettingsPage, string> = {
  overview: "zs-icon-home",
  connections: "zs-icon-hub",
  mcp: "zs-icon-settings-applications",
  search: "zs-icon-manage-search",
  catalog: "zs-icon-tune",
};

export const NavRegion = memo(
  function NavRegion(props: {
    selection: NavSelection;
    handlers: ZoteroAgentSettingsHandlers;
  }) {
    const collapsed = props.selection.collapsed;
    const toggleLabel = collapsed
      ? text(props.selection.labels, "navExpand", "Expand navigation")
      : text(props.selection.labels, "navCollapse", "Collapse navigation");
    return (
      <nav
        class={"zs-nav" + (collapsed ? " is-collapsed" : "")}
        aria-label={text(props.selection.labels, "navLabel", "Settings")}
        data-testid="settings-nav"
      >
        <div class="zs-sidebar-header zs-nav-header">
          {!collapsed && (
            <div class="zs-sidebar-brand">
              <span class="zs-sidebar-brand-title">
                {text(props.selection.labels, "agentName", "Built-in Agent")}
              </span>
            </div>
          )}
          <button
            type="button"
            class="zs-sidebar-collapse-btn"
            title={toggleLabel}
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            data-testid="nav-collapse-toggle"
            onClick={() => props.handlers.toggleNavCollapsed()}
          >
            <span
              class={
                "zs-icon zs-icon-sm " +
                (collapsed
                  ? "zs-icon-right-panel-close"
                  : "zs-icon-right-panel-open")
              }
              aria-hidden="true"
            />
          </button>
        </div>
        <div class="zs-nav-scroll">
          {props.selection.groups.map((group) => (
            <div class="zs-nav-group" key={group.label || "root"}>
              {group.label && !collapsed && (
                <div class="zs-nav-group-label">{group.label}</div>
              )}
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  class={
                    "zs-nav-item" +
                    (item.id === props.selection.page ? " is-active" : "")
                  }
                  aria-current={
                    item.id === props.selection.page ? "page" : undefined
                  }
                  title={collapsed ? item.label : undefined}
                  data-testid={"nav-" + item.id}
                  onClick={() =>
                    props.handlers.navigate(item.id as SettingsPage)
                  }
                >
                  <span
                    class={
                      "zs-icon zs-icon-sm zs-nav-icon " +
                      NAV_ICON_CLASSES[item.id]
                    }
                    aria-hidden="true"
                  />
                  {!collapsed && (
                    <span class="zs-nav-item-label">{item.label}</span>
                  )}
                  {!collapsed && item.badge && (
                    <span class="zs-count-pill zs-nav-badge">{item.badge}</span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
        {!collapsed && (
          <div class="zs-nav-foot">
            {text(
              props.selection.labels,
              "navFoot",
              "Model connections and tool sources are managed here.",
            )}
          </div>
        )}
      </nav>
    );
  },
  (prev, next) =>
    prev.handlers === next.handlers &&
    equalBySignature(prev.selection, next.selection),
);

export const StatusRegion = memo(
  function StatusRegion(props: { selection: StatusSelection }) {
    if (!props.selection) return null;
    return (
      <footer
        class={"zs-status zs-status--" + props.selection.tone}
        role="status"
        data-testid="settings-status"
      >
        {props.selection.text}
      </footer>
    );
  },
  (prev, next) => equalBySignature(prev.selection, next.selection),
);

export type PageHostProps = {
  view: ZoteroAgentSettingsView;
  handlers: ZoteroAgentSettingsHandlers;
};

/**
 * Chooses which single page region renders. The page host itself holds no state
 * of its own, so a result for one page's object cannot disturb another's DOM.
 */
export function PageHost(props: PageHostProps) {
  const { view, handlers } = props;
  const page = view.nav.page;
  return (
    <main
      class="zs-page"
      data-testid={"settings-page-" + page}
      data-page={page}
    >
      {view.overview && (
        <OverviewRegion selection={view.overview} handlers={handlers} />
      )}
      {view.workbench && (
        <WorkbenchRegion selection={view.workbench} handlers={handlers} />
      )}
      {view.mcp && <McpRegion selection={view.mcp} handlers={handlers} />}
      {view.search && (
        <SearchRegion selection={view.search} handlers={handlers} />
      )}
      {view.catalog && (
        <CatalogRegion selection={view.catalog} handlers={handlers} />
      )}
    </main>
  );
}

export const DialogHostRegion = memo(
  function DialogHostRegion(props: PageHostProps) {
    return <DialogRegion view={props.view} handlers={props.handlers} />;
  },
  (prev, next) =>
    prev.handlers === next.handlers &&
    equalBySignature(prev.view.dialog, next.view.dialog) &&
    equalBySignature(prev.view.leave, next.view.leave),
);

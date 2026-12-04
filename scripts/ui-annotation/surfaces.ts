export type AnnotationSurfaceId =
  | "dashboard"
  | "synthesis"
  | "assistant-shell"
  | "assistant-acp-chat"
  | "assistant-acp-skills"
  | "assistant-skillrunner"
  | "workspace";

export type AnnotationBridge = {
  key: string;
  method: "postMessage" | "sendAction";
};

export type WalkStep =
  | { kind: "click"; selector: string; frame?: string; index?: number }
  | { kind: "clickAll"; selector: string; frame?: string; limit?: number }
  | { kind: "wait"; ms: number };

export type AnnotationSurfaceDefinition = {
  id: AnnotationSurfaceId;
  title: string;
  /** Page markup source, relative to addon/content. */
  sourceHtml: string;
  /** Bundle entry, relative to the repository root. */
  bundleEntry: string;
  /** Bundle file name inside the page's assets directory. */
  bundleAsset: string;
  /** Whether the bundle needs the Preact JSX pipeline. */
  preactJsx: boolean;
  /**
   * Repository-relative file that owns the surface when no anchor carries a
   * JSX source location, for example a shell whose markup is static HTML.
   */
  fallbackSource?: string;
  bridges: AnnotationBridge[];
  /** Page-to-host message types this surface posts to its host window. */
  messageTypes: string[];
  /** Original iframe src -> generated page path (relative to the page directory). */
  frameRewrites?: Record<string, string>;
  /** Page-to-host message type -> iframe mounted into a runtime-created mount. */
  frames?: Record<string, { mountId: string; src: string }>;
  /** Harness URL used while recording fixtures. */
  harnessUrl: string;
  /** URL suffix identifying the recorded frame inside the harness page. */
  targetFrameSuffix: string;
  /** Steps executed before recording starts (for example switching shell tabs). */
  preSteps: WalkStep[];
  /** Steps executed while recording, to reach representative states. */
  walk: WalkStep[];
};

const TAB_SELECTOR = "[data-tab], [role=tab]";

const CHILD_BRIDGES: AnnotationBridge[] = [
  { key: "__zsAssistantWorkspaceAcpBridge", method: "sendAction" },
];

export const ANNOTATION_SURFACES: AnnotationSurfaceDefinition[] = [
  {
    id: "dashboard",
    title: "Dashboard",
    sourceHtml: "dashboard/index.html",
    bundleEntry: "src/dashboard/dashboardApp.ts",
    bundleAsset: "app.js",
    preactJsx: true,
    bridges: [],
    messageTypes: ["dashboard:action"],
    harnessUrl: "/content/harness/",
    targetFrameSuffix: "dashboard/index.html",
    preSteps: [],
    walk: [
      { kind: "clickAll", selector: TAB_SELECTOR, limit: 8 },
      { kind: "click", selector: TAB_SELECTOR },
    ],
  },
  {
    id: "synthesis",
    title: "Synthesis workbench",
    sourceHtml: "synthesis/index.html",
    bundleEntry: "src/synthesisWorkbenchApp.ts",
    bundleAsset: "app.bundle.js",
    preactJsx: true,
    bridges: [
      { key: "__zoteroSkillsSynthesisWorkbenchBridge", method: "postMessage" },
    ],
    messageTypes: ["synthesis:action"],
    harnessUrl: "/content/harness/?view=synthesis",
    targetFrameSuffix: "synthesis/index.html",
    preSteps: [],
    walk: [
      { kind: "clickAll", selector: TAB_SELECTOR, limit: 8 },
      { kind: "click", selector: TAB_SELECTOR },
    ],
  },
  {
    id: "assistant-shell",
    title: "Assistant workspace shell",
    sourceHtml: "sidebar/assistant-workspace.html",
    bundleEntry: "src/sidebar/assistantWorkspaceApp.js",
    bundleAsset: "assistant-workspace.bundle.js",
    preactJsx: true,
    fallbackSource: "addon/content/sidebar/assistant-workspace.html",
    bridges: [{ key: "__zsAssistantWorkspaceBridge", method: "postMessage" }],
    messageTypes: ["assistant-workspace:action"],
    frameRewrites: {
      "./acp-chat.html": "../assistant-acp-chat/index.html",
      "./acp-skill-run.html": "../assistant-acp-skills/index.html",
      "./skillrunner.html": "../assistant-skillrunner/index.html",
    },
    harnessUrl: "/content/harness/",
    targetFrameSuffix: "sidebar/assistant-workspace.html",
    preSteps: [],
    walk: [{ kind: "clickAll", selector: ".assistant-tab", limit: 3 }],
  },
  {
    id: "assistant-acp-chat",
    title: "Assistant panel: ACP Chat",
    sourceHtml: "sidebar/acp-chat.html",
    bundleEntry: "src/sidebar/acpChildApp.js",
    bundleAsset: "acp-child.bundle.js",
    preactJsx: true,
    bridges: CHILD_BRIDGES,
    messageTypes: [],
    harnessUrl: "/content/harness/",
    targetFrameSuffix: "sidebar/acp-chat.html",
    preSteps: [
      {
        kind: "click",
        selector: "#assistant-tab-acp-chat",
        frame: "sidebar/assistant-workspace.html",
      },
    ],
    walk: [{ kind: "clickAll", selector: TAB_SELECTOR, limit: 6 }],
  },
  {
    id: "assistant-acp-skills",
    title: "Assistant panel: ACP Skills",
    sourceHtml: "sidebar/acp-skill-run.html",
    bundleEntry: "src/sidebar/acpChildApp.js",
    bundleAsset: "acp-child.bundle.js",
    preactJsx: true,
    bridges: CHILD_BRIDGES,
    messageTypes: [],
    harnessUrl: "/content/harness/",
    targetFrameSuffix: "sidebar/acp-skill-run.html",
    preSteps: [
      {
        kind: "click",
        selector: "#assistant-tab-acp-skills",
        frame: "sidebar/assistant-workspace.html",
      },
    ],
    walk: [{ kind: "clickAll", selector: TAB_SELECTOR, limit: 6 }],
  },
  {
    id: "assistant-skillrunner",
    title: "Assistant panel: SkillRunner",
    sourceHtml: "sidebar/skillrunner.html",
    bundleEntry: "src/sidebar/acpChildApp.js",
    bundleAsset: "acp-child.bundle.js",
    preactJsx: true,
    bridges: CHILD_BRIDGES,
    messageTypes: [],
    harnessUrl: "/content/harness/",
    targetFrameSuffix: "sidebar/skillrunner.html",
    preSteps: [
      {
        kind: "click",
        selector: "#assistant-tab-skillrunner",
        frame: "sidebar/assistant-workspace.html",
      },
    ],
    walk: [{ kind: "clickAll", selector: TAB_SELECTOR, limit: 6 }],
  },
  {
    id: "workspace",
    title: "Workspace shell",
    sourceHtml: "workspace/index.html",
    bundleEntry: "src/workspaceApp.ts",
    bundleAsset: "app.bundle.js",
    preactJsx: false,
    fallbackSource: "src/workspaceApp.ts",
    bridges: [{ key: "__zoteroSkillsWorkspaceBridge", method: "postMessage" }],
    messageTypes: ["workspace:action"],
    frames: {
      "dashboard-mount-ready": {
        mountId: "dashboard-mount",
        src: "../dashboard/index.html",
      },
      "synthesis-mount-ready": {
        mountId: "synthesis-mount",
        src: "../synthesis/index.html",
      },
    },
    harnessUrl: "/content/harness/",
    targetFrameSuffix: "workspace/index.html",
    preSteps: [],
    walk: [],
  },
];

export function getAnnotationSurface(
  id: string,
): AnnotationSurfaceDefinition | undefined {
  return ANNOTATION_SURFACES.find((surface) => surface.id === id);
}

export function annotationSurfaceIds(): AnnotationSurfaceId[] {
  return ANNOTATION_SURFACES.map((surface) => surface.id);
}

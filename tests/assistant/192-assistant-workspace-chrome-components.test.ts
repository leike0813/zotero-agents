import { assert } from "chai";
import { h, render } from "preact";
import { createAssistantWorkspaceAcpChildHarness } from "../helpers/assistantWorkspaceAcpChildHarness";
import {
  assistantWorkspaceTestOwner,
  assistantWorkspaceTestPage,
  assistantWorkspaceTestPublication,
} from "../helpers/assistantWorkspacePublicationHarness";
import type { AssistantElicitationForm } from "../../src/shared/assistantInteractionContract";

import {
  assertRegionSubtreesPreserved,
  captureRegionSubtrees,
  createSidebarDomEnvironment,
  installSidebarDomGlobals,
  restoreSidebarDomGlobals,
  subtreeNodes,
} from "../helpers/sidebarDomEnv";
import { createAssistantWorkspaceAcpChildHarness } from "../helpers/assistantWorkspaceAcpChildHarness";
import { assistantWorkspaceTestPublication } from "../helpers/assistantWorkspacePublicationHarness";
import {
  createAssistantWorkspaceUnownedScope,
  createLoadingTranscriptRegion,
  createReadyTranscriptRegion,
} from "../../src/modules/assistant/publication/assistantWorkspacePublication";
import {
  createAssistantWorkspaceTranscriptPage,
  transcriptPageMetadata,
} from "../../src/modules/assistant/publication/assistantWorkspaceTranscriptPublication";
import { MessageCountsRegion } from "../../src/sidebar/components/MessageCountsRegion";
import { ToolbarRegion } from "../../src/sidebar/components/ToolbarRegion";
import { BannerRegion } from "../../src/sidebar/components/BannerRegion";
import { PlanRegion } from "../../src/sidebar/components/PlanRegion";
import { HintRegion } from "../../src/sidebar/components/HintRegion";
import { ReplyRegion } from "../../src/sidebar/components/ReplyRegion";
import { PermissionDrawerRegion } from "../../src/sidebar/components/PermissionDrawerRegion";
import { DetailsDrawerRegion } from "../../src/sidebar/components/DetailsDrawerRegion";
import { ContextDrawerRegion } from "../../src/sidebar/components/ContextDrawerRegion";
import { TranscriptRegion } from "../../src/sidebar/components/TranscriptRegion";
import { ViewModeToggle } from "../../src/sidebar/components/ViewModeToggle";
import { EmptyStateRegion } from "../../src/sidebar/components/EmptyStateRegion";
import { AcpModelPicker } from "../../src/sidebar/components/AcpModelPicker";
import {
  PanelAction,
  SelectControl,
} from "../../src/sidebar/components/ActionControls";

function counterSelection(overrides: Record<string, unknown> = {}) {
  return {
    scopeKey: "chat/backend-1\nconv-1",
    executionKey: "exec-1",
    active: true,
    current: { assistant: 3, thought: 1, tool: 2 },
    cumulative: { assistant: 5, thought: 1, tool: 4 },
    completeness: "complete",
    revision: 7,
    labels: {},
    ...overrides,
  };
}

function renderRegion(container: Element, selection: unknown) {
  render(
    h(MessageCountsRegion, { container, selection } as never),
    container as never,
  );
}

function counterItems(container: Element) {
  return Array.from(
    container.querySelectorAll(".assistant-message-counter-item"),
  );
}

describe("ACP child pending requests", function () {
  function workspace(source: "acp-chat" | "acp-skills") {
    const child = createAssistantWorkspaceAcpChildHarness(source);
    const owner = assistantWorkspaceTestOwner(source);
    let sequence = 0;
    function apply<
      K extends Parameters<typeof assistantWorkspaceTestPublication>[0]["kind"],
    >(
      kind: K,
      payload: Parameters<
        typeof assistantWorkspaceTestPublication<K>
      >[0]["payload"],
    ) {
      sequence += 1;
      child.runtime.applyPublication(
        assistantWorkspaceTestPublication({
          owner:
            kind === "owner-navigation" ? { source, ownerKey: null } : owner,
          kind,
          payload,
          publicationId: `request-test-${sequence}`,
          regionRevision: sequence,
          deliverySequence: sequence,
        }),
      );
    }
    apply("owner-navigation", {
      selectedOwner: owner,
      selectedGroupId: null,
      groups: [],
      entries: [],
      queuedEntries: [],
      canCreateOwner: false,
      notice: null,
    });
    const control = {
      status: "prompting",
      busy: true,
      hint: { kind: "running", message: null },
      interaction: null,
      elicitation: null,
      connection: {
        status: "connected",
        sessionAvailable: true,
        connected: true,
        canConnect: false,
        canDisconnect: true,
      },
      execution: { canCancel: true, canInterrupt: false },
      authentication: {
        required: false,
        canAuthenticate: false,
        methodId: null,
      },
      permissionPolicy: { autoApprove: false, canSetAutoApprove: false },
      badges: null,
      replySubmission: null,
    } as const;
    function click(label: string, scope: ParentNode = child.document) {
      const button = Array.from(scope.querySelectorAll("button")).find(
        (entry) =>
          entry.textContent?.trim() === label && !entry.closest("[hidden]"),
      );
      assert.exists(button, label);
      button!.click();
    }
    return { ...child, apply, owner, control, click };
  }

  it("keeps edited fields during same-owner updates and resolves permission and form independently", function () {
    const child = workspace("acp-skills");
    const { document, apply, control, owner, click } = child;
    try {
      const elicitation: AssistantElicitationForm = {
        id: "form-1",
        agent: "Agent <img>",
        title: "Review <b>",
        message: "Configure https://example.com",
        fields: [
          {
            id: "__proto__",
            title: "Name",
            type: "string",
            required: true,
            defaultValue: "old",
          },
          {
            id: "count",
            title: "Count",
            type: "integer",
            required: true,
            defaultValue: 0,
          },
          {
            id: "enabled",
            title: "Enabled",
            type: "boolean",
            required: true,
            defaultValue: false,
          },
          {
            id: "choice",
            title: "Choice",
            type: "string",
            required: false,
            options: [{ value: "", label: "Empty" }],
          },
        ],
      };
      apply("owner-control", { ...control, elicitation });
      click("Review form");
      const form = document.querySelector<HTMLFormElement>(
        ".assistant-panel-elicitation",
      )!;
      const name = form.querySelector<HTMLInputElement>("input[type=text]")!;
      name.value = "edited";
      const choice = form.querySelector("select")!;
      choice.selectedIndex = 1;
      for (const value of [
        elicitation.agent,
        elicitation.title!,
        elicitation.message,
      ]) {
        assert.include(form.parentElement!.textContent, value);
      }
      assert.isNull(form.parentElement!.querySelector("a, img, b"));

      apply("owner-control", {
        ...control,
        elicitation: { ...elicitation, description: "More details" },
      });
      apply("transcript", {
        owner,
        status: "ready",
        error: null,
        page: assistantWorkspaceTestPage(owner),
        transcriptRevision: 1,
      });
      assert.strictEqual(form.querySelector("input[type=text]"), name);
      assert.equal(name.value, "edited");
      apply("permission", {
        request: {
          requestId: "permission-1",
          approvalKind: "acp-tool",
          title: "Permission",
          summary: "Review the tool",
          tool: { title: "Tool", callId: null },
          review: { requestedAt: null, command: null, preview: null },
          options: [{ optionId: "allow", label: "Allow", description: null }],
        },
      });
      click("View permission request");
      click(
        "Allow",
        document.querySelector(".assistant-panel-permission-drawer-overlay")!,
      );
      apply("permission", { request: null });
      assert.strictEqual(
        document.querySelector(".assistant-panel-elicitation input[type=text]"),
        name,
      );
      assert.equal(name.value, "edited");
      const submit = () =>
        form.dispatchEvent(
          new document.defaultView!.Event("submit", {
            bubbles: true,
            cancelable: true,
          }),
        );
      submit();
      submit();
      assert.lengthOf(
        child.actions.filter((entry) => entry.action === "resolve-permission"),
        1,
      );
      const resolved = child.actions.filter(
        (entry) => entry.action === "resolve-elicitation",
      );
      assert.lengthOf(resolved, 1);
      assert.deepEqual(resolved[0].owner, owner);
      assert.deepEqual(resolved[0].payload, {
        elicitationId: "form-1",
        outcome: "accept",
        content: {
          ["__proto__"]: "edited",
          count: 0,
          enabled: false,
          choice: "",
        },
      });
    } finally {
      child.dispose();
    }
  });

  it("shows array and URI errors and leaves a cleared optional field out of the response", async function () {
    const child = workspace("acp-chat");
    const { document, apply, control, click } = child;
    try {
      apply("owner-control", {
        ...control,
        elicitation: {
          id: "form-2",
          agent: "Agent",
          message: "Configure",
          fields: [
            {
              id: "tags",
              title: "Tags",
              type: "array",
              required: true,
              minItems: 1,
              maxItems: 1,
              options: [
                { value: "a", label: "A" },
                { value: "b", label: "B" },
              ],
            },
            {
              id: "endpoint",
              title: "Endpoint",
              type: "string",
              required: true,
              format: "uri",
            },
            {
              id: "optional",
              title: "Optional",
              type: "string",
              required: false,
              minLength: 2,
            },
            {
              id: "empty",
              title: "Explicit empty",
              type: "string",
              required: false,
              defaultValue: "",
            },
          ],
        },
      });
      click("Review form");
      const form = document.querySelector<HTMLFormElement>(
        ".assistant-panel-elicitation",
      )!;
      const tags = form.querySelector<HTMLSelectElement>("select[multiple]")!;
      const [endpoint, optional] =
        form.querySelectorAll<HTMLInputElement>("input[type=text]");
      const actions = () =>
        child.actions.filter((entry) => entry.action === "resolve-elicitation");
      const submit = async () => {
        form.dispatchEvent(
          new document.defaultView!.Event("submit", {
            bubbles: true,
            cancelable: true,
          }),
        );
        await Promise.resolve();
      };
      endpoint.value = "invalid uri";
      await submit();
      assert.equal(tags.getAttribute("aria-invalid"), "true");
      assert.equal(endpoint.getAttribute("aria-invalid"), "true");
      assert.lengthOf(form.querySelectorAll('[role="alert"]'), 2);
      tags.options[0].selected = true;
      tags.options[1].selected = true;
      await submit();
      assert.equal(tags.getAttribute("aria-invalid"), "true");
      assert.isEmpty(actions());
      tags.options[1].selected = false;
      endpoint.value = "urn:isbn:9780140328721";
      optional.value = "updated";
      optional.dispatchEvent(
        new document.defaultView!.Event("input", { bubbles: true }),
      );
      optional.value = "";
      optional.dispatchEvent(
        new document.defaultView!.Event("input", { bubbles: true }),
      );
      await submit();
      assert.lengthOf(actions(), 1);
      assert.deepEqual(actions()[0].payload, {
        elicitationId: "form-2",
        outcome: "accept",
        content: {
          tags: ["a"],
          endpoint: "urn:isbn:9780140328721",
          empty: "",
        },
      });
    } finally {
      child.dispose();
    }
  });

  it("settles decline and backdrop dismissal for separate form requests", function () {
    const child = workspace("acp-chat");
    const { document, apply, control, click } = child;
    try {
      const form = {
        id: "decline",
        agent: "Agent",
        message: "Continue?",
        fields: [],
      };
      apply("owner-control", { ...control, elicitation: form });
      click("Review form");
      click("Decline");
      apply("owner-control", {
        ...control,
        elicitation: { ...form, id: "cancel" },
      });
      click("Review form");
      document
        .querySelector<HTMLElement>(
          ".assistant-panel-permission-drawer-overlay",
        )!
        .click();
      assert.deepEqual(
        child.actions
          .filter((entry) => entry.action === "resolve-elicitation")
          .map((entry) => entry.payload),
        [
          { elicitationId: "decline", outcome: "decline", content: {} },
          { elicitationId: "cancel", outcome: "cancel", content: {} },
        ],
      );
    } finally {
      child.dispose();
    }
  });

  it("keeps ACP permission controls actionable after a form settles during an in-flight prompt", function () {
    const child = workspace("acp-chat");
    const { document, apply, control, click } = child;
    try {
      apply("composer", { reply: { status: "enabled" }, runtimeOptions: null });
      const input = child.replyInput() as HTMLTextAreaElement;
      input.value = "Start";
      input.dispatchEvent(
        new document.defaultView!.Event("input", { bubbles: true }),
      );
      click("Send");
      assert.exists(
        child.actions.find((entry) => entry.action === "send-prompt"),
      );
      apply("owner-control", {
        ...control,
        elicitation: {
          id: "form-3",
          agent: "Agent",
          message: "Continue?",
          fields: [],
        },
      });
      click("Review form");
      apply("permission", {
        request: {
          requestId: "permission-2",
          approvalKind: "acp-tool",
          title: "Permission",
          summary: "Review the tool",
          tool: { title: "Tool", callId: null },
          review: { requestedAt: null, command: null, preview: null },
          options: [{ optionId: "allow", label: "Allow", description: null }],
        },
      });
      click("Cancel", document.querySelector(".assistant-panel-elicitation")!);
      apply("owner-control", { ...control, elicitation: null });
      click("Allow");
      assert.deepEqual(
        child.actions
          .filter((entry) => entry.action === "resolve-permission")
          .map((entry) => entry.payload),
        [
          {
            permissionRequestId: "permission-2",
            outcome: "selected",
            optionId: "allow",
          },
        ],
      );
    } finally {
      child.dispose();
    }
  });

  it("selects an auth method from the Chat hint and keeps the legacy default action", function () {
    const child = workspace("acp-chat");
    const { document, apply, control, click, owner } = child;
    try {
      const authentication = {
        required: true,
        canAuthenticate: true,
        methodId: "default",
      };
      apply("owner-control", {
        ...control,
        hint: { kind: "error", message: "Try another sign-in method" },
        authentication: {
          ...authentication,
          methods: [
            { id: "default", name: "Default" },
            { id: "device", name: "Device" },
          ],
        },
      });
      const hint = document.querySelector('[data-role="interaction"]')!;
      assert.lengthOf(hint.querySelectorAll(".assistant-panel-auth-method"), 2);
      assert.isNull(
        document.querySelector(".assistant-panel-action-authenticate"),
      );
      click("Device", hint);
      apply("owner-control", {
        ...control,
        hint: { kind: "auth", message: null },
        authentication,
      });
      assert.isEmpty(hint.querySelectorAll(".assistant-panel-auth-method"));
      click("Authenticate");
      const actions = child.actions.filter(
        (entry) => entry.action === "authenticate",
      );
      assert.deepEqual(
        actions.map((entry) => entry.owner),
        [owner, owner],
      );
      assert.deepEqual(
        actions.map((entry) => entry.payload),
        [{ methodId: "device" }, { methodId: "default" }],
      );
    } finally {
      child.dispose();
    }
  });
});

describe("Assistant Workspace chrome components", function () {
  let environment: ReturnType<typeof createSidebarDomEnvironment>;

  beforeEach(function () {
    environment = createSidebarDomEnvironment();
    installSidebarDomGlobals(environment);
  });

  afterEach(function () {
    restoreSidebarDomGlobals();
  });

  describe("MessageCountsRegion", function () {
    it("renders counter items with complete values and aria labels", function () {
      const container = environment.document.createElement("div");
      renderRegion(container, counterSelection());
      const items = counterItems(container);
      assert.lengthOf(items, 3);
      const byKind = new Map(
        items.map((item) => [
          item.getAttribute("data-message-counter-kind"),
          item,
        ]),
      );
      assert.deepEqual([...byKind.keys()], ["assistant", "thought", "tool"]);
      const assistant = byKind.get("assistant")!;
      assert.equal(
        assistant.querySelector(".assistant-message-counter-label")!
          .textContent,
        "Assistant",
      );
      assert.equal(
        assistant.querySelector(".assistant-message-counter-value")!
          .textContent,
        "3/5",
      );
      assert.equal(assistant.getAttribute("aria-label"), "Assistant 3/5");
      assert.equal(
        byKind.get("tool")!.querySelector(".assistant-message-counter-value")!
          .textContent,
        "2/4",
      );
      assert.isFalse(container.classList.contains("hidden"));
      assert.equal(
        container.getAttribute("data-message-counter-owner"),
        "chat/backend-1\nconv-1",
      );
    });

    it("renders bare current values while counts are incomplete", function () {
      const container = environment.document.createElement("div");
      renderRegion(container, counterSelection({ completeness: "partial" }));
      const values = Array.from(
        container.querySelectorAll(".assistant-message-counter-value"),
      ).map((node) => node.textContent);
      assert.deepEqual(values, ["3", "1", "2"]);
    });

    it("uses custom labels when provided", function () {
      const container = environment.document.createElement("div");
      renderRegion(
        container,
        counterSelection({
          labels: { assistant: "助手", thinking: "思考", tool: "工具" },
        }),
      );
      const labels = Array.from(
        container.querySelectorAll(".assistant-message-counter-label"),
      ).map((node) => node.textContent);
      assert.deepEqual(labels, ["助手", "思考", "工具"]);
    });

    it("updates values in place when counts advance", function () {
      const container = environment.document.createElement("div");
      renderRegion(container, counterSelection());
      const before = subtreeNodes(container);
      renderRegion(
        container,
        counterSelection({
          current: { assistant: 4, thought: 1, tool: 2 },
          revision: 8,
        }),
      );
      const after = subtreeNodes(container);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
      const assistant = container.querySelector(
        '[data-message-counter-kind="assistant"] .assistant-message-counter-value',
      );
      assert.equal(assistant!.textContent, "4/5");
    });

    it("performs zero DOM work for equal selections", function () {
      const container = environment.document.createElement("div");
      renderRegion(container, counterSelection());
      const before = subtreeNodes(container);
      renderRegion(container, counterSelection());
      const after = subtreeNodes(container);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("hides the container and preserves item nodes when counts clear", function () {
      const container = environment.document.createElement("div");
      renderRegion(container, counterSelection());
      const before = subtreeNodes(container);
      renderRegion(container, null);
      assert.isTrue(container.classList.contains("hidden"));
      const hiddenSubtree = subtreeNodes(container);
      assert.equal(hiddenSubtree.length, before.length);
      hiddenSubtree.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
      renderRegion(container, counterSelection());
      assert.isFalse(container.classList.contains("hidden"));
      const restored = subtreeNodes(container);
      assert.equal(restored.length, before.length);
      restored.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("starts hidden and empty when counts are absent", function () {
      const container = environment.document.createElement("div");
      renderRegion(container, null);
      assert.isTrue(container.classList.contains("hidden"));
      assert.lengthOf(counterItems(container), 0);
    });
  });

  describe("ToolbarRegion", function () {
    function toolbarActions(): Array<Record<string, unknown>> {
      return [
        {
          action: "refresh-owners",
          label: "Refresh",
          payload: { scope: "owners" },
        },
        {
          kind: "switch",
          action: "toggle-virtualization",
          stateLabel: "Virtualize",
          checked: false,
        },
        {
          kind: "display-mode",
          action: "set-execution-display-mode",
          label: "Display",
          value: "live",
          options: [
            { value: "live", label: "Live" },
            { value: "boundary", label: "Boundary" },
            { value: "silent", label: "Silent" },
          ],
        },
        { action: "open-details-drawer", label: "Details", align: "end" },
      ];
    }

    function renderToolbarRegion(
      mount: Element,
      actions: Array<Record<string, unknown>>,
      onAction: (action: string, payload: unknown) => void = () => {},
    ) {
      render(h(ToolbarRegion, { actions, onAction } as never), mount as never);
    }

    it("renders start and end groups with action buttons", function () {
      const mount = environment.document.createElement("div");
      renderToolbarRegion(mount, toolbarActions());
      const start = mount.querySelector(
        ".assistant-panel-toolbar-group-start",
      )!;
      const end = mount.querySelector(".assistant-panel-toolbar-group-end")!;
      assert.isOk(start);
      assert.isOk(end);
      assert.lengthOf(Array.from(start.children), 3);
      assert.lengthOf(Array.from(end.children), 1);
      const refresh = start.querySelector(
        ".assistant-panel-action-refresh-owners",
      ) as HTMLButtonElement;
      assert.equal(refresh.textContent, "Refresh");
      assert.equal(refresh.type, "button");
      assert.isFalse(refresh.disabled);
      assert.equal(
        end
          .querySelector("button")!
          .getAttribute("data-assistant-action-align"),
        "end",
      );
    });

    it("emits action and payload on click", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderToolbarRegion(mount, toolbarActions(), (action, payload) => {
        emitted.push({ action, payload });
      });
      (
        mount.querySelector(
          ".assistant-panel-action-refresh-owners",
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted, [
        { action: "refresh-owners", payload: { scope: "owners" } },
      ]);
    });

    it("renders a switch action and marks it pending on click", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderToolbarRegion(mount, toolbarActions(), (action, payload) => {
        emitted.push({ action, payload });
      });
      const switchButton = mount.querySelector(
        '[data-assistant-switch-state="off"]',
      ) as HTMLButtonElement;
      assert.equal(switchButton.getAttribute("role"), "switch");
      assert.equal(switchButton.getAttribute("aria-checked"), "false");
      switchButton.click();
      assert.deepEqual(emitted, [
        { action: "toggle-virtualization", payload: { enabled: true } },
      ]);
      assert.equal(
        switchButton.getAttribute("data-assistant-switch-pending"),
        "true",
      );
      assert.equal(switchButton.getAttribute("aria-busy"), "true");
    });

    it("clears the switch pending marker when actions change", function () {
      const mount = environment.document.createElement("div");
      const actions = toolbarActions();
      renderToolbarRegion(mount, actions);
      const switchButton = mount.querySelector(
        '[data-assistant-switch-state="off"]',
      ) as HTMLButtonElement;
      switchButton.click();
      const next = toolbarActions().map((action) =>
        action.kind === "switch" ? { ...action, checked: true } : action,
      );
      renderToolbarRegion(mount, next);
      const updated = mount.querySelector(
        '[data-assistant-switch-state="on"]',
      ) as HTMLButtonElement;
      assert.isOk(updated);
      assert.isNull(updated.getAttribute("data-assistant-switch-pending"));
      assert.isNull(updated.getAttribute("aria-busy"));
    });

    it("renders display mode as a radiogroup with roving tabindex", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderToolbarRegion(mount, toolbarActions(), (action, payload) => {
        emitted.push({ action, payload });
      });
      const group = mount.querySelector(".assistant-panel-display-mode")!;
      assert.equal(group.getAttribute("role"), "radiogroup");
      const options = Array.from(
        group.querySelectorAll<HTMLButtonElement>(
          ".assistant-panel-display-mode-option",
        ),
      );
      assert.lengthOf(options, 3);
      assert.deepEqual(
        options.map((option) => option.tabIndex),
        [0, -1, -1],
      );
      options[1].click();
      assert.deepEqual(emitted, [
        { action: "set-execution-display-mode", payload: { mode: "boundary" } },
      ]);
      const event = new environment.window.KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      });
      options[0].dispatchEvent(event);
      assert.isTrue(event.defaultPrevented);
      assert.equal(emitted.length, 2);
    });

    it("keeps the subtree identical for equal action lists", function () {
      const mount = environment.document.createElement("div");
      renderToolbarRegion(mount, toolbarActions());
      const before = subtreeNodes(mount);
      renderToolbarRegion(mount, toolbarActions());
      const after = subtreeNodes(mount);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("renders no groups when there are no actions", function () {
      const mount = environment.document.createElement("div");
      renderToolbarRegion(mount, []);
      assert.isNull(
        mount.querySelector(".assistant-panel-toolbar-group-start"),
      );
      assert.isNull(mount.querySelector(".assistant-panel-toolbar-group-end"));
    });
  });

  describe("BannerRegion", function () {
    function bannerProps(overrides: Record<string, unknown> = {}) {
      return {
        context: {
          title: "Literature Chat",
          subtitle: "claude · default",
          metadata: [
            { label: "Backend", value: "claude" },
            { key: "mode", value: "live" },
          ],
          notice: { tone: "warning", text: "Reconnecting" },
          mainStatus: "running",
          mainStatusLabel: "Running",
          indicators: [
            {
              id: "usage",
              tone: "accent",
              label: "Tokens",
              value: "1.2k",
              progressPercent: 40,
            },
          ],
          selectors: [
            {
              id: "model",
              label: "Model",
              value: "sonnet",
              action: "set-model",
              payloadKey: "model",
              options: [
                { value: "sonnet", label: "Sonnet" },
                { value: "opus", label: "Opus" },
              ],
            },
          ],
          actions: [{ action: "refresh-owners", label: "Refresh" }],
        },
        lifecycle: { executionState: "running" },
        ...overrides,
      };
    }

    function renderBannerRegion(
      mount: Element,
      props: ReturnType<typeof bannerProps>,
      onAction: (action: string, payload: unknown) => void = () => {},
    ) {
      render(
        h(BannerRegion, {
          context: props.context,
          lifecycle: props.lifecycle,
          onAction,
          statusTone: (status: string) =>
            status === "running" ? "accent" : "muted",
        } as never),
        mount as never,
      );
    }

    it("opens the source picker from the banner without changing other actions", function () {
      const mount = environment.document.createElement("div");
      const calls: unknown[] = [];
      renderBannerRegion(
        mount,
        bannerProps({
          context: {
            actions: [
              {
                action: "new-conversation",
                label: "New",
                payload: { groupId: "old" },
              },
              {
                action: "connect",
                label: "Connect",
                payload: { groupId: "old" },
              },
            ],
          },
        }),
        (action, payload) => calls.push([action, payload]),
      );
      (
        mount.querySelector(
          ".assistant-panel-action-new-conversation",
        ) as HTMLElement
      ).click();
      (
        mount.querySelector(".assistant-panel-action-connect") as HTMLElement
      ).click();
      assert.deepEqual(calls, [
        ["open-conversation-menu", {}],
        ["connect", { groupId: "old" }],
      ]);
    });

    it("renders title, subtitle, meta pills, notice, badge, and indicators", function () {
      const mount = environment.document.createElement("div");
      renderBannerRegion(mount, bannerProps());
      assert.equal(
        mount.querySelector(".assistant-panel-banner-title")!.textContent,
        "Literature Chat",
      );
      assert.equal(
        mount.querySelector(".assistant-panel-banner-subtitle")!.textContent,
        "claude · default",
      );
      const pills = mount.querySelectorAll(".assistant-panel-meta-pill");
      assert.lengthOf(pills, 2);
      assert.equal(pills[1].querySelector("strong")!.textContent, "mode");
      assert.equal(pills[1].querySelector("span")!.textContent, "live");
      assert.equal(
        mount.querySelector(".assistant-panel-banner-notice")!.className,
        "assistant-panel-banner-notice is-warning",
      );
      const badge = mount.querySelector(
        '[data-assistant-banner-status="running"]',
      )!;
      assert.equal(badge.textContent, "Running");
      assert.include(badge.className, "is-accent");
      const indicator = mount.querySelector(
        '[data-assistant-indicator-id="usage"]',
      )!;
      assert.equal(
        indicator.getAttribute("data-assistant-indicator-tone"),
        "accent",
      );
      assert.equal(
        indicator.querySelector(".assistant-panel-indicator-value")!
          .textContent,
        "1.2k",
      );
      const progress = indicator.querySelector(
        ".assistant-panel-indicator-progress",
      )!;
      assert.equal(progress.getAttribute("aria-valuenow"), "40");
      assert.equal(
        (
          progress.querySelector(
            ".assistant-panel-indicator-progress-fill",
          ) as HTMLElement
        ).style.width,
        "40%",
      );
    });

    it("omits optional blocks when their content is absent", function () {
      const mount = environment.document.createElement("div");
      const props = bannerProps({
        context: { title: "Chat" },
        lifecycle: {},
      });
      renderBannerRegion(mount, props);
      assert.isNull(mount.querySelector(".assistant-panel-banner-subtitle"));
      assert.isNull(mount.querySelector(".assistant-panel-banner-notice"));
      assert.isNull(mount.querySelector(".assistant-panel-banner-status-row"));
      assert.isNull(mount.querySelector(".assistant-panel-context-selectors"));
      assert.isNull(mount.querySelector(".assistant-panel-context-actions"));
      assert.isOk(mount.querySelector(".assistant-panel-banner-meta"));
    });

    it("emits model selector changes with the full payload", async function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderBannerRegion(mount, bannerProps(), (action, payload) => {
        emitted.push({ action, payload });
      });
      const trigger = mount.querySelector<HTMLButtonElement>(
        ".assistant-model-picker-trigger",
      )!;
      assert.equal(trigger.textContent?.trim(), "Sonnet▾");
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const search = environment.document.body.querySelector(
        ".assistant-model-picker-search",
      ) as HTMLInputElement;
      search.value = "opus";
      search.dispatchEvent(
        new environment.window.Event("input", { bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      (
        environment.document.body.querySelector(
          '[data-model-value="opus"]',
        ) as HTMLButtonElement
      ).click();
      assert.lengthOf(emitted, 1);
      assert.equal(emitted[0].action, "set-model");
      const payload = emitted[0].payload as Record<string, unknown>;
      assert.equal(payload.selectorId, "model");
      assert.equal(payload.value, "opus");
      assert.equal(payload.model, "opus");
      assert.deepEqual(payload.option, { value: "opus", label: "Opus" });
      render(null, mount as never);
    });

    it("emits context actions on click", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderBannerRegion(mount, bannerProps(), (action, payload) => {
        emitted.push({ action, payload });
      });
      (
        mount.querySelector(
          ".assistant-panel-context-actions button",
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted, [{ action: "refresh-owners", payload: {} }]);
    });

    it("keeps the subtree identical for equal context and lifecycle", function () {
      const mount = environment.document.createElement("div");
      renderBannerRegion(mount, bannerProps());
      const before = subtreeNodes(mount);
      renderBannerRegion(mount, bannerProps());
      const after = subtreeNodes(mount);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("re-renders when visible banner content changes", function () {
      const mount = environment.document.createElement("div");
      renderBannerRegion(mount, bannerProps());
      const changed = bannerProps();
      changed.context = { ...changed.context, subtitle: "kimi · default" };
      renderBannerRegion(mount, changed);
      assert.equal(
        mount.querySelector(".assistant-panel-banner-subtitle")!.textContent,
        "kimi · default",
      );
    });

    it("keeps transcript nodes when raw model selection and configuration errors update", function () {
      const root = environment.document.createElement("div");
      const banner = environment.document.createElement("div");
      const transcript = environment.document.createElement("section");
      root.append(banner, transcript);
      const row = environment.document.createElement("div");
      row.textContent = "Existing assistant message";
      transcript.append(row);
      let resets = 0;
      const renderPanel = (subtitle: string, notice: string) => {
        const props = bannerProps();
        props.context = {
          ...props.context,
          subtitle,
          notice: { tone: "warning", text: notice },
        };
        renderBannerRegion(banner, props);
        render(
          h(TranscriptRegion, {
            container: transcript,
            state: "ready",
            mode: "bubble",
            ownerKey: "run-options",
            onResetVirtualState: () => {
              resets += 1;
            },
          } as never),
          transcript as never,
        );
      };
      renderPanel("model@low", "");
      assert.strictEqual(transcript.firstChild, row);
      const before = subtreeNodes(transcript);
      renderPanel("model@high", "Invalid model reasoning");
      const after = subtreeNodes(transcript);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => assert.strictEqual(node, before[index]));
      assert.equal(resets, 0);
      assert.include(banner.textContent, "Invalid model reasoning");
    });
  });

  describe("PlanRegion", function () {
    function planProps(overrides: Record<string, unknown> = {}) {
      return {
        plan: {
          active: true,
          totalCount: 3,
          completedCount: 1,
          entries: [
            { title: "Read paper", toneClass: "is-completed", terminal: true },
            { title: "Summarize", toneClass: "is-running", icon: "→" },
            { title: "Cite", toneClass: "is-pending" },
          ],
        },
        interactionKind: "running",
        planTitle: "Plan",
        ...overrides,
      };
    }

    function renderPlanRegion(
      container: Element,
      props: ReturnType<typeof planProps>,
    ) {
      render(
        h(PlanRegion, {
          container,
          plan: props.plan,
          interactionKind: props.interactionKind,
          planTitle: props.planTitle,
        } as never),
        container as never,
      );
    }

    it("renders the header summary and plan entries", function () {
      const container = environment.document.createElement("div");
      renderPlanRegion(container, planProps());
      assert.equal(
        container.querySelector(".assistant-panel-plan-summary")!.textContent,
        "1/3",
      );
      assert.equal(
        container.querySelector(".assistant-panel-plan-header strong")!
          .textContent,
        "Plan",
      );
      const entries = container.querySelectorAll(".assistant-panel-plan-entry");
      assert.lengthOf(entries, 3);
      assert.include(entries[0].className, "is-completed");
      assert.equal(
        entries[0].querySelector(".assistant-panel-plan-icon")!.textContent,
        "✓",
      );
      assert.isOk(
        entries[1].querySelector(".assistant-panel-plan-spinner"),
        "running entry spins while the plan is working",
      );
      assert.equal(
        entries[2].querySelector(".assistant-panel-plan-icon")!.textContent,
        "•",
      );
      assert.isFalse(container.classList.contains("hidden"));
      assert.equal(
        container.getAttribute("data-assistant-plan-active"),
        "true",
      );
      assert.equal(
        container.getAttribute("data-assistant-plan-working"),
        "true",
      );
    });

    it("renders the running icon instead of a spinner when idle", function () {
      const container = environment.document.createElement("div");
      renderPlanRegion(container, planProps({ interactionKind: "hidden" }));
      const running = container.querySelectorAll(
        ".assistant-panel-plan-entry",
      )[1];
      assert.isNull(running.querySelector(".assistant-panel-plan-spinner"));
      assert.equal(
        running.querySelector(".assistant-panel-plan-icon")!.textContent,
        "→",
      );
      assert.equal(
        container.getAttribute("data-assistant-plan-working"),
        "false",
      );
    });

    it("prefers active entries over the full list", function () {
      const container = environment.document.createElement("div");
      const props = planProps({ interactionKind: "hidden" });
      props.plan = {
        ...props.plan,
        activeEntries: [{ title: "Only step", toneClass: "is-running" }],
      };
      renderPlanRegion(container, props);
      const entries = container.querySelectorAll(".assistant-panel-plan-entry");
      assert.lengthOf(entries, 1);
      assert.equal(entries[0].textContent, "•Only step");
    });

    it("hides the container and keeps stale DOM when the plan clears", function () {
      const container = environment.document.createElement("div");
      renderPlanRegion(container, planProps());
      const before = subtreeNodes(container);
      renderPlanRegion(container, planProps({ plan: { active: false } }));
      assert.isTrue(container.classList.contains("hidden"));
      assert.equal(
        container.getAttribute("data-assistant-plan-active"),
        "false",
      );
      const after = subtreeNodes(container);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("starts hidden and empty when the plan is not visible", function () {
      const container = environment.document.createElement("div");
      renderPlanRegion(container, planProps({ plan: {} }));
      assert.isTrue(container.classList.contains("hidden"));
      assert.isNull(container.querySelector(".assistant-panel-plan-header"));
    });

    it("keeps the subtree identical for equal plan input", function () {
      const container = environment.document.createElement("div");
      renderPlanRegion(container, planProps());
      const before = subtreeNodes(container);
      renderPlanRegion(container, planProps());
      const after = subtreeNodes(container);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });
  });

  describe("HintRegion", function () {
    function renderHintRegion(
      container: Element,
      interaction: Record<string, unknown> | null,
      onAction: (action: string, payload: unknown) => void = () => {},
    ) {
      render(
        h(HintRegion, {
          container,
          interaction,
          onAction,
          labelOf: (_path: string, fallback: string) => fallback,
        } as never),
        container as never,
      );
    }

    it("renders a running hint with led and fallback text", function () {
      const container = environment.document.createElement("div");
      renderHintRegion(container, { kind: "running" });
      assert.equal(
        container.getAttribute("data-assistant-interaction"),
        "running",
      );
      assert.isFalse(container.classList.contains("hidden"));
      const row = container.querySelector(".assistant-panel-hint-row")!;
      assert.include(row.querySelector(".asst-led")!.className, "is-running");
      assert.equal(row.textContent, "Agent is working...");
    });

    it("clears content and hides the container for the hidden kind", function () {
      const container = environment.document.createElement("div");
      renderHintRegion(container, { kind: "running" });
      renderHintRegion(container, { kind: "hidden" });
      assert.isTrue(container.classList.contains("hidden"));
      assert.isNull(container.querySelector(".assistant-panel-hint-row"));
      assert.equal(
        container.getAttribute("data-assistant-interaction"),
        "hidden",
      );
    });

    it("renders the permission summary box and emits view-details", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderHintRegion(
        container,
        {
          kind: "permission",
          message: "Allow file write?",
          permission: {
            approvalKind: "zotero-write",
            toolTitle: "write_file",
            toolCallId: "call-1",
            review: { command: "rm -rf /tmp/x" },
          },
          actions: [{ action: "approve", label: "Allow" }],
        },
        (action, payload) => emitted.push({ action, payload }),
      );
      const box = container.querySelector(
        ".assistant-panel-permission-summary",
      )!;
      assert.isOk(box);
      assert.equal(
        box.querySelector(".assistant-panel-permission-summary-text")!
          .textContent,
        "Allow file write?",
      );
      assert.equal(
        box.querySelector(".assistant-panel-permission-meta")!.textContent,
        "Zotero write approval · write_file · Tool call: call-1",
      );
      const view = box.querySelector<HTMLButtonElement>(
        ".assistant-panel-permission-view-full-request",
      )!;
      view.click();
      assert.deepEqual(emitted, [
        { action: "open-permission-request", payload: {} },
      ]);
      const actionsBox = container.querySelector(
        ".assistant-panel-permission-actions",
      )!;
      assert.lengthOf(actionsBox.querySelectorAll("button"), 1);
      assert.include(
        container.querySelector(".asst-led")!.className,
        "is-warning",
      );
    });

    it("renders auth diagnostics, link, and import box", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderHintRegion(
        container,
        {
          kind: "auth",
          auth: {
            phase: "method_selection",
            hint: "Pick a sign-in method",
            authUrl: "https://example.com/device",
            userCode: "ABCD-1234",
            importFiles: [
              { name: "token.json", required: true, accept: ".json" },
            ],
            importRiskNoticeRequired: true,
          },
        },
        (action, payload) => emitted.push({ action, payload }),
      );
      assert.equal(
        container.querySelector(".assistant-panel-auth-hint")!.textContent,
        "Pick a sign-in method",
      );
      const link = container.querySelector<HTMLAnchorElement>(
        ".assistant-panel-auth-link",
      )!;
      assert.equal(link.href, "https://example.com/device");
      link.click();
      assert.deepEqual(emitted, [
        {
          action: "open-auth-url",
          payload: { url: "https://example.com/device" },
        },
      ]);
      const diagnostics = container.querySelectorAll(
        ".assistant-panel-auth-diagnostic",
      );
      assert.isTrue(diagnostics.length >= 2);
      const importBox = container.querySelector(
        ".assistant-panel-auth-import",
      )!;
      assert.isOk(importBox.querySelector(".assistant-panel-auth-import-risk"));
      const input =
        importBox.querySelector<HTMLInputElement>('input[type="file"]')!;
      assert.isTrue(input.required);
      assert.equal(input.accept, ".json");
      const submit = importBox.querySelector<HTMLButtonElement>(
        "button.assistant-panel-action",
      )!;
      assert.isFalse(submit.disabled);
      submit.click();
      assert.deepEqual(emitted[1], { action: "auth-import-run", payload: {} });
    });

    it("renders waiting_user prompt, hint, and option action descriptors", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderHintRegion(
        container,
        {
          kind: "waiting_user",
          title: "ignored title",
          pendingInteraction: {
            inputKind: "choose_one",
            prompt: "Which chapter next?",
            hint: "Pick one to continue.",
            options: [
              {
                label: "Chapter 2",
                action: "select-interaction-option",
                payload: { responseValue: "ch2", responseLabel: "Chapter 2" },
              },
              { label: "Unavailable option" },
            ],
            files: [],
            fileReply: { supported: false },
          },
        },
        (action, payload) => emitted.push({ action, payload }),
      );
      const row = container.querySelector(".assistant-panel-hint-row")!;
      assert.equal(row.textContent, "Which chapter next?");
      assert.equal(
        container.querySelector(".assistant-panel-interaction-hint")!
          .textContent,
        "Pick one to continue.",
      );
      const options = container.querySelectorAll<HTMLButtonElement>(
        ".assistant-panel-hint-option",
      );
      assert.lengthOf(options, 2);
      assert.equal(options[0].textContent, "Chapter 2");
      assert.isTrue(
        options[1].disabled,
        "option without an action descriptor is disabled",
      );
      options[0].click();
      assert.deepEqual(emitted, [
        {
          action: "select-interaction-option",
          payload: { responseValue: "ch2", responseLabel: "Chapter 2" },
        },
      ]);
    });

    it("renders waiting_user file slots and emits the file action", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderHintRegion(
        container,
        {
          kind: "waiting_user",
          pendingInteraction: {
            inputKind: "upload_files",
            prompt: "Upload the dataset.",
            options: [],
            files: [
              { name: "data.csv", required: true, hint: "CSV export" },
              { name: "notes.md", required: false },
            ],
            fileReply: { supported: true },
            fileAction: { action: "submit-interaction-files", payload: {} },
          },
        },
        (action, payload) => emitted.push({ action, payload }),
      );
      const rows = container.querySelectorAll(
        ".assistant-panel-interaction-file",
      );
      assert.lengthOf(rows, 2);
      assert.equal(
        rows[0].querySelector(".assistant-panel-interaction-file-label")!
          .textContent,
        "data.csv",
      );
      assert.equal(
        rows[0].querySelector(".assistant-panel-interaction-file-state")!
          .textContent,
        "Required",
      );
      assert.equal(
        rows[1].querySelector(".assistant-panel-interaction-file-state")!
          .textContent,
        "Optional",
      );
      const submit = container.querySelector<HTMLButtonElement>(
        ".assistant-panel-interaction-file-submit",
      )!;
      assert.isFalse(submit.disabled);
      submit.click();
      assert.deepEqual(emitted, [
        { action: "submit-interaction-files", payload: {} },
      ]);
    });

    it("keeps text reply available when file replies are unsupported", function () {
      const container = environment.document.createElement("div");
      renderHintRegion(container, {
        kind: "waiting_user",
        pendingInteraction: {
          inputKind: "upload_files",
          prompt: "Upload the dataset.",
          options: [],
          files: [{ name: "data.csv", required: true }],
          fileReply: { supported: false },
          fileAction: null,
        },
      });
      assert.isNull(
        container.querySelector(".assistant-panel-interaction-file-submit"),
        "no file submit button without capability",
      );
      assert.isOk(
        container.querySelector(
          ".assistant-panel-interaction-file-unavailable",
        ),
        "unavailable notice replaces the submit button",
      );
    });

    it("keeps the subtree identical for equal interaction input", function () {
      const container = environment.document.createElement("div");
      const interaction = () => ({
        kind: "running",
        title: "Working",
      });
      renderHintRegion(container, interaction());
      const before = subtreeNodes(container);
      renderHintRegion(container, interaction());
      const after = subtreeNodes(container);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });
  });

  describe("ReplyRegion", function () {
    function replyPanel(overrides: Record<string, unknown> = {}) {
      return {
        kind: "acp-chat",
        context: { id: "conv-1" },
        lifecycle: { replyState: "idle" },
        reply: {
          enabled: true,
          inputEnabled: true,
          placeholder: "Ask anything",
          hint: "Ctrl+Enter to send",
          submitLabel: "Send",
          action: "reply",
          value: "",
          sending: false,
          clearOnSend: true,
          showUsageGauge: false,
          controls: [],
        },
        usage: null,
        ...overrides,
      };
    }

    function renderReplyRegion(
      container: Element,
      panel: ReturnType<typeof replyPanel>,
      onAction: (action: string, payload: unknown) => void = () => {},
    ) {
      if (!container.isConnected) {
        environment.document.body.appendChild(container);
      }
      render(
        h(ReplyRegion, {
          container,
          panel,
          onAction,
          labelOf: (_path: string, fallback: string) => fallback,
        } as never),
        container as never,
      );
    }

    function replyInput(container: Element) {
      return container.querySelector<HTMLTextAreaElement>(
        ".assistant-panel-reply-input",
      )!;
    }

    it("renders textarea, footer, submit button, and container attrs", function () {
      const container = environment.document.createElement("div");
      renderReplyRegion(container, replyPanel());
      const input = replyInput(container);
      assert.equal(input.placeholder, "Ask anything");
      assert.isFalse(input.disabled);
      const button = container.querySelector<HTMLButtonElement>(
        ".assistant-panel-reply-submit",
      )!;
      assert.equal(button.textContent, "Send");
      assert.equal(
        button.getAttribute("data-assistant-button-tone"),
        "primary",
      );
      assert.isFalse(button.disabled);
      assert.equal(
        container.getAttribute("data-assistant-reply-enabled"),
        "true",
      );
      assert.equal(
        container.getAttribute("data-assistant-reply-state"),
        "idle",
      );
      assert.equal(
        container.querySelector(".assistant-panel-reply-hint")!.textContent,
        "Ctrl+Enter to send",
      );
    });

    it("submits on click, clears the input, and records history", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderReplyRegion(container, replyPanel(), (action, payload) =>
        emitted.push({ action, payload }),
      );
      const input = replyInput(container);
      input.value = "Summarize this paper";
      container
        .querySelector<HTMLButtonElement>(".assistant-panel-reply-submit")!
        .click();
      assert.deepEqual(emitted, [
        { action: "reply", payload: { message: "Summarize this paper" } },
      ]);
      assert.equal(input.value, "");
      input.value = "";
      input.setSelectionRange(0, 0);
      const up = new environment.window.KeyboardEvent("keydown", {
        key: "ArrowUp",
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(up);
      assert.isTrue(up.defaultPrevented);
      assert.equal(input.value, "Summarize this paper");
    });

    it("submits on Ctrl+Enter without clearing for interrupt actions", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const panel = replyPanel();
      panel.reply = { ...panel.reply, action: "cancel", sending: true };
      renderReplyRegion(container, panel, (action, payload) =>
        emitted.push({ action, payload }),
      );
      const input = replyInput(container);
      input.value = "stop";
      const event = new environment.window.KeyboardEvent("keydown", {
        key: "Enter",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      assert.isTrue(event.defaultPrevented);
      assert.deepEqual(emitted, [
        { action: "cancel", payload: { message: "stop" } },
      ]);
      const button = container.querySelector<HTMLButtonElement>(
        ".assistant-panel-reply-submit",
      )!;
      assert.isFalse(
        button.disabled,
        "interrupt action stays enabled while sending",
      );
    });

    it("updates live fields without rebuilding the textarea", function () {
      const container = environment.document.createElement("div");
      renderReplyRegion(container, replyPanel());
      const input = replyInput(container);
      input.focus();
      input.value = "draft in progress";
      input.setSelectionRange(5, 5);
      const changed = replyPanel();
      changed.reply = {
        ...changed.reply,
        placeholder: "New placeholder",
        hint: "New hint",
        submitLabel: "Go",
        value: "draft in progress",
      };
      renderReplyRegion(container, changed);
      const after = replyInput(container);
      assert.strictEqual(after, input);
      assert.equal(after.placeholder, "New placeholder");
      assert.equal(after.value, "draft in progress");
      assert.equal(
        environment.document.activeElement,
        input,
        "focus survives live updates",
      );
      assert.equal(after.selectionStart, 5);
      assert.equal(
        container.querySelector(".assistant-panel-reply-hint")!.textContent,
        "New hint",
      );
      assert.equal(
        container.querySelector(".assistant-panel-reply-submit")!.textContent,
        "Go",
      );
    });

    it("syncs the value prop only while unfocused on live updates", function () {
      const container = environment.document.createElement("div");
      renderReplyRegion(container, replyPanel());
      const input = replyInput(container);
      input.focus();
      input.value = "user typing";
      const changed = replyPanel();
      changed.reply = { ...changed.reply, value: "server draft" };
      renderReplyRegion(container, changed);
      assert.equal(input.value, "user typing");
      input.blur();
      const again = replyPanel();
      again.reply = {
        ...again.reply,
        value: "server draft v2",
        hint: "changed",
      };
      renderReplyRegion(container, again);
      assert.equal(input.value, "server draft v2");
    });

    it("merges the reply action payload into the submitted payload", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const panel = replyPanel();
      panel.reply = {
        ...panel.reply,
        action: "reply-run",
        payload: { interactionId: "int-1" },
      };
      renderReplyRegion(container, panel, (action, payload) =>
        emitted.push({ action, payload }),
      );
      replyInput(container).value = "continue";
      container
        .querySelector<HTMLButtonElement>(".assistant-panel-reply-submit")!
        .click();
      assert.deepEqual(emitted, [
        {
          action: "reply-run",
          payload: { interactionId: "int-1", message: "continue" },
        },
      ]);
    });

    it("emits the latest payload after a payload-only update", function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const first = replyPanel();
      first.reply = {
        ...first.reply,
        action: "reply-run",
        payload: { interactionId: "int-1" },
      };
      renderReplyRegion(container, first, (action, payload) =>
        emitted.push({ action, payload }),
      );
      const second = replyPanel();
      second.reply = {
        ...second.reply,
        action: "reply-run",
        payload: { interactionId: "int-2" },
      };
      renderReplyRegion(container, second, (action, payload) =>
        emitted.push({ action, payload }),
      );
      replyInput(container).value = "second round";
      container
        .querySelector<HTMLButtonElement>(".assistant-panel-reply-submit")!
        .click();
      assert.deepEqual(emitted, [
        {
          action: "reply-run",
          payload: { interactionId: "int-2", message: "second round" },
        },
      ]);
    });

    it("replaces the value on structure change even while focused", function () {
      const container = environment.document.createElement("div");
      renderReplyRegion(container, replyPanel());
      const input = replyInput(container);
      input.focus();
      input.value = "old owner draft";
      const switched = replyPanel();
      switched.reply = {
        ...switched.reply,
        value: "new owner draft",
        controls: [
          {
            id: "mode",
            label: "Mode",
            value: "live",
            options: [{ value: "live", label: "Live" }],
            disabled: false,
          },
        ],
      };
      renderReplyRegion(container, switched);
      assert.equal(replyInput(container).value, "new owner draft");
    });

    it("keeps the in-progress draft across an owner switch while focused", function () {
      const container = environment.document.createElement("div");
      renderReplyRegion(container, replyPanel());
      const input = replyInput(container);
      input.focus();
      input.value = "old owner draft";
      const switched = replyPanel({ context: { id: "conv-2" } });
      switched.reply = { ...switched.reply, value: "new owner draft" };
      renderReplyRegion(container, switched);
      assert.equal(replyInput(container).value, "old owner draft");
    });

    it("renders controls and the usage gauge", function () {
      const container = environment.document.createElement("div");
      const panel = replyPanel();
      panel.reply = {
        ...panel.reply,
        controls: [
          {
            id: "mode",
            label: "Mode",
            value: "live",
            options: [{ value: "live", label: "Live" }],
          },
        ],
        showUsageGauge: true,
      };
      panel.usage = { used: 4000, size: 8000 };
      renderReplyRegion(container, panel);
      assert.isOk(
        container.querySelector(".assistant-panel-reply-controls select"),
      );
      const gauge = container.querySelector(".assistant-panel-usage-gauge")!;
      assert.equal(
        gauge.querySelector(".assistant-panel-usage-label")!.textContent,
        "50%",
      );
      assert.equal(
        (
          gauge.querySelector(".assistant-panel-usage-ring") as HTMLElement
        ).style.getPropertyValue("--assistant-usage-percent"),
        "50%",
      );
    });

    it("keeps the subtree identical for equal reply input", function () {
      const container = environment.document.createElement("div");
      renderReplyRegion(container, replyPanel());
      const before = subtreeNodes(container);
      renderReplyRegion(container, replyPanel());
      const after = subtreeNodes(container);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });
  });

  describe("PermissionDrawerRegion", function () {
    function drawerSelection(overrides: Record<string, unknown> = {}) {
      return {
        open: true,
        request: {
          toolTitle: "write_file",
          summary: "Write to disk",
          approvalKind: "zotero-write",
          review: { command: "fs.write('/tmp/a')", requestedAt: "10:00" },
          actions: [
            { action: "approve", label: "Allow" },
            { action: "deny", label: "Deny" },
          ],
        },
        labels: { close: "Close", title: "Permission request" },
        ...overrides,
      };
    }

    function renderPermissionDrawer(
      overlay: Element,
      selection: ReturnType<typeof drawerSelection>,
      onAction: (action: string, payload: unknown) => void = () => {},
    ) {
      render(
        h(PermissionDrawerRegion, {
          container: overlay,
          selection,
          onAction,
          labelOf: (_path: string, fallback: string) => fallback,
        } as never),
        overlay as never,
      );
    }

    it("stays hidden and empty while closed", function () {
      const overlay = environment.document.createElement("section");
      renderPermissionDrawer(
        overlay,
        drawerSelection({ open: false, request: null }),
      );
      assert.isTrue(overlay.classList.contains("hidden"));
      assert.isNull(
        overlay.querySelector(".assistant-panel-permission-drawer-panel"),
      );
    });

    it("renders the sheet with header, meta, command, and actions", function () {
      const overlay = environment.document.createElement("section");
      renderPermissionDrawer(overlay, drawerSelection());
      assert.isFalse(overlay.classList.contains("hidden"));
      const sheet = overlay.querySelector(
        ".assistant-panel-permission-drawer-panel",
      )!;
      assert.equal(
        sheet.querySelector(
          ".assistant-panel-permission-drawer-title-stack strong",
        )!.textContent,
        "write_file",
      );
      assert.equal(
        sheet.querySelector(".assistant-panel-permission-drawer-subtitle")!
          .textContent,
        "Write to disk",
      );
      assert.equal(
        sheet.querySelector(".assistant-panel-permission-drawer-meta")!
          .textContent,
        "Source: Zotero · Requested: 10:00",
      );
      assert.equal(
        sheet.querySelector(".assistant-panel-permission-drawer-command")!
          .textContent,
        "fs.write('/tmp/a')",
      );
      assert.lengthOf(
        sheet.querySelectorAll(
          ".assistant-panel-permission-drawer-actions button",
        ),
        2,
      );
    });

    it("emits close from the close button and outside clicks only", function () {
      const overlay = environment.document.createElement("section");
      environment.document.body.appendChild(overlay);
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderPermissionDrawer(overlay, drawerSelection(), (action, payload) =>
        emitted.push({ action, payload }),
      );
      (
        overlay.querySelector(
          ".assistant-panel-permission-drawer-header button",
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted, [
        { action: "close-permission-request", payload: {} },
      ]);
      const sheet = overlay.querySelector(
        ".assistant-panel-permission-drawer-panel",
      )!;
      sheet.dispatchEvent(
        new environment.window.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
        }),
      );
      assert.lengthOf(emitted, 1, "inside clicks do not close");
      overlay.dispatchEvent(
        new environment.window.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
        }),
      );
      assert.lengthOf(emitted, 2, "outside click closes");
    });

    it("clears the sheet when the drawer closes", function () {
      const overlay = environment.document.createElement("section");
      renderPermissionDrawer(overlay, drawerSelection());
      renderPermissionDrawer(
        overlay,
        drawerSelection({ open: false, request: null }),
      );
      assert.isTrue(overlay.classList.contains("hidden"));
      assert.isNull(
        overlay.querySelector(".assistant-panel-permission-drawer-panel"),
      );
    });

    it("keeps the subtree identical for equal selections", function () {
      const overlay = environment.document.createElement("section");
      renderPermissionDrawer(overlay, drawerSelection());
      const before = subtreeNodes(overlay);
      renderPermissionDrawer(overlay, drawerSelection());
      const after = subtreeNodes(overlay);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });
  });

  describe("DetailsDrawerRegion", function () {
    function detailsSelection(overrides: Record<string, unknown> = {}) {
      return {
        title: "",
        details: [
          "raw log line",
          {
            title: "Runner",
            summary: "2 entries",
            kind: "metadata",
            entries: [
              { label: "Status", value: "running" },
              { kind: "code", label: "Command", value: "npm test" },
            ],
          },
          {
            title: "Collapsed",
            collapsible: true,
            defaultCollapsed: true,
            entries: [],
          },
        ],
        loading: false,
        actions: [{ action: "refresh-owner-details", label: "Refresh" }],
        labels: {
          close: "Close",
          empty: "No details.",
          noEntries: "No entries.",
          title: "Details",
        },
        ...overrides,
      };
    }

    function renderDetailsDrawerRegion(
      mount: Element,
      selection: ReturnType<typeof detailsSelection>,
      onAction: (action: string, payload: unknown) => void = () => {},
    ) {
      render(
        h(DetailsDrawerRegion, {
          container: mount,
          selection,
          onAction,
          labelOf: (_path: string, fallback: string) => fallback,
        } as never),
        mount as never,
      );
    }

    it("renders header, string entries, sections, and entry rows", function () {
      const mount = environment.document.createElement("div");
      renderDetailsDrawerRegion(mount, detailsSelection());
      assert.equal(
        mount.querySelector(".assistant-panel-details-header strong")!
          .textContent,
        "Details",
      );
      assert.isOk(
        mount.querySelector(".assistant-panel-details-actions button"),
      );
      const pre = mount.querySelector("pre.assistant-panel-details-entry")!;
      assert.equal(pre.textContent, "raw log line");
      const sections = mount.querySelectorAll(
        "section.assistant-panel-details-section",
      );
      assert.lengthOf(sections, 1);
      const runner = sections[0];
      assert.equal(
        runner.getAttribute("data-assistant-details-kind"),
        "metadata",
      );
      const rows = runner.querySelectorAll(".assistant-panel-details-row");
      assert.lengthOf(rows, 2);
      assert.equal(
        rows[0].querySelector(".assistant-panel-details-label")!.textContent,
        "Status",
      );
      assert.equal(
        rows[0].querySelector(".assistant-panel-details-value")!.textContent,
        "running",
      );
      assert.isOk(
        rows[1].querySelector(".asst-code-surface"),
        "code entry uses the code surface",
      );
      const collapsed = mount.querySelector(
        "details.assistant-panel-details-section",
      )!;
      assert.isOk(collapsed);
      assert.isFalse((collapsed as HTMLDetailsElement).open);
      assert.equal(
        collapsed.querySelector(".assistant-panel-details-empty")!.textContent,
        "No entries.",
      );
    });

    it("renders the empty and loading states", function () {
      const mount = environment.document.createElement("div");
      renderDetailsDrawerRegion(mount, detailsSelection({ details: [] }));
      assert.equal(
        mount.querySelector(".assistant-panel-details-empty")!.textContent,
        "No details.",
      );
      renderDetailsDrawerRegion(
        mount,
        detailsSelection({ details: [], loading: true }),
      );
      assert.equal(
        mount.querySelector(".assistant-panel-details-empty")!.textContent,
        "Loading details...",
      );
    });

    it("emits close-details-drawer from the close button", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderDetailsDrawerRegion(mount, detailsSelection(), (action, payload) =>
        emitted.push({ action, payload }),
      );
      (
        mount.querySelector(
          ".assistant-panel-details-header > button",
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted, [
        { action: "close-details-drawer", payload: {} },
      ]);
    });

    it("keeps the subtree identical for equal selections", function () {
      const mount = environment.document.createElement("div");
      renderDetailsDrawerRegion(mount, detailsSelection());
      const before = subtreeNodes(mount);
      renderDetailsDrawerRegion(mount, detailsSelection());
      const after = subtreeNodes(mount);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    // C18: the scoped diagnostic export is an ordinary details action. Its
    // presence must not make the drawer (or any other managed region) rebuild
    // on a transcript-only update.
    it("keeps the export action inside the preserved drawer subtree", function () {
      const mount = environment.document.createElement("div");
      renderDetailsDrawerRegion(
        mount,
        detailsSelection({
          actions: [
            { action: "copy-request-id", label: "Copy ID" },
            { action: "export-diagnostics", label: "Export diagnostics" },
          ],
        }),
      );
      const before = subtreeNodes(mount);
      assert.isOk(
        mount.querySelector(".assistant-panel-action-export-diagnostics"),
        "the export action renders its canonical button",
      );
      // A transcript revision arriving afterwards must leave the whole drawer
      // subtree identical, action buttons included.
      renderDetailsDrawerRegion(
        mount,
        detailsSelection({
          actions: [
            { action: "copy-request-id", label: "Copy ID" },
            { action: "export-diagnostics", label: "Export diagnostics" },
          ],
        }),
      );
      const after = subtreeNodes(mount);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("emits the task restart consent action without replacing the drawer", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const selection = detailsSelection({
        actions: [
          {
            action: "enable-pi-skill-run-restart",
            label: "Allow unattended restart",
          },
        ],
      });
      renderDetailsDrawerRegion(mount, selection, (action, payload) =>
        emitted.push({ action, payload }),
      );
      const before = subtreeNodes(mount);
      mount
        .querySelector(".assistant-panel-action-enable-pi-skill-run-restart")!
        .dispatchEvent(
          new environment.window.MouseEvent("click", { bubbles: true }),
        );
      assert.includeDeepMembers(emitted, [
        { action: "enable-pi-skill-run-restart", payload: {} },
      ]);
      renderDetailsDrawerRegion(mount, selection, (action, payload) =>
        emitted.push({ action, payload }),
      );
      const after = subtreeNodes(mount);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });
  });

  describe("ContextDrawerRegion", function () {
    function drawerSelection(overrides: Record<string, unknown> = {}) {
      return {
        layout: "workspace-task-drawer",
        contextTitle: "Runs",
        selectedTaskKey: "task-a",
        sections: [
          {
            id: "running",
            title: "Running",
            collapsible: true,
            collapsed: false,
            groups: [
              {
                backendId: "claude",
                backendDisplayName: "Claude",
                activeTasks: [
                  {
                    key: "task-a",
                    title: "Task Alpha",
                    workflowLabel: "lit",
                    mainStatus: "running",
                    mainStatusLabel: "Running",
                    backendStatus: "connected",
                    backendStatusLabel: "Connected",
                    applyStatus: "idle",
                    updatedAt: "10:00",
                    selectable: true,
                  },
                ],
                finishedTasks: [],
              },
            ],
          },
          {
            id: "completed",
            title: "Completed",
            collapsible: true,
            collapsed: true,
            groups: [
              {
                backendId: "claude",
                backendDisplayName: "Claude",
                activeTasks: [],
                finishedTasks: [
                  {
                    key: "task-b",
                    title: "Task Beta",
                    mainStatus: "succeeded",
                    terminal: true,
                    selectable: true,
                    itemActions: [
                      {
                        action: "archive-task",
                        icon: "archive",
                        enabled: true,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        notice: "",
        labels: {},
        ...overrides,
      };
    }

    function renderContextDrawer(
      mount: Element,
      selection: ReturnType<typeof drawerSelection>,
      onAction: (action: string, payload: unknown) => void = () => {},
    ) {
      render(
        h(ContextDrawerRegion, {
          container: mount,
          selection,
          onAction,
          labelOf: (_path: string, fallback: string) => fallback,
          statusTone: (status: string) =>
            status === "running" ? "accent" : "muted",
        } as never),
        mount as never,
      );
    }

    it("fails closed when a destructive action has no confirmation channel", function () {
      const mount = environment.document.createElement("div");
      const actions: string[] = [];
      const selection = drawerSelection({
        sections: [
          {
            id: "archived",
            title: "Archived",
            collapsible: true,
            collapsed: false,
            groups: [
              {
                backendId: "pi-conversations",
                backendDisplayName: "Zotero Agent",
                activeTasks: [],
                finishedTasks: [
                  {
                    key: "conv-1",
                    title: "Conversation",
                    terminal: true,
                    selectable: true,
                    itemActions: [
                      {
                        action: "delete-conversation",
                        icon: "delete",
                        enabled: true,
                        confirm: "Delete permanently?",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      });
      const setConfirm = (value: unknown) => {
        Object.defineProperty(environment.window, "confirm", {
          value,
          configurable: true,
          writable: true,
        });
      };
      const originalConfirm = environment.window.confirm;
      try {
        setConfirm(undefined);
        renderContextDrawer(mount, selection, (action) => {
          actions.push(action);
        });
        const button = mount.querySelector(
          ".assistant-workspace-drawer-task-action",
        ) as HTMLElement | null;
        assert.ok(button, "expected the destructive action button");
        button!.click();
        assert.deepEqual(
          actions,
          [],
          "no confirmation channel must not dispatch",
        );
        setConfirm(() => false);
        button!.click();
        assert.deepEqual(
          actions,
          [],
          "declined confirmation must not dispatch",
        );
        setConfirm(() => true);
        button!.click();
        assert.deepEqual(actions, ["delete-conversation"]);
      } finally {
        setConfirm(originalConfirm);
      }
    });

    it("renders sections, groups, and task rows", function () {
      const mount = environment.document.createElement("div");
      renderContextDrawer(mount, drawerSelection());
      assert.equal(
        mount.querySelector(".assistant-workspace-drawer-header strong")!
          .textContent,
        "Runs",
      );
      const running = mount.querySelector(
        '[data-assistant-section-id="running"]',
      )!;
      assert.include(running.className, "is-running");
      assert.include(running.className, "is-expanded");
      const completed = mount.querySelector(
        '[data-assistant-section-id="completed"]',
      )!;
      assert.include(completed.className, "is-collapsed");
      assert.isNull(
        completed.querySelector('[data-assistant-task-key="task-b"]'),
        "collapsed section does not render its tasks",
      );
      const row = running.querySelector('[data-assistant-task-key="task-a"]')!;
      assert.include(row.className, "is-active");
      assert.equal(
        row.querySelector(".assistant-workspace-drawer-task-title")!
          .textContent,
        "Task Alpha",
      );
      assert.equal(
        row.querySelector(".assistant-workspace-drawer-task-main-status")!
          .textContent,
        "Running",
      );
      assert.equal(
        row.querySelector(".assistant-workspace-drawer-task-updated-at")!
          .textContent,
        "10:00",
      );
      const axes = row.querySelectorAll(
        ".assistant-workspace-drawer-task-status-axis",
      );
      assert.lengthOf(axes, 2);
    });

    it("emits select-task, toggle-section, toggle-group, and close", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderContextDrawer(mount, drawerSelection(), (action, payload) =>
        emitted.push({ action, payload }),
      );
      (
        mount.querySelector(
          '[data-assistant-task-key="task-a"] .assistant-workspace-drawer-task-main',
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted[0], {
        action: "select-task",
        payload: { taskKey: "task-a" },
      });
      (
        mount.querySelector(
          '[data-assistant-section-id="completed"] .assistant-workspace-drawer-section-toggle',
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted[1], {
        action: "toggle-drawer-section",
        payload: { sectionId: "completed" },
      });
      (
        mount.querySelector(
          ".assistant-workspace-drawer-group-header",
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted[2], {
        action: "toggle-drawer-group",
        payload: {
          sectionId: "running",
          backendId: "claude",
          groupKey: "claude",
          collapsed: false,
        },
      });
      (
        mount.querySelector(
          ".assistant-workspace-drawer-header > button",
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted[3], {
        action: "close-context-drawer",
        payload: {},
      });
    });

    it("patches selection state in place and preserves row identity", function () {
      const mount = environment.document.createElement("div");
      renderContextDrawer(mount, drawerSelection());
      const rowBefore = mount.querySelector(
        '[data-assistant-task-key="task-a"]',
      )!;
      const textBefore = subtreeNodes(mount);
      const moved = drawerSelection({ selectedTaskKey: "task-b" });
      moved.sections[0].groups[0].activeTasks[0] = {
        ...moved.sections[0].groups[0].activeTasks[0],
        updatedAt: "10:05",
      } as never;
      renderContextDrawer(mount, moved);
      const rowAfter = mount.querySelector(
        '[data-assistant-task-key="task-a"]',
      )!;
      assert.strictEqual(rowAfter, rowBefore);
      assert.notInclude(rowAfter.className, "is-active");
      assert.equal(
        rowAfter.querySelector(".assistant-workspace-drawer-task-updated-at")!
          .textContent,
        "10:05",
      );
      const textAfter = subtreeNodes(mount);
      assert.equal(textAfter.length, textBefore.length);
      let rebuilt = 0;
      textAfter.forEach((node, index) => {
        if (node !== textBefore[index]) rebuilt += 1;
      });
      assert.isAtMost(rebuilt, 1, "only the updatedAt text node may change");
    });

    it("renders empty and notice states", function () {
      const mount = environment.document.createElement("div");
      renderContextDrawer(
        mount,
        drawerSelection({ sections: [], notice: "History trimmed" }),
      );
      assert.equal(
        mount.querySelector(".assistant-workspace-drawer-empty")!.textContent,
        "No runs.",
      );
      assert.equal(
        mount.querySelector(".assistant-workspace-drawer-history-notice")!
          .textContent,
        "History trimmed",
      );
    });

    it("renders task item actions and emits them", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const selection = drawerSelection();
      selection.sections[1].collapsed = false;
      renderContextDrawer(mount, selection, (action, payload) =>
        emitted.push({ action, payload }),
      );
      const archive = mount.querySelector(
        '[data-assistant-task-key="task-b"] .assistant-workspace-drawer-task-action',
      ) as HTMLButtonElement;
      assert.isOk(archive);
      archive.click();
      assert.deepEqual(emitted, [{ action: "archive-task", payload: {} }]);
    });

    it("keeps the subtree identical for equal selections", function () {
      const mount = environment.document.createElement("div");
      renderContextDrawer(mount, drawerSelection());
      const before = subtreeNodes(mount);
      renderContextDrawer(mount, drawerSelection());
      const after = subtreeNodes(mount);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("keeps backend-unreachable groups visible as disabled with their reason", function () {
      const mount = environment.document.createElement("div");
      const unreachableSection = {
        id: "unavailable",
        title: "Unavailable",
        collapsible: true,
        collapsed: false,
        groups: [
          {
            backendId: "ghost",
            backendDisplayName: "Ghost Backend",
            disabled: true,
            disabledReason:
              "Backend Ghost Backend is temporarily unreachable. Please try again later.",
            collapsed: true,
            activeTasks: [],
            finishedTasks: [],
          },
        ],
      };
      renderContextDrawer(
        mount,
        drawerSelection({ sections: [unreachableSection] }),
      );
      const group = mount.querySelector('[data-assistant-group-key="ghost"]')!;
      assert.isOk(group, "empty disabled group still renders");
      assert.include(group.className, "is-disabled");
      assert.equal(
        group.querySelector(".assistant-workspace-drawer-group-disabled-tag")!
          .textContent,
        "Unavailable",
      );
      assert.equal(
        group.querySelector(".assistant-workspace-drawer-group-disabled-hint")!
          .textContent,
        "Backend Ghost Backend is temporarily unreachable. Please try again later.",
      );
      assert.isNull(
        mount.querySelector(".assistant-workspace-drawer-empty"),
        "a disabled group counts as drawer content",
      );
    });

    it("renders the queued section collapsed by default with a cancel action", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const queuedSection = (collapsed: boolean) => ({
        id: "queued",
        title: "Queued",
        collapsible: true,
        collapsed,
        groups: [
          {
            backendId: "claude",
            backendDisplayName: "Claude",
            activeTasks: [
              {
                key: "host-queue:queue-1",
                title: "Queued Paper",
                mainStatus: "queued",
                mainStatusLabel: "Queued",
                showBackendStatusBadge: false,
                showApplyStatusBadge: false,
                selectable: false,
                itemActions: [
                  {
                    action: "cancel-queued-workflow-unit",
                    label: "Cancel queued workflow unit",
                    icon: "cancel",
                    enabled: true,
                    payload: { queueId: "queue-1" },
                  },
                ],
              },
            ],
            finishedTasks: [],
          },
        ],
      });
      const withQueued = (collapsed: boolean) =>
        drawerSelection({
          sections: [...drawerSelection().sections, queuedSection(collapsed)],
        });
      renderContextDrawer(mount, withQueued(true), (action, payload) =>
        emitted.push({ action, payload }),
      );
      const queued = mount.querySelector(
        '[data-assistant-section-id="queued"]',
      )!;
      assert.include(queued.className, "is-queued");
      assert.include(queued.className, "is-collapsed");
      assert.isNull(
        queued.querySelector('[data-assistant-task-key="host-queue:queue-1"]'),
        "collapsed queued section does not render its tasks",
      );
      (
        queued.querySelector(
          ".assistant-workspace-drawer-section-toggle",
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(emitted[0], {
        action: "toggle-drawer-section",
        payload: { sectionId: "queued" },
      });
      renderContextDrawer(mount, withQueued(false), (action, payload) =>
        emitted.push({ action, payload }),
      );
      const row = mount.querySelector(
        '[data-assistant-task-key="host-queue:queue-1"]',
      )!;
      assert.isOk(row);
      assert.lengthOf(
        row.querySelectorAll(".assistant-workspace-drawer-task-status-axis"),
        0,
        "queued task hides both status axes",
      );
      const cancel = row.querySelector<HTMLButtonElement>(
        ".assistant-workspace-drawer-task-action",
      )!;
      assert.include(cancel.className, "is-cancel");
      assert.isOk(cancel.querySelector(".zs-icon-close"));
      cancel.click();
      assert.deepEqual(emitted[1], {
        action: "cancel-queued-workflow-unit",
        payload: { queueId: "queue-1" },
      });
    });

    it("routes a collapse toggle for every collapsible section", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderContextDrawer(mount, drawerSelection(), (action, payload) =>
        emitted.push({ action, payload }),
      );
      const toggles = Array.from(
        mount.querySelectorAll<HTMLButtonElement>(
          ".assistant-workspace-drawer-section-toggle",
        ),
      );
      assert.lengthOf(toggles, 2);
      toggles.forEach((toggle) => toggle.click());
      assert.deepEqual(emitted, [
        { action: "toggle-drawer-section", payload: { sectionId: "running" } },
        {
          action: "toggle-drawer-section",
          payload: { sectionId: "completed" },
        },
      ]);
    });

    it("does not render backend groups without task cards", function () {
      const mount = environment.document.createElement("div");
      const selection = drawerSelection();
      (selection.sections[0].groups as Array<Record<string, unknown>>).push({
        backendId: "backend-empty",
        backendDisplayName: "Backend Empty",
        activeTasks: [],
        finishedTasks: [],
      });
      renderContextDrawer(mount, selection);
      const running = mount.querySelector(
        '[data-assistant-section-id="running"]',
      )!;
      assert.lengthOf(
        running.querySelectorAll(".assistant-workspace-drawer-group"),
        1,
      );
      assert.isNull(
        running.querySelector('[data-assistant-group-key="backend-empty"]'),
      );
    });
  });

  describe("TranscriptRegion", function () {
    function renderTranscriptRegion(
      container: Element,
      props: {
        state: "idle" | "loading" | "failed" | "ready";
        message?: string;
        mode?: "plain" | "bubble";
        ownerKey?: string;
      },
      onResetVirtualState: (target: Element) => void = () => {},
    ) {
      render(
        h(TranscriptRegion, {
          container,
          state: props.state,
          message: props.message || "",
          mode: props.mode || "plain",
          ownerKey: props.ownerKey || "",
          onResetVirtualState,
        } as never),
        container as never,
      );
    }

    it("renders the loading placeholder with spinner classes", function () {
      const container = environment.document.createElement("section");
      renderTranscriptRegion(container, { state: "loading" });
      const node = container.querySelector(
        '[data-assistant-transcript-state="loading"]',
      )!;
      assert.include(node.className, "assistant-transcript-loading");
      assert.include(node.className, "asst-spinner");
      assert.include(container.className, "plain-mode");
    });

    it("resets the imperative transcript state when entering a non-ready state", function () {
      const container = environment.document.createElement("section");
      const resets: Element[] = [];
      renderTranscriptRegion(container, { state: "ready" }, (target) =>
        resets.push(target),
      );
      assert.lengthOf(resets, 0);
      renderTranscriptRegion(container, { state: "loading" }, (target) =>
        resets.push(target),
      );
      assert.deepEqual(resets, [container]);
    });

    it("preserves the placeholder node across repeated same-state renders", function () {
      const container = environment.document.createElement("section");
      renderTranscriptRegion(container, { state: "loading" });
      const before = subtreeNodes(container);
      renderTranscriptRegion(container, { state: "loading" });
      renderTranscriptRegion(container, { state: "loading" });
      const after = subtreeNodes(container);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("rebuilds the placeholder when the owner changes with identical state", function () {
      const container = environment.document.createElement("section");
      const resets: Element[] = [];
      const onReset = (target: Element) => resets.push(target);
      renderTranscriptRegion(
        container,
        { state: "loading", ownerKey: "owner-a" },
        onReset,
      );
      const before = container.querySelector(
        '[data-assistant-transcript-state="loading"]',
      )!;
      renderTranscriptRegion(
        container,
        { state: "loading", ownerKey: "owner-b" },
        onReset,
      );
      const after = container.querySelector(
        '[data-assistant-transcript-state="loading"]',
      )!;
      assert.notStrictEqual(after, before);
      assert.deepEqual(resets, [container, container]);
    });

    it("renders failed and empty states with messages and clears them when ready", function () {
      const container = environment.document.createElement("section");
      renderTranscriptRegion(container, {
        state: "failed",
        message: "boom",
      });
      assert.equal(
        container.querySelector('[data-assistant-transcript-state="failed"]')!
          .textContent,
        "boom",
      );
      renderTranscriptRegion(container, { state: "ready" });
      assert.isNull(
        container.querySelector("[data-assistant-transcript-state]"),
      );
      renderTranscriptRegion(container, { state: "idle" });
      assert.equal(
        container.querySelector('[data-assistant-transcript-state="idle"]')!
          .className,
        "assistant-transcript-empty",
      );
    });

    it("toggles bubble and plain mode classes on the container", function () {
      const container = environment.document.createElement("section");
      renderTranscriptRegion(container, { state: "ready", mode: "bubble" });
      assert.include(container.className, "bubble-mode");
      assert.notInclude(container.className, "plain-mode");
      renderTranscriptRegion(container, { state: "ready", mode: "plain" });
      assert.include(container.className, "plain-mode");
      assert.notInclude(container.className, "bubble-mode");
    });
  });

  describe("ViewModeToggle", function () {
    function renderViewModeToggle(
      container: Element,
      mode: "plain" | "bubble",
      onSelect: (mode: string) => void = () => {},
      labels: Record<string, string> = {},
    ) {
      render(
        h(ViewModeToggle, {
          container,
          mode,
          labels,
          onSelect,
        } as never),
        container as never,
      );
    }

    it("renders both buttons with labels and aria-pressed from the mode", function () {
      const container = environment.document.createElement("div");
      renderViewModeToggle(container, "bubble", () => {}, {
        view: "View",
        plain: "Plain",
        bubble: "Bubble",
      });
      assert.equal(container.getAttribute("aria-label"), "View");
      const plain = container.querySelector(
        '[data-assistant-view-mode="plain"]',
      )!;
      const bubble = container.querySelector(
        '[data-assistant-view-mode="bubble"]',
      )!;
      assert.equal(plain.getAttribute("aria-pressed"), "false");
      assert.equal(bubble.getAttribute("aria-pressed"), "true");
      assert.equal(plain.getAttribute("aria-label"), "Plain");
      assert.equal(
        plain.querySelector(".asst-view-mode-label")!.textContent,
        "Plain",
      );
      assert.isOk(plain.querySelector(".zs-icon-subject"));
      assert.isOk(bubble.querySelector(".zs-icon-forum"));
    });

    it("emits the selected mode on click", function () {
      const container = environment.document.createElement("div");
      const selected: string[] = [];
      renderViewModeToggle(container, "plain", (mode) => selected.push(mode));
      (
        container.querySelector(
          '[data-assistant-view-mode="bubble"]',
        ) as HTMLButtonElement
      ).click();
      assert.deepEqual(selected, ["bubble"]);
    });
  });

  describe("EmptyStateRegion", function () {
    it("renders the empty selection text", function () {
      const container = environment.document.createElement("section");
      render(
        h(EmptyStateRegion, { text: "Select a conversation" } as never),
        container as never,
      );
      assert.equal(container.textContent, "Select a conversation");
    });
  });

  describe("AcpModelPicker", function () {
    const options = [
      {
        value: "anthropic/claude-4",
        label: "Claude 4",
        description: "General purpose",
        providerId: "anthropic",
        providerLabel: "Anthropic",
        modelIdentifier: "claude-4",
        favorite: true,
      },
      {
        value: "openai/gpt-5",
        label: "GPT 5",
        providerId: "openai",
        providerLabel: "OpenAI",
        modelIdentifier: "gpt-5",
        favorite: false,
      },
    ];
    const labels = {
      search: "Search models",
      favorites: "Favorites",
      otherModels: "Other models",
      noResults: "No models found",
      addFavorite: "Add favorite",
      removeFavorite: "Remove favorite",
    };

    it("searches options and favorite toggles do not select or close", async function () {
      const mount = environment.document.createElement("div");
      const actions: Array<{ action: unknown; payload: unknown }> = [];
      const selections: string[] = [];
      render(
        h(AcpModelPicker, {
          options,
          value: options[0].value,
          labels,
          onSelect: (value: string) => selections.push(value),
          onAction: (action: unknown, payload: unknown) =>
            actions.push({ action, payload }),
        } as never),
        mount as never,
      );
      (mount.querySelector("button") as HTMLButtonElement).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const popup = environment.document.body.querySelector(
        ".assistant-model-picker-popup",
      );
      assert.isOk(popup, environment.document.body.innerHTML);
      assert.isOk(
        popup!.querySelector('[data-model-value="anthropic/claude-4"]'),
      );
      assert.isNull(popup!.querySelector('[data-model-value="openai/gpt-5"]'));
      assert.equal(
        popup!
          .querySelector(".assistant-model-picker-group-toggle")!
          .getAttribute("aria-expanded"),
        "false",
      );
      const search = popup.querySelector("input") as HTMLInputElement;
      search.value = "GPT-5";
      search.dispatchEvent(
        new environment.window.Event("input", { bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      const favorite = popup.querySelector(
        '[data-model-favorite="openai/gpt-5"]',
      ) as HTMLButtonElement;
      assert.isOk(favorite);
      assert.equal(favorite.getAttribute("aria-label"), "Add favorite: GPT 5");
      favorite.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.deepEqual(actions, [
        {
          action: "set-model-favorite",
          payload: { modelId: "openai/gpt-5", favorite: true },
        },
      ]);
      assert.isOk(
        environment.document.body.querySelector(
          ".assistant-model-picker-popup",
        ),
      );
      assert.deepEqual(selections, []);
      render(null, mount as never);
    });

    it("keeps its open popup and expanded search results across parent rerenders", async function () {
      const mount = environment.document.createElement("div");
      const renderPicker = (revision: number) =>
        render(
          h(AcpModelPicker, {
            options: options.map((option) => ({ ...option, revision })),
            value: options[0].value,
            labels,
            onSelect: () => {},
            onAction: () => {},
          } as never),
          mount as never,
        );
      renderPicker(0);
      (mount.querySelector("button") as HTMLButtonElement).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const popup = environment.document.body.querySelector(
        ".assistant-model-picker-popup",
      )!;
      const search = popup.querySelector("input") as HTMLInputElement;
      search.value = "openai";
      search.dispatchEvent(
        new environment.window.Event("input", { bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      renderPicker(1);
      assert.strictEqual(
        environment.document.body.querySelector(
          ".assistant-model-picker-popup",
        ),
        popup,
      );
      assert.equal(
        (popup.querySelector("input") as HTMLInputElement).value,
        "openai",
      );
      assert.isOk(popup.querySelector('[data-model-value="openai/gpt-5"]'));
      render(null, mount as never);
    });

    it("supports arrow navigation and restores trigger focus after selection", async function () {
      environment.dom.reconfigure({ url: "https://assistant.test/" });
      const mount = environment.document.createElement("div");
      const selected: string[] = [];
      render(
        h(AcpModelPicker, {
          options,
          value: options[0].value,
          labels,
          onSelect: (value: string) => selected.push(value),
          onAction: () => {},
        } as never),
        mount as never,
      );
      const trigger = mount.querySelector("button") as HTMLButtonElement;
      let focusRestored = false;
      Object.defineProperty(trigger, "focus", {
        value: () => {
          focusRestored = true;
        },
      });
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const popup = environment.document.body.querySelector(
        ".assistant-model-picker-popup",
      )!;
      const search = popup.querySelector("input") as HTMLInputElement;
      search.value = "openai";
      search.dispatchEvent(
        new environment.window.Event("input", { bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      search.dispatchEvent(
        new environment.window.KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
        }),
      );
      const option = popup.querySelector(
        '[data-model-value="openai/gpt-5"]',
      ) as HTMLButtonElement;
      assert.strictEqual(environment.document.activeElement, option);
      option.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.deepEqual(selected, ["openai/gpt-5"]);
      assert.isNull(
        environment.document.body.querySelector(
          ".assistant-model-picker-popup",
        ),
      );
      assert.isTrue(focusRestored);
      render(null, mount as never);
    });

    it("bounds popup height to the available side of the anchor", async function () {
      const mount = environment.document.createElement("div");
      render(
        h(AcpModelPicker, {
          options,
          value: options[0].value,
          label: "Model",
          labels,
          onSelect: () => {},
          onAction: () => {},
        } as never),
        mount as never,
      );
      const trigger = mount.querySelector("button")!;
      Object.defineProperty(environment.window, "innerHeight", {
        configurable: true,
        value: 400,
      });
      Object.defineProperty(trigger, "getBoundingClientRect", {
        value: () => ({
          top: 330,
          bottom: 350,
          left: 50,
          right: 250,
          width: 200,
          height: 20,
          x: 50,
          y: 330,
          toJSON: () => ({}),
        }),
      });
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const popup = environment.document.body.querySelector(
        ".assistant-model-picker-popup",
      ) as HTMLElement;
      assert.equal(popup.style.maxHeight, "318px");
      assert.equal(popup.style.top, "8px");
      assert.isAtMost(
        Number.parseFloat(popup.style.top) +
          Number.parseFloat(popup.style.maxHeight),
        330,
      );
      render(null, mount as never);
    });

    it("closes when the selected owner changes and groups unknown providers by ID", async function () {
      const mount = environment.document.createElement("div");
      const renderPicker = (ownerKey: string, disabled = false) =>
        render(
          h(AcpModelPicker, {
            options: [
              {
                value: "custom/model",
                label: "Custom model",
                providerId: "custom-provider",
              },
            ],
            value: "custom/model",
            label: "Model",
            ownerKey,
            disabled,
            labels,
            onSelect: () => {},
            onAction: () => {},
          } as never),
          mount as never,
        );
      renderPicker("owner-a");
      (mount.querySelector("button") as HTMLButtonElement).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const popup = environment.document.body.querySelector(
        ".assistant-model-picker-popup",
      )!;
      assert.equal(
        popup.querySelector(".assistant-model-picker-group-toggle")!
          .textContent,
        "custom-provider+",
      );
      renderPicker("owner-b");
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isNull(
        environment.document.body.querySelector(
          ".assistant-model-picker-popup",
        ),
      );
      render(null, mount as never);
    });
  });

  describe("PanelAction busy state", function () {
    it("sets aria-busy and disables a busy action", function () {
      const mount = environment.document.createElement("div");
      render(
        h(PanelAction, {
          action: { action: "connect", label: "Connect", busy: true },
          onAction: () => {},
        } as never),
        mount as never,
      );
      const button = mount.querySelector("button")!;
      assert.equal(button.getAttribute("aria-busy"), "true");
      assert.equal((button as HTMLButtonElement).disabled, true);
      assert.isOk(button.querySelector(".assistant-panel-action-spinner"));
    });
  });

  describe("SelectControl unset selection", function () {
    function renderSelector(selector: Record<string, unknown>) {
      const mount = environment.document.createElement("div");
      render(
        h(SelectControl, { selector, onAction: () => {} } as never),
        mount as never,
      );
      return mount.querySelector(
        "select.assistant-panel-select",
      ) as HTMLSelectElement;
    }

    const efforts = [
      { value: "low", label: "Low" },
      { value: "high", label: "High" },
    ];

    function reasoningSelector(overrides: Record<string, unknown>) {
      return {
        id: "reasoning",
        label: "Reasoning",
        action: "set-reasoning-effort",
        payloadKey: "effortId",
        options: efforts,
        ...overrides,
      };
    }

    it("keeps an unset value on a disabled empty placeholder", function () {
      const select = renderSelector(reasoningSelector({ value: "" }));
      const options = Array.from(select.options);
      assert.deepEqual(
        options.map((option) => option.value),
        ["", "low", "high"],
      );
      assert.isTrue(options[0].disabled, "placeholder must not be selectable");
      assert.equal(options[0].textContent, "-");
      assert.isTrue(options[0].selected, "unset value must stay unset");
      assert.isFalse(options[1].selected, "first effort must not be implied");
    });

    it("shows an unmatched raw value without replacing it", function () {
      const select = renderSelector(
        reasoningSelector({ value: "high@thinking" }),
      );
      const placeholder = select.options[0];
      assert.isTrue(placeholder.disabled);
      assert.equal(placeholder.textContent, "high@thinking");
      assert.equal(placeholder.value, "");
      assert.isFalse(
        select.options[2].selected,
        "unmatched value must not fall back to an entry",
      );
    });

    it("keeps a declared selection without a placeholder", function () {
      const select = renderSelector(reasoningSelector({ value: "high" }));
      assert.deepEqual(
        Array.from(select.options).map((option) => option.value),
        ["low", "high"],
      );
      assert.isTrue(select.options[1].selected);
    });
  });
});

// C16 source-specific DOM identity lock. Tests 97 (ACP and SkillRunner) drive
// the production child through the shared shell harness; Pi Conversations ship
// through the same shared child (data-source="pi-conversations") and must keep
// the identical non-transcript identity invariant for a selected owner.
describe("Pi Conversation managed chrome identity", function () {
  const piOwner = {
    source: "pi-conversations" as const,
    ownerKey: "pi-conv-1",
    conversationId: "pi-conv-1",
  };

  // The shared child runtime drives every source; the harness helper's source
  // union predates the Pi sources, so widen it here instead of editing the
  // helper or the production runtime.
  function createPiChildHarness() {
    return createAssistantWorkspaceAcpChildHarness(
      piOwner.source as unknown as "acp-chat",
    );
  }

  function regionElements(document: Document): Record<string, Node> {
    return {
      toolbar: document.querySelector('[data-role="toolbar"]')!,
      banner: document.querySelector('[data-role="banner"]')!,
      messageCounter: document.querySelector('[data-role="message-counts"]')!,
      plan: document.querySelector('[data-role="plan"]')!,
      hint: document.querySelector('[data-role="interaction"]')!,
      reply: document.querySelector('[data-role="composer"]')!,
      drawer: document.querySelector('[data-role="context-drawer"]')!,
      details: document.querySelector('[data-role="details-drawer"]')!,
    };
  }

  function navigationPayload() {
    return {
      selectedOwner: piOwner,
      selectedGroupId: "pi-conversations",
      groups: [
        {
          groupId: "pi-conversations",
          label: "Zotero Agent",
          status: "ready",
          disabledReason: null,
        },
      ],
      entries: [
        {
          owner: piOwner,
          groupId: "pi-conversations",
          label: "First question",
          subtitle: null,
          description: null,
          groupLabel: "Zotero Agent",
          status: "idle",
          backendStatus: null,
          applyState: null,
          attention: null,
          updatedAt: null,
          messageCount: 0,
          canArchive: true,
          submission: null,
          resumptionPending: false,
        },
      ],
      queuedEntries: [],
      canCreateOwner: true,
      notice: null,
    };
  }

  function ownerControlPayload() {
    return {
      status: "idle",
      busy: false,
      hint: { kind: "hidden", message: null },
      interaction: null,
      connection: {
        status: "local",
        sessionAvailable: true,
        connected: false,
        canConnect: false,
        canDisconnect: false,
      },
      execution: { canCancel: false, canInterrupt: false },
      authentication: {
        required: false,
        canAuthenticate: false,
        methodId: null,
      },
      permissionPolicy: { autoApprove: false, canSetAutoApprove: false },
      badges: null,
    };
  }

  it("projects local conversation controls, selectors and archive availability", async function () {
    const { projectAssistantWorkspacePanel } =
      await import("../../src/sidebar/assistantPanelModel.js");
    const panel = projectAssistantWorkspacePanel(
      {
        source: "pi-conversations",
        navigation: navigationPayload(),
        selection: {
          owner: piOwner,
          control: ownerControlPayload(),
          composer: composerPayload(),
          presentation: presentationPayload(),
        },
      },
      {},
      { composerPlaceholder: "Ask Zotero Agent" },
    );
    assert.equal(panel.drawers.contextTitle, "Sessions");
    assert.isFalse(
      panel.actions.toolbar.some(
        (action: any) => action.action === "open-backend-manager",
      ),
    );
    assert.isTrue(
      panel.actions.details.some(
        (action: any) => action.action === "open-backend-manager",
      ),
    );
    assert.equal(panel.reply.placeholder, "Ask Zotero Agent");
    assert.deepEqual(
      panel.reply.controls.map((entry: any) => entry.id),
      ["model", "reasoning"],
    );
    assert.isTrue(panel.reply.showUsageGauge);
    assert.isTrue(
      panel.context.actions.find(
        (entry: any) => entry.action === "new-conversation",
      )?.enabled,
    );
    assert.isFalse(
      panel.context.actions.some((entry: any) => /connect/.test(entry.action)),
    );
    const tasks = panel.drawers.sections.flatMap((section: any) =>
      section.groups.flatMap((group: any) => [
        ...group.activeTasks,
        ...group.finishedTasks,
      ]),
    );
    assert.isTrue(
      tasks[0].itemActions.some(
        (action: any) =>
          action.action === "archive-conversation" && action.enabled,
      ),
    );
    assert.isFalse(
      panel.context.indicators.some(
        (entry: any) => entry.id === "acp-connection",
      ),
    );
    const run = projectAssistantWorkspacePanel(
      {
        source: "pi-skill-runs",
        navigation: { entries: [], groups: [] },
        selection: {},
      },
      {},
      {},
    );
    assert.isFalse(run.reply.showUsageGauge);
    assert.isFalse(
      run.context.actions.some((entry: any) =>
        /connect|new-conversation/.test(entry.action),
      ),
    );
    for (const source of ["pi-conversations", "acp-chat"]) {
      const empty = projectAssistantWorkspacePanel(
        { source, navigation: { entries: [], groups: [] }, selection: {} },
        {},
        {},
      );
      assert.isTrue(
        empty.context.actions.find(
          (entry: any) => entry.action === "new-conversation",
        )?.enabled,
      );
    }
  });

  it("projects a visible Pi concurrency warning that transcript updates preserve", async function () {
    const { projectAssistantWorkspacePanel } =
      await import("../../src/sidebar/assistantPanelModel.js");
    const state = {
      source: "pi-conversations",
      navigation: navigationPayload(),
      services: {
        items: [
          {
            serviceId: "pi-runtime-capacity",
            label: "Pi concurrency",
            status: "warning",
            available: false,
            message: "7 / 12 active",
          },
        ],
      },
      selection: {
        owner: piOwner,
        control: ownerControlPayload(),
        composer: composerPayload(),
        presentation: presentationPayload(),
      },
    };
    const panel = projectAssistantWorkspacePanel(
      state,
      {},
      { composerPlaceholder: "Ask Zotero Agent" },
    );
    const indicator = panel.context.indicators.find(
      (entry: any) => entry.id === "pi-runtime-capacity",
    );
    assert.deepInclude(indicator, {
      tone: "warning",
      valueVisible: true,
      title: "7 / 12 active",
    });

    const updated = projectAssistantWorkspacePanel(
      {
        ...state,
        selection: {
          ...state.selection,
          transcript: {
            owner: piOwner,
            status: "ready",
            transcriptRevision: 2,
            page: assistantWorkspaceTestPage(piOwner),
          },
        },
      },
      {},
      { composerPlaceholder: "Ask Zotero Agent" },
    );
    assert.deepInclude(
      updated.context.indicators.find(
        (entry: any) => entry.id === "pi-runtime-capacity",
      ),
      { tone: "warning", valueVisible: true },
    );
    const cleared = projectAssistantWorkspacePanel(
      { ...state, services: { items: [] } },
      {},
      { composerPlaceholder: "Ask Zotero Agent" },
    );
    assert.isFalse(
      cleared.context.indicators.some(
        (entry: any) => entry.id === "pi-runtime-capacity",
      ),
    );
  });

  function composerPayload() {
    return {
      reply: { status: "enabled" },
      runtimeOptions: null,
      resources: [
        {
          resourceId: "zotero:1:KEY",
          kind: "selection",
          label: "Selected item",
          detail: null,
          status: "ready",
        },
      ],
      errors: [],
    };
  }

  function messageCountsPayload(revision: number) {
    return {
      counts: {
        scopeKey: "pi-conv-1",
        executionKey: "turn-1",
        active: true,
        current: { assistant: 2, thought: 0, tool: 1 },
        cumulative: { assistant: 3, thought: 1, tool: 1 },
        revision,
        completeness: "complete",
      },
    };
  }

  function presentationPayload() {
    return {
      title: "First question",
      subtitle: null,
      description: null,
      notice: null,
      metadata: [],
      usage: { used: 12, limit: 32000, costText: null },
    };
  }

  function detailsPayload() {
    return {
      status: "ready",
      title: "First question",
      subtitle: null,
      sections: [
        {
          sectionId: "session",
          collapsed: false,
          items: [{ fieldId: "status", value: "idle", format: "text" }],
        },
      ],
      actions: ["compact-conversation", "check-owner-recovery"],
      error: null,
    };
  }

  function readyTranscript(revision: number, answer: string) {
    const page = createAssistantWorkspaceTranscriptPage({
      owner: piOwner,
      anchor: "tail",
      cursor: 2,
      limit: 80,
      totalVisibleItemCount: 2,
      sourceEventSeq: revision,
      items: [
        {
          itemId: "user-1",
          itemKind: "message",
          role: "user",
          text: "First question",
          status: "complete",
        },
        {
          itemId: "assistant-1",
          itemKind: "message",
          role: "assistant",
          text: answer,
          status: "complete",
        },
      ],
    });
    return createReadyTranscriptRegion(piOwner, page, revision);
  }

  function streamingDelta(
    baseRevision: number,
    revision: number,
    text: string,
  ) {
    // A representative C15 navigation receipt: all seven navigation tools
    // return the same transcript-only tool-call shape, so one stands in for the
    // non-transcript DOM identity invariant without duplicating the fixture.
    const navigationReceipt = {
      itemId: "tool-zotero_open_item",
      itemKind: "tool-call",
      toolCallId: "call-zotero_open_item",
      title: "zotero_open_item",
      toolKind: null,
      toolName: "zotero_open_item",
      inputSummary: '{"ref":"1:KEY"}',
      resultSummary: "ok",
      summary: null,
      status: "completed",
    };
    return {
      page: transcriptPageMetadata(
        createAssistantWorkspaceTranscriptPage({
          owner: piOwner,
          anchor: "tail",
          cursor: 3,
          limit: 80,
          totalVisibleItemCount: 3,
          sourceEventSeq: revision,
          items: [
            {
              itemId: "user-1",
              itemKind: "message",
              role: "user",
              text: "First question",
              status: "complete",
            },
            {
              itemId: "assistant-1",
              itemKind: "message",
              role: "assistant",
              text: "Answer" + text,
              status: "streaming",
            },
            navigationReceipt,
          ],
        }),
      ),
      baseTranscriptRevision: baseRevision,
      transcriptRevision: revision,
      mutations: [
        { op: "append_text", itemId: "assistant-1", text },
        { op: "upsert_item", item: navigationReceipt },
      ],
    };
  }

  it("preserves non-transcript regions across a transcript stream and loading stream", function () {
    const child = createPiChildHarness();
    try {
      let sequence = 0;
      const publish = (args: {
        owner: unknown;
        kind: string;
        payload: unknown;
        form?: "snapshot" | "delta";
      }) => {
        sequence += 1;
        child.runtime.applyPublication(
          assistantWorkspaceTestPublication({
            owner: args.owner as never,
            kind: args.kind as never,
            payload: args.payload as never,
            form: args.form,
            publicationId: "pi-" + sequence,
            deliverySequence: sequence,
          }),
        );
      };

      publish({
        owner: createAssistantWorkspaceUnownedScope("pi-conversations"),
        kind: "owner-navigation",
        payload: navigationPayload(),
      });
      publish({
        owner: piOwner,
        kind: "owner-control",
        payload: ownerControlPayload(),
      });
      publish({
        owner: piOwner,
        kind: "message-counts",
        payload: messageCountsPayload(1),
      });
      publish({ owner: piOwner, kind: "composer", payload: composerPayload() });
      publish({
        owner: piOwner,
        kind: "owner-presentation",
        payload: presentationPayload(),
      });
      publish({
        owner: piOwner,
        kind: "owner-details",
        payload: detailsPayload(),
      });
      const recoveryCheck = child.document.querySelector<HTMLButtonElement>(
        ".assistant-panel-action-check-owner-recovery",
      );
      const recoveryContinue = child.document.querySelector<HTMLButtonElement>(
        ".assistant-panel-action-continue-owner-recovery",
      );
      assert.isNotNull(recoveryCheck);
      assert.isNull(recoveryContinue);
      recoveryCheck!.click();
      assert.includeMembers(
        child.actions.map((envelope) => envelope.action as string),
        ["check-owner-recovery"],
      );
      publish({ owner: piOwner, kind: "plan", payload: { items: [] } });
      publish({
        owner: piOwner,
        kind: "permission",
        payload: {
          request: {
            requestId: "mutation-1",
            approvalKind: "pi-tool",
            title: "zotero_item_update_metadata",
            summary: "Update item",
            tool: { title: "Update item", callId: "mutation-1" },
            review: {
              requestedAt: null,
              command: null,
              preview: '{"plan":{"revision":1}}',
            },
            options: [
              { optionId: "approve", label: "Allow", description: null },
            ],
          },
        },
      });
      publish({
        owner: piOwner,
        kind: "transcript",
        payload: readyTranscript(1, "Answer"),
        form: "snapshot",
      });

      const regions = regionElements(child.document);
      Object.entries(regions).forEach(([name, region]) => {
        assert.ok(region, name + " region is missing");
      });
      const baseline = captureRegionSubtrees(regions);

      // A streamed transcript chunk is transcript-only: every other managed
      // region keeps its exact DOM subtree.
      publish({
        owner: piOwner,
        kind: "transcript",
        payload: streamingDelta(1, 2, " more"),
        form: "delta",
      });
      assertRegionSubtreesPreserved(regions, baseline);

      // An owner/page-first loading stream repaints only the transcript region
      // before the ready page arrives.
      publish({
        owner: piOwner,
        kind: "transcript",
        payload: createLoadingTranscriptRegion(piOwner, 3),
        form: "snapshot",
      });
      publish({
        owner: piOwner,
        kind: "transcript",
        payload: readyTranscript(4, "Answer more"),
        form: "snapshot",
      });
      assertRegionSubtreesPreserved(regions, baseline);
    } finally {
      child.dispose();
    }
  });
});

describe("Reply region multi-question interaction flow", function () {
  let environment: ReturnType<typeof createSidebarDomEnvironment>;

  before(function () {
    environment = createSidebarDomEnvironment();
    installSidebarDomGlobals(environment);
  });

  after(function () {
    restoreSidebarDomGlobals();
  });

  function interactionBatch(overrides: Record<string, unknown> = {}) {
    return {
      schema: "zotero-agents.user-interaction-batch.v1",
      batchId: "batch-1",
      ownerKey: "run-1",
      turnId: "turn-1",
      assistantMessageId: "msg-1",
      status: "collecting",
      revision: 4,
      calls: [
        { toolCallId: "call-1", callIndex: 0, questionIds: ["q-1", "q-2"] },
      ],
      questions: [
        {
          questionId: "q-1",
          toolCallId: "call-1",
          callIndex: 0,
          questionIndex: 0,
          kind: "single_select",
          prompt: "Pick one",
          header: "Header",
          hint: null,
          required: true,
          options: [
            { optionId: "o-1", label: "Alpha", value: "a", description: null },
            { optionId: "o-2", label: "Beta", value: "b", description: null },
          ],
          files: [],
        },
        {
          questionId: "q-2",
          toolCallId: "call-1",
          callIndex: 0,
          questionIndex: 1,
          kind: "text",
          prompt: "Explain",
          header: null,
          hint: null,
          required: false,
          options: [],
          files: [],
        },
      ],
      draftAnswers: {},
      ...overrides,
    };
  }

  function flowPanel(batch: Record<string, unknown> = interactionBatch()) {
    return {
      kind: "pi-skill-runs",
      context: { id: "run-1" },
      lifecycle: { replyState: "idle" },
      usage: null,
      reply: {
        enabled: true,
        inputEnabled: true,
        action: "interrupt-run-turn",
        controls: [],
        interactionBatch: batch,
      },
    };
  }

  function renderReply(
    container: Element,
    panel: ReturnType<typeof flowPanel>,
    onAction: (action: string, payload: unknown) => void = () => {},
  ) {
    if (!container.isConnected) {
      environment.document.body.appendChild(container);
    }
    render(
      h(ReplyRegion, {
        container,
        panel,
        onAction,
        labelOf: (_path: string, fallback: string) => fallback,
      } as never),
      container as never,
    );
  }

  // Preact batches state updates on a microtask; flush before asserting.
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("replaces the composer with a one-question-at-a-time flow", function () {
    const container = environment.document.createElement("div");
    renderReply(container, flowPanel());
    assert.isNull(
      container.querySelector(".assistant-panel-reply-input"),
      "the ordinary composer must be replaced while a batch is collecting",
    );
    const flow = container.querySelector(".assistant-panel-reply-interaction");
    assert.ok(flow);
    assert.equal(
      flow!.getAttribute("data-assistant-interaction-batch"),
      "batch-1",
    );
    assert.equal(
      flow!.getAttribute("data-assistant-interaction-status"),
      "collecting",
    );
    assert.equal(
      container
        .querySelector(".assistant-panel-interaction-progress-label")!
        .getAttribute("data-interaction-progress"),
      "1/2",
    );
    assert.equal(
      container.querySelector(".assistant-panel-interaction-prompt")!
        .textContent,
      "Pick one",
    );
    assert.equal(
      container
        .querySelector(".assistant-panel-interaction-question")!
        .getAttribute("data-interaction-question-kind"),
      "single_select",
    );
    assert.equal(
      container.getAttribute("data-assistant-reply-interaction-status"),
      "collecting",
    );
  });

  it("navigates previous/next and reviews every answer", async function () {
    const container = environment.document.createElement("div");
    renderReply(container, flowPanel());
    const next = container.querySelector<HTMLButtonElement>(
      ".assistant-panel-interaction-next",
    )!;
    const prev = container.querySelector<HTMLButtonElement>(
      ".assistant-panel-interaction-prev",
    )!;
    assert.isTrue(prev.disabled, "previous is disabled on the first question");
    next.click();
    await tick();
    assert.equal(
      container
        .querySelector(".assistant-panel-interaction-progress-label")!
        .getAttribute("data-interaction-progress"),
      "2/2",
    );
    assert.equal(
      container.querySelector(".assistant-panel-interaction-prompt")!
        .textContent,
      "Explain",
    );
    assert.isFalse(prev.disabled);
    // Last question: next becomes the Review step.
    next.click();
    await tick();
    assert.equal(
      container.querySelectorAll(".assistant-panel-interaction-review-item")
        .length,
      2,
    );
    assert.equal(
      container
        .querySelector(
          "[data-interaction-review-question='q-1'] .assistant-panel-interaction-review-answer",
        )!
        .getAttribute("data-interaction-review-answer-kind"),
      "unanswered",
    );
    container
      .querySelector<HTMLButtonElement>(
        ".assistant-panel-interaction-review-edit",
      )!
      .click();
    await tick();
    assert.equal(
      container.querySelector(".assistant-panel-interaction-prompt")!
        .textContent,
      "Pick one",
    );
  });

  it("drafts a selection and submits the whole batch atomically", async function () {
    const container = environment.document.createElement("div");
    const emitted: Array<{ action: string; payload: Record<string, unknown> }> =
      [];
    renderReply(container, flowPanel(), (action, payload) =>
      emitted.push({ action, payload: payload as Record<string, unknown> }),
    );
    const submit = container.querySelector<HTMLButtonElement>(
      ".assistant-panel-interaction-submit",
    )!;
    assert.isTrue(
      submit.disabled,
      "submit stays disabled until required answers exist",
    );
    const option = container.querySelector<HTMLInputElement>(
      "[data-interaction-option='o-1']",
    )!;
    option.checked = true;
    option.dispatchEvent(
      new environment.window.Event("change", { bubbles: true }),
    );
    await tick();
    const draft = emitted.find((entry) => entry.action === "draft");
    assert.ok(draft, "a selection must persist a durable draft");
    assert.equal(draft!.payload.batchId, "batch-1");
    assert.equal(draft!.payload.questionId, "q-1");
    assert.equal(draft!.payload.baseRevision, 4);
    assert.isString(draft!.payload.mutationId);
    assert.deepEqual(draft!.payload.answer, {
      kind: "single_select",
      optionId: "o-1",
      value: "a",
    });
    assert.isFalse(submit.disabled);
    submit.click();
    await tick();
    const submitted = emitted.find((entry) => entry.action === "submit");
    assert.ok(submitted, "submit must emit the atomic whole-batch payload");
    assert.equal(submitted!.payload.baseRevision, 4);
    assert.deepEqual(
      (submitted!.payload.answers as Record<string, unknown>)["q-1"],
      { kind: "single_select", optionId: "o-1", value: "a" },
    );
    // Submit carries only answers that fit a batch question.
    assert.deepEqual(Object.keys(submitted!.payload.answers as object), [
      "q-1",
    ]);
  });

  it("declines the whole batch and cancels the run separately", function () {
    const container = environment.document.createElement("div");
    const emitted: Array<{ action: string; payload: Record<string, unknown> }> =
      [];
    renderReply(container, flowPanel(), (action, payload) =>
      emitted.push({ action, payload: payload as Record<string, unknown> }),
    );
    container
      .querySelector<HTMLButtonElement>(".assistant-panel-interaction-decline")!
      .click();
    container
      .querySelector<HTMLButtonElement>(".assistant-panel-interaction-cancel")!
      .click();
    assert.deepEqual(
      emitted.map((entry) => entry.action),
      ["decline", "cancel-run"],
    );
    assert.equal(emitted[0].payload.batchId, "batch-1");
    assert.equal(emitted[0].payload.baseRevision, 4);
    // Cancel is a run/turn action; the owner rejects interrupt-run-turn while
    // waiting_user, and no synthetic decline is produced.
    assert.deepEqual(emitted[1].payload, {});
  });

  it("persists a text draft on input without waiting for blur", async function () {
    const container = environment.document.createElement("div");
    const emitted: Array<{ action: string; payload: Record<string, unknown> }> =
      [];
    renderReply(container, flowPanel(), (action, payload) =>
      emitted.push({ action, payload: payload as Record<string, unknown> }),
    );
    container
      .querySelector<HTMLButtonElement>(".assistant-panel-interaction-next")!
      .click();
    await tick();
    const input = container.querySelector<HTMLTextAreaElement>(
      ".assistant-panel-interaction-input",
    )!;
    input.value = "typed now";
    input.dispatchEvent(
      new environment.window.Event("input", { bubbles: true }),
    );
    await tick();
    const draft = emitted.find((entry) => entry.action === "draft");
    assert.ok(
      draft,
      "text edits must persist immediately, never on a deferred blur",
    );
    assert.equal(draft!.payload.questionId, "q-2");
    assert.deepEqual(draft!.payload.answer, {
      kind: "text",
      text: "typed now",
    });
  });

  it("rebases answers onto the accepted revision without resetting navigation", async function () {
    const container = environment.document.createElement("div");
    renderReply(container, flowPanel());
    container
      .querySelector<HTMLButtonElement>(".assistant-panel-interaction-next")!
      .click();
    await tick();
    assert.equal(
      container
        .querySelector(".assistant-panel-interaction-progress-label")!
        .getAttribute("data-interaction-progress"),
      "2/2",
    );
    // The host accepted another window's draft and republished the canonical
    // batch at a newer revision; the region adopts it verbatim (no merge).
    renderReply(
      container,
      flowPanel(
        interactionBatch({
          revision: 5,
          draftAnswers: {
            "q-1": { kind: "single_select", optionId: "o-2", value: "b" },
          },
        }),
      ),
    );
    await tick();
    assert.equal(
      container
        .querySelector(".assistant-panel-interaction-progress-label")!
        .getAttribute("data-interaction-progress"),
      "2/2",
      "a revision bump rebases answers without resetting navigation",
    );
    container
      .querySelector<HTMLButtonElement>(".assistant-panel-interaction-prev")!
      .click();
    await tick();
    assert.isTrue(
      container.querySelector<HTMLInputElement>(
        "[data-interaction-option='o-2']",
      )!.checked,
    );
  });

  it("keeps an equal batch's DOM and re-seeds on a new batch identity", function () {
    const container = environment.document.createElement("div");
    renderReply(container, flowPanel());
    const before = subtreeNodes(container);
    // A deep-equal republication (same revision) must not rebuild the flow.
    renderReply(container, flowPanel(interactionBatch()));
    assert.deepEqual(subtreeNodes(container), before);

    // A new batch identity re-seeds the answers and progress.
    const single = interactionBatch({
      batchId: "batch-2",
      revision: 1,
      calls: [{ toolCallId: "call-2", callIndex: 0, questionIds: ["q-9"] }],
      questions: [
        {
          questionId: "q-9",
          toolCallId: "call-2",
          callIndex: 0,
          questionIndex: 0,
          kind: "confirm",
          prompt: "Proceed?",
          header: null,
          hint: null,
          required: true,
          options: [],
          files: [],
        },
      ],
      draftAnswers: { "q-9": { kind: "confirm", confirmed: true } },
    });
    renderReply(container, flowPanel(single));
    assert.equal(
      container
        .querySelector(".assistant-panel-interaction-progress-label")!
        .getAttribute("data-interaction-progress"),
      "1/1",
    );
    assert.equal(
      container.querySelector(".assistant-panel-interaction-prompt")!
        .textContent,
      "Proceed?",
    );

    // Leaving the flow restores the ordinary composer.
    renderReply(container, {
      ...flowPanel(),
      reply: {
        enabled: true,
        inputEnabled: true,
        action: "interrupt-run-turn",
        controls: [],
        interactionBatch: null,
      },
    });
    assert.ok(container.querySelector(".assistant-panel-reply-input"));
  });

  it("treats a submitted batch as read-only", function () {
    const container = environment.document.createElement("div");
    renderReply(
      container,
      flowPanel(interactionBatch({ status: "submitted" })),
    );
    assert.equal(
      container
        .querySelector(".assistant-panel-reply-interaction")!
        .getAttribute("data-assistant-interaction-status"),
      "submitted",
    );
    assert.isTrue(
      container.querySelector<HTMLButtonElement>(
        ".assistant-panel-interaction-submit",
      )!.disabled,
    );
    assert.isTrue(
      container.querySelector<HTMLButtonElement>(
        ".assistant-panel-interaction-decline",
      )!.disabled,
    );
  });

  it("fails closed with a structured boundary state for a malformed batch", function () {
    const container = environment.document.createElement("div");
    const emitted: Array<{ action: string; payload: unknown }> = [];
    const panel = flowPanel();
    panel.reply = {
      ...panel.reply,
      interactionBatch: { batchId: "broken", schema: "nope" },
    };
    renderReply(container, panel, (action, payload) =>
      emitted.push({ action, payload }),
    );
    const flow = container.querySelector(".assistant-panel-reply-interaction");
    assert.ok(flow, "a malformed batch must still replace the composer");
    assert.isTrue(flow!.classList.contains("is-invalid"));
    assert.equal(
      flow!.getAttribute("data-assistant-interaction-error"),
      "malformed-batch",
    );
    assert.isNull(container.querySelector(".assistant-panel-reply-input"));
    assert.isNull(
      container.querySelector(".assistant-panel-interaction-submit"),
    );
    assert.equal(
      container.getAttribute("data-assistant-reply-interaction-status"),
      "invalid",
    );
    container
      .querySelector<HTMLButtonElement>(".assistant-panel-interaction-cancel")!
      .click();
    assert.deepEqual(emitted, [{ action: "cancel-run", payload: {} }]);
  });

  it("routes a file pick to the active question and slot", function () {
    const container = environment.document.createElement("div");
    const emitted: Array<{ action: string; payload: unknown }> = [];
    const filesBatch = interactionBatch({
      calls: [{ toolCallId: "call-f", callIndex: 0, questionIds: ["q-files"] }],
      questions: [
        {
          questionId: "q-files",
          toolCallId: "call-f",
          callIndex: 0,
          questionIndex: 0,
          kind: "files",
          prompt: "Attach sources",
          header: null,
          hint: null,
          required: true,
          options: [],
          files: [
            {
              slotId: "s-1",
              name: "paper",
              required: true,
              hint: null,
              accept: ".pdf",
            },
            {
              slotId: "s-2",
              name: "notes",
              required: false,
              hint: null,
              accept: null,
            },
          ],
        },
      ],
      draftAnswers: {},
    });
    renderReply(container, flowPanel(filesBatch), (action, payload) =>
      emitted.push({ action, payload }),
    );
    const picks = container.querySelectorAll(
      ".assistant-panel-interaction-choose-files",
    );
    assert.lengthOf(picks, 2, "each declared file slot gets its own picker");
    (picks[1] as HTMLButtonElement).click();
    assert.lengthOf(emitted, 1);
    assert.equal(emitted[0].action, "submit-interaction-files");
    const pick = emitted[0].payload as Record<string, unknown>;
    // Exact key set: the child-action router gates on it.
    assert.deepEqual(Object.keys(pick).sort(), [
      "baseRevision",
      "batchId",
      "mutationId",
      "questionId",
      "slotId",
    ]);
    assert.equal(pick.batchId, "batch-1");
    assert.equal(pick.questionId, "q-files");
    assert.equal(pick.slotId, "s-2");
    assert.equal(pick.baseRevision, 4);
    assert.isString(pick.mutationId);
    assert.isAbove((pick.mutationId as string).length, 0);
  });
});

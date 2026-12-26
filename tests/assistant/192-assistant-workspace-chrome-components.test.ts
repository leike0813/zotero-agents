import { assert } from "chai";
import { existsSync } from "node:fs";
import path from "node:path";
import { h, render } from "preact";

import { ACP_BACKEND_PRESETS } from "../../src/modules/acp/chat/acpBackendPresets";
import { resolveAcpHarnessIcon } from "../../src/shared/acpHarnessIcons";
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
import {
  createAssistantWorkspaceUnownedScope,
  createLoadingTranscriptRegion,
  createReadyTranscriptRegion,
} from "../../src/modules/assistant/publication/assistantWorkspacePublication";
import {
  createAssistantWorkspaceTranscriptPage,
  normalizeAssistantWorkspaceTranscriptItem,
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
import { PopoverMenu } from "../../src/sidebar/components/PopoverMenu";
import { renderAssistantTranscript } from "../../src/sidebar/assistantTranscriptRenderer.js";
import { projectAssistantWorkspacePanel } from "../../src/sidebar/assistantPanelModel.js";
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

  it("selects an auth method from the Chat hint and keeps the legacy default action", async function () {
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
      const authButton = document.querySelector<HTMLButtonElement>(
        ".assistant-banner-expanded-view .assistant-panel-action-authenticate",
      )!;
      assert.isOk(authButton);
      authButton.click();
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

    it("renders start and end groups with compact action buttons and lazy display popover", function () {
      const mount = environment.document.createElement("div");
      renderToolbarRegion(mount, toolbarActions());
      const start = mount.querySelector(
        ".assistant-panel-toolbar-group-start",
      )!;
      const end = mount.querySelector(".assistant-panel-toolbar-group-end")!;
      assert.isOk(start);
      assert.isOk(end);
      assert.lengthOf(Array.from(start.children), 2);
      assert.lengthOf(Array.from(end.children), 2);
      const refresh = start.querySelector(
        ".assistant-panel-action-refresh-owners",
      ) as HTMLButtonElement;
      assert.equal(refresh.textContent, "Refresh");
      assert.equal(refresh.type, "button");
      assert.isFalse(refresh.disabled);
      assert.equal(
        end
          .querySelector(".assistant-panel-action-open-details-drawer")!
          .getAttribute("data-assistant-action-align"),
        "end",
      );
      assert.isOk(
        end.querySelector('[data-assistant-toolbar-popover="display"]'),
      );
      assert.isNull(
        environment.document.body.querySelector(
          ".assistant-panel-display-mode",
        ),
        "display mode popover mounts lazily only when opened",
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

    it("renders display mode as a radiogroup with roving tabindex inside its popover", async function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderToolbarRegion(mount, toolbarActions(), (action, payload) => {
        emitted.push({ action, payload });
      });
      const trigger = mount.querySelector<HTMLButtonElement>(
        '[data-assistant-toolbar-popover="display"]',
      )!;
      assert.isOk(trigger);
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const group = environment.document.body.querySelector(
        ".assistant-panel-display-mode",
      )!;
      assert.isOk(group);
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
      render(null, mount as never);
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

    it("groups conversation view-mode with execution display-mode on the right and moves Manage Backends to details", async function () {
      const projected = projectAssistantWorkspacePanel(
        {
          source: "acp-chat",
          navigation: {
            selectedOwner: null,
            selectedGroupId: null,
            groups: [],
            entries: [],
            canCreateOwner: false,
          },
          services: { items: [] },
          selection: {},
        },
        {
          chatDisplayMode: "plain",
          executionDisplayMode: "live",
        },
        {
          view: "对话视图",
          plain: "文档流",
          bubble: "气泡流",
          assistantPanel: {
            actions: {
              sessions: "会话",
              details: "详情",
              manageBackends: "管理后端",
              executionDisplayMode: "执行显示",
              executionDisplayLive: "实时",
              executionDisplayBoundary: "按消息",
              executionDisplaySilent: "静默",
            },
          },
        },
      );
      assert.equal(projected.actions.toolbar[0].action, "open-context-drawer");
      assert.equal(projected.actions.toolbar[1].action, "open-details-drawer");
      assert.isTrue(
        projected.actions.toolbar[1].enabled,
        "details button remains enabled even without a selected owner",
      );
      assert.isFalse(
        projected.actions.toolbar.some(
          (entry: Record<string, unknown>) =>
            entry.action === "open-backend-manager",
        ),
        "Manage Backends is no longer placed in toolbar actions",
      );
      assert.isTrue(
        projected.actions.details.some(
          (entry: Record<string, unknown>) =>
            entry.action === "open-backend-manager" && entry.enabled === true,
        ),
        "Manage Backends lives in details drawer actions and stays enabled",
      );

      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderToolbarRegion(
        mount,
        projected.actions.toolbar,
        (action, payload) => {
          emitted.push({ action, payload });
        },
      );
      const trigger = mount.querySelector<HTMLButtonElement>(
        '[data-assistant-toolbar-popover="display"]',
      )!;
      assert.isOk(trigger);
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const bubbleRadio =
        environment.document.body.querySelector<HTMLButtonElement>(
          '[data-assistant-view-mode="bubble"]',
        )!;
      assert.isOk(bubbleRadio);
      assert.equal(bubbleRadio.getAttribute("role"), "radio");
      assert.include(bubbleRadio.textContent || "", "气泡流");
      bubbleRadio.click();
      assert.deepEqual(emitted, [
        { action: "set-chat-display-mode", payload: { mode: "bubble" } },
      ]);
      render(null, mount as never);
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

    it("opens the backend menu only when new-conversation specifies opensMenu and dispatches directly otherwise", function () {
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
                opensMenu: true,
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
      const menuBtn = mount.querySelector(
        ".assistant-panel-action-new-conversation",
      ) as HTMLElement;
      assert.equal(menuBtn.getAttribute("aria-haspopup"), "menu");
      menuBtn.click();
      (
        mount.querySelector(".assistant-panel-action-connect") as HTMLElement
      ).click();
      assert.deepEqual(calls, [
        ["open-conversation-menu", {}],
        ["connect", { groupId: "old" }],
      ]);

      calls.length = 0;
      renderBannerRegion(
        mount,
        bannerProps({
          context: {
            actions: [
              {
                action: "new-conversation",
                label: "New",
                payload: { groupId: "pi-conversations" },
              },
            ],
          },
        }),
        (action, payload) => calls.push([action, payload]),
      );
      const directBtn = mount.querySelector(
        ".assistant-panel-action-new-conversation",
      ) as HTMLElement;
      assert.isNull(directBtn.getAttribute("aria-haspopup"));
      directBtn.click();
      assert.deepEqual(calls, [
        ["new-conversation", { groupId: "pi-conversations" }],
      ]);
    });

    it("renders dual-state collapsed and expanded banner views with metadata, indicators, and notice", function () {
      const mount = environment.document.createElement("div");
      renderBannerRegion(mount, bannerProps());
      const collapsed = mount.querySelector('[data-banner-view="collapsed"]')!;
      const expanded = mount.querySelector('[data-banner-view="expanded"]')!;
      assert.isOk(collapsed);
      assert.isOk(expanded);

      assert.equal(
        collapsed.querySelector(".assistant-panel-banner-title")!.textContent,
        "Literature Chat",
      );
      assert.equal(
        expanded.querySelector(".assistant-panel-banner-subtitle")!.textContent,
        "claude · default",
      );
      assert.equal(
        mount.querySelector(".assistant-panel-banner-notice")!.className,
        "assistant-panel-banner-notice is-warning",
      );
      const badge = expanded.querySelector(
        '[data-assistant-banner-status="running"]',
      )!;
      assert.include(badge.textContent || "", "Running");
      assert.include(badge.className, "is-accent");

      const pills = expanded.querySelectorAll(".assistant-panel-meta-pill");
      assert.lengthOf(pills, 2);
      assert.equal(pills[1].querySelector("strong")!.textContent, "mode");
      assert.equal(pills[1].querySelector("span")!.textContent, "live");

      const indicator = expanded.querySelector(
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
      render(null, mount as never);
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
      assert.isNull(
        mount.querySelector('[data-assistant-banner-popover="backend"]'),
      );
      assert.isNull(
        mount.querySelector('[data-assistant-banner-popover="session"]'),
      );
      assert.isNull(mount.querySelector(".assistant-banner-expanded-actions"));
      assert.isNull(mount.querySelector(".assistant-banner-expanded-status"));
      assert.isOk(mount.querySelector(".assistant-banner-task-compact"));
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

    it("emits context actions directly from the banner without a nested status popover", function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      renderBannerRegion(mount, bannerProps(), (action, payload) => {
        emitted.push({ action, payload });
      });
      mount
        .querySelector<HTMLButtonElement>(
          ".assistant-banner-expanded-actions .assistant-panel-action-refresh-owners",
        )!
        .click();
      assert.deepEqual(emitted, [{ action: "refresh-owners", payload: {} }]);
      render(null, mount as never);
    });

    it("renders independent backend and session popovers with Harness icons and letter fallback in ACP Chat", async function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const chatProps = bannerProps({
        context: {
          id: "acp-claude-code\nsession-1",
          title: "ACP Chat",
          status: "connected",
          statusLabel: "Connected",
          statusTone: "success",
          selectors: [
            {
              id: "backend",
              label: "Backend",
              value: "acp-claude-code",
              action: "set-active-backend",
              options: [
                { value: "acp-claude-code", label: "Claude Code ACP" },
                { value: "my-lab-agent", label: "Lab Custom Agent" },
              ],
            },
            {
              id: "owner",
              label: "Session",
              value: "acp-claude-code\nsession-1",
              action: "set-active-conversation",
              options: [
                { value: "acp-claude-code\nsession-1", label: "Paper Review" },
                {
                  value: "__show-more__",
                  label: "Show more...",
                  sentinel: "show-more",
                },
              ],
            },
          ],
          actions: [
            { action: "new-conversation", label: "New", enabled: true },
            { action: "connect", label: "Connect", enabled: false },
            { action: "disconnect", label: "Disconnect", enabled: true },
            { action: "authenticate", label: "Authenticate", enabled: false },
            {
              kind: "switch",
              action: "set-auto-approve-permissions",
              label: "Auto-approve",
              baseLabel: "Auto-approve",
              stateLabel: "Auto-approve on",
              checked: true,
              enabled: true,
              payload: { enabled: false },
            },
          ],
          indicators: [
            {
              id: "acp-connection",
              tone: "success",
              label: "Connection",
              value: "Connected",
            },
            {
              id: "host-bridge",
              tone: "success",
              label: "Host Bridge",
              value: "Ready",
            },
          ],
        },
        lifecycle: {
          connectionState: "connected",
          executionState: "connected",
        },
      });
      renderBannerRegion(mount, chatProps, (action, payload) => {
        emitted.push({ action, payload });
      });

      const collapsed = mount.querySelector('[data-banner-view="collapsed"]')!;
      const expanded = mount.querySelector('[data-banner-view="expanded"]')!;

      // Collapsed backend trigger uses icon-only preset asset, no backend label text.
      const compactBackend = collapsed.querySelector<HTMLButtonElement>(
        '[data-assistant-banner-popover="backend"]',
      )!;
      assert.isOk(compactBackend);
      assert.equal(
        compactBackend
          .querySelector(".assistant-harness-icon-img")
          ?.getAttribute("src"),
        "../icons/harness-icons/claude-code.svg",
      );
      assert.notInclude(compactBackend.textContent || "", "Claude Code ACP");

      // Disabled authenticate action is hidden; connected state exposes Disconnect only.
      assert.isNull(
        collapsed.querySelector(".assistant-panel-action-authenticate"),
      );
      assert.isNull(collapsed.querySelector(".assistant-panel-action-connect"));
      assert.isOk(
        collapsed.querySelector(".assistant-panel-action-disconnect"),
      );
      assert.isOk(
        collapsed.querySelector(
          '.assistant-panel-switch-action[data-assistant-switch-state="on"]',
        ),
      );

      // Expanded Row 3 omits redundant acp-connection indicator in ACP Chat.
      assert.isNull(
        expanded.querySelector(
          '[data-assistant-indicator-id="acp-connection"]',
        ),
      );
      assert.isOk(
        expanded.querySelector('[data-assistant-indicator-id="host-bridge"]'),
      );

      // Open backend popover and verify preset icon + custom letter badge 'L' (from label).
      compactBackend.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const customOption =
        environment.document.body.querySelector<HTMLButtonElement>(
          'button[data-option-value="my-lab-agent"]',
        )!;
      assert.isOk(customOption);
      assert.equal(
        customOption.querySelector(".assistant-harness-icon-letter")
          ?.textContent,
        "L",
      );
      assert.equal(
        customOption.querySelector(".assistant-banner-picker-option-label")
          ?.textContent,
        "Lab Custom Agent",
      );
      assert.isNull(
        customOption.querySelector(".assistant-banner-picker-option-sub"),
      );
      assert.notInclude(customOption.textContent || "", "my-lab-agent");
      customOption.click();
      assert.equal(emitted[0].action, "set-active-backend");
      assert.equal(
        (emitted[0].payload as Record<string, unknown>).value,
        "my-lab-agent",
      );

      // Open session popover and select sentinel option.
      const sessionTrigger = collapsed.querySelector<HTMLButtonElement>(
        '[data-assistant-banner-popover="session"]',
      )!;
      sessionTrigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      environment.document.body
        .querySelector<HTMLButtonElement>(
          'button[data-assistant-sentinel="show-more"]',
        )!
        .click();
      assert.equal(emitted[1].action, "set-active-conversation");
      assert.equal(
        (emitted[1].payload as Record<string, unknown>).value,
        "__show-more__",
      );
      render(null, mount as never);
    });

    it("renders single-column session picker without extra metadata for Pi Conversations", async function () {
      const mount = environment.document.createElement("div");
      environment.document.body.appendChild(mount);
      const entries = Array.from({ length: 10 }, (_, index) => ({
        owner: {
          source: "pi-conversations",
          ownerKey: `conv-${index + 1}`,
          conversationId: `conv-${index + 1}`,
        },
        groupId: "pi-conversations",
        label: `Session ${index + 1}`,
        subtitle: null,
        description: null,
        groupLabel: "Zotero Agent",
        status: "idle",
        backendStatus: null,
        applyState: null,
        attention: null,
        updatedAt: null,
        messageCount: 1,
        canArchive: true,
        submission: null,
        resumptionPending: false,
      }));
      const selected = entries[9].owner;
      const projected = projectAssistantWorkspacePanel(
        {
          source: "pi-conversations",
          navigation: {
            selectedOwner: selected,
            selectedGroupId: "pi-conversations",
            groups: [
              {
                groupId: "pi-conversations",
                label: "Zotero Agent",
                status: "ready",
                disabledReason: null,
              },
            ],
            entries,
            archivedEntries: [],
            queuedEntries: [],
            canCreateOwner: true,
            notice: null,
          },
          selection: {
            owner: selected,
            control: {
              status: "idle",
              busy: false,
              hint: { kind: "hidden", message: null },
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
              permissionPolicy: {
                autoApprove: false,
                canSetAutoApprove: true,
              },
            },
            presentation: {
              title: "Session 10",
              subtitle: "Chat with your Zotero library.",
              description: null,
              notice: null,
              metadata: [
                { fieldId: "runtime", value: "Zotero Agent" },
                { fieldId: "workspace", value: "conv-10" },
              ],
              usage: null,
            },
            composer: { reply: { status: "enabled" }, runtimeOptions: {} },
            permission: { request: null },
            plan: { items: [] },
          },
          services: { items: [] },
        },
        {},
        {},
      );
      assert.lengthOf(projected.context.selectors, 1);
      assert.equal(projected.context.selectors[0].id, "owner");
      assert.equal(projected.context.selectors[0].value, "conv-10");
      assert.isTrue(
        projected.context.selectors[0].options.some(
          (entry: Record<string, unknown>) => entry.sentinel === "show-more",
        ),
      );
      assert.isTrue(
        projected.context.selectors[0].options.some(
          (entry: Record<string, unknown>) => entry.value === "conv-10",
        ),
      );

      const emitted: Array<{ action: unknown; payload: unknown }> = [];
      renderBannerRegion(
        mount,
        {
          context: projected.context,
          lifecycle: projected.lifecycle,
        },
        (action, payload) => emitted.push({ action, payload }),
      );
      const collapsed = mount.querySelector('[data-banner-view="collapsed"]')!;
      const expanded = mount.querySelector('[data-banner-view="expanded"]')!;
      assert.isNull(
        collapsed.querySelector('[data-assistant-banner-popover="backend"]'),
      );
      assert.isOk(
        collapsed.querySelector('[data-assistant-banner-popover="session"]'),
      );
      assert.isOk(
        expanded.querySelector(
          ".assistant-banner-expanded-selectors.is-single",
        ),
      );
      assert.isNull(expanded.querySelector(".assistant-panel-banner-meta"));
      assert.isNull(expanded.querySelector(".assistant-panel-banner-subtitle"));
      render(null, mount as never);
    });

    it("projects cancel-run and auto-approve controls for Pi Skill Runs", function () {
      const owner = {
        source: "pi-skill-runs",
        ownerKey: "pi-skill-1",
        requestId: "pi-skill-1",
      };
      const projected = projectAssistantWorkspacePanel(
        {
          source: "pi-skill-runs",
          navigation: {
            selectedOwner: owner,
            selectedGroupId: "pi-skill-runs",
            groups: [],
            entries: [],
            queuedEntries: [],
            canCreateOwner: false,
            notice: null,
          },
          selection: {
            owner,
            control: {
              status: "running",
              busy: true,
              hint: { kind: "running", message: null },
              connection: {
                status: "local",
                sessionAvailable: true,
                connected: false,
                canConnect: false,
                canDisconnect: false,
              },
              execution: { canCancel: true, canInterrupt: true },
              authentication: {
                required: false,
                canAuthenticate: false,
                methodId: null,
              },
              permissionPolicy: {
                autoApprove: true,
                canSetAutoApprove: true,
              },
            },
            presentation: {
              title: "Literature Digest",
              subtitle: "literature-digest · pi-skill-1",
              description: null,
              notice: null,
              metadata: [
                { fieldId: "runtime", value: "Zotero Agent" },
                { fieldId: "workspace", value: "workspace-1" },
              ],
              usage: null,
            },
            composer: { reply: { status: "busy" }, runtimeOptions: {} },
            permission: { request: null },
            plan: { items: [] },
          },
          services: { items: [] },
        },
        {},
        {},
      );
      assert.deepEqual(
        projected.context.actions.map((entry: Record<string, unknown>) => [
          entry.action,
          entry.enabled,
        ]),
        [
          ["set-auto-approve-permissions", true],
          ["cancel-run", true],
        ],
      );
      const mount = environment.document.createElement("div");
      environment.document.body.appendChild(mount);
      renderBannerRegion(mount, {
        context: projected.context,
        lifecycle: projected.lifecycle,
      });
      const expanded = mount.querySelector('[data-banner-view="expanded"]')!;
      assert.isOk(expanded.querySelector(".assistant-panel-action-cancel-run"));
      assert.isOk(
        expanded.querySelector(
          '.assistant-panel-action-set-auto-approve-permissions[data-assistant-switch-state="on"]',
        ),
      );
      render(null, mount as never);
    });

    it("resolves every built-in ACP preset to a packaged icon asset or letter fallback", function () {
      const iconDir = path.resolve(
        process.cwd(),
        "addon/content/icons/harness-icons",
      );
      for (const preset of ACP_BACKEND_PRESETS) {
        const profileId = preset.profileIdBase || `acp-${preset.id}`;
        const resolved = resolveAcpHarnessIcon(`${profileId}-npx-isolated`);
        if (preset.id === "command-code") {
          assert.equal(resolved.kind, "letter");
          assert.equal(resolved.letter, "C");
        } else {
          assert.equal(
            resolved.kind,
            "asset",
            `expected asset for ${preset.id}`,
          );
          if (resolved.kind === "asset") {
            assert.isTrue(
              existsSync(path.join(iconDir, resolved.iconFile)),
              `missing icon file ${resolved.iconFile} for ${preset.id}`,
            );
          }
        }
      }
      // Verify prefix collision ordering (opencode-v2 vs opencode, cursor-agent-acp vs cursor)
      // and internal `backend-` prefix compatibility for saved preset profiles.
      assert.equal(
        resolveAcpHarnessIcon("acp-opencode2-isolated").presetId,
        "opencode-v2",
      );
      assert.equal(
        resolveAcpHarnessIcon("acp-opencode-v2").presetId,
        "opencode-v2",
      );
      assert.equal(
        resolveAcpHarnessIcon("acp-opencode-npx").presetId,
        "opencode",
      );
      assert.equal(
        resolveAcpHarnessIcon("acp-cursor-agent-acp").presetId,
        "cursor-agent-acp",
      );
      assert.equal(
        resolveAcpHarnessIcon("backend-acp-claude-code-acp-e29l768mbmft")
          .presetId,
        "claude-code",
      );
      const piResolved = resolveAcpHarnessIcon("acp-pi-acp-npx");
      assert.equal(piResolved.kind, "asset");
      if (piResolved.kind === "asset") {
        assert.equal(piResolved.iconFile, "pi-acp.svg");
      }
      const ompResolved = resolveAcpHarnessIcon("acp-oh-my-pi");
      assert.equal(ompResolved.kind, "asset");
      if (ompResolved.kind === "asset") {
        assert.equal(ompResolved.iconFile, "oh-my-pi.svg");
      }
      // Custom backend IDs prefer display label and strip internal `backend-acp-` prefixes.
      const custom = resolveAcpHarnessIcon("zotero-local-proxy");
      assert.equal(custom.kind, "letter");
      if (custom.kind === "letter") {
        assert.equal(custom.letter, "Z");
        assert.isNull(custom.presetId);
      }
      const customGenerated = resolveAcpHarnessIcon(
        "backend-acp-my-lab-agent-abc123",
      );
      assert.equal(customGenerated.kind, "letter");
      if (customGenerated.kind === "letter") {
        assert.equal(customGenerated.letter, "M");
        assert.isNull(customGenerated.presetId);
      }
      const customChinese = resolveAcpHarnessIcon("backend-acp-m9x123", {
        label: "科研助手",
      });
      assert.equal(customChinese.kind, "letter");
      if (customChinese.kind === "letter") {
        assert.equal(customChinese.letter, "科");
        assert.isNull(customChinese.presetId);
      }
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

    it("starts compact by default and expands plan entries on toggle", async function () {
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
      assert.equal(
        container.querySelector(".assistant-panel-plan-active-step")!
          .textContent,
        "Summarize",
      );
      assert.lengthOf(
        container.querySelectorAll(".assistant-panel-plan-entry"),
        0,
        "collapsed plan mounts zero step entries by default",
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

      const toggle = container.querySelector<HTMLButtonElement>(
        ".assistant-panel-plan-toggle",
      )!;
      assert.equal(toggle.getAttribute("aria-expanded"), "false");
      toggle.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.equal(toggle.getAttribute("aria-expanded"), "true");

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
    });

    it("renders the running icon instead of a spinner when idle", async function () {
      const container = environment.document.createElement("div");
      renderPlanRegion(container, planProps({ interactionKind: "hidden" }));
      container
        .querySelector<HTMLButtonElement>(".assistant-panel-plan-toggle")!
        .click();
      await new Promise((resolve) => setTimeout(resolve, 0));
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

    it("prefers active entries over the full list", async function () {
      const container = environment.document.createElement("div");
      const props = planProps({ interactionKind: "hidden" });
      props.plan = {
        ...props.plan,
        activeEntries: [{ title: "Only step", toneClass: "is-running" }],
      };
      renderPlanRegion(container, props);
      container
        .querySelector<HTMLButtonElement>(".assistant-panel-plan-toggle")!
        .click();
      await new Promise((resolve) => setTimeout(resolve, 0));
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

    it("renders unified composer popover controls and the usage gauge", async function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const panel = replyPanel();
      panel.reply = {
        ...panel.reply,
        controls: [
          {
            id: "mode",
            label: "Mode",
            value: "live",
            action: "set-mode",
            payloadKey: "modeId",
            options: [
              { value: "live", label: "Live" },
              { value: "ask", label: "Ask" },
            ],
          },
        ],
        showUsageGauge: true,
      };
      panel.usage = { used: 4000, size: 8000 };
      renderReplyRegion(container, panel, (action, payload) =>
        emitted.push({ action, payload }),
      );
      assert.isOk(container.querySelector(".assistant-panel-composer-box"));
      const trigger = container.querySelector<HTMLButtonElement>(
        '.assistant-panel-reply-controls [data-assistant-composer-selector="mode"]',
      )!;
      assert.isOk(trigger);
      assert.equal(trigger.textContent?.trim(), "Live▾");
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const askOption =
        environment.document.body.querySelector<HTMLButtonElement>(
          '.assistant-composer-picker-popup [data-option-value="ask"]',
        )!;
      assert.isOk(askOption);
      askOption.click();
      assert.lengthOf(emitted, 1);
      assert.equal(emitted[0].action, "set-mode");
      assert.equal(
        (emitted[0].payload as Record<string, unknown>).modeId,
        "ask",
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
      render(null, container as never);
    });

    it("renders the attach-resource paperclip popover button before the model picker", async function () {
      const container = environment.document.createElement("div");
      const emitted: Array<{ action: unknown; payload: unknown }> = [];
      const panel = replyPanel();
      panel.reply = {
        ...panel.reply,
        resourceMenu: {
          selectionAction: "add-resource",
          filesAction: "add-resource",
          selectionLabel: "Current selection",
          filesLabel: "Files...",
          addLabel: "Add resources",
          full: false,
          fullLabel: "Resource limit reached",
        },
        controls: [
          {
            id: "model",
            label: "Model",
            value: "m1",
            action: "set-model",
            payloadKey: "modelId",
            options: [{ value: "m1", label: "Model One" }],
          },
        ],
      };
      renderReplyRegion(container, panel, (action, payload) =>
        emitted.push({ action, payload }),
      );
      assert.isNull(
        container.querySelector(".assistant-panel-reply-resources"),
      );
      const controlsEl = container.querySelector(
        ".assistant-panel-reply-controls",
      )!;
      const attachButton = controlsEl.querySelector<HTMLButtonElement>(
        ".assistant-panel-reply-resource-add",
      )!;
      const modelPicker = controlsEl.querySelector(".assistant-model-picker")!;
      assert.isOk(attachButton);
      assert.isOk(modelPicker);
      assert.isTrue(
        Boolean(
          attachButton.compareDocumentPosition(modelPicker) &
          environment.window.Node.DOCUMENT_POSITION_FOLLOWING,
        ),
        "attach button must appear to the left of the model picker",
      );
      assert.isOk(attachButton.querySelector(".zs-icon-attach-file"));
      assert.equal(attachButton.textContent?.trim(), "");
      assert.equal(attachButton.getAttribute("aria-label"), "Add resources");
      assert.equal(attachButton.getAttribute("title"), "Add resources");

      attachButton.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const menuItems = Array.from(
        environment.document.body.querySelectorAll<HTMLButtonElement>(
          '.assistant-panel-reply-resource-options [role="menuitem"]',
        ),
      );
      assert.lengthOf(menuItems, 2);
      menuItems[0].click();
      assert.deepEqual(emitted, [
        { action: "add-resource", payload: { kind: "selection" } },
      ]);

      attachButton.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const secondMenuItems = Array.from(
        environment.document.body.querySelectorAll<HTMLButtonElement>(
          '.assistant-panel-reply-resource-options [role="menuitem"]',
        ),
      );
      secondMenuItems[1].click();
      assert.deepEqual(emitted[1], {
        action: "add-resource",
        payload: { kind: "files" },
      });

      const fullPanel = {
        ...panel,
        reply: {
          ...panel.reply,
          resourceMenu: {
            ...(panel.reply.resourceMenu as Record<string, unknown>),
            full: true,
          },
        },
      };
      renderReplyRegion(container, fullPanel, (action, payload) =>
        emitted.push({ action, payload }),
      );
      const fullButton = container.querySelector<HTMLButtonElement>(
        ".assistant-panel-reply-resource-add",
      )!;
      assert.isTrue(fullButton.disabled);
      assert.equal(fullButton.getAttribute("title"), "Resource limit reached");
      render(null, container as never);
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

    it("honors collapsed: true sections and copies path/json/code fields via delegated handler", async function () {
      const copied: string[] = [];
      const origClipboard = Object.getOwnPropertyDescriptor(
        environment.window.navigator,
        "clipboard",
      );
      Object.defineProperty(environment.window.navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            copied.push(text);
          },
        },
      });
      try {
        const mount = environment.document.createElement("div");
        environment.document.body.appendChild(mount);
        renderDetailsDrawerRegion(
          mount,
          detailsSelection({
            subtitle: "req-42",
            details: [
              {
                id: "paths",
                title: "Paths",
                collapsed: false,
                entries: [
                  {
                    id: "workspace",
                    label: "Workspace",
                    value: "/tmp/zotero-run-42",
                    kind: "path",
                  },
                ],
              },
              {
                id: "result-json",
                title: "Result JSON",
                collapsed: true,
                entries: [
                  {
                    id: "result-json",
                    label: "Result JSON",
                    value: '{"ok":true}',
                    kind: "json",
                  },
                ],
              },
              {
                id: "diagnostics",
                title: "Diagnostics",
                collapsed: false,
                entries: [
                  {
                    id: "diagnostics",
                    label: "Recent diagnostics",
                    value: "Error code · provider_http_error\nHTTP 400",
                    kind: "code",
                  },
                ],
              },
            ],
          }),
        );
        const collapsedDetails = mount.querySelector<HTMLDetailsElement>(
          'details[data-assistant-details-kind="metadata"]',
        );
        assert.isOk(collapsedDetails);
        assert.isFalse(collapsedDetails!.open);
        const copyButtons = mount.querySelectorAll<HTMLButtonElement>(
          '[data-assistant-details-copy="true"]',
        );
        assert.lengthOf(copyButtons, 3);
        copyButtons[0].click();
        await new Promise((resolve) => setTimeout(resolve, 10));
        assert.deepEqual(copied, ["/tmp/zotero-run-42"]);
        assert.equal(
          copyButtons[0].getAttribute("data-assistant-copy-state"),
          "copied",
        );
        copyButtons[2].click();
        await new Promise((resolve) => setTimeout(resolve, 10));
        assert.deepEqual(copied, [
          "/tmp/zotero-run-42",
          "Error code · provider_http_error\nHTTP 400",
        ]);
      } finally {
        if (origClipboard) {
          Object.defineProperty(
            environment.window.navigator,
            "clipboard",
            origClipboard,
          );
        } else {
          delete (
            environment.window.navigator as unknown as Record<string, unknown>
          ).clipboard;
        }
      }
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

    it("emits the task restart consent action without replacing the drawer", async function () {
      const { buildAssistantPanelLabels } =
        await import("../../src/modules/assistant/workspace/assistantPanelLabels");
      const { actions } = buildAssistantPanelLabels();
      assert.isNotEmpty(actions.enableUnattendedRestart);
      assert.isNotEmpty(actions.disableUnattendedRestart);
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const selection = detailsSelection({
        actions: [
          {
            action: "enable-pi-skill-run-restart",
            label: actions.enableUnattendedRestart,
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

    it("shows copied feedback for quick-action copy buttons without rebuilding the drawer", async function () {
      const mount = environment.document.createElement("div");
      const emitted: Array<{ action: string; payload: unknown }> = [];
      const selection = detailsSelection({
        actions: [
          { action: "copy-request-id", label: "Copy ID" },
          { action: "copy-diagnostics", label: "Copy Diagnostics" },
        ],
        labels: {
          close: "Close",
          empty: "No details.",
          noEntries: "No entries.",
          title: "Details",
          copy: "Copy",
          copied: "Copied",
          copyFailed: "Copy failed",
        },
      });
      renderDetailsDrawerRegion(mount, selection, (action, payload) =>
        emitted.push({ action, payload }),
      );
      const before = subtreeNodes(mount);
      const copyIdBtn = mount.querySelector(
        ".assistant-panel-action-copy-request-id",
      ) as HTMLButtonElement;
      const copyDiagBtn = mount.querySelector(
        ".assistant-panel-action-copy-diagnostics",
      ) as HTMLButtonElement;

      copyIdBtn.click();
      copyDiagBtn.click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      assert.equal(
        copyIdBtn.getAttribute("data-assistant-copy-state"),
        "copied",
      );
      assert.include(copyIdBtn.textContent || "", "Copied");
      assert.equal(copyIdBtn.getAttribute("aria-label"), "Copied");

      assert.equal(
        copyDiagBtn.getAttribute("data-assistant-copy-state"),
        "copied",
      );
      assert.include(copyDiagBtn.textContent || "", "Copied");

      assert.includeDeepMembers(emitted, [
        { action: "copy-request-id", payload: {} },
        { action: "copy-diagnostics", payload: {} },
      ]);
      const after = subtreeNodes(mount);
      assert.equal(after.length, before.length);
      after.forEach((node, index) => {
        assert.strictEqual(node, before[index], `node #${index} rebuilt`);
      });
    });

    it("shows copy failed feedback when a quick-action copy handler throws", async function () {
      const mount = environment.document.createElement("div");
      const selection = detailsSelection({
        actions: [{ action: "copy-request-id", label: "Copy ID" }],
        labels: {
          close: "Close",
          empty: "No details.",
          noEntries: "No entries.",
          title: "Details",
          copy: "Copy",
          copied: "Copied",
          copyFailed: "Copy failed",
        },
      });
      renderDetailsDrawerRegion(mount, selection, () => {
        throw new Error("clipboard unavailable");
      });
      const copyIdBtn = mount.querySelector(
        ".assistant-panel-action-copy-request-id",
      ) as HTMLButtonElement;
      copyIdBtn.click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      assert.equal(
        copyIdBtn.getAttribute("data-assistant-copy-state"),
        "failed",
      );
      assert.include(copyIdBtn.textContent || "", "Copy failed");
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

  describe("PopoverMenu", function () {
    it("mounts zero portal DOM and zero global listeners while closed, and cleans up on close", async function () {
      const docAdds: string[] = [];
      const docRemoves: string[] = [];
      const winAdds: string[] = [];
      const winRemoves: string[] = [];
      const trackedDocTypes = new Set(["pointerdown", "keydown", "focusin"]);
      const trackedWinTypes = new Set(["resize", "scroll"]);
      const origDocAdd = environment.document.addEventListener.bind(
        environment.document,
      );
      const origDocRemove = environment.document.removeEventListener.bind(
        environment.document,
      );
      const origWinAdd = environment.window.addEventListener.bind(
        environment.window,
      );
      const origWinRemove = environment.window.removeEventListener.bind(
        environment.window,
      );
      environment.document.addEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ) => {
        if (trackedDocTypes.has(type)) docAdds.push(type);
        return origDocAdd(type, listener, options);
      }) as typeof environment.document.addEventListener;
      environment.document.removeEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | EventListenerOptions,
      ) => {
        if (trackedDocTypes.has(type)) docRemoves.push(type);
        return origDocRemove(type, listener, options);
      }) as typeof environment.document.removeEventListener;
      environment.window.addEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ) => {
        if (trackedWinTypes.has(type)) winAdds.push(type);
        return origWinAdd(type, listener, options);
      }) as typeof environment.window.addEventListener;
      environment.window.removeEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | EventListenerOptions,
      ) => {
        if (trackedWinTypes.has(type)) winRemoves.push(type);
        return origWinRemove(type, listener, options);
      }) as typeof environment.window.removeEventListener;

      const mount = environment.document.createElement("div");
      environment.document.body.appendChild(mount);
      render(
        h(
          PopoverMenu,
          {
            triggerLabel: "Options",
            triggerContent: "Options",
            ownerKey: "owner-1",
          } as never,
          h("div", { class: "test-popover-body" }, "Menu content"),
        ),
        mount as never,
      );
      assert.isNull(
        environment.document.body.querySelector(".assistant-popover-popup"),
        "closed popover mounts zero portal DOM",
      );
      assert.isEmpty(docAdds, "closed popover registers zero doc listeners");
      assert.isEmpty(winAdds, "closed popover registers zero window listeners");

      const trigger = mount.querySelector("button") as HTMLButtonElement;
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isOk(
        environment.document.body.querySelector(".assistant-popover-popup"),
      );
      assert.includeMembers(docAdds, ["pointerdown", "keydown", "focusin"]);
      assert.includeMembers(winAdds, ["resize", "scroll"]);

      let focusRestored = false;
      Object.defineProperty(trigger, "focus", {
        value: () => {
          focusRestored = true;
        },
      });
      environment.document.dispatchEvent(
        new environment.window.KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isNull(
        environment.document.body.querySelector(".assistant-popover-popup"),
      );
      assert.isTrue(focusRestored, "Escape restores focus to trigger");
      assert.equal(docRemoves.length, docAdds.length);
      assert.equal(winRemoves.length, winAdds.length);
      render(null, mount as never);
    });

    it("dismisses on outside click, owner switch, disablement, and opening another popover", async function () {
      const mount = environment.document.createElement("div");
      const sibling = environment.document.createElement("div");
      environment.document.body.append(mount, sibling);
      render(
        h(ToolbarRegion, {
          actions: [{ action: "refresh", label: "Refresh" }],
          onAction: () => {},
        } as never),
        sibling as never,
      );
      const siblingBefore = subtreeNodes(sibling);

      const renderTwo = (ownerKey: string, disabled = false) =>
        render(
          h(
            "div",
            null,
            h(
              PopoverMenu,
              {
                triggerLabel: "First",
                triggerContent: "First",
                popupClass: "pop-first",
                ownerKey,
                disabled,
              } as never,
              h("div", null, "First body"),
            ),
            h(
              PopoverMenu,
              {
                triggerLabel: "Second",
                triggerContent: "Second",
                popupClass: "pop-second",
                ownerKey,
              } as never,
              h("div", null, "Second body"),
            ),
          ),
          mount as never,
        );

      renderTwo("owner-a");
      const [first, second] = Array.from(
        mount.querySelectorAll<HTMLButtonElement>("button"),
      );
      first.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isOk(environment.document.body.querySelector(".pop-first"));

      // Opening a second popover dismisses the first.
      second.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isNull(environment.document.body.querySelector(".pop-first"));
      assert.isOk(environment.document.body.querySelector(".pop-second"));

      // Outside pointerdown closes active popover.
      sibling.dispatchEvent(
        new environment.window.Event("pointerdown", { bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isNull(environment.document.body.querySelector(".pop-second"));

      // Owner switch closes active popover.
      first.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isOk(environment.document.body.querySelector(".pop-first"));
      renderTwo("owner-b");
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isNull(environment.document.body.querySelector(".pop-first"));

      // Disablement closes active popover.
      first.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isOk(environment.document.body.querySelector(".pop-first"));
      renderTwo("owner-b", true);
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.isNull(environment.document.body.querySelector(".pop-first"));

      // Sibling region DOM identity remained completely untouched.
      assert.deepEqual(subtreeNodes(sibling), siblingBefore);
      render(null, mount as never);
      render(null, sibling as never);
    });

    it("clamps above/below within short narrow viewports and coalesces resize into one RAF", async function () {
      const rafCallbacks: Array<() => void> = [];
      const origRaf = environment.window.requestAnimationFrame;
      const origCancelRaf = environment.window.cancelAnimationFrame;
      environment.window.requestAnimationFrame = ((
        cb: FrameRequestCallback,
      ) => {
        rafCallbacks.push(() => cb(0));
        return rafCallbacks.length;
      }) as typeof window.requestAnimationFrame;
      environment.window.cancelAnimationFrame =
        (() => {}) as typeof window.cancelAnimationFrame;

      Object.defineProperty(environment.window, "innerHeight", {
        configurable: true,
        value: 360,
      });
      Object.defineProperty(environment.window, "innerWidth", {
        configurable: true,
        value: 260,
      });
      const mount = environment.document.createElement("div");
      environment.document.body.appendChild(mount);
      render(
        h(
          PopoverMenu,
          {
            triggerLabel: "Picker",
            triggerContent: "Picker",
            preferredPlacement: "above",
            align: "end",
            maxWidth: 300,
          } as never,
          h("div", null, "Items"),
        ),
        mount as never,
      );
      const trigger = mount.querySelector("button") as HTMLButtonElement;
      Object.defineProperty(trigger, "getBoundingClientRect", {
        value: () => ({
          top: 310,
          bottom: 336,
          left: 180,
          right: 250,
          width: 70,
          height: 26,
          x: 180,
          y: 310,
          toJSON: () => ({}),
        }),
      });
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const popup = environment.document.body.querySelector(
        ".assistant-popover-popup",
      ) as HTMLElement;
      assert.isOk(popup);
      assert.equal(popup.getAttribute("data-popover-placement"), "above");
      assert.isAtLeast(Number.parseFloat(popup.style.left), 8);
      assert.isAtMost(Number.parseFloat(popup.style.maxWidth), 244);
      assert.isAtMost(Number.parseFloat(popup.style.maxHeight), 298);

      // Multiple resize bursts coalesce to one pending RAF.
      environment.window.dispatchEvent(new environment.window.Event("resize"));
      environment.window.dispatchEvent(new environment.window.Event("resize"));
      environment.window.dispatchEvent(new environment.window.Event("resize"));
      assert.equal(rafCallbacks.length, 1);
      rafCallbacks.shift()!();

      render(null, mount as never);
      environment.window.requestAnimationFrame = origRaf;
      environment.window.cancelAnimationFrame = origCancelRaf;
    });
  });

  describe("Transcript renderer enhancements", function () {
    const sampleItems = [
      {
        itemId: "m-1",
        itemKind: "message",
        role: "user",
        text: "Summarize **ConvNeXt** findings.",
        status: "complete",
        createdAt: "2026-07-16T09:00:00.000Z",
      },
      {
        itemId: "th-1",
        itemKind: "thought",
        text: "Inspecting citation graph and abstract first.",
        status: "complete",
        createdAt: "2026-07-16T09:00:01.000Z",
      },
      {
        itemId: "tc-1",
        itemKind: "tool-call",
        toolName: "read_file",
        summary: "abstract.md",
        status: "completed",
        createdAt: "2026-07-16T09:00:02.000Z",
      },
      {
        itemId: "tc-2",
        itemKind: "tool-call",
        toolName: "search_notes",
        summary: "convnext",
        status: "completed",
        createdAt: "2026-07-16T09:00:03.000Z",
      },
      {
        itemId: "m-2",
        itemKind: "message",
        role: "assistant",
        text: "ConvNeXt modernizes ResNet with depthwise convolutions.",
        status: "complete",
        createdAt: "2026-07-16T09:00:04.000Z",
      },
    ];

    it("groups tools only in bubble mode and collapses thoughts by default in both modes", function () {
      const container = environment.document.createElement("section");
      environment.document.body.appendChild(container);
      const expandedIds = new Set<string>();
      const renderMode = (mode: "plain" | "bubble") =>
        renderAssistantTranscript({
          container,
          items: sampleItems,
          mode,
          expandedIds,
          onToggleExpanded: (id: string) => {
            if (expandedIds.has(id)) expandedIds.delete(id);
            else expandedIds.add(id);
            renderMode(mode);
          },
          labels: {
            user: "User",
            assistant: "Assistant",
            thinking: "Thought",
            tool: "Tool",
            toolActivity: "Tool activity",
            tools: "tools",
            copy: "Copy",
            copied: "Copied",
            copyMessage: "Copy message",
          },
        });

      renderMode("plain");
      assert.lengthOf(
        container.querySelectorAll('[data-assistant-item-kind="tool-call"]'),
        2,
        "plain mode renders consecutive tool calls individually",
      );
      assert.lengthOf(
        container.querySelectorAll(
          '[data-assistant-item-kind="tool-activity-group"]',
        ),
        0,
      );
      const plainThought = container.querySelector(
        '[data-assistant-item-kind="thought"]',
      )!;
      assert.isTrue(
        plainThought.classList.contains("is-thought-collapsed"),
        "plain mode collapses thoughts by default with a single-line tail preview",
      );
      assert.include(
        plainThought.querySelector(
          ".assistant-transcript-thought-preview-track",
        )!.textContent || "",
        "Inspecting citation graph and abstract first.",
      );

      renderMode("bubble");
      assert.lengthOf(
        container.querySelectorAll(
          '[data-assistant-item-kind="tool-activity-group"]',
        ),
        1,
        "bubble mode folds 2+ consecutive tool calls into a tool-activity-group",
      );
      const bubbleThought = container.querySelector(
        '[data-assistant-item-kind="thought"]',
      )!;
      assert.isTrue(
        bubbleThought.classList.contains("is-thought-collapsed"),
        "bubble mode collapses thoughts by default",
      );
      bubbleThought
        .querySelector<HTMLButtonElement>(
          '[data-assistant-thought-toggle="true"]',
        )!
        .click();
      assert.isFalse(
        container
          .querySelector('[data-assistant-item-kind="thought"]')!
          .classList.contains("is-thought-collapsed"),
      );
    });

    it("updates expandable subagent details without replacing the transcript row", function () {
      const container = environment.document.createElement("section");
      const item: any = {
        itemId: "pi-subagent:turn\ncall",
        itemKind: "tool-call",
        toolKind: "subagent",
        toolName: "subagent",
        status: "in-progress",
        progressTasks: [
          { id: "task", status: "running", model: "m", text: "working" },
        ],
      };
      const render = () =>
        renderAssistantTranscript({
          container,
          items: [item],
          mode: "plain",
          labels: {
            subagent: "Subagent",
            taskRunning: "running",
            taskDetails: "Task details",
          },
        });
      render();
      const row = container.querySelector(
        '[data-assistant-item-kind="tool-call"]',
      );
      assert.isOk(row);
      const detail = container.querySelector(
        ".assistant-transcript-subagent-task",
      ) as HTMLDetailsElement;
      assert.isOk(detail);
      detail.open = true;
      detail.dispatchEvent(new environment.window.Event("toggle"));
      item.progressTasks[0].text = "finished";
      item.progressTasks[0].status = "completed";
      render();
      assert.strictEqual(
        container.querySelector('[data-assistant-item-kind="tool-call"]'),
        row,
      );
      assert.include(container.textContent || "", "finished");
      assert.isTrue(
        (
          container.querySelector(
            ".assistant-transcript-subagent-task",
          ) as HTMLDetailsElement
        ).open,
      );
    });

    it("keeps collapsed streaming thought preview updated and truncates to the tail window", function () {
      const container = environment.document.createElement("section");
      environment.document.body.appendChild(container);
      const longPrefix = "A".repeat(320);
      const streamingThought = {
        itemId: "thought-stream",
        itemKind: "thought",
        status: "streaming",
        text: `${longPrefix} first tail segment`,
        createdAt: "2026-07-16T00:00:00.000Z",
      };
      renderAssistantTranscript({
        container,
        items: [streamingThought],
        mode: "plain",
        labels: { thinking: "Thought" },
      });
      const row = container.querySelector(
        '[data-assistant-item-id="thought-stream"]',
      )!;
      assert.isTrue(row.classList.contains("is-thought-collapsed"));
      assert.isTrue(row.classList.contains("is-streaming"));
      const previewBefore =
        row.querySelector(".assistant-transcript-thought-preview-track")!
          .textContent || "";
      assert.isTrue(previewBefore.startsWith("…"));
      assert.isTrue(previewBefore.endsWith("first tail segment"));

      renderAssistantTranscript({
        container,
        items: [
          {
            ...streamingThought,
            text: `${longPrefix} first tail segment -> newest chunk`,
          },
        ],
        mode: "plain",
        labels: { thinking: "Thought" },
      });
      const previewAfter =
        row.querySelector(".assistant-transcript-thought-preview-track")!
          .textContent || "";
      assert.isTrue(previewAfter.endsWith("newest chunk"));
    });

    it("measures folded bubble tool groups without misattributing tall message heights", async function () {
      const container = environment.document.createElement("section");
      environment.document.body.appendChild(container);
      Object.defineProperty(container, "clientHeight", {
        configurable: true,
        value: 400,
      });
      Object.defineProperty(container, "scrollHeight", {
        configurable: true,
        value: 8000,
      });
      const bubbleItems = [
        {
          itemId: "u-1",
          itemKind: "message",
          role: "user",
          status: "complete",
          text: "Analyze paper",
          createdAt: "2026-07-16T00:00:00.000Z",
        },
        {
          itemId: "t-1",
          itemKind: "tool-call",
          status: "completed",
          toolName: "read_file",
          inputSummary: "a.md",
          createdAt: "2026-07-16T00:00:01.000Z",
        },
        {
          itemId: "t-2",
          itemKind: "tool-call",
          status: "completed",
          toolName: "read_file",
          inputSummary: "b.md",
          createdAt: "2026-07-16T00:00:02.000Z",
        },
        {
          itemId: "t-3",
          itemKind: "tool-call",
          status: "completed",
          toolName: "read_file",
          inputSummary: "c.md",
          createdAt: "2026-07-16T00:00:03.000Z",
        },
        {
          itemId: "m-long",
          itemKind: "message",
          role: "assistant",
          status: "complete",
          text: "Long detailed synthesis response",
          createdAt: "2026-07-16T00:00:04.000Z",
        },
      ];
      const page = {
        ownerKey: "bubble-scroll-owner",
        pageKey: "bubble-scroll-owner\ntail:80",
        startCursor: 0,
        limit: 80,
        totalVisibleItemCount: bubbleItems.length,
        previousCursor: null,
        nextCursor: null,
        sourceEventSeq: 1,
        transcriptRevision: 1,
        items: bubbleItems,
      };
      let lastVirtual: {
        totalHeight: number;
        positions: Array<{ key: string; height: number; top: number }>;
      } | null = null;
      renderAssistantTranscript({
        container,
        virtualized: true,
        ownerKey: page.ownerKey,
        page,
        mode: "bubble",
        variant: "acp-chat",
        renderMarkdown: (value: string) => value,
        onRendered: ({ virtual }: { virtual: typeof lastVirtual }) => {
          lastVirtual = virtual;
        },
      });
      const rows = Array.from(
        container.querySelectorAll<HTMLElement>(
          ":scope > .assistant-transcript-row",
        ),
      );
      assert.lengthOf(rows, 3);
      assert.equal(
        rows[1].getAttribute("data-assistant-virtual-row-key"),
        "item:t-1",
      );
      assert.equal(
        rows[2].getAttribute("data-assistant-virtual-row-key"),
        "item:m-long",
        "long message keeps its own virtual row key after a folded tool group",
      );
      const heightByKey: Record<string, number> = {
        "item:u-1": 60,
        "item:t-1": 40,
        "item:m-long": 6000,
      };
      rows.forEach((row) => {
        const key = row.getAttribute("data-assistant-virtual-row-key") || "";
        Object.defineProperty(row, "getBoundingClientRect", {
          configurable: true,
          value: () => ({ height: heightByKey[key] || 88 }),
        });
      });
      await new Promise<void>((resolve) => {
        environment.window.requestAnimationFrame(() => {
          environment.window.requestAnimationFrame(() => resolve());
        });
      });
      container.setAttribute("data-assistant-transcript-stick", "false");
      container.scrollTop = 2500;
      renderAssistantTranscript({
        container,
        virtualized: true,
        ownerKey: page.ownerKey,
        page,
        mode: "bubble",
        variant: "acp-chat",
        renderMarkdown: (value: string) => value,
        onRendered: ({ virtual }: { virtual: typeof lastVirtual }) => {
          lastVirtual = virtual;
        },
      });
      await new Promise<void>((resolve) => {
        environment.window.requestAnimationFrame(() => {
          environment.window.requestAnimationFrame(() => resolve());
        });
      });
      assert.isOk(lastVirtual);
      const posByKey = new Map(
        lastVirtual!.positions.map((pos) => [pos.key, pos]),
      );
      assert.equal(posByKey.get("item:u-1")?.height, 60);
      assert.equal(posByKey.get("item:t-1")?.height, 40);
      assert.equal(posByKey.get("item:t-2")?.height, 0);
      assert.equal(posByKey.get("item:t-3")?.height, 0);
      assert.equal(posByKey.get("item:m-long")?.height, 6000);
      assert.equal(lastVirtual!.totalHeight, 6100);
      assert.equal(
        container.scrollTop,
        2500,
        "scrolling partway down a long message is not clamped back up",
      );
    });

    it("copies clean message text via container-level delegation with bounded feedback", async function () {
      const copied: string[] = [];
      const origClipboard = Object.getOwnPropertyDescriptor(
        environment.window.navigator,
        "clipboard",
      );
      Object.defineProperty(environment.window.navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            copied.push(text);
          },
        },
      });
      try {
        const container = environment.document.createElement("section");
        environment.document.body.appendChild(container);
        renderAssistantTranscript({
          container,
          items: sampleItems,
          mode: "plain",
          labels: {
            user: "User",
            assistant: "Assistant",
            copy: "Copy",
            copied: "Copied",
            copyMessage: "Copy message",
          },
        });
        const copyButtons = container.querySelectorAll<HTMLButtonElement>(
          '[data-assistant-copy-message="true"]',
        );
        assert.lengthOf(copyButtons, 2);
        copyButtons[1].click();
        await new Promise((resolve) => setTimeout(resolve, 10));
        assert.deepEqual(copied, [
          "ConvNeXt modernizes ResNet with depthwise convolutions.",
        ]);
        assert.equal(
          copyButtons[1].getAttribute("data-assistant-copy-state"),
          "copied",
        );
        assert.equal(
          copyButtons[1].querySelector(".assistant-message-copy-label")!
            .textContent,
          "Copied",
        );
      } finally {
        if (origClipboard) {
          Object.defineProperty(
            environment.window.navigator,
            "clipboard",
            origClipboard,
          );
        } else {
          delete (
            environment.window.navigator as unknown as Record<string, unknown>
          ).clipboard;
        }
      }
    });

    it("drives scroll-to-bottom button visibility and jump from existing stickiness state", function () {
      const surface = environment.document.createElement("section");
      const container = environment.document.createElement("section");
      const scrollButton = environment.document.createElement("button");
      scrollButton.setAttribute("data-role", "scroll-to-bottom");
      scrollButton.className = "asst-scroll-to-bottom hidden";
      surface.append(container, scrollButton);
      environment.document.body.appendChild(surface);

      let currentScrollTop = 400;
      Object.defineProperty(container, "scrollHeight", {
        configurable: true,
        get: () => 800,
      });
      Object.defineProperty(container, "clientHeight", {
        configurable: true,
        get: () => 400,
      });
      Object.defineProperty(container, "scrollTop", {
        configurable: true,
        get: () => currentScrollTop,
        set: (value: number) => {
          currentScrollTop = value;
        },
      });

      renderAssistantTranscript({
        container,
        items: sampleItems,
        mode: "plain",
        labels: { scrollToBottom: "Scroll to bottom" },
      });
      assert.isTrue(
        scrollButton.classList.contains("hidden"),
        "hidden while following tail",
      );
      assert.equal(scrollButton.getAttribute("aria-label"), "Scroll to bottom");

      // Scroll upward away from tail.
      currentScrollTop = 100;
      container.dispatchEvent(new environment.window.Event("scroll"));
      assert.equal(
        container.getAttribute("data-assistant-transcript-stick"),
        "false",
      );
      assert.isFalse(
        scrollButton.classList.contains("hidden"),
        "visible when scrolled away from tail",
      );

      // Clicking jumps back to bottom and hides the button.
      scrollButton.click();
      assert.equal(
        container.getAttribute("data-assistant-transcript-stick"),
        "true",
      );
      assert.equal(currentScrollTop, 800);
      assert.isTrue(scrollButton.classList.contains("hidden"));
    });

    it("hides empty non-streaming assistant messages and empty thoughts without leaving virtual spacers", function () {
      const container = environment.document.createElement("section");
      environment.document.body.appendChild(container);
      Object.defineProperty(container, "clientHeight", {
        configurable: true,
        value: 400,
      });
      const items = [
        {
          itemId: "u-1",
          itemKind: "message",
          role: "user",
          status: "complete",
          text: "Check paper",
          createdAt: "2026-07-16T09:00:00.000Z",
        },
        {
          itemId: "a-empty",
          itemKind: "message",
          role: "assistant",
          status: "complete",
          text: "   \n",
          createdAt: "2026-07-16T09:00:01.000Z",
        },
        {
          itemId: "th-empty",
          itemKind: "thought",
          status: "complete",
          text: "  ",
          createdAt: "2026-07-16T09:00:01.500Z",
        },
        {
          itemId: "th-real",
          itemKind: "thought",
          status: "complete",
          text: "Inspecting abstract first.",
          createdAt: "2026-07-16T09:00:02.000Z",
        },
        {
          itemId: "tc-1",
          itemKind: "tool-call",
          toolName: "read_file",
          summary: "abstract.md",
          status: "completed",
          createdAt: "2026-07-16T09:00:03.000Z",
        },
        {
          itemId: "a-final",
          itemKind: "message",
          role: "assistant",
          status: "complete",
          text: "Summary ready.",
          createdAt: "2026-07-16T09:00:04.000Z",
        },
      ];
      renderAssistantTranscript({
        container,
        ownerKey: "owner-empty-filter",
        virtualized: true,
        page: {
          ownerKey: "owner-empty-filter",
          pageKey: "owner-empty-filter\ntail:6",
          startCursor: 0,
          totalVisibleItemCount: items.length,
          sourceEventSeq: 1,
          items,
        },
        items,
        mode: "plain",
        labels: {
          user: "User",
          assistant: "Assistant",
          thinking: "Thought",
          tool: "Tool",
          copy: "Copy",
          copyMessage: "Copy message",
        },
      });
      assert.isNull(
        container.querySelector('[data-assistant-item-id="a-empty"]'),
      );
      assert.isNull(
        container.querySelector('[data-assistant-item-id="th-empty"]'),
      );
      assert.lengthOf(
        container.querySelectorAll(
          '[data-assistant-virtual-spacer-kind="inter-page"]',
        ),
        0,
        "hidden empty rows must not leave inter-page spacers in virtual scroll",
      );
      const finalRow = container.querySelector(
        '[data-assistant-item-id="a-final"]',
      )!;
      assert.isOk(finalRow);
      assert.isFalse(finalRow.classList.contains("is-assistant-continuation"));
      assert.isOk(finalRow.querySelector(".assistant-transcript-role"));
    });

    it("suppresses repeated assistant role headers within one turn while keeping copy and revision controls", function () {
      const container = environment.document.createElement("section");
      environment.document.body.appendChild(container);
      const items = [
        {
          itemId: "u-1",
          itemKind: "message",
          role: "user",
          status: "complete",
          text: "Turn 1",
          createdAt: "2026-07-16T09:00:00.000Z",
        },
        {
          itemId: "a-1",
          itemKind: "message",
          role: "assistant",
          status: "complete",
          text: "Let me inspect the files first.",
          createdAt: "2026-07-16T09:00:01.000Z",
        },
        {
          itemId: "tc-1",
          itemKind: "tool-call",
          toolName: "read_file",
          summary: "a.ts",
          status: "completed",
          createdAt: "2026-07-16T09:00:02.000Z",
        },
        {
          itemId: "th-1",
          itemKind: "thought",
          status: "complete",
          text: "Now I can summarize.",
          createdAt: "2026-07-16T09:00:03.000Z",
        },
        {
          itemId: "a-2",
          itemKind: "message",
          role: "assistant",
          status: "complete",
          text: "Final answer for turn 1.",
          createdAt: "2026-07-16T09:00:04.000Z",
        },
        {
          itemId: "a-3",
          itemKind: "message",
          role: "assistant",
          status: "complete",
          text: "Revised follow-up.",
          revision: { count: 1, status: "replaced", repairRound: 1 },
          createdAt: "2026-07-16T09:00:05.000Z",
        },
        {
          itemId: "u-2",
          itemKind: "message",
          role: "user",
          status: "complete",
          text: "Turn 2",
          createdAt: "2026-07-16T09:01:00.000Z",
        },
        {
          itemId: "a-4",
          itemKind: "message",
          role: "assistant",
          status: "complete",
          text: "Answer for turn 2.",
          createdAt: "2026-07-16T09:01:01.000Z",
        },
      ];
      const render = (mode: "plain" | "bubble") =>
        renderAssistantTranscript({
          container,
          items,
          mode,
          labels: {
            user: "User",
            assistant: "Assistant",
            thinking: "Thought",
            tool: "Tool",
            revised: "Revised",
            latestRevision: "Latest revision",
            copy: "Copy",
            copyMessage: "Copy message",
          },
        });

      render("plain");
      const firstAssistant = container.querySelector(
        '[data-assistant-item-id="a-1"]',
      )!;
      const contAssistant = container.querySelector(
        '[data-assistant-item-id="a-2"]',
      )!;
      const revisedCont = container.querySelector(
        '[data-assistant-item-id="a-3"]',
      )!;
      const nextTurnAssistant = container.querySelector(
        '[data-assistant-item-id="a-4"]',
      )!;

      assert.isFalse(
        firstAssistant.classList.contains("is-assistant-continuation"),
      );
      assert.isOk(firstAssistant.querySelector(".assistant-transcript-role"));
      assert.isTrue(
        contAssistant.classList.contains("is-assistant-continuation"),
      );
      assert.isFalse(contAssistant.classList.contains("has-revision"));
      assert.isNull(contAssistant.querySelector(".assistant-transcript-role"));
      assert.isNull(contAssistant.querySelector(".assistant-transcript-time"));
      assert.isOk(
        contAssistant.querySelector('[data-assistant-copy-message="true"]'),
        "continuation message keeps its copy handle",
      );
      assert.isTrue(
        revisedCont.classList.contains("is-assistant-continuation"),
      );
      assert.isTrue(revisedCont.classList.contains("has-revision"));
      assert.isNull(revisedCont.querySelector(".assistant-transcript-role"));
      assert.isOk(
        revisedCont.querySelector(".assistant-transcript-revision-badge"),
      );
      assert.isFalse(
        nextTurnAssistant.classList.contains("is-assistant-continuation"),
      );
      assert.isOk(
        nextTurnAssistant.querySelector(".assistant-transcript-role"),
      );

      // Re-rendering in same mode preserves existing row DOM identity.
      render("plain");
      assert.strictEqual(
        container.querySelector('[data-assistant-item-id="a-2"]'),
        contAssistant,
      );

      render("bubble");
      const bubbleCont = container.querySelector(
        '[data-assistant-item-id="a-2"]',
      )!;
      assert.isTrue(bubbleCont.classList.contains("is-assistant-continuation"));
      assert.isNull(bubbleCont.querySelector(".assistant-transcript-role"));
      assert.isOk(
        bubbleCont.querySelector('[data-assistant-copy-message="true"]'),
      );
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
      permissionPolicy: { autoApprove: false, canSetAutoApprove: true },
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
    assert.isTrue(
      panel.context.actions.some(
        (entry: any) =>
          entry.action === "set-auto-approve-permissions" &&
          entry.kind === "switch" &&
          entry.checked === false &&
          entry.enabled === true,
      ),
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
    const piEmpty = projectAssistantWorkspacePanel(
      {
        source: "pi-conversations",
        navigation: { entries: [], groups: [] },
        selection: {},
      },
      {},
      {},
    );
    const piEmptyNew = piEmpty.context.actions.find(
      (entry: any) => entry.action === "new-conversation",
    );
    assert.isTrue(piEmptyNew?.enabled);
    assert.isUndefined(piEmptyNew?.opensMenu);
    assert.deepEqual(piEmptyNew?.payload, { groupId: "pi-conversations" });

    const acpEmpty = projectAssistantWorkspacePanel(
      {
        source: "acp-chat",
        navigation: { entries: [], groups: [] },
        selection: {},
      },
      {},
      {},
    );
    const acpEmptyNew = acpEmpty.context.actions.find(
      (entry: any) => entry.action === "new-conversation",
    );
    assert.isFalse(acpEmptyNew?.enabled);
    assert.isTrue(acpEmptyNew?.opensMenu);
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
      cursor: 0,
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
      inputSummary: null,
      resultSummary: "Opened item",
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
        {
          op: "upsert_item",
          item: normalizeAssistantWorkspaceTranscriptItem(navigationReceipt),
        },
      ],
    };
  }

  type PiPublication = {
    owner: unknown;
    kind: string;
    payload: unknown;
    form?: "snapshot" | "delta";
  };

  function withPiChild(
    run: (
      child: ReturnType<typeof createPiChildHarness>,
      publish: (args: PiPublication) => void,
    ) => void,
  ) {
    const child = createPiChildHarness();
    try {
      let sequence = 0;
      const publish = (args: PiPublication) => {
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
      run(child, publish);
    } finally {
      child.dispose();
    }
  }

  it("merges a Pi echo by identity and allows the same question again", function () {
    withPiChild((child, publish) => {
      function send() {
        const input = child.replyInput() as HTMLTextAreaElement;
        input.value = "First question";
        input.dispatchEvent(
          new child.document.defaultView!.Event("input", { bubbles: true }),
        );
        (child.replyButton() as HTMLButtonElement).click();
      }
      send();
      const actions = () =>
        child.actions.filter((entry) => entry.action === "send-prompt");
      assert.lengthOf(actions(), 1);
      const transcript = child.document.querySelector(
        '[data-role="transcript"]',
      )!;
      const questions = () =>
        transcript.textContent!.split("First question").length - 1;
      assert.equal(questions(), 1);
      publish({
        owner: piOwner,
        kind: "owner-control",
        payload: {
          ...ownerControlPayload(),
          replySubmission: {
            actionId: actions()[0].actionId,
            phase: "accepted",
            transcriptItemId: "user-1",
            error: null,
            displayText: null,
          },
        },
      });
      publish({
        owner: piOwner,
        kind: "transcript",
        payload: readyTranscript(1, "Answer"),
        form: "snapshot",
      });
      assert.equal(questions(), 1);
      assert.match(transcript.textContent!, /First question[\s\S]*Answer/);
      send();
      assert.lengthOf(actions(), 2);
      assert.equal(questions(), 2);
    });
  });

  it("preserves non-transcript regions across a transcript stream and loading stream", function () {
    withPiChild((child, publish) => {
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
      assert.notInclude(
        child.document.body.textContent!,
        "call-zotero_open_item",
      );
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
    });
  });

  it("projects failure diagnostics and failureId into the details drawer action", async function () {
    const { projectAssistantWorkspacePanel } =
      await import("../../src/sidebar/assistantPanelModel.js");
    const summary =
      "The model does not support this parameter\nCheck the request parameters and model compatibility";
    const technical = "Error code · provider_http_error\nHTTP 400";
    const project = (failureId?: string) =>
      projectAssistantWorkspacePanel(
        {
          source: "pi-conversations",
          navigation: navigationPayload(),
          selection: {
            owner: piOwner,
            control: ownerControlPayload(),
            composer: composerPayload(),
            presentation: {
              ...presentationPayload(),
              notice: { tone: "danger", text: summary },
            },
            details: {
              ...detailsPayload(),
              actions: [...detailsPayload().actions, "open-diagnostics"],
              ...(failureId ? { failureId } : {}),
              sections: [
                ...detailsPayload().sections,
                {
                  sectionId: "diagnostics",
                  collapsed: true,
                  items: [
                    {
                      fieldId: "diagnostics",
                      value: technical,
                      format: "code",
                    },
                  ],
                },
              ],
            },
          },
        },
        {},
        { composerPlaceholder: "Ask Zotero Agent" },
      );
    const panel = project("failure-conv-1");
    assert.deepEqual(panel.context.notice, { tone: "danger", text: summary });
    const diagnostics = panel.drawers.details.find(
      (section: any) => section.id === "diagnostics",
    );
    assert.isOk(diagnostics);
    assert.isTrue(diagnostics.collapsible);
    assert.deepEqual(
      diagnostics.entries.map((entry: any) => [
        entry.id,
        entry.kind,
        entry.value,
      ]),
      [["diagnostics", "code", technical]],
    );
    assert.deepEqual(
      panel.actions.details.find(
        (item: any) => item.action === "open-diagnostics",
      )?.payload,
      { failureId: "failure-conv-1" },
    );
    assert.deepEqual(
      project().actions.details.find(
        (item: any) => item.action === "open-diagnostics",
      )?.payload,
      {},
    );
  });

  it("renders failure diagnostics and preserves managed regions across transcript streams", function () {
    withPiChild((child, publish) => {
      const summary =
        "The model does not support this parameter\nCheck the request parameters and model compatibility";
      const technical = "Error code · provider_http_error\nHTTP 400";
      publish({
        owner: piOwner,
        kind: "owner-presentation",
        payload: {
          ...presentationPayload(),
          notice: { tone: "danger", text: summary },
        },
      });
      publish({
        owner: piOwner,
        kind: "owner-details",
        payload: {
          ...detailsPayload(),
          failureId: "failure-conv-1",
          sections: [
            ...detailsPayload().sections,
            {
              sectionId: "diagnostics",
              collapsed: true,
              items: [
                { fieldId: "diagnostics", value: technical, format: "code" },
              ],
            },
          ],
        },
      });
      publish({ owner: piOwner, kind: "plan", payload: { items: [] } });
      publish({
        owner: piOwner,
        kind: "permission",
        payload: { request: null },
      });
      publish({
        owner: piOwner,
        kind: "transcript",
        payload: readyTranscript(1, "Answer"),
        form: "snapshot",
      });

      const banner = child.document.querySelector('[data-role="banner"]')!;
      assert.include(banner.textContent || "", summary);
      const details = child.document.querySelector(
        '[data-role="details-drawer"]',
      )!;
      assert.include(details.textContent || "", "provider_http_error");
      const diagnosticsSection = details.querySelector<HTMLDetailsElement>(
        'details[data-assistant-details-kind="diagnostics"]',
      );
      assert.isOk(diagnosticsSection);
      assert.isFalse(diagnosticsSection!.open);
      diagnosticsSection!.open = true;
      assert.isTrue(diagnosticsSection!.open);
      assert.isOk(
        details.querySelector('[data-assistant-details-copy="true"]'),
        "technical failure details reuse the existing copy entry",
      );
      const regions = regionElements(child.document);
      const baseline = captureRegionSubtrees(regions);
      publish({
        owner: piOwner,
        kind: "transcript",
        payload: streamingDelta(1, 2, " more"),
        form: "delta",
      });
      assertRegionSubtreesPreserved(regions, baseline);
    });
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

import { strict as assert } from "node:assert";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  installReadonlyZoteroPrefs,
  parseZoteroPrefs,
} from "../../src/modules/harness/prefsReadonly";
import {
  createAssistantReadonlyPublicationSession,
  type AssistantReadonlyEphemeralFixture,
} from "../../src/modules/harness/assistantReadonlyPublication";
import {
  assertAssistantWorkspacePublication,
  createAcpChatWorkspaceOwner,
  createAcpSkillsWorkspaceOwner,
  type AssistantWorkspaceOwner,
  type AssistantWorkspacePublication,
} from "../../src/modules/assistant/publication/assistantWorkspacePublication";
import {
  setDebugModeOverrideForTests,
  setWorkspacePublicationWireAssertOverrideForTests,
} from "../../src/modules/debugMode";
import type { AssistantElicitationForm } from "../../src/shared/assistantInteractionContract";
import type { AssistantReplySubmission } from "../../src/shared/assistantWireContract";

const CHAT_OWNER = createAcpChatWorkspaceOwner("acp-backend", "conv-owner");
const SKILLS_OWNER = createAcpSkillsWorkspaceOwner("run-owner");
const AUTH_SECRET = "auth-sentinel-3f61b9fd";
const FORM_SECRET = "form-sentinel-d520f7af";

function sqlJson(value: unknown) {
  return JSON.stringify(value).replace(/'/g, "''");
}

async function createFixture() {
  const dir = await mkdtemp(path.join(tmpdir(), "zs-assistant-publication-"));
  const dbPath = path.join(dir, "zotero-agents.db");
  const sqlite = await import("node:sqlite");
  const db = new sqlite.DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE plugin_task_requests (
      domain TEXT NOT NULL,
      request_id TEXT NOT NULL,
      backend_id TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL,
      PRIMARY KEY (domain, request_id)
    );
    CREATE TABLE plugin_task_rows (
      domain TEXT NOT NULL,
      scope TEXT NOT NULL,
      task_id TEXT NOT NULL,
      request_id TEXT NOT NULL DEFAULT '',
      backend_id TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL,
      PRIMARY KEY (domain, scope, task_id)
    );
    INSERT INTO plugin_task_requests VALUES (
      'acp',
      'frontend',
      'acp-backend',
      'connected',
      '2026-01-01T00:00:00.000Z',
      '${sqlJson({
        activeConversationId: "conv-owner",
        backendId: "acp-backend",
        sessions: [
          {
            conversationId: "conv-owner",
            title: "Owner fixture",
            backendId: "acp-backend",
          },
        ],
      })}'
    );
    INSERT INTO plugin_task_requests VALUES (
      'acp',
      'conv-owner',
      'acp-backend',
      'connected',
      '2026-01-01T00:01:00.000Z',
      '${sqlJson({
        conversationId: "conv-owner",
        conversationTitle: "Owner fixture",
        status: "connected",
        items: [{ id: "chat-item", role: "assistant", text: "Ready" }],
      })}'
    );
    INSERT INTO plugin_task_rows VALUES (
      'acp',
      'skill-runs',
      'run-owner',
      'run-owner',
      'acp-backend',
      'running',
      '2026-01-01T00:02:00.000Z',
      '${sqlJson({
        requestId: "run-owner",
        status: "running",
        backendId: "acp-backend",
        backendType: "acp",
        workflowId: "workflow-owner",
        workflowLabel: "Owner workflow",
        skillName: "Owner skill",
        skillId: "skill.owner",
        items: [{ id: "run-item", role: "assistant", text: "Running" }],
      })}'
    );
  `);
  db.close();
  return { dir, dbPath };
}

function ephemeralFixture(): AssistantReadonlyEphemeralFixture {
  const chatReply: AssistantReplySubmission = {
    actionId: "chat-submit-action",
    phase: "failed",
    transcriptItemId: null,
    error: "Readonly harness blocked the submission.",
    displayText: "Prepared chat reply",
  };
  const skillsReply: AssistantReplySubmission = {
    actionId: "skills-submit-action",
    phase: "submitting",
    transcriptItemId: "run-item",
    error: null,
    displayText: "Prepared skill reply",
    transcriptLinks: [
      {
        actionId: "skills-submit-action",
        transcriptItemId: "run-item",
      },
    ],
  };
  const chatForm: AssistantElicitationForm = {
    id: "chat-elicitation",
    agent: "owner-test-agent",
    message: "Complete the owner fixture",
    fields: [
      {
        id: "api_key",
        title: "API key",
        type: "string",
        required: true,
        defaultValue: AUTH_SECRET,
      },
    ],
  };
  const skillsForm: AssistantElicitationForm = {
    id: "skills-elicitation",
    agent: "owner-test-agent",
    message: "Choose a fixture value",
    fields: [
      {
        id: "password",
        title: "Password",
        type: "string",
        required: true,
        defaultValue: FORM_SECRET,
      },
    ],
  };
  return {
    controls: [
      {
        owner: CHAT_OWNER,
        replySubmission: chatReply,
        elicitation: chatForm,
      },
      {
        owner: SKILLS_OWNER,
        replySubmission: skillsReply,
        elicitation: skillsForm,
      },
    ],
  };
}

function installHarnessPrefs() {
  const previousPrefs = (globalThis as any).Zotero?.Prefs;
  const values = parseZoteroPrefs(`
    user_pref("extensions.zotero.zotero-skills.backendsConfigJson", "{\\"backends\\":[{\\"id\\":\\"acp-backend\\",\\"type\\":\\"acp\\",\\"displayName\\":\\"ACP Backend\\"}]}");
  `);
  installReadonlyZoteroPrefs({
    values,
    get(key: string) {
      return values[key];
    },
  });
  return () => {
    (globalThis as any).Zotero.Prefs = previousPrefs;
  };
}

function ownerControl(
  publications: AssistantWorkspacePublication[],
  owner: AssistantWorkspaceOwner,
) {
  return publications.find(
    (publication) =>
      publication.publicationKind === "owner-control" &&
      publication.owner.source === owner.source &&
      publication.owner.ownerKey === owner.ownerKey,
  );
}

function hasOwn(value: object, key: string) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function assertNoSentinel(value: unknown, sentinel: string, label: string) {
  const serialized = JSON.stringify(value);
  assert.equal(
    serialized.includes(sentinel),
    false,
    `${label} leaked ${sentinel}`,
  );
}

function assertValidPublications(
  publications: AssistantWorkspacePublication[],
) {
  for (const publication of publications) {
    assertAssistantWorkspacePublication(publication);
  }
}

async function withSession<T>(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  ephemeralFixtureValue: AssistantReadonlyEphemeralFixture | undefined,
  run: (
    session: Awaited<
      ReturnType<typeof createAssistantReadonlyPublicationSession>
    >,
  ) => Promise<T>,
) {
  const restorePrefs = installHarnessPrefs();
  setDebugModeOverrideForTests(true);
  setWorkspacePublicationWireAssertOverrideForTests(true);
  const session = await createAssistantReadonlyPublicationSession({
    pluginDbPath: fixture.dbPath,
    ephemeralFixture: ephemeralFixtureValue,
  });
  try {
    return await run(session);
  } finally {
    session.close();
    setWorkspacePublicationWireAssertOverrideForTests(undefined);
    setDebugModeOverrideForTests();
    restorePrefs();
  }
}

describe("Assistant readonly publication owner-control fixtures", function () {
  it("uses only the real readonly snapshot when no ephemeral fixture is supplied", async function () {
    const fixture = await createFixture();
    try {
      await withSession(fixture, undefined, async (session) => {
        const result = await session.bootstrap();
        assertValidPublications(result.publications);
        for (const owner of [CHAT_OWNER, SKILLS_OWNER]) {
          const publication = ownerControl(result.publications, owner);
          assert.ok(publication, `missing owner-control for ${owner.ownerKey}`);
          assert.equal((publication.payload as any).replySubmission, null);
          assert.equal(
            hasOwn(publication.payload as object, "elicitation"),
            false,
          );
        }
      });
    } finally {
      await rm(fixture.dir, { recursive: true, force: true });
    }
  });

  it("projects isolated ACP reply and elicitation controls through the real publication runtime", async function () {
    const fixture = await createFixture();
    const ephemeral = ephemeralFixture();
    const fixtureBefore = JSON.stringify(ephemeral);
    try {
      await withSession(fixture, ephemeral, async (session) => {
        const result = await session.bootstrap();
        assertValidPublications(result.publications);
        assertNoSentinel(
          result.publications,
          AUTH_SECRET,
          "publication bootstrap",
        );
        assertNoSentinel(
          result.publications,
          FORM_SECRET,
          "publication bootstrap",
        );

        const chat = ownerControl(result.publications, CHAT_OWNER);
        const skills = ownerControl(result.publications, SKILLS_OWNER);
        assert.ok(chat);
        assert.ok(skills);
        assert.equal(
          (chat.payload as any).replySubmission.actionId,
          "chat-submit-action",
        );
        assert.equal(
          (skills.payload as any).replySubmission.actionId,
          "skills-submit-action",
        );
        assert.equal((chat.payload as any).elicitation.id, "chat-elicitation");
        assert.equal(
          (skills.payload as any).elicitation.id,
          "skills-elicitation",
        );
        assert.equal(
          (skills.payload as any).elicitation.fields[0].defaultValue,
          "[redacted]",
        );
        assert.notEqual(
          (chat.payload as any).replySubmission,
          (skills.payload as any).replySubmission,
        );

        const fresh = await session.bootstrap();
        assertValidPublications(fresh.publications);
        const freshChat = ownerControl(fresh.publications, CHAT_OWNER);
        assert.ok(freshChat);
        assert.notEqual(
          (freshChat.payload as any).replySubmission,
          (chat.payload as any).replySubmission,
        );
        assert.equal(JSON.stringify(ephemeral), fixtureBefore);
      });
    } finally {
      await rm(fixture.dir, { recursive: true, force: true });
    }
  });

  it("logs write submissions as redacted mock actions without changing fixture or database state", async function () {
    const fixture = await createFixture();
    const ephemeral = ephemeralFixture();
    try {
      await withSession(fixture, ephemeral, async (session) => {
        await session.bootstrap();
        const beforeMtime = (await stat(fixture.dbPath)).mtimeMs;
        const beforeFixture = JSON.stringify(ephemeral);

        const submittedInput = {
          message: "Visible prompt",
          password: AUTH_SECRET,
          nested: { authorization: AUTH_SECRET },
        };
        const submittedInputBefore = JSON.stringify(submittedInput);
        const resolved = await session.handleMessage({
          type: "assistant-workspace:child-action",
          payload: {
            source: "acp-chat",
            action: "resolve-elicitation",
            owner: CHAT_OWNER,
            payload: {
              elicitationId: "chat-elicitation",
              outcome: "accepted",
              content: {
                arbitrary_field_name: FORM_SECRET,
                password: AUTH_SECRET,
              },
            },
          },
        });
        assert.equal(resolved.mockAction?.action, "resolve-elicitation");
        assert.equal(
          (resolved.mockAction?.payload as any).content,
          "[redacted]",
        );
        assertNoSentinel(
          resolved,
          AUTH_SECRET,
          "resolve-elicitation mock action",
        );
        assertNoSentinel(
          resolved,
          FORM_SECRET,
          "resolve-elicitation mock action",
        );
        assert.deepEqual(resolved.publications, []);

        const prompted = await session.handleMessage({
          type: "assistant-workspace:child-action",
          payload: {
            source: "acp-chat",
            action: "send-prompt",
            owner: CHAT_OWNER,
            payload: submittedInput,
          },
        });
        assert.equal(prompted.mockAction?.action, "send-prompt");
        assert.equal(
          (prompted.mockAction?.payload as any).message,
          "Visible prompt",
        );
        assertNoSentinel(prompted, AUTH_SECRET, "send-prompt mock action");
        assert.equal(JSON.stringify(submittedInput), submittedInputBefore);

        const skillsAuthReply = await session.handleMessage({
          type: "assistant-workspace:child-action",
          payload: {
            source: "acp-skills",
            action: "reply-run",
            owner: SKILLS_OWNER,
            payload: {
              replyText: AUTH_SECRET,
              mode: "auth",
              submission: { code: AUTH_SECRET },
              selection: {
                methodId: "device-code",
                password: AUTH_SECRET,
                nested: { token: AUTH_SECRET },
              },
            },
          },
        });
        assert.equal(skillsAuthReply.mockAction?.action, "reply-run");
        assertNoSentinel(skillsAuthReply, AUTH_SECRET, "reply-run mock action");

        const shell = await session.handleMessage({
          type: "assistant-workspace:action",
          payload: {
            action: "authenticate",
            methodId: "oauth",
            credential: AUTH_SECRET,
            nested: { accessToken: AUTH_SECRET },
          },
        });
        assert.equal(shell.mockAction?.action, "authenticate");
        assert.equal((shell.mockAction?.payload as any).methodId, "oauth");
        assertNoSentinel(shell, AUTH_SECRET, "shell mock action");

        const reboot = await session.bootstrap();
        assertValidPublications(reboot.publications);
        const chat = ownerControl(reboot.publications, CHAT_OWNER);
        const skills = ownerControl(reboot.publications, SKILLS_OWNER);
        assert.ok(chat);
        assert.ok(skills);
        assert.equal(
          (chat.payload as any).replySubmission.actionId,
          "chat-submit-action",
        );
        assert.equal(
          (skills.payload as any).replySubmission.actionId,
          "skills-submit-action",
        );
        assert.equal(JSON.stringify(ephemeral), beforeFixture);
        assert.equal((await stat(fixture.dbPath)).mtimeMs, beforeMtime);
      });
    } finally {
      await rm(fixture.dir, { recursive: true, force: true });
    }
  });
});

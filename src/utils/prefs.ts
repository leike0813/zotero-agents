import { config } from "../../package.json";

type BasePluginPrefsMap = _ZoteroTypes.Prefs["PluginPrefsMap"];
type PluginPrefsMap = BasePluginPrefsMap & {
  backendsConfigJson: string;
  piProviderConfigurationJson: string;
  piCredentialEncryptedJson: string;
  piMcpSourceRegistryJson: string;
  piWebSourcesJson: string;
  piFakeIpCompatibility: boolean;
  workflowSettingsJson: string;
  taskDashboardHistoryJson: string;
  runtimeLogsJson: string;
  skillRunnerModelCacheJson: string;
  skillRunnerDeferredTasksJson: string;
  skillRunnerRequestLedgerJson: string;
  skillRunnerSkillDisplayRegistryJson: string;
  skillRunnerRuntimeFeedUrl: string;
  skillRunnerRuntimeFeedFallbackUrl: string;
  skillRunnerRuntimeFeedCacheJson: string;
  skillRunnerLocalRuntimeVersion: string;
  skillRunnerLocalRuntimeStateJson: string;
  tagVocabularyStagedJson: string;
  literatureMigrationOnboardingMarkerJson: string;
  seenReleaseAnnouncementsJson: string;
  firstAnnouncementVersion: string;
  collectSkillRunFeedbackEnabled: boolean;
  markdownReaderEnabled: boolean;
  assistantExecutionDisplayMode: string;
  assistantStreamingRenderEnabled: boolean;
  assistantTranscriptPaginationVirtualizationEnabled: boolean;
  workflowDir: string;
  skillDir: string;
  contentFeedChannel: string;
  contentStableFeedUrl: string;
  contentStableFeedMirrorUrl: string;
  contentBetaFeedUrl: string;
  contentBetaFeedMirrorUrl: string;
  contentDevFeedUrl: string;
  contentDevFeedMirrorUrl: string;
  contentKnownPublicationsJson: string;
  runtimeRoot: string;
  hostBridgeLanEnabled: boolean;
  hostBridgePinPortEnabled: boolean;
  hostBridgePinnedPort: number;
  hostBridgeToken: string;
  hostBridgeTokenCreatedAt: string;
  hostBridgeTokenRotatedAt: string;
  hostBridgeAdvertisedHost: string;
  hostBridgeMasterTokenEncryptedJson: string;
  hostBridgeMasterTokenMasked: string;
  hostBridgeMasterTokenUpdatedAt: string;
  hostBridgeTaskCredentialsJson: string;
  hostBridgeExternalCredentialsJson: string;
  hostBridgeMasterTokenKeyMaterial: string;
  hostBridgeDisableWriteApproval: boolean;
  "hostBridgeCli.installPrompt.dismissedIdentity": string;
  "mcpServer.enabled": boolean;
  synthesisWebDavSyncEnabled: boolean;
  synthesisWebDavSyncBaseUrl: string;
  synthesisWebDavSyncRemotePath: string;
  synthesisWebDavSyncUsername: string;
  synthesisWebDavSyncCredentialEncryptedJson: string;
  synthesisWebDavSyncCredentialMasked: string;
  synthesisWebDavSyncCredentialUpdatedAt: string;
  synthesisWebDavSyncAutoSyncEnabled: boolean;
  synthesisWebDavSyncAutoRetryEnabled: boolean;
  synthesisWebDavSyncConnectionTestJson: string;
};

const PREFS_PREFIX = config.prefsPrefix;

export function getPrefName<K extends keyof PluginPrefsMap>(key: K) {
  return `${PREFS_PREFIX}.${key}`;
}

/**
 * Get preference value.
 * Wrapper of `Zotero.Prefs.get`.
 * @param key
 */
export function getPref<K extends keyof PluginPrefsMap>(key: K) {
  return Zotero.Prefs.get(getPrefName(key), true) as PluginPrefsMap[K];
}

/**
 * Set preference value.
 * Wrapper of `Zotero.Prefs.set`.
 * @param key
 * @param value
 */
export function setPref<K extends keyof PluginPrefsMap>(
  key: K,
  value: PluginPrefsMap[K],
) {
  return Zotero.Prefs.set(getPrefName(key), value, true);
}

/**
 * Clear preference value.
 * Wrapper of `Zotero.Prefs.clear`.
 * @param key
 */
export function clearPref(key: string) {
  return Zotero.Prefs.clear(`${PREFS_PREFIX}.${key}`, true);
}

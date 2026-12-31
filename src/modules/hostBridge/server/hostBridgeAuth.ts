import { getPref, setPref } from "../../../utils/prefs";
import { timingSafeEqualString } from "../../../utils/timingSafeEqual";
import { sha256PrefixedHex } from "../../../utils/sha256";
import { parseHostBridgePermissionScope } from "../permissions/hostBridgePermissionManager";

const TOKEN_BYTES = 24;
const MASK_PREFIX = 6;
const MASK_SUFFIX = 4;
const MASTER_TOKEN_SCHEMA_ID = "host_bridge.master_token";
const MASTER_TOKEN_SCHEMA_VERSION = "1.0.0";
const MASTER_KEY_BYTES = 32;
const MASTER_PBKDF2_ITERATIONS = 100000;
type TaskCredentialRecord = { binding: string; owner: string };

function taskCredentials(): Record<string, TaskCredentialRecord> {
  const saved: unknown = JSON.parse(
    String(getPref("hostBridgeTaskCredentialsJson") || "{}"),
  );
  if (!saved || typeof saved !== "object" || Array.isArray(saved))
    throw new Error("Invalid Host Bridge task credential store");
  return saved as Record<string, TaskCredentialRecord>;
}

async function credentialDigest(value: string) {
  const digest = await sha256PrefixedHex(textEncoder().encode(value));
  if (!digest) throw new Error("Host Bridge credential digest unavailable");
  return digest;
}

async function taskScopeBinding(scope: unknown, key: string) {
  const parsed = parseHostBridgePermissionScope(scope);
  if (
    !parsed ||
    !["acp-skill-run", "skillrunner-run", "acp-chat"].includes(parsed.kind) ||
    !(parsed.frontendScopeId || parsed.requestId || parsed.runId)
  )
    throw new Error("Host Bridge task identity is required");
  return {
    owner: JSON.stringify([
      parsed.kind,
      parsed.frontendScopeId || parsed.requestId || parsed.runId,
    ]),
    binding: await credentialDigest(JSON.stringify([key, parsed])),
  };
}

export async function issueHostBridgeTaskCredential(
  scope: unknown,
  _endpoint: string,
  key = getHostBridgeToken(),
  executionOnly = false,
) {
  const token =
    (executionOnly ? "zbrw1." : "zbrt1.") + generateHostBridgeToken();
  const [digest, record] = await Promise.all([
    credentialDigest(token),
    taskScopeBinding(scope, key),
  ]);
  const active = taskCredentials();
  active[digest] = record;
  setPref("hostBridgeTaskCredentialsJson", JSON.stringify(active));
  return token;
}

export async function revokeHostBridgeTaskCredential(token: string) {
  const digest = await credentialDigest(token);
  const active = taskCredentials();
  delete active[digest];
  setPref("hostBridgeTaskCredentialsJson", JSON.stringify(active));
}

export function revokeHostBridgeTaskCredentialsForOwner(
  kind: string,
  id: string,
) {
  const owner = JSON.stringify([kind, id]);
  const active = taskCredentials();
  let changed = false;
  for (const [digest, record] of Object.entries(active)) {
    if (record?.owner !== owner) continue;
    delete active[digest];
    changed = true;
  }
  if (changed) setPref("hostBridgeTaskCredentialsJson", JSON.stringify(active));
}

export function isHostBridgeTaskCredential(token: string) {
  return /^zbr[tw]1\.[0-9a-f]{48}$/.test(token);
}

function externalCredentials(): Record<string, string> {
  const saved = JSON.parse(
    String(getPref("hostBridgeExternalCredentialsJson") || "{}"),
  );
  if (!saved || typeof saved !== "object" || Array.isArray(saved))
    throw new Error("Invalid external connection store");
  return saved;
}

export function isHostBridgeExternalCredential(token: string) {
  return /^zbre1\.[0-9a-f]{48}$/.test(token);
}

export async function issueHostBridgeExternalCredential(label: string) {
  if (!label.trim() || label.length > 128)
    throw new Error("Expected a connection name");
  const token = "zbre1." + generateHostBridgeToken();
  const id = await credentialDigest(token);
  setPref(
    "hostBridgeExternalCredentialsJson",
    JSON.stringify({ ...externalCredentials(), [id]: label.trim() }),
  );
  return { id, token };
}

export function listHostBridgeExternalCredentials() {
  return Object.entries(externalCredentials()).map(([id, label]) => ({
    id,
    label,
  }));
}

export function revokeHostBridgeExternalCredential(id: string) {
  const saved = externalCredentials();
  delete saved[id];
  setPref("hostBridgeExternalCredentialsJson", JSON.stringify(saved));
}

export async function isHostBridgeExternalCredentialValid(token: string) {
  if (!isHostBridgeExternalCredential(token)) return false;
  const id = await credentialDigest(token);
  return Object.hasOwn(externalCredentials(), id);
}

export async function isHostBridgeTaskCredentialBound(
  token: string,
  scope: unknown,
  key = getHostBridgeToken(),
) {
  if (!isHostBridgeTaskCredential(token)) return false;
  try {
    const [digest, expected] = await Promise.all([
      credentialDigest(token),
      taskScopeBinding(scope, key),
    ]);
    const active = taskCredentials()[digest];
    return (
      active?.binding === expected.binding && active.owner === expected.owner
    );
  } catch {
    return false;
  }
}

type HostBridgeMasterTokenEnvelope = {
  schema_id: typeof MASTER_TOKEN_SCHEMA_ID;
  schema_version: typeof MASTER_TOKEN_SCHEMA_VERSION;
  algorithm: "AES-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  created_at: string;
};

export type HostBridgeMasterTokenReadResult =
  | {
      ok: true;
      token: string;
      tokenMasked: string;
      updatedAt: string;
    }
  | {
      ok: false;
      code:
        | "host_bridge_master_token_missing"
        | "host_bridge_master_token_crypto_unavailable"
        | "host_bridge_master_token_decrypt_failed";
      message: string;
    };

function nowIso() {
  return new Date().toISOString();
}

export function generateHostBridgeToken() {
  const cryptoLike = (globalThis as { crypto?: Crypto }).crypto;
  if (!cryptoLike?.getRandomValues) {
    throw new Error(
      "Secure random source is unavailable for Host Bridge token generation",
    );
  }
  const bytes = new Uint8Array(TOKEN_BYTES);
  cryptoLike.getRandomValues(bytes);
  return Array.from(bytes)
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes)
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function cryptoLike() {
  return (globalThis as { crypto?: Crypto }).crypto;
}

function textEncoder() {
  return new TextEncoder();
}

function bytesToBase64(bytes: Uint8Array) {
  const runtime = globalThis as {
    btoa?: (input: string) => string;
    Buffer?: {
      from: (
        input: Uint8Array | string,
        encoding?: string,
      ) => { toString: (encoding?: string) => string };
    };
  };
  if (typeof runtime.btoa === "function") {
    let binary = "";
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return runtime.btoa(binary);
  }
  if (runtime.Buffer) {
    return runtime.Buffer.from(bytes).toString("base64");
  }
  throw new Error("base64 encoder unavailable");
}

function base64ToBytes(input: string) {
  const runtime = globalThis as {
    atob?: (input: string) => string;
    Buffer?: { from: (input: string, encoding?: string) => Uint8Array };
  };
  if (typeof runtime.atob === "function") {
    const binary = runtime.atob(input);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  }
  if (runtime.Buffer) {
    return Uint8Array.from(runtime.Buffer.from(input, "base64"));
  }
  throw new Error("base64 decoder unavailable");
}

export function redactHostBridgeToken(token: string) {
  const normalized = String(token || "").trim();
  if (!normalized) {
    return "";
  }
  if (normalized.length <= MASK_PREFIX + MASK_SUFFIX) {
    return "****";
  }
  return `${normalized.slice(0, MASK_PREFIX)}...${normalized.slice(-MASK_SUFFIX)}`;
}

function getOrCreateMasterKeyMaterial() {
  const existing = String(
    getPref("hostBridgeMasterTokenKeyMaterial") || "",
  ).trim();
  if (existing) {
    return existing;
  }
  const crypto = cryptoLike();
  if (!crypto?.getRandomValues) {
    throw new Error(
      "Secure random source is unavailable for Host Bridge master token key generation",
    );
  }
  const bytes = new Uint8Array(MASTER_KEY_BYTES);
  crypto.getRandomValues(bytes);
  const material = bytesToHex(bytes);
  setPref("hostBridgeMasterTokenKeyMaterial", material);
  return material;
}

async function deriveMasterTokenKey(
  salt: Uint8Array<ArrayBuffer>,
  keyMaterial = getOrCreateMasterKeyMaterial(),
) {
  const crypto = cryptoLike();
  if (!crypto?.subtle || !crypto.getRandomValues) {
    throw new Error("WebCrypto AES-GCM is unavailable");
  }
  const material = await crypto.subtle.importKey(
    "raw",
    textEncoder().encode(keyMaterial),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: MASTER_PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function getHostBridgeToken() {
  const existing = String(getPref("hostBridgeToken") || "").trim();
  if (existing) {
    return existing;
  }
  const token = generateHostBridgeToken();
  const createdAt = nowIso();
  setPref("hostBridgeToken", token);
  setPref("hostBridgeTokenCreatedAt", createdAt);
  setPref("hostBridgeTokenRotatedAt", "");
  return token;
}

export function getHostBridgeMasterTokenStatus() {
  return {
    configured: Boolean(
      String(getPref("hostBridgeMasterTokenEncryptedJson") || "").trim(),
    ),
    tokenMasked: String(getPref("hostBridgeMasterTokenMasked") || "").trim(),
    updatedAt: String(getPref("hostBridgeMasterTokenUpdatedAt") || "").trim(),
  };
}

export async function rotateHostBridgeMasterToken() {
  const crypto = cryptoLike();
  if (!crypto?.subtle || !crypto.getRandomValues) {
    throw new Error("WebCrypto AES-GCM is unavailable");
  }
  const token = generateHostBridgeToken();
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);
  const key = await deriveMasterTokenKey(salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    textEncoder().encode(token),
  );
  const timestamp = nowIso();
  const envelope: HostBridgeMasterTokenEnvelope = {
    schema_id: MASTER_TOKEN_SCHEMA_ID,
    schema_version: MASTER_TOKEN_SCHEMA_VERSION,
    algorithm: "AES-GCM",
    kdf: "PBKDF2-SHA256",
    iterations: MASTER_PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    created_at: timestamp,
  };
  const tokenMasked = redactHostBridgeToken(token);
  setPref("hostBridgeMasterTokenEncryptedJson", JSON.stringify(envelope));
  setPref("hostBridgeMasterTokenMasked", tokenMasked);
  setPref("hostBridgeMasterTokenUpdatedAt", timestamp);
  return {
    token,
    tokenMasked,
    rotatedAt: timestamp,
  };
}

let masterTokenReadCache:
  | {
      key: string;
      result: Promise<HostBridgeMasterTokenReadResult>;
    }
  | undefined;

export async function readHostBridgeMasterToken(): Promise<HostBridgeMasterTokenReadResult> {
  const raw = String(
    getPref("hostBridgeMasterTokenEncryptedJson") || "",
  ).trim();
  if (!raw) {
    return {
      ok: false,
      code: "host_bridge_master_token_missing",
      message: "Host Bridge master token is not configured.",
    };
  }
  const crypto = cryptoLike();
  if (!crypto?.subtle) {
    return {
      ok: false,
      code: "host_bridge_master_token_crypto_unavailable",
      message: "WebCrypto AES-GCM is unavailable.",
    };
  }
  const keyMaterial = getOrCreateMasterKeyMaterial();
  const cacheKey = `${raw}\n${keyMaterial}`;
  if (masterTokenReadCache?.key === cacheKey) {
    return masterTokenReadCache.result;
  }
  const result = (async (): Promise<HostBridgeMasterTokenReadResult> => {
    try {
      const envelope = JSON.parse(raw) as HostBridgeMasterTokenEnvelope;
      if (
        envelope.schema_id !== MASTER_TOKEN_SCHEMA_ID ||
        envelope.schema_version !== MASTER_TOKEN_SCHEMA_VERSION ||
        envelope.algorithm !== "AES-GCM"
      ) {
        throw new Error("unsupported master token envelope");
      }
      const key = await deriveMasterTokenKey(
        base64ToBytes(envelope.salt),
        keyMaterial,
      );
      const plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: base64ToBytes(envelope.iv) },
        key,
        base64ToBytes(envelope.ciphertext),
      );
      const token = new TextDecoder().decode(plaintext);
      return {
        ok: true,
        token,
        tokenMasked: redactHostBridgeToken(token),
        updatedAt: String(
          getPref("hostBridgeMasterTokenUpdatedAt") ||
            envelope.created_at ||
            "",
        ),
      };
    } catch {
      return {
        ok: false,
        code: "host_bridge_master_token_decrypt_failed",
        message: "Host Bridge master token could not be decrypted.",
      };
    }
  })();
  masterTokenReadCache = { key: cacheKey, result };
  return result;
}

export function rotateHostBridgeToken() {
  const token = generateHostBridgeToken();
  const now = nowIso();
  if (!String(getPref("hostBridgeTokenCreatedAt") || "").trim()) {
    setPref("hostBridgeTokenCreatedAt", now);
  }
  setPref("hostBridgeToken", token);
  setPref("hostBridgeTokenRotatedAt", now);
  return {
    token,
    tokenMasked: redactHostBridgeToken(token),
    rotatedAt: now,
  };
}

export function readHostBridgeBearer(headers: Record<string, string>) {
  const authorization = String(headers.authorization || "").trim();
  const prefix = "Bearer ";
  return authorization.startsWith(prefix)
    ? authorization.slice(prefix.length).trim()
    : "";
}

export async function isHostBridgeAuthorizationValid(
  headers: Record<string, string>,
  expectedToken = getHostBridgeToken(),
) {
  const token = readHostBridgeBearer(headers);
  if (!token) {
    return false;
  }
  if (timingSafeEqualString(token, expectedToken)) {
    return true;
  }
  const masterToken = await readHostBridgeMasterToken();
  return masterToken.ok && timingSafeEqualString(token, masterToken.token);
}

export async function isHostBridgeRequestAuthorizationValid(
  headers: Record<string, string>,
  expectedToken = getHostBridgeToken(),
) {
  const token = readHostBridgeBearer(headers);
  if (isHostBridgeExternalCredential(token))
    return (
      !headers["x-zotero-bridge-scope"] &&
      isHostBridgeExternalCredentialValid(token)
    );
  if (!isHostBridgeTaskCredential(token))
    return isHostBridgeAuthorizationValid(headers, expectedToken);
  const scope = String(headers["x-zotero-bridge-scope"] || "").trim();
  if (!scope) return false;
  try {
    return isHostBridgeTaskCredentialBound(
      token,
      JSON.parse(scope),
      expectedToken,
    );
  } catch {
    return false;
  }
}

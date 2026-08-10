import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { AuthMode } from "../../types/provider";
import { PRESET_PROVIDERS } from "../../types/provider";
import { toErrorMessage } from "../../utils/error";
import * as CopilotAuth from "../../core/auth/CopilotAuth";
import * as CodexAuth from "../../core/auth/CodexAuth";
import { NULL_WIN } from "./prefUtils";

// ---------- Private state ----------

const copilotLoginCancelled = { value: false };
const codexLoginCancelled = { value: false };

// ---------- Auth helpers ----------

export function getProviderAuthMode(providerId?: string): AuthMode {
  if (!providerId || providerId === "__custom__") return "api_key";
  const provider = ConfigManager.getProvider(providerId);
  if (provider?.authMode) return provider.authMode;
  // Also check preset data for unconfigured providers
  const preset = PRESET_PROVIDERS.find(p => p.id === providerId);
  return preset?.authMode || "api_key";
}

export function isProviderOAuthActive(provider: { authMode?: string }): boolean {
  if (provider.authMode === "copilot_auth") return CopilotAuth.isCopilotLoggedIn();
  if (provider.authMode === "codex_auth") return CodexAuth.isCodexLoggedIn();
  return false;
}

export function updateAuthSectionVisibility(doc: Document, authMode: AuthMode) {
  const apiKeyLabel = doc.getElementById("leadero-provider-apikey-label") as HTMLElement | null;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLElement | null;
  const authSection = doc.getElementById("leadero-provider-auth-section") as HTMLElement | null;
  const loginBtn = doc.getElementById("leadero-auth-login-btn") as HTMLElement | null;
  const logoutBtn = doc.getElementById("leadero-auth-logout-btn") as HTMLElement | null;
  const statusEl = doc.getElementById("leadero-auth-status") as HTMLElement | null;

  if (authMode === "copilot_auth") {
    if (apiKeyLabel) apiKeyLabel.style.display = "none";
    if (apiKeyInput) apiKeyInput.style.display = "none";
    if (authSection) authSection.style.display = "";
    if (loginBtn) loginBtn.style.display = CopilotAuth.isCopilotLoggedIn() ? "none" : "";
    if (logoutBtn) logoutBtn.style.display = CopilotAuth.isCopilotLoggedIn() ? "" : "none";
    if (statusEl) {
      if (CopilotAuth.isCopilotLoggedIn()) {
        statusEl.textContent = getString("pref-copilot-connected");
        fetchAndShowCopilotModels(doc, statusEl);
      } else {
        statusEl.textContent = getString("pref-copilot-not-logged-in");
      }
    }
  } else if (authMode === "codex_auth") {
    if (apiKeyLabel) apiKeyLabel.style.display = "none";
    if (apiKeyInput) apiKeyInput.style.display = "none";
    if (authSection) authSection.style.display = "";
    if (loginBtn) loginBtn.style.display = CodexAuth.isCodexLoggedIn() ? "none" : "";
    if (logoutBtn) logoutBtn.style.display = CodexAuth.isCodexLoggedIn() ? "" : "none";
    if (statusEl) statusEl.textContent = CodexAuth.isCodexLoggedIn()
      ? getString("pref-codex-connected")
      : getString("pref-codex-not-logged-in");
  } else {
    if (apiKeyLabel) apiKeyLabel.style.display = "";
    if (apiKeyInput) apiKeyInput.style.display = "";
    if (authSection) authSection.style.display = "none";
  }
}

// ---------- Generic OAuth login / logout (Copilot & Codex share ~90% logic) ----------

/** Discriminated device-flow payload — Copilot uses device_code, Codex uses device_auth_id+user_code. */
type DevicePollArgs =
  | { deviceCode: string; interval: number; expiresIn: number; cancelled: { value: boolean } }
  | { deviceAuthId: string; userCode: string; interval: number; expiresIn: number; cancelled: { value: boolean } };

interface OAuthLoginConfig {
  /** Auth module with the same surface as CopilotAuth / CodexAuth. */
  authModule: {
    startDeviceFlow(): Promise<any>;
    pollDeviceAuth(args: DevicePollArgs): Promise<any>;
  };
  /** Window title for prompts (e.g. "GitHub Copilot"). */
  windowTitle: string;
  /** Ref-cancellation flag shared with pollDeviceAuth. */
  cancelled: { value: boolean };
  /** Build the poll args from the device flow response + cancelled flag. */
  buildPollArgs: (device: any, cancelled: { value: boolean }) => DevicePollArgs;
  /** After poll succeeds, finalize tokens (e.g. store token + fetch JWT, or just fetch access token). */
  finalizeAuth: (pollResult: any) => Promise<void>;
  /** AuthMode for re-rendering the UI after success. */
  authMode: AuthMode;
  /** i18n key prefix without the leading "pref-", e.g. "copilot" or "codex". */
  i18nPrefix: "copilot" | "codex";
}

/** Generic device-flow OAuth login. Used by both Copilot and Codex. */
async function handleOAuthLogin(doc: Document, cfg: OAuthLoginConfig) {
  cfg.cancelled.value = false;
  const statusEl = doc.getElementById("leadero-auth-status") as HTMLElement | null;
  const p = cfg.i18nPrefix;

  try {
    if (statusEl) statusEl.textContent = getString(`pref-${p}-starting`);
    const device = await cfg.authModule.startDeviceFlow();

    // Open authorization URL in default browser
    try {
      Zotero.launchURL(device.verification_uri);
    } catch (_) {
      // Browser launch failed — show URL for manual copy
      Services.prompt.alert(NULL_WIN, cfg.windowTitle,
        getString("pref-browser-open-failed", { args: { url: device.verification_uri } }));
    }

    const ok = Services.prompt.confirm(
      NULL_WIN, cfg.windowTitle,
      getString(`pref-${p}-device-code`, { args: { code: device.user_code } }),
    );
    if (!ok) {
      cfg.cancelled.value = true;
      if (statusEl) statusEl.textContent = getString(`pref-${p}-not-logged-in`);
      return;
    }

    if (statusEl) statusEl.textContent = getString(`pref-${p}-polling`);
    const pollResult = await cfg.authModule.pollDeviceAuth(cfg.buildPollArgs(device, cfg.cancelled));
    await cfg.finalizeAuth(pollResult);

    // Update UI
    updateAuthSectionVisibility(doc, cfg.authMode);
  } catch (e: any) {
    const msg = toErrorMessage(e);
    if (statusEl) statusEl.textContent = msg;
    Services.prompt.alert(NULL_WIN, cfg.windowTitle,
      getString(`pref-${p}-login-failed`, { args: { error: msg } }));
  }
}

// ---------- Copilot login / logout ----------

export async function handleCopilotLogin(doc: Document) {
  await handleOAuthLogin(doc, {
    authModule: CopilotAuth,
    windowTitle: "GitHub Copilot",
    cancelled: copilotLoginCancelled,
    buildPollArgs: (device, cancelled) => ({
      deviceCode: device.device_code,
      interval: device.interval,
      expiresIn: device.expires_in,
      cancelled,
    }),
    finalizeAuth: async (githubToken) => {
      CopilotAuth.setStoredGithubToken(githubToken);
      // Verify: fetch JWT
      await CopilotAuth.getValidJwt();
    },
    authMode: "copilot_auth",
    i18nPrefix: "copilot",
  });
}

export function handleCopilotLogout(doc: Document) {
  const confirmed = Services.prompt.confirm(NULL_WIN, "GitHub Copilot",
    getString("pref-copilot-logout-confirm"));
  if (!confirmed) return;
  CopilotAuth.clearStoredGithubToken();
  CopilotAuth.clearJwtCache();
  updateAuthSectionVisibility(doc, "copilot_auth");
}

// ---------- Codex login / logout ----------

export async function handleCodexLogin(doc: Document) {
  await handleOAuthLogin(doc, {
    authModule: CodexAuth,
    windowTitle: "Codex (ChatGPT)",
    cancelled: codexLoginCancelled,
    buildPollArgs: (device, cancelled) => ({
      deviceAuthId: device.device_auth_id,
      userCode: device.user_code,
      interval: device.interval,
      expiresIn: device.expires_in,
      cancelled,
    }),
    finalizeAuth: async () => {
      // Verify: get access token
      await CodexAuth.getValidAccessToken();
    },
    authMode: "codex_auth",
    i18nPrefix: "codex",
  });
}

export function handleCodexLogout(doc: Document) {
  const confirmed = Services.prompt.confirm(NULL_WIN, "Codex (ChatGPT)",
    getString("pref-codex-logout-confirm"));
  if (!confirmed) return;
  CodexAuth.clearStoredTokens();
  CodexAuth.clearTokenCache();
  updateAuthSectionVisibility(doc, "codex_auth");
}

// ---------- Private: fetch Copilot model list after login ----------

async function fetchAndShowCopilotModels(doc: Document, statusEl: HTMLElement) {
  try {
    const models = await CopilotAuth.fetchModelList();
    if (models.length === 0) {
      statusEl.textContent = getString("pref-copilot-connected") + " " + getString("pref-no-models");
      return;
    }
    const ids = models.map(m => m.id).join(", ");
    statusEl.textContent = getString("pref-copilot-connected") + "\n" + ids;
  } catch (_) {
    // Fetch failed is non-critical, status already shows "connected"
  }
}

/**
 * Provider auth-mode helpers — DOM-free, UI-agnostic.
 *
 * Extracted from modules/prefs/prefProviderAuth.ts so the auth-mode truth
 * survives the native-pane retirement: both LeaderoAPI.ts (OAuth status
 * surfaces) and ui/hub/settingsActions.ts (provider.testConnection RPC)
 * import from here. The native module re-exports for its own UI consumers.
 */

import ConfigManager from "../../utils/config/ConfigManager";
import type { AuthMode } from "../../types/provider";
import { PRESET_PROVIDERS } from "../../types/provider";
import * as CopilotAuth from "./CopilotAuth";
import * as CodexAuth from "./CodexAuth";
import * as HuggingFaceAuth from "./HuggingFaceAuth";
import * as OpenRouterAuth from "./OpenRouterAuth";
import * as GoogleAuth from "./GoogleAuth";

/** Resolve the effective auth mode for a provider id (configured or preset). */
export function getProviderAuthMode(providerId?: string): AuthMode {
  if (!providerId || providerId === "__custom__") return "api_key";
  const provider = ConfigManager.getProvider(providerId);
  if (provider?.authMode) return provider.authMode;
  // Also check preset data for unconfigured providers
  const preset = PRESET_PROVIDERS.find((p) => p.id === providerId);
  return preset?.authMode || "api_key";
}

/** True when the provider is an OAuth provider with an active session. */
export function isProviderOAuthActive(provider: {
  id?: string;
  authMode?: string;
}): boolean {
  if (provider.authMode === "copilot_auth") return CopilotAuth.isCopilotLoggedIn();
  if (provider.authMode === "codex_auth") return CodexAuth.isCodexLoggedIn();
  if (provider.authMode === "huggingface_auth") return HuggingFaceAuth.isLoggedIn();
  if (provider.authMode === "google_auth") return GoogleAuth.isLoggedIn();
  // OpenRouter keeps authMode "api_key" (the OAuth product IS a plain key);
  // "signed in" means the key was acquired via OAuth and is still present.
  if (provider.id === "openrouter") {
    return (
      OpenRouterAuth.isOAuthKeyActive() &&
      !!ConfigManager.getProvider("openrouter")?.apiKey
    );
  }
  return false;
}

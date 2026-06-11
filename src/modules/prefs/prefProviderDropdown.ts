import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { AdapterType, ProviderConfig } from "../../types/provider";
import { PRESET_PROVIDERS } from "../../types/provider";
import { createXUL } from "./prefUtils";
import { isChinaProvider, isLocalProvider, isOAuthProvider } from "./prefProviderConstants";
import { isProviderOAuthActive } from "./prefProviderAuth";

// ==================== Provider Dropdown ====================

export function populateProviderDropdown(doc: Document, menulist: any, selectedProviderId?: string) {
  if (!menulist) return;

  let popup = menulist.menupopup;
  if (!popup) popup = menulist.querySelector("menupopup");
  if (!popup) return;

  while (popup.firstChild) popup.removeChild(popup.firstChild);

  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const currentAdapter = (adapterSelect?.value || "openai") as AdapterType;
  const matching = PRESET_PROVIDERS.filter(p => p.adapter === currentAdapter);
  const configured = ConfigManager.getAllProviders();

  // Helper: add a labeled group
  const addGroup = (label: string, items: ProviderConfig[]) => {
    if (items.length === 0) return;
    const header = createXUL(doc, "menuitem");
    header.setAttribute("label", `── ${label} ──`);
    header.setAttribute("value", "");
    header.setAttribute("disabled", "true");
    popup.appendChild(header);
    for (const preset of items) {
      const mi = createXUL(doc, "menuitem");
      const configuredP = configured.find(c => c.id === preset.id);
      const suffix = configuredP && (configuredP.apiKey || isOAuthProvider(configuredP)) ? " ✓" : "";
      mi.setAttribute("label", preset.name + suffix);
      mi.setAttribute("value", preset.id);
      popup.appendChild(mi);
    }
  };

  // International providers
  addGroup(
    getString("pref-provider-international") || "International",
    matching.filter(p => !isChinaProvider(p) && !isLocalProvider(p) && !isOAuthProvider(p)),
  );

  // China providers
  const chinaPresets = matching.filter(p => isChinaProvider(p));
  if (chinaPresets.length > 0) {
    addGroup(getString("pref-provider-china") || "China", chinaPresets);
  }

  // Local providers
  const localPresets = matching.filter(p => isLocalProvider(p));
  if (localPresets.length > 0) {
    addGroup(getString("pref-provider-local") || "Local", localPresets);
  }

  // OAuth providers
  const oauthPresets = matching.filter(p => isOAuthProvider(p));
  if (oauthPresets.length > 0) {
    addGroup("OAuth", oauthPresets);
  }

  // User-added custom providers matching this adapter
  const customConfigured = configured.filter(
    c => !c.isPreset && c.adapter === currentAdapter && (c.apiKey || c.baseUrl),
  );
  if (customConfigured.length > 0) {
    addGroup(getString("pref-provider-custom") || "Custom", customConfigured);
  }

  // Custom new provider option
  const sep = createXUL(doc, "menuseparator");
  popup.appendChild(sep);
  const custom = createXUL(doc, "menuitem");
  custom.setAttribute("label", getString("pref-provider-custom-new") || "+ Custom Provider...");
  custom.setAttribute("value", "__custom__");
  popup.appendChild(custom);

  if (selectedProviderId) {
    menulist.value = selectedProviderId;
  }
}

// ==================== Preset Provider Quick Add (Select Only) ====================

export function populatePresetProviderSelect(doc: Document) {
  const select = doc.getElementById("leadero-preset-provider-select") as any;
  if (!select) return;

  let popup = select.menupopup;
  if (!popup) popup = select.querySelector("menupopup");
  if (!popup) return;

  while (popup.firstChild) popup.removeChild(popup.firstChild);

  // Placeholder
  const placeholder = createXUL(doc, "menuitem");
  placeholder.setAttribute("label", getString("pref-preset-provider-placeholder") || "-- Quick add provider --");
  placeholder.setAttribute("value", "");
  popup.appendChild(placeholder);

  const providers = ConfigManager.getAllProviders();
  const configuredIds = new Set(providers.filter(p => p.apiKey || isProviderOAuthActive(p)).map(p => p.id));

  for (const preset of PRESET_PROVIDERS) {
    // Only show presets that are NOT yet configured
    if (configuredIds.has(preset.id)) continue;

    const item = createXUL(doc, "menuitem");
    item.setAttribute("label", preset.name);
    item.setAttribute("value", preset.id);
    popup.appendChild(item);
  }

  select.value = "";
}

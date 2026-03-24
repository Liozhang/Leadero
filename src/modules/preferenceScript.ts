import { config } from "../../package.json";
import { getString } from "../utils/locale";

export async function registerPrefsScripts(_window: Window) {
  if (!addon.data.prefs) {
    addon.data.prefs = {
      window: _window,
      columns: [],
      rows: [],
    };
  } else {
    addon.data.prefs.window = _window;
  }
  updatePrefsUI();
  bindPrefEvents();
}

async function updatePrefsUI() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Set up AI Provider tab selection
  const providerSelect = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-ai-provider`,
  ) as HTMLSelectElement | null;
  if (providerSelect) {
    providerSelect.value = Zotero.Prefs.get(
      `${config.prefsPrefix}.ai.provider`,
      true,
    ) as string;
  }

  // Set up Soul display
  const soulInfo = doc.getElementById(
    `${config.addonRef}-soul-info`,
  ) as HTMLElement | null;
  if (soulInfo) {
    const activeSoul = Zotero.Prefs.get(
      `${config.prefsPrefix}.soul.active`,
      true,
    ) as string;
    soulInfo.textContent = `Active: ${activeSoul}`;
  }
}

function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // AI Provider change
  const providerSelect = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-ai-provider`,
  ) as HTMLSelectElement | null;
  providerSelect?.addEventListener("change", (e) => {
    const value = (e.target as HTMLSelectElement).value;
    Zotero.Prefs.set(`${config.prefsPrefix}.ai.provider`, value, true);
    ztoolkit.log(`AI Provider changed to: ${value}`);
  });

  // Model input
  const modelInput = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-ai-model`,
  ) as HTMLInputElement | null;
  modelInput?.addEventListener("change", (e) => {
    const value = (e.target as HTMLInputElement).value;
    const provider = Zotero.Prefs.get(
      `${config.prefsPrefix}.ai.provider`,
      true,
    ) as string;
    Zotero.Prefs.set(`${config.prefsPrefix}.ai.${provider}.model`, value, true);
    ztoolkit.log(`Model changed to: ${value}`);
  });
}

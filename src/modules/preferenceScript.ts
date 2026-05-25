import SoulManager from "../core/soul/SoulManager";
import { initProviderModelUI } from "./prefs/prefProvider";
import { renderSoulList } from "./prefs/prefSoul";
import { initAgentUI } from "./prefs/prefAgent";
import { updateSkillsList } from "./prefs/prefSkills";
import { updatePromptsList } from "./prefs/prefPrompts";
import { updateShortcutsUI } from "./prefs/prefShortcuts";
import { renderDictList } from "./prefs/prefDict";
import { bindPrefEvents, bindButtonEvents, bindListFilters, initCollapsiblePanels } from "./prefs/prefEvents";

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

  await updatePrefsUI();
  bindPrefEvents();
  bindButtonEvents();

  const doc = addon.data.prefs?.window.document;
  if (doc) {
    initCollapsiblePanels(doc);
    bindListFilters(doc);
  }
}

async function updatePrefsUI() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Make action links keyboard-accessible
  doc.querySelectorAll(".pref-action-link").forEach((el: HTMLElement) => {
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.click();
      }
    });
  });

  // Initialize SoulManager if not already
  try {
    await SoulManager.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] SoulManager init error: " + e);
  }

  initProviderModelUI(doc);
  renderSoulList(doc);
  await initAgentUI(doc);
  updateShortcutsUI(doc);
  // updateMCPUI(doc);
  updateSkillsList(doc);
  updatePromptsList(doc);
  renderDictList(doc);
  initBrainUI(doc);
}

function initBrainUI(doc: Document): void {
  const enabledCheckbox = doc.getElementById("zotero-prefpane-__addonRef__-brain-enabled") as HTMLInputElement;
  const tokenAcceptedCheckbox = doc.getElementById("zotero-prefpane-__addonRef__-brain-token-accepted") as HTMLInputElement;
  if (!enabledCheckbox || !tokenAcceptedCheckbox) return;

  const updateEnabledState = () => {
    const accepted = tokenAcceptedCheckbox.checked;
    enabledCheckbox.disabled = !accepted;
    if (!accepted) {
      enabledCheckbox.checked = false;
      (enabledCheckbox as any).doCommand();
    }
  };

  tokenAcceptedCheckbox.addEventListener("command", updateEnabledState);
  updateEnabledState();
}

import { config } from "../../package.json";
import SoulManager from "../core/soul/SoulManager";
import { initProviderModelUI } from "./prefs/prefProvider";
import { renderSoulList } from "./prefs/prefSoul";
import { initAgentUI } from "./prefs/prefAgent";
import { updateSkillsList } from "./prefs/prefSkills";
import { updatePromptsList } from "./prefs/prefPrompts";
import { updateShortcutsUI } from "./prefs/prefShortcuts";
import { renderDictList } from "./prefs/prefDict";
import { bindPrefEvents, bindButtonEvents, bindListFilters, initCollapsiblePanels } from "./prefs/prefEvents";

const P = `zotero-prefpane-${config.addonRef}`;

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

  try {
    await updatePrefsUI();
  } catch (e) {
    Zotero.debug("[Leadero] updatePrefsUI error: " + e);
  }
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
  try {
    await initAgentUI(doc);
  } catch (e) {
    Zotero.debug("[Leadero] initAgentUI error: " + e);
  }
  updateShortcutsUI(doc);
  // updateMCPUI(doc);
  updateSkillsList(doc);
  updatePromptsList(doc);
  renderDictList(doc);
  initBrainUI(doc);

  // Cascading disable: parent toggle off → children disabled
  initToggleGating(doc, `${P}-pdfAnalysis-enabled`, [
    `${P}-pdfAnalysis-columnDetection`,
    `${P}-pdfAnalysis-tableDetection`,
    `${P}-pdfAnalysis-formulaDetection`,
    `${P}-pdfAnalysis-chartDetection`,
    `${P}-pdfAnalysis-headerFooterFilter`,
    `${P}-pdfAnalysis-citationDetection`,
  ]);
  initToggleGating(doc, `${P}-mineru-enabled`, [
    `${P}-mineru-server-url`,
    `${P}-mineru-api-key`,
    `${P}-mineru-backend`,
    `${P}-mineru-parse-method`,
    `${P}-mineru-lang`,
    `${P}-mineru-formula`,
    `${P}-mineru-table`,
    `${P}-mineru-images`,
    `${P}-mineru-timeout`,
  ]);
  initToggleGating(doc, `${P}-mcp-client-enabled`, [
    `${P}-mcp-client-servers`,
    `${P}-mcp-client-relay-url`,
  ]);
  initToggleGating(doc, `${P}-cc-enabled`, [
    `${P}-cc-import-config`,
    `${P}-cc-import-skills`,
    `${P}-cc-import-soul`,
  ]);
  initToggleGating(doc, `${P}-code-exec-enabled`, [
    `${P}-code-exec-timeout`,
    `${P}-code-exec-max-output`,
  ]);
  initToggleGating(doc, `${P}-channel-telegram-enabled`, [
    `${P}-channel-telegram-token`,
  ]);
}

function initBrainUI(doc: Document): void {
  const enabledCheckbox = doc.getElementById(`${P}-brain-enabled`) as HTMLInputElement;
  const tokenAcceptedCheckbox = doc.getElementById(`${P}-brain-token-accepted`) as HTMLInputElement;
  if (!enabledCheckbox || !tokenAcceptedCheckbox) return;

  const subSettingIds = [
    `${P}-brain-manual-only`,
    `${P}-brain-source-papers`,
    `${P}-brain-source-annotations`,
    `${P}-brain-source-notes`,
    `${P}-brain-batch-limit`,
    `${P}-brain-confidence`,
    `${P}-brain-abstraction`,
    `${P}-brain-excluded-tags`,
    `${P}-brain-auto-cleanup`,
  ];

  const updateEnabledState = () => {
    const accepted = tokenAcceptedCheckbox.checked;
    enabledCheckbox.disabled = !accepted;
    if (!accepted) {
      enabledCheckbox.checked = false;
      enabledCheckbox.dispatchEvent(new Event("change", { bubbles: true }));
    }
    updateSubSettingsState();
  };

  const updateSubSettingsState = () => {
    const brainEnabled = enabledCheckbox.checked;
    for (const id of subSettingIds) {
      const el = doc.getElementById(id) as HTMLElement;
      if (el) {
        if ('disabled' in el) {
          (el as any).disabled = !brainEnabled;
        }
      }
    }
  };

  tokenAcceptedCheckbox.addEventListener("change", updateEnabledState);
  enabledCheckbox.addEventListener("change", updateSubSettingsState);
  updateEnabledState();
}

/**
 * Generic cascading disable: when parent checkbox is unchecked, disable all children.
 * Works with both XUL <checkbox> (command event) and HTML <html:input type="checkbox"> (change event).
 */
function initToggleGating(doc: Document, parentId: string, childIds: string[]): void {
  const parent = doc.getElementById(parentId) as any;
  if (!parent) return;

  const children = childIds
    .map(id => doc.getElementById(id))
    .filter(Boolean) as any[];

  const updateState = () => {
    const enabled = !!parent.checked;
    for (const child of children) {
      if ('disabled' in child) {
        child.disabled = !enabled;
      }
    }
  };

  // XUL checkboxes fire "command", HTML checkboxes fire "change"
  parent.addEventListener("command", updateState);
  parent.addEventListener("change", updateState);
  updateState();
}

import { getString } from "../../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import ToolManager from "../../core/tool/ToolManager";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import shortcutManager from "../../ui/shortcuts/ShortcutManager";
import { PREFIX, safeJsonParse, reapplyListFilter, showFeedback, NULL_WIN } from "./prefUtils";
import { updateToolsList } from "./prefTools";
import { updatePromptsList, switchToPromptEdit, handlePromptAdd, handlePromptSave, handlePromptCancel, hidePromptModal, isPromptModalOpen } from "./prefPrompts";
import { updateShortcutsUI } from "./prefShortcuts";
import { API_KEY_FIELDS } from "./prefApiKeys";

// ==================== Event Binding ====================

export function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // ESC key to close prompt modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      if (isPromptModalOpen(doc)) {
        // If user is editing a text field, ESC just blurs instead of closing the modal
        const active = doc.activeElement;
        if (active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT")) {
          (active as HTMLElement).blur();
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        hidePromptModal(doc);
        e.preventDefault();
      }
    }
  });
}

// ==================== Action Buttons: Tools, Prompts, Shortcuts ====================

export function bindActionButtons() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // ── UI: Globe animation toggle ──
  {
    const globeCheckbox = doc.getElementById('leadero-ui-globe-animated') as HTMLInputElement | null;
    if (globeCheckbox) {
      globeCheckbox.checked = getPref('ui.globeAnimated') ?? true;
      globeCheckbox.addEventListener('change', () => setPref('ui.globeAnimated', globeCheckbox.checked));
    }
  }

  // ── Tools ──

  // Tools: Browse directory button
  const browseDirBtn = doc.getElementById(`${PREFIX}-tools-browse-dir`);
  browseDirBtn?.addEventListener("click", async () => {
    try {
      const { selectFolder } = await import("../../utils/filePicker");
      const dirPath = await selectFolder(getString("prefs-select-tools-dir"));
      if (!dirPath) return;

      const dirInput = doc.getElementById(`${PREFIX}-tools-custom-dir`) as HTMLInputElement | null;
      if (dirInput) {
        dirInput.value = dirPath as string;
        setPref("tools.customDir", dirPath as string);
      }
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-browse-dir-failed"));
    }
  });

  // Tools: Enable all
  const enableAllBtn = doc.getElementById(`${PREFIX}-tools-enable-all`);
  enableAllBtn?.addEventListener("click", () => {
    setPref("tools.disabled", "[]");
    updateToolsList(doc);
    reapplyListFilter(doc, `${PREFIX}-tools-list`);
    showFeedback(doc, `${PREFIX}-feedback-tools`, getString("pref-tools-enabled-all"), false);
  });

  // Tools: Disable all
  const disableAllBtn = doc.getElementById(`${PREFIX}-tools-disable-all`);
  disableAllBtn?.addEventListener("click", () => {
    const allTools = ToolManager.listTools();
    setPref("tools.disabled", JSON.stringify(allTools.map(s => s.id)));
    updateToolsList(doc);
    reapplyListFilter(doc, `${PREFIX}-tools-list`);
    showFeedback(doc, `${PREFIX}-feedback-tools`, getString("pref-tools-disabled-all"), false);
  });

  // Tools: Import
  const importToolBtn = doc.getElementById(`${PREFIX}-tools-import`);
  importToolBtn?.addEventListener("click", async () => {
    try {
      const { openFile } = await import("../../utils/filePicker");
      const filePath = await openFile({
        title: getString("prefs-select-tool-file"),
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!filePath) return;

      const content = await Zotero.File.getContentsAsync(filePath as string);

      const customDir = getPref("tools.customDir") as string;
      if (!customDir) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-tools-dir-required"));
        return;
      }

      try {
        const destDir = Zotero.File.pathToFile(customDir);
        if (!destDir || !destDir.isDirectory()) {
          destDir.create(Components.interfaces.nsIFile.DIRECTORY_TYPE, 0o755);
        }
        const destFile = destDir.clone();
        const fileName = (filePath as string).split(/[/\\]/).pop() || "tool.md";
        destFile.append(fileName);
        await Zotero.File.putContentsAsync(destFile, content as string);
        await ToolManager.reload();
        updateToolsList(doc);
        showFeedback(doc, `${PREFIX}-feedback-tools`, getString("pref-tools-imported"), false);
      } catch (e) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-tools-import-failed", { args: { error: (e as Error).message } }));
      }
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-file-picker-failed"));
    }
  });

  // Tools: Refresh
  const refreshBtn = doc.getElementById(`${PREFIX}-tools-refresh`);
  refreshBtn?.addEventListener("click", async () => {
    await ToolManager.reload();
    updateToolsList(doc);
    reapplyListFilter(doc, `${PREFIX}-tools-list`);
    showFeedback(doc, `${PREFIX}-feedback-tools`, getString("pref-tools-refreshed"), false);
  });

  // ── Prompt Templates ──

  // Prompts: Browse directory
  const browsePromptsDirBtn = doc.getElementById(`${PREFIX}-prompts-browse-dir`);
  browsePromptsDirBtn?.addEventListener("click", async () => {
    try {
      const { selectFolder } = await import("../../utils/filePicker");
      const dirPath = await selectFolder(getString("prefs-select-prompt-dir"));
      if (!dirPath) return;
      setPrefDynamic("prompts.customDir", dirPath as string);
      await promptTemplateManager.reload();
      updatePromptsList(doc);
      showFeedback(doc, `${PREFIX}-feedback-prompts`, getString("pref-prompts-dir-set"), false);
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-browse-dir-failed"));
    }
  });

  // Prompts: Refresh
  const refreshPromptsBtn = doc.getElementById(`${PREFIX}-prompts-refresh`);
  refreshPromptsBtn?.addEventListener("click", async () => {
    await promptTemplateManager.reload();
    updatePromptsList(doc);
    reapplyListFilter(doc, `${PREFIX}-prompts-list`);
    showFeedback(doc, `${PREFIX}-feedback-prompts`, getString("pref-prompts-refreshed"), false);
  });

  // Prompts: Add new template
  const addPromptBtn = doc.getElementById(`${PREFIX}-prompts-add`);
  addPromptBtn?.addEventListener("click", () => handlePromptAdd(doc));

  // Prompts: Modal close (X button)
  const promptModalClose = doc.getElementById(`${PREFIX}-prompts-modal-close`);
  promptModalClose?.addEventListener("click", () => hidePromptModal(doc));

  // Prompts: Modal backdrop click
  const promptBackdrop = doc.getElementById(`${PREFIX}-prompts-backdrop`);
  promptBackdrop?.addEventListener("click", () => hidePromptModal(doc));

  // Prompts: Modal save button
  const promptSaveBtn = doc.getElementById(`${PREFIX}-prompts-save-btn`);
  promptSaveBtn?.addEventListener("click", () => handlePromptSave(doc));

  // Prompts: Modal cancel button
  const promptCancelBtn = doc.getElementById(`${PREFIX}-prompts-cancel-btn`);
  promptCancelBtn?.addEventListener("click", () => handlePromptCancel(doc));

  // Prompts: Modal close button (view mode)
  const promptCloseBtn = doc.getElementById(`${PREFIX}-prompts-close-btn`);
  promptCloseBtn?.addEventListener("click", () => hidePromptModal(doc));

  // Prompts: Edit button (view mode → edit mode)
  const promptEditBtn = doc.getElementById(`${PREFIX}-prompts-edit-btn`);
  promptEditBtn?.addEventListener("click", () => switchToPromptEdit(doc));

  // ── Shortcuts ──

  // Shortcuts: Reset (needs JS handler for confirm dialog)
  const resetShortcutsBtn = doc.getElementById(`${PREFIX}-shortcuts-reset`);
  resetShortcutsBtn?.addEventListener("click", () => {
    const confirmed = Services.prompt.confirm(
      NULL_WIN,
      "Leadero",
      getString("prefs-shortcuts-reset-confirm"),
    );
    if (confirmed) {
      shortcutManager.resetAllToDefaults();
      updateShortcutsUI(doc);
      showFeedback(doc, `${PREFIX}-feedback-shortcuts`, getString("pref-shortcuts-reset-done"), false);
    }
  });

  // Shortcuts: Edit (needs JS handler for prompt dialog)
  const editShortcutBtn = doc.getElementById(`${PREFIX}-shortcuts-edit`);
  editShortcutBtn?.addEventListener("click", () => {
    const shortcutsList = doc.getElementById(`${PREFIX}-shortcuts-list`) as any;
    if (shortcutsList?.selectedItem) {
      const shortcutId = shortcutsList.selectedItem.value;
      const input = { value: "" };
      const ok = Services.prompt.prompt(
        NULL_WIN,
        "Leadero",
        getString("prefs-shortcut-enter"),
        input,
        "",
        { value: false },
      );
      if (ok && input.value) {
        const success = shortcutManager.updateKey(shortcutId, input.value);
        if (success) {
          updateShortcutsUI(doc);
          showFeedback(doc, `${PREFIX}-feedback-shortcuts`, getString("pref-shortcut-updated"), false);
        } else {
          Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-shortcut-update-failed"));
        }
      }
    } else {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-shortcut-select-required"));
    }
  });
}

// ==================== List Filters ====================

export function bindListFilters(doc: Document) {
  doc.querySelectorAll(".pref-list-filter").forEach((input: Element) => {
    (input as HTMLInputElement).addEventListener("input", () => {
      const targetId = (input as HTMLInputElement).dataset.filterTarget;
      if (!targetId) return;
      const list = doc.getElementById(targetId);
      if (!list) return;
      const query = (input as HTMLInputElement).value.toLowerCase();
      Array.from(list.children).forEach((item) => {
        const text = item.textContent?.toLowerCase() || "";
        (item as HTMLElement).style.display = text.includes(query) ? "" : "none";
      });
    });
  });
}

// ==================== Collapsible Panels ====================

function updateApiGroupCounts(doc: Document) {
  const counts: Record<string, { total: number; configured: number }> = {};
  const fieldMap: Record<string, string[]> = {};
  for (const group of API_KEY_FIELDS) {
    counts[group.groupId] = { total: group.fieldIds.length, configured: 0 };
    fieldMap[group.groupId] = group.fieldIds;
  }

  for (const [groupId, fields] of Object.entries(fieldMap)) {
    let configured = 0;
    for (const fieldId of fields) {
      const input = doc.getElementById(`${PREFIX}-${fieldId}`) as HTMLInputElement | null;
      if (input && input.value?.trim()) configured++;
    }
    counts[groupId].configured = configured;
  }

  for (const [groupId, { configured, total }] of Object.entries(counts)) {
    const badge = doc.querySelector(`[data-api-group-count="${groupId}"]`);
    if (badge) {
      badge.textContent = configured > 0
        ? getString("pref-api-group-count-configured", { args: { configured, total } })
        : getString("pref-api-group-count-total", { args: { total } });
    }
  }
}

export function initCollapsiblePanels(doc: Document) {
  const defaultCollapsed = ["chat", "search", "apikeys", "brain", "automation", "system"];
  const saved = getPrefDynamic("ui.collapsedCategories") as string;
  const collapsed = saved ? safeJsonParse<string[]>(saved, defaultCollapsed) : defaultCollapsed;

  // Restore collapsed state
  collapsed.forEach((name) => {
    const content = doc.querySelector(`[data-category-content="${name}"]`);
    if (content) content.classList.add("collapsed");
    const chevron = doc.querySelector(`[data-category="${name}"] .pref-category-chevron`);
    if (chevron) chevron.textContent = "\u25B6";
  });

  // Restore API key subgroup collapsed states
  try {
    const collapsedGroups = JSON.parse(getPrefDynamic("ui.collapsedApiGroups") as string || "{}");
    for (const [groupId, collapsed] of Object.entries(collapsedGroups)) {
      if (collapsed) {
        const header = doc.querySelector(`[data-api-group="${groupId}"]`);
        const content = doc.querySelector(`[data-api-group-content="${groupId}"]`);
        if (header && content) {
          content.classList.add("collapsed");
          header.classList.add("open");
        }
      }
    }
  } catch (e) { Zotero.debug("leadero: [prefs] restore API group collapsed state failed: " + (e ?? "")); }

  // Restore section collapsed states (e.g. feature-assignment)
  // feature-assignment is always expanded by default (key config section)
  const defaultExpandedSections = new Set(["feature-assignment"]);
  try {
    const collapsedSections = JSON.parse(getPrefDynamic("ui.collapsedSections") as string || "{}");
    const sectionsNeedingDefault = doc.querySelectorAll("[data-section]");
    for (const sectionEl of sectionsNeedingDefault) {
      const sectionName = sectionEl.getAttribute("data-section")!;
      if (defaultExpandedSections.has(sectionName)) continue;
      const collapsed = collapsedSections[sectionName] ?? false;
      if (collapsed) {
        const header = sectionEl.querySelector(".pref-section-toggle");
        const content = sectionEl.querySelector(".pref-section-content");
        if (header && content) {
          content.classList.add("collapsed");
          const chevron = header.querySelector(".pref-section-chevron");
          if (chevron) chevron.textContent = "\u25B6";
        }
      }
    }
  } catch (e) { Zotero.debug("leadero: [prefs] restore section collapsed state failed: " + (e ?? "")); }

  // Unified toggle handler: category, api-group, section
  doc.querySelectorAll("[data-action='toggle-category'], [data-action='toggle-api-group'], [data-action='toggle-section']").forEach((header: Element) => {
    const action = (header as HTMLElement).dataset.action!;

    const toggle = () => {
      if (action === "toggle-category") {
        const name = (header as HTMLElement).dataset.category!;
        const content = doc.querySelector(`[data-category-content="${name}"]`);
        const chevron = header.querySelector(".pref-category-chevron");
        if (!content) return;

        const isCollapsed = content.classList.contains("collapsed");
        if (isCollapsed) {
          content.classList.remove("collapsed");
          if (chevron) chevron.textContent = "\u25BC";
          // Re-sync menulist labels (value setter can't update label while display:none)
          content.querySelectorAll("menulist").forEach((ml: Element) => {
            const el = ml as any;
            const v = el.value;
            if (v !== undefined) { el.value = ""; el.value = v; }
          });
        } else {
          content.classList.add("collapsed");
          if (chevron) chevron.textContent = "\u25B6";
        }

        // Persist category collapsed state
        const names: string[] = [];
        doc.querySelectorAll("[data-category-content].collapsed").forEach((el: Element) => {
          names.push((el as HTMLElement).dataset.categoryContent!);
        });
        setPrefDynamic("ui.collapsedCategories", JSON.stringify(names));
      } else if (action === "toggle-api-group") {
        const groupId = header.getAttribute("data-api-group");
        const content = doc.querySelector(`[data-api-group-content="${groupId}"]`);
        if (!content) return;
        const collapsed = content.classList.toggle("collapsed");
        header.classList.toggle("open");
        // Re-sync menulist labels when expanding (value setter can't update label while display:none)
        if (!collapsed) {
          content.querySelectorAll("menulist").forEach((ml: Element) => {
            const el = ml as any;
            const v = el.value;
            if (v !== undefined) { el.value = ""; el.value = v; }
          });
        }
        try {
          const prefs = JSON.parse(getPrefDynamic("ui.collapsedApiGroups") as string || "{}");
          prefs[groupId!] = collapsed;
          setPrefDynamic("ui.collapsedApiGroups", JSON.stringify(prefs));
        } catch (e) { Zotero.debug("leadero: [prefs] persist API group collapsed state failed: " + (e ?? "")); }
      } else if (action === "toggle-section") {
        const content = header.nextElementSibling;
        const chevron = header.querySelector(".pref-section-chevron");
        if (!content) return;
        const isCollapsed = content.classList.toggle("collapsed");
        if (chevron) chevron.textContent = isCollapsed ? "\u25B6" : "\u25BC";
        // Re-sync menulist labels when expanding (value setter can't update label while display:none)
        if (!isCollapsed) {
          content.querySelectorAll("menulist").forEach((ml: Element) => {
            const el = ml as any;
            const v = el.value;
            if (v !== undefined) { el.value = ""; el.value = v; }
          });
        }
        // Persist section collapsed state
        const sectionEl = header.closest("[data-section]");
        const sectionName = sectionEl?.getAttribute("data-section");
        if (sectionName) {
          try {
            const prefs = JSON.parse(getPrefDynamic("ui.collapsedSections") as string || "{}");
            prefs[sectionName] = isCollapsed;
            setPrefDynamic("ui.collapsedSections", JSON.stringify(prefs));
          } catch (e) { Zotero.debug("leadero: [prefs] persist section collapsed state failed: " + (e ?? "")); }
        }
      }
    };

    header.addEventListener("click", toggle);
    header.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
    });
  });

  // Patent enabled toggle
  const patentToggle = doc.getElementById(`${PREFIX}-patent-enabled`) as HTMLInputElement | null;
  if (patentToggle) {
    patentToggle.checked = (getPref("patent.enabled") as boolean) ?? false;
    patentToggle.addEventListener("change", () => {
      setPref("patent.enabled", patentToggle.checked);
      updateApiGroupCounts(doc);
    });
  }

  // Update API key group counts
  updateApiGroupCounts(doc);
}

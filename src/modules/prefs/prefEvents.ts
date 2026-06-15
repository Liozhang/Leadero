import { getString } from "../../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import SkillManager from "../../core/skill/SkillManager";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import shortcutManager from "../../ui/shortcuts/ShortcutManager";
import { PREFIX, safeJsonParse, reapplyListFilter, showFeedback, NULL_WIN } from "./prefUtils";
import { updateSkillsList } from "./prefSkills";
import { updatePromptsList, showPromptDetail, switchToPromptEdit, handlePromptAdd, handlePromptSave, handlePromptCancel, hidePromptModal, isPromptModalOpen } from "./prefPrompts";
import { updateShortcutsUI } from "./prefShortcuts";

// ==================== Event Binding ====================

export function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // ESC key to close prompt modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      if (isPromptModalOpen(doc)) {
        hidePromptModal(doc);
        e.preventDefault();
      }
    }
  });
}

// ==================== Action Buttons: Skills, Prompts, Shortcuts ====================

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

  // ── Skills ──

  // Skills: Browse directory button
  const browseDirBtn = doc.getElementById(`${PREFIX}-skills-browse-dir`);
  browseDirBtn?.addEventListener("click", async () => {
    try {
      const { selectFolder } = await import("../../utils/filePicker");
      const dirPath = await selectFolder(getString("prefs-select-skills-dir"));
      if (!dirPath) return;

      const dirInput = doc.getElementById(`${PREFIX}-skills-custom-dir`) as HTMLInputElement | null;
      if (dirInput) {
        dirInput.value = dirPath as string;
        setPref("skills.customDir", dirPath as string);
      }
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-browse-dir-failed"));
    }
  });

  // Skills: Enable all
  const enableAllBtn = doc.getElementById(`${PREFIX}-skills-enable-all`);
  enableAllBtn?.addEventListener("click", () => {
    setPref("skills.disabled", "[]");
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
    showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-enabled-all"), false);
  });

  // Skills: Disable all
  const disableAllBtn = doc.getElementById(`${PREFIX}-skills-disable-all`);
  disableAllBtn?.addEventListener("click", () => {
    const allSkills = SkillManager.listSkills();
    setPref("skills.disabled", JSON.stringify(allSkills.map(s => s.id)));
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
    showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-disabled-all"), false);
  });

  // Skills: Import
  const importSkillBtn = doc.getElementById(`${PREFIX}-skills-import`);
  importSkillBtn?.addEventListener("click", async () => {
    try {
      const { openFile } = await import("../../utils/filePicker");
      const filePath = await openFile({
        title: getString("prefs-select-skill-file"),
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!filePath) return;

      const content = await Zotero.File.getContentsAsync(filePath as string);

      const customDir = getPref("skills.customDir") as string;
      if (!customDir) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-skills-dir-required"));
        return;
      }

      try {
        const destDir = Zotero.File.pathToFile(customDir);
        if (!destDir || !destDir.isDirectory()) {
          destDir.create(Components.interfaces.nsIFile.DIRECTORY_TYPE, 0o755);
        }
        const destFile = destDir.clone();
        const fileName = (filePath as string).split(/[/\\]/).pop() || "skill.md";
        destFile.append(fileName);
        await Zotero.File.putContentsAsync(destFile, content as string);
        await SkillManager.reload();
        updateSkillsList(doc);
        showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-imported"), false);
      } catch (e) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-skills-import-failed", { args: { error: (e as Error).message } }));
      }
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-file-picker-failed"));
    }
  });

  // Skills: Refresh
  const refreshBtn = doc.getElementById(`${PREFIX}-skills-refresh`);
  refreshBtn?.addEventListener("click", async () => {
    await SkillManager.reload();
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
    showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-refreshed"), false);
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
  const counts: Record<string, { total: number; configured: number }> = {
    "web-search": { total: 10, configured: 0 },
    "academic": { total: 6, configured: 0 },
    "tdm": { total: 2, configured: 0 },
    "patent": { total: 7, configured: 0 },
  };

  const webSearchFields = ["search-web-serpapi", "search-web-serper", "search-web-brave", "search-web-tavily", "search-web-google", "search-web-google-cx", "search-web-perplexity", "search-web-exa", "search-web-bing", "search-web-searxng"];
  const academicFields = ["apis-core-apiKey", "apis-semanticscholar-apiKey", "apis-openalex-apiKey", "apis-dimensions-apiKey", "apis-pubmed-apiKey", "apis-github-token"];
  const tdmFields = ["apis-elsevier-apiKey", "apis-wiley-tdmToken"];
  const patentFields = ["apis-uspto-apiKey", "apis-epo-consumerKey", "apis-epo-consumerSecret", "apis-lens-token", "apis-pqai-token", "apis-jpo-apiKey", "apis-kipris-apiKey"];

  const fieldMap: Record<string, string[]> = {
    "web-search": webSearchFields,
    "academic": academicFields,
    "tdm": tdmFields,
    "patent": patentFields,
  };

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
  const defaultCollapsed = ["search", "automation", "system"];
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
  } catch { /* ignore */ }

  // Restore section collapsed states (e.g. feature-assignment)
  try {
    const collapsedSections = JSON.parse(getPrefDynamic("ui.collapsedSections") as string || "{}");
    const sectionsNeedingDefault = doc.querySelectorAll("[data-section]");
    for (const sectionEl of sectionsNeedingDefault) {
      const sectionName = sectionEl.getAttribute("data-section")!;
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
  } catch { /* ignore */ }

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
        } catch { /* ignore */ }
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
          } catch { /* ignore */ }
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

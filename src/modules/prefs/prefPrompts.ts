import { getString } from "../../utils/locale";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import { PREFIX, createXUL, NULL_WIN } from "./prefUtils";

// ==================== Module-level state for modal ====================

let promptFormIsNew = false;
let promptFormEditingId: string | null = null;

// ==================== List Rendering ====================

export function updatePromptsList(doc: Document) {
  const promptsList = doc.getElementById(`${PREFIX}-prompts-list`);
  if (!promptsList) return;

  while (promptsList.firstChild) {
    promptsList.removeChild(promptsList.firstChild);
  }

  const templates = promptTemplateManager.listTemplates();
  if (templates.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("prefs-no-prompts-loaded");
    emptyItem.appendChild(emptyDiv);
    promptsList.appendChild(emptyItem);
    return;
  }

  for (const tpl of templates) {
    const item = createXUL(doc, "richlistitem");
    (item as any).value = tpl.id;

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    const nameSpan = doc.createElement("span");
    nameSpan.textContent = `${tpl.name} \u2014 ${tpl.description}`;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    const sourceSpan = doc.createElement("span");
    if (tpl.source === "builtin") {
      sourceSpan.textContent = getString("prefs-prompt-tag-builtin");
      sourceSpan.style.cssText = "width: 60px; color: var(--accent-blue, #2196f3); font-size: 12px; white-space: nowrap; text-align: center;";
    } else {
      sourceSpan.textContent = getString("prefs-prompt-tag-custom");
      sourceSpan.style.cssText = "width: 60px; color: var(--accent-green, #4caf50); font-size: 12px; white-space: nowrap; text-align: center;";
    }

    wrapper.appendChild(nameSpan);
    wrapper.appendChild(sourceSpan);
    item.appendChild(wrapper);

    // Click to view detail
    wrapper.addEventListener("click", (e) => {
      // Don't trigger if clicking on action links
      const target = e.target as HTMLElement;
      if (target.classList.contains("pref-action-link")) return;
      showPromptDetail(doc, tpl.id);
    });

    promptsList.appendChild(item);
  }
}

// ==================== Modal: View & Edit ====================

function getPromptModalElements(doc: Document) {
  return {
    overlay: doc.getElementById(`${PREFIX}-prompts-detail`) as HTMLElement | null,
    viewLayer: doc.getElementById(`${PREFIX}-prompts-view`) as HTMLElement | null,
    editLayer: doc.getElementById(`${PREFIX}-prompts-edit`) as HTMLElement | null,
    viewName: doc.getElementById(`${PREFIX}-prompts-view-name`) as HTMLElement | null,
    viewCategory: doc.getElementById(`${PREFIX}-prompts-view-category`) as HTMLElement | null,
    viewDesc: doc.getElementById(`${PREFIX}-prompts-view-desc`) as HTMLElement | null,
    viewContent: doc.getElementById(`${PREFIX}-prompts-view-content`) as HTMLElement | null,
    editBtn: doc.getElementById(`${PREFIX}-prompts-edit-btn`) as HTMLElement | null,
    saveBtn: doc.getElementById(`${PREFIX}-prompts-save-btn`) as HTMLElement | null,
    cancelBtn: doc.getElementById(`${PREFIX}-prompts-cancel-btn`) as HTMLElement | null,
    closeBtn: doc.getElementById(`${PREFIX}-prompts-close-btn`) as HTMLElement | null,
    nameInput: doc.getElementById(`${PREFIX}-prompts-name`) as HTMLInputElement | null,
    categoryInput: doc.getElementById(`${PREFIX}-prompts-category`) as HTMLInputElement | null,
    descInput: doc.getElementById(`${PREFIX}-prompts-desc`) as HTMLInputElement | null,
    contentInput: doc.getElementById(`${PREFIX}-prompts-content`) as HTMLTextAreaElement | null,
  };
}

export function showPromptDetail(doc: Document, templateId: string) {
  const els = getPromptModalElements(doc);
  if (!els.overlay || !els.viewLayer || !els.editLayer) return;

  const template = promptTemplateManager.getTemplate(templateId);
  if (!template) return;

  promptFormIsNew = false;
  promptFormEditingId = templateId;

  els.overlay.style.display = "";
  els.viewLayer.style.display = "";
  els.editLayer.style.display = "none";

  // Fill view layer
  if (els.viewName) els.viewName.textContent = template.name;
  if (els.viewCategory) els.viewCategory.textContent = template.category;
  if (els.viewDesc) els.viewDesc.textContent = template.description;
  if (els.viewContent) els.viewContent.textContent = template.content;

  // Edit button: only for custom templates
  if (els.editBtn) els.editBtn.style.display = template.source === "custom" ? "" : "none";

  // Close button: always visible in view mode
  if (els.closeBtn) els.closeBtn.style.display = "";
  if (els.saveBtn) els.saveBtn.style.display = "none";
  if (els.cancelBtn) els.cancelBtn.style.display = "none";
}

export function switchToPromptEdit(doc: Document) {
  const els = getPromptModalElements(doc);
  if (!els.viewLayer || !els.editLayer) return;

  const template = promptFormEditingId
    ? promptTemplateManager.getTemplate(promptFormEditingId)
    : null;

  if (promptFormIsNew) {
    // New template: empty form
    if (els.nameInput) els.nameInput.value = "";
    if (els.categoryInput) els.categoryInput.value = "custom";
    if (els.descInput) els.descInput.value = "";
    if (els.contentInput) els.contentInput.value = "";
  } else if (template) {
    // Edit existing: fill form
    if (els.nameInput) els.nameInput.value = template.name;
    if (els.categoryInput) els.categoryInput.value = template.category;
    if (els.descInput) els.descInput.value = template.description;
    if (els.contentInput) els.contentInput.value = template.content;
  } else {
    return;
  }

  els.viewLayer.style.display = "none";
  els.editLayer.style.display = "";

  if (els.saveBtn) els.saveBtn.style.display = "";
  if (els.cancelBtn) els.cancelBtn.style.display = "";
  if (els.closeBtn) els.closeBtn.style.display = "none";
}

export async function handlePromptSave(doc: Document) {
  const els = getPromptModalElements(doc);
  if (!els.nameInput || !els.contentInput) return;

  const name = els.nameInput.value.trim();
  const content = els.contentInput.value.trim();
  if (!name || !content) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-prompts-fields-required") || "Name and content are required.");
    return;
  }

  const category = els.categoryInput?.value?.trim() || "custom";
  const description = els.descInput?.value?.trim() || "";

  try {
    if (promptFormIsNew) {
      const id = `custom-${Date.now()}`;
      await promptTemplateManager.saveCustomTemplate({ id, name, description, category, content });
      Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-prompts-save-success") || "Template saved.");
    } else if (promptFormEditingId) {
      await promptTemplateManager.updateCustomTemplate(promptFormEditingId, { name, description, category, content });
      Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-prompts-save-success") || "Template saved.");
    }
  } catch (err: any) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-prompts-save-failed", { args: { error: err.message } }) || `Failed to save: ${err.message}`);
    return;
  }

  updatePromptsList(doc);
  // Return to view mode for the saved template
  const savedId = promptFormIsNew ? `custom-${Date.now()}` : promptFormEditingId;
  if (savedId) showPromptDetail(doc, savedId);
}

export function handlePromptAdd(doc: Document) {
  promptFormIsNew = true;
  promptFormEditingId = null;
  switchToPromptEdit(doc);
}

export function handlePromptCancel(doc: Document) {
  const els = getPromptModalElements(doc);
  if (!els.overlay) return;

  if (promptFormIsNew) {
    // New template: close modal entirely
    hidePromptModal(doc);
  } else if (promptFormEditingId) {
    // Edit existing: return to view mode
    showPromptDetail(doc, promptFormEditingId);
  }
}

export function hidePromptModal(doc: Document) {
  const overlay = doc.getElementById(`${PREFIX}-prompts-detail`) as HTMLElement | null;
  if (overlay) overlay.style.display = "none";
  promptFormIsNew = false;
  promptFormEditingId = null;
}

export function isPromptModalOpen(doc: Document): boolean {
  const overlay = doc.getElementById(`${PREFIX}-prompts-detail`) as HTMLElement | null;
  return !!(overlay && overlay.style.display !== "none");
}

// ==================== Legacy: Edit button (replaced by modal) ====================

/**
 * Deprecated: Edit now opens the modal via switchToPromptEdit.
 * Kept for backward compatibility with custom template list items.
 */
export async function handlePromptEdit(templateId: string): Promise<void> {
  const doc = addon.data.prefs?.window?.document;
  if (!doc) return;
  promptFormIsNew = false;
  promptFormEditingId = templateId;
  switchToPromptEdit(doc);
}
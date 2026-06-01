import { getString } from "../../utils/locale";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import { writeClipboard } from "../../core/utils/ClipboardManager";
import { PREFIX, createXUL, NULL_WIN } from "./prefUtils";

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

    // Add Edit and Refresh links for custom templates only
    if (tpl.source === "custom" && tpl.filePath) {
      const editLink = doc.createElement("span");
      editLink.textContent = "Edit";
      editLink.className = "pref-action-link";
      editLink.style.cursor = "pointer";
      editLink.addEventListener("click", () => handlePromptEdit(tpl.id));

      const refreshLink = doc.createElement("span");
      refreshLink.textContent = "Refresh";
      refreshLink.className = "pref-action-link";
      refreshLink.style.cursor = "pointer";
      refreshLink.addEventListener("click", async () => {
        try {
          await promptTemplateManager.reload();
          updatePromptsList(doc);
        } catch (error: any) {
          Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-refresh-templates-failed", { args: { error: error.message } }));
        }
      });

      wrapper.appendChild(editLink);
      wrapper.appendChild(refreshLink);
    }

    promptsList.appendChild(item);
  }
}

// ==================== Prompt Template Actions ====================

/**
 * Handle "Edit" button click for a custom prompt template.
 * Copies the file path to clipboard and shows instructions to user.
 */
export async function handlePromptEdit(templateId: string): Promise<void> {
  const templates = promptTemplateManager.listTemplates();
  const template = templates.find(t => t.id === templateId);

  if (!template?.filePath) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-cannot-edit-builtin"));
    return;
  }

  // Copy file path to clipboard using ClipboardManager (handles Zotero/XPCOM/Web APIs)
  const success = await writeClipboard(template.filePath);
  if (!success) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-copy-path-failed", { args: { path: template.filePath } }));
    return;
  }

  Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-path-copied", { args: { path: template.filePath } }));
}

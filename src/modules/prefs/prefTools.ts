import { getString } from "../../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import ToolManager from "../../core/tool/ToolManager";
import { PREFIX, safeJsonParse, createXUL, renderGroupedList } from "./prefUtils";

export function updateToolsList(doc: Document) {
  const toolsList = doc.getElementById(`${PREFIX}-tools-list`);
  if (!toolsList) return;

  while (toolsList.firstChild) {
    toolsList.removeChild(toolsList.firstChild);
  }

  const tools = ToolManager.listTools();
  if (tools.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("prefs-no-tools-loaded");
    emptyItem.appendChild(emptyDiv);
    toolsList.appendChild(emptyItem);
    return;
  }

  // Migrate renamed tool IDs in tools.disabled preference (run once)
  let disabledTools: string[] = safeJsonParse<string[]>((getPref("tools.disabled") as string | null) ?? "[]", []);
  if (!getPrefDynamic("tools.migrationV2Done")) {
    const toolIdMapping: Record<string, string> = {
      "search-items": "search-library",
      "smart-summary": "summarize-paper",
      "smart-recommend": "recommend-papers",
      "list-items-without-pdf": "list-missing-pdfs",
      "sort-by-relevance": "rank-items-by-relevance",
    };
    const migrated = disabledTools.map((id: string) => toolIdMapping[id] || id);
    if (migrated.some((id, i) => id !== disabledTools[i])) {
      setPref("tools.disabled", JSON.stringify(migrated));
      disabledTools = migrated;
    }
    setPrefDynamic("tools.migrationV2Done", true);
  }

  renderGroupedList(
    doc,
    toolsList,
    tools,
    (tool) => tool.category || getString("pref-tools-category-other"),
    (category) => category,
    (tool, wrapper) => {
      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = !disabledTools.includes(tool.id);
      checkbox.style.cssText = "width: 24px; margin: 0;";
      checkbox.addEventListener("change", () => {
        toggleTool(tool.id, checkbox.checked);
      });

      const nameSpan = doc.createElement("span");
      nameSpan.textContent = tool.name;
      nameSpan.className = "pref-list-name";

      const typeSpan = doc.createElement("span");
      if (tool.isPreset) {
        typeSpan.textContent = getString("prefs-tool-tag-preset");
        typeSpan.style.cssText = "width: 60px; color: var(--color-accent); font-size: 12px; white-space: nowrap; text-align: center;";
      } else {
        typeSpan.textContent = getString("prefs-tool-tag-builtin");
        typeSpan.style.cssText = "width: 60px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";
      }

      wrapper.appendChild(checkbox);
      wrapper.appendChild(nameSpan);
      wrapper.appendChild(typeSpan);
    },
  );
}

export function toggleTool(toolId: string, enabled: boolean) {
  const disabled: string[] = safeJsonParse<string[]>((getPref("tools.disabled") as string | null) ?? "[]", []);
  if (enabled) {
    const idx = disabled.indexOf(toolId);
    if (idx >= 0) disabled.splice(idx, 1);
  } else {
    if (!disabled.includes(toolId)) disabled.push(toolId);
  }
  setPref("tools.disabled", JSON.stringify(disabled));
}

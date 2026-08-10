import { getString } from "../../utils/locale";
import { getPref, setPref } from "../../utils/prefs";
import ToolManager from "../../core/tool/ToolManager";
import { PREFIX, NULL_WIN, safeJsonParse, createXUL, renderGroupedList } from "./prefUtils";

/** Persistent bypass mode kind: "all" = skip every tool, "whitelist" = only skip listed tools. */
type BypassModeKind = "all" | "whitelist";

function getBypassModeKind(): BypassModeKind {
  const raw = getPref("security.bypassModeKind") as string | null;
  return raw === "all" ? "all" : "whitelist";
}

function setBypassModeKind(kind: BypassModeKind): void {
  setPref("security.bypassModeKind", kind);
}

/**
 * Initialize Tool Approval preference UI:
 * - Radio buttons (Bypass All / Custom Whitelist)
 * - Whitelist tool list with checkboxes
 * - Cascading disable when bypass is off
 */
export function initToolApprovalUI(doc: Document) {
  const bypassCheckbox = doc.getElementById(`${PREFIX}-bypass-mode`) as HTMLInputElement | null;
  const optionsDiv = doc.getElementById(`${PREFIX}-bypass-options`) as HTMLElement | null;
  const radioAll = doc.getElementById(`${PREFIX}-bypass-mode-all`) as HTMLInputElement | null;
  const radioWhitelist = doc.getElementById(`${PREFIX}-bypass-mode-whitelist`) as HTMLInputElement | null;
  const filterInput = doc.getElementById(`${PREFIX}-bypass-filter`) as HTMLInputElement | null;
  const warningContainer = doc.getElementById(`${PREFIX}-bypass-warning-container`) as HTMLElement | null;

  if (!bypassCheckbox || !optionsDiv) return;

  // Radio state is driven by the explicit bypassModeKind preference — NOT the whitelist length.
  // (Empty whitelist under "Custom Whitelist" must NOT silently become "Bypass All".)
  const kind = getBypassModeKind();
  if (radioAll) radioAll.checked = kind === "all";
  if (radioWhitelist) radioWhitelist.checked = kind === "whitelist";

  // Render whitelist list
  updateBypassWhitelistList(doc);

  // Cascading disable: bypass off → disable options
  const updateOptionsState = () => {
    const enabled = bypassCheckbox.checked;
    optionsDiv.style.opacity = enabled ? "1" : "0.5";
    optionsDiv.style.pointerEvents = enabled ? "auto" : "none";
    if (filterInput) filterInput.disabled = !enabled;
    if (warningContainer) {
      warningContainer.style.display = enabled ? "" : "none";
    }
  };
  bypassCheckbox.addEventListener("change", () => {
    if (bypassCheckbox.checked) {
      // Enabling Bypass Mode is a destructive action — require explicit confirm
      const confirmed = Services.prompt.confirm(
        NULL_WIN,
        "Leadero",
        getString("pref-tool-approval-enable-confirm" as any),
      );
      if (!confirmed) {
        bypassCheckbox.checked = false;
        return;
      }
      // First-time enable: default to safe "Custom Whitelist" with empty list
      // (nothing bypassed). User must explicitly opt into "Bypass All".
      if (getBypassModeKind() === "whitelist" && radioWhitelist) {
        radioWhitelist.checked = true;
        if (radioAll) radioAll.checked = false;
        setPref("security.bypassWhitelist", "[]");
        updateBypassWhitelistList(doc);
      }
    }
    updateOptionsState();
  });
  updateOptionsState();

  // Radio button handlers — persist the explicit mode kind.
  const handleRadioChange = () => {
    if (radioAll?.checked) {
      setBypassModeKind("all");
      // "Bypass All" never needs a per-tool list; keep it empty to avoid stale entries.
      setPref("security.bypassWhitelist", "[]");
      updateBypassWhitelistList(doc);
    } else if (radioWhitelist?.checked) {
      setBypassModeKind("whitelist");
      // Keep current whitelist contents so user can edit incrementally; only reset on first enable.
      updateBypassWhitelistList(doc);
    }
  };

  if (radioAll) radioAll.addEventListener("change", handleRadioChange);
  if (radioWhitelist) radioWhitelist.addEventListener("change", handleRadioChange);
}

function updateBypassWhitelistList(doc: Document) {
  const listEl = doc.getElementById(`${PREFIX}-bypass-whitelist-list`);
  if (!listEl) return;

  // Clear existing items
  while (listEl.firstChild) {
    listEl.removeChild(listEl.firstChild);
  }

  const whitelist: string[] = safeJsonParse<string[]>(
    (getPref("security.bypassWhitelist") as string | null) ?? "[]", [],
  );
  const whitelistSet = new Set(whitelist);

  const tools = ToolManager.listTools();
  if (tools.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("prefs-no-tools-loaded");
    emptyItem.appendChild(emptyDiv);
    listEl.appendChild(emptyItem);
    return;
  }

  renderGroupedList(
    doc,
    listEl,
    tools,
    (tool) => tool.category || getString("pref-tools-category-other"),
    (category) => category,
    (tool, wrapper) => {
      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = whitelistSet.has(tool.id);
      checkbox.style.cssText = "width: 24px; margin: 0;";
      checkbox.addEventListener("change", () => {
        toggleBypassWhitelistTool(tool.id, checkbox.checked);
      });

      const nameSpan = doc.createElement("span");
      nameSpan.textContent = tool.name;
      nameSpan.className = "pref-list-name";

      wrapper.appendChild(checkbox);
      wrapper.appendChild(nameSpan);
    },
  );
}

function toggleBypassWhitelistTool(toolId: string, checked: boolean) {
  const whitelist: string[] = safeJsonParse<string[]>(
    (getPref("security.bypassWhitelist") as string | null) ?? "[]", [],
  );
  if (checked) {
    if (!whitelist.includes(toolId)) whitelist.push(toolId);
  } else {
    const idx = whitelist.indexOf(toolId);
    if (idx >= 0) whitelist.splice(idx, 1);
  }
  setPref("security.bypassWhitelist", JSON.stringify(whitelist));
}

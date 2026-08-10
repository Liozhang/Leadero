// Agent editor: tools checklist, soul editor, and detail view.
// Extracted from prefAgent.ts.

import type { EmbeddedSoul } from "../../core/routing/types";
import { getString } from "../../utils/locale";
import ToolManager from "../../core/tool/ToolManager";
import * as AgentStore from "../../core/routing/AgentStore";
import {
  setFieldState,
  updateLevelBadge,
} from "./prefAgentList";
import {
  getAgentFormIsNew,
  setAgentFormIsNew,
  getCurrentAgentId,
  setCurrentAgentId,
  getLoadSeq,
  nextLoadSeq,
} from "./prefAgentState";

// ==================== Tools Checklist ====================

export function populateToolsList(doc: Document, selectedTools?: string[]) {
  const container = doc.getElementById("leadero-agent-tools-list");
  if (!container) return;

  while (container.firstChild) container.removeChild(container.firstChild);

  const tools = ToolManager.listTools();
  const selected = new Set(selectedTools || []);

  for (const tool of tools) {
    const enabled = ToolManager.isToolEnabled(tool.id);
    const row = doc.createElement("div");
    row.className = "tool-checkbox-row";
    if (!enabled) row.classList.add("disabled");

    const checkbox = doc.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selected.has(tool.id);
    checkbox.setAttribute("data-tool-id", tool.id);
    checkbox.style.margin = "0";

    const label = doc.createElement("span");
    label.textContent = tool.name || tool.id;
    if (!enabled) {
      label.style.opacity = "0.5";
      label.style.color = "gray";
    }

    row.appendChild(checkbox);
    row.appendChild(label);
    if (!enabled) {
      const tag = doc.createElement("span");
      tag.textContent = ` (${getString("toolbar-tool-disabled")})`;
      tag.style.cssText = "font-size: 10px; color: gray; font-style: italic;";
      row.appendChild(tag);
    }
    container.appendChild(row);
  }
}

export function readSelectedTools(doc: Document): string[] {
  const container = doc.getElementById("leadero-agent-tools-list");
  if (!container) return [];

  const tools: string[] = [];
  const checkboxes = container.querySelectorAll("input[type=checkbox]");
  for (const cb of checkboxes) {
    if ((cb as HTMLInputElement).checked) {
      const id = cb.getAttribute("data-tool-id");
      if (id) tools.push(id);
    }
  }
  return tools;
}

export function setToolsReadonly(doc: Document, readonly: boolean) {
  const container = doc.getElementById("leadero-agent-tools-list");
  if (!container) return;
  const checkboxes = container.querySelectorAll("input[type=checkbox]");
  for (const cb of checkboxes) {
    (cb as HTMLInputElement).disabled = readonly;
  }
}

// ==================== Soul Editor ====================

export function fillSoulEditor(doc: Document, soul?: EmbeddedSoul) {
  const personality = doc.getElementById("leadero-agent-personality") as HTMLTextAreaElement;
  const values = doc.getElementById("leadero-agent-values") as HTMLTextAreaElement;
  const constraints = doc.getElementById("leadero-agent-constraints") as HTMLTextAreaElement;
  const guidelines = doc.getElementById("leadero-agent-guidelines") as HTMLTextAreaElement;

  if (personality) personality.value = soul?.personality || "";
  if (values) values.value = soul?.values || "";
  if (constraints) constraints.value = soul?.constraints || "";
  if (guidelines) guidelines.value = soul?.guidelines || "";
}

export function readSoulEditor(doc: Document): EmbeddedSoul {
  const personality = doc.getElementById("leadero-agent-personality") as HTMLTextAreaElement;
  const values = doc.getElementById("leadero-agent-values") as HTMLTextAreaElement;
  const constraints = doc.getElementById("leadero-agent-constraints") as HTMLTextAreaElement;
  const guidelines = doc.getElementById("leadero-agent-guidelines") as HTMLTextAreaElement;

  return {
    personality: personality?.value || "",
    values: values?.value || undefined,
    constraints: constraints?.value || undefined,
    guidelines: guidelines?.value || undefined,
  };
}

export function setSoulEditorReadonly(doc: Document, readonly: boolean) {
  const ids = ["leadero-agent-personality", "leadero-agent-values", "leadero-agent-constraints", "leadero-agent-guidelines"];
  for (const id of ids) {
    const el = doc.getElementById(id) as HTMLElement;
    if (el) setFieldState(el, readonly);
  }
}

// ==================== Show Agent Detail ====================

export function showAgentDetail(doc: Document, agentId?: string) {
  const detail = doc.getElementById("leadero-agent-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-agent-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-agent-cancel-btn") as HTMLElement | null;
  const restoreBtn = doc.getElementById("leadero-agent-restore-btn") as HTMLElement | null;
  const cloneBtn = doc.getElementById("leadero-agent-clone-btn") as HTMLElement | null;
  if (!detail || !confirmBtn) return;

  // Reset all field states to editable
  const nameInput = doc.getElementById("leadero-agent-name") as HTMLInputElement;
  const descInput = doc.getElementById("leadero-agent-description") as HTMLInputElement;
  const tempInput = doc.getElementById("leadero-agent-temperature") as HTMLInputElement;
  const defaultCb = doc.getElementById("leadero-agent-default") as any;

  if (nameInput) setFieldState(nameInput, false);
  if (descInput) setFieldState(descInput, false);
  if (tempInput) setFieldState(tempInput, false);
  if (defaultCb) setFieldState(defaultCb, false);
  setSoulEditorReadonly(doc, false);

  // Default visibility
  if (restoreBtn) restoreBtn.style.display = "none";
  if (cloneBtn) cloneBtn.style.display = "";

  if (!agentId) {
    // New agent mode
    setAgentFormIsNew(true);
    setCurrentAgentId(null);
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-agent-confirm-add");
    if (cancelBtn) cancelBtn.style.display = "";

    // Clear fields
    if (nameInput) nameInput.value = "";
    if (descInput) descInput.value = "";
    if (tempInput) tempInput.value = "0.7";
    if (defaultCb) defaultCb.checked = false;

    fillSoulEditor(doc);
    populateToolsList(doc);
    updateLevelBadge(doc, "custom");
    return;
  }

  // Edit existing agent
  setAgentFormIsNew(false);
  setCurrentAgentId(agentId);
  detail.style.display = "";
  confirmBtn.textContent = getString("pref-agent-save");
  if (cancelBtn) cancelBtn.style.display = "";

  const seq = nextLoadSeq();
  AgentStore.getAgent(agentId).then(agent => {
    // Discard stale result if user clicked another agent before this resolved
    if (seq !== getLoadSeq()) return;

    if (!agent) {
      detail.style.display = "none";
      return;
    }

    const level = agent.level || "custom";

    if (nameInput) nameInput.value = agent.name;
    if (descInput) descInput.value = agent.description || "";
    if (tempInput) tempInput.value = String(agent.temperature ?? 0.7);
    if (defaultCb) defaultCb.checked = agent.default || false;

    // Fill soul editor from embedded soul
    fillSoulEditor(doc, agent.soul);
    populateToolsList(doc, agent.tools);

    // Level badge
    updateLevelBadge(doc, level);

    // Level-based field restrictions
    if (level === "system") {
      // System: all fields disabled, no clone/restore
      if (nameInput) setFieldState(nameInput, true);
      if (descInput) setFieldState(descInput, true);
      if (tempInput) setFieldState(tempInput, true);
      if (defaultCb) setFieldState(defaultCb, true);
      setSoulEditorReadonly(doc, true);
      if (cloneBtn) cloneBtn.style.display = "none";
      if (restoreBtn) restoreBtn.style.display = "none";
      // Disable tool checkboxes
      setToolsReadonly(doc, true);
    } else if (level === "preset") {
      // Preset: name/description disabled, soul disabled, tools/temperature editable
      if (nameInput) setFieldState(nameInput, true);
      if (descInput) setFieldState(descInput, true);
      setSoulEditorReadonly(doc, true);
      // Show restore button for preset agents
      if (restoreBtn) restoreBtn.style.display = "";
    } else {
      // Custom: all editable
      if (restoreBtn) restoreBtn.style.display = "none";
    }
  }).catch(() => {
    // Agent data failed to load — hide the detail panel
    detail.style.display = "none";
  });
}

export function hideAgentDetail(doc: Document) {
  setAgentFormIsNew(false);
  setCurrentAgentId(null);
  const detail = doc.getElementById("leadero-agent-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
}

// Re-exported for bindAgentEvents which reads this flag
export {
  getAgentFormIsNew,
  setAgentFormIsNew,
  getCurrentAgentId,
  setCurrentAgentId,
};

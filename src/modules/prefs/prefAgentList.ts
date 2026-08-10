// Agent list rendering and level helpers.
// Extracted from prefAgent.ts.

import type { AgentLevel } from "../../core/routing/types";
import { getString } from "../../utils/locale";
import { createXUL } from "./prefUtils";
import * as AgentStore from "../../core/routing/AgentStore";
import { getCurrentAgentId, setCurrentAgentId } from "./prefAgentState";

// ==================== Level Helpers ====================

export function getLevelLabel(level?: AgentLevel): string {
  if (!level || level === "custom") return getString("pref-agent-level-custom");
  return getString(`pref-agent-level-${level}` as any);
}

export function getLevelTagClass(level?: AgentLevel): string {
  switch (level) {
    case "system": return "adapter-tag adapter-openai";
    case "preset": return "adapter-tag adapter-google";
    case "custom": return "adapter-tag adapter-anthropic";
    default: return "adapter-tag adapter-openai";
  }
}

/** Apply readonly/disabled state to an element based on agent level. */
export function setFieldState(el: HTMLElement, readonly: boolean) {
  if (readonly) {
    el.classList.add("field-readonly");
    (el as any).disabled = true;
  } else {
    el.classList.remove("field-readonly");
    (el as any).disabled = false;
  }
}

// ==================== Level Badge ====================

export function updateLevelBadge(doc: Document, level?: AgentLevel) {
  const badge = doc.getElementById("leadero-agent-level-badge");
  if (!badge) return;

  badge.textContent = getLevelLabel(level);
  badge.className = "agent-level-badge " + getLevelTagClass(level);
}

// ==================== Section Toggle ====================

export function toggleSection(doc: Document, sectionEl: HTMLElement) {
  const content = sectionEl.querySelector(".pref-section-content") as HTMLElement | null;
  const chevron = sectionEl.querySelector(".pref-section-chevron") as HTMLElement | null;
  if (!content) return;

  if (content.classList.contains("collapsed")) {
    content.classList.remove("collapsed");
    if (chevron) chevron.textContent = "\u25C6";
  } else {
    content.classList.add("collapsed");
    if (chevron) chevron.textContent = "\u25B8";
  }
}

// ==================== Agent List ====================

export interface AgentListHandlers {
  handleCloneAgent?: (doc: Document, agentId: string) => Promise<void>;
  handleDeleteAgent?: (doc: Document, agentId: string) => Promise<void>;
}

export async function renderAgentList(doc: Document, handlers?: AgentListHandlers) {
  const list = doc.getElementById("leadero-agent-list");
  if (!list) return;

  while (list.firstChild) list.removeChild(list.firstChild);

  const agents = await AgentStore.listAgents();

  if (agents.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("pref-no-agents");
    emptyItem.appendChild(emptyDiv);
    list.appendChild(emptyItem);
    return;
  }

  for (const agent of agents) {
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", agent.id);
    const level = agent.level || "custom";

    const wrapper = doc.createElement("div");
    wrapper.style.cssText = "display: flex; align-items: center;";

    // System agents: gray out entire row
    if (level === "system") {
      wrapper.style.opacity = "0.6";
    }

    // Name (flex:1)
    const nameSpan = doc.createElement("span");
    nameSpan.textContent = agent.name;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    // Level tag (60px)
    const levelSpan = doc.createElement("span");
    const levelTag = doc.createElement("span");
    levelTag.className = getLevelTagClass(level);
    levelTag.textContent = getLevelLabel(level);
    if (level === "system") {
      levelTag.style.opacity = "0.7";
    }
    levelSpan.appendChild(levelTag);
    levelSpan.style.cssText = "width: 60px; text-align: center;";

    // Tools count (50px)
    const toolCountSpan = doc.createElement("span");
    toolCountSpan.textContent = String(agent.tools?.length ?? 0);
    toolCountSpan.style.cssText = "width: 50px; color: var(--fill-secondary); font-size: var(--text-xs); text-align: center;";

    // Default badge (40px)
    const defaultSpan = doc.createElement("span");
    if (agent.default) {
      const badge = doc.createElement("span");
      badge.textContent = getString("pref-agent-default-badge");
      badge.className = "feature-badge";
      defaultSpan.appendChild(badge);
    }
    defaultSpan.style.cssText = "width: 40px; text-align: center;";

    // Clone button (30px) — shown for preset and custom
    const cloneSpan = doc.createElement("span");
    if (level !== "system") {
      cloneSpan.textContent = "\u2398";
      cloneSpan.className = "list-row-clone";
      cloneSpan.addEventListener("click", async (e: Event) => {
        e.stopPropagation();
        if (handlers?.handleCloneAgent) {
          await handlers.handleCloneAgent(doc, agent.id);
        }
      });
    }
    cloneSpan.style.cssText = "width: 30px; text-align: center;";

    // Delete button (30px) — only for custom agents
    const deleteSpan = doc.createElement("span");
    if (level === "custom") {
      deleteSpan.textContent = "\u00d7";
      deleteSpan.className = "list-row-delete";
      deleteSpan.addEventListener("click", async (e: Event) => {
        e.stopPropagation();
        if (handlers?.handleDeleteAgent) {
          await handlers.handleDeleteAgent(doc, agent.id);
        }
      });
    }
    deleteSpan.style.cssText = "width: 30px; text-align: center; flex-shrink: 0;";

    wrapper.appendChild(nameSpan);
    wrapper.appendChild(levelSpan);
    wrapper.appendChild(toolCountSpan);
    wrapper.appendChild(defaultSpan);
    wrapper.appendChild(cloneSpan);
    wrapper.appendChild(deleteSpan);
    item.appendChild(wrapper);
    list.appendChild(item);
  }

  // Restore selection
  const selectedId = getCurrentAgentId();
  if (selectedId) {
    const items = list.querySelectorAll("richlistitem");
    for (const item of items) {
      if (item.getAttribute("value") === selectedId) {
        (list as any).selectedItem = item;
        break;
      }
    }
  }
}

// Re-export to keep consumers coupled to state changes from list interactions
export { setCurrentAgentId };

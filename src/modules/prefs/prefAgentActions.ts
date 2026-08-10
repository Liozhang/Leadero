// Agent CRUD handlers and event binding.
// Extracted from prefAgent.ts.

import SoulManager from "../../core/soul/SoulManager";
import * as AgentStore from "../../core/routing/AgentStore";
import type { AgentConfig } from "../../core/routing/types";
import { getString } from "../../utils/locale";
import { NULL_WIN, showFeedback, PREFIX } from "./prefUtils";
import {
  readSelectedTools,
  readSoulEditor,
  showAgentDetail,
  hideAgentDetail,
  getAgentFormIsNew,
  setAgentFormIsNew,
  getCurrentAgentId,
  setCurrentAgentId,
} from "./prefAgentEditor";

// ==================== Init ====================

export async function initAgentUI(doc: Document) {
  // Ensure DB table exists (prefs window may open before main startup completes)
  await AgentStore.initialize();
  const { renderAgentList } = await import("./prefAgentList");
  await renderAgentList(doc, { handleCloneAgent, handleDeleteAgent });
  bindAgentEvents(doc);
}

// ==================== Confirm Agent ====================

async function clearOtherDefaults(excludeId: string) {
  try {
    const allAgents = await AgentStore.listAgents();
    for (const a of allAgents) {
      if (a.default && a.id !== excludeId) {
        a.default = false;
        await AgentStore.saveAgent(a);
      }
    }
  } catch {
    // Partial failure is acceptable — default resolution will still work
    // by picking the first default found. Next prefs open will be consistent.
  }
}

export async function handleAgentConfirm(doc: Document) {
  const nameInput = doc.getElementById("leadero-agent-name") as HTMLInputElement;
  const descInput = doc.getElementById("leadero-agent-description") as HTMLInputElement;
  const tempInput = doc.getElementById("leadero-agent-temperature") as HTMLInputElement;
  const defaultCb = doc.getElementById("leadero-agent-default") as any;

  const name = nameInput?.value?.trim();

  if (!name) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-agent-name-soul-required"));
    return;
  }

  const tools = readSelectedTools(doc);
  const soulData = readSoulEditor(doc);
  const now = Date.now();

  if (getAgentFormIsNew()) {
    const id = `custom_${now}`;
    const agent: AgentConfig = {
      id,
      name,
      description: descInput?.value?.trim() || undefined,
      soulId: "",
      level: "custom",
      soul: soulData,
      tools: tools.length > 0 ? tools : undefined,
      temperature: parseFloat(tempInput?.value) ?? 0.7,
      default: defaultCb?.checked || false,
      createdAt: now,
      updatedAt: now,
    };

    await AgentStore.saveAgent(agent);
    setCurrentAgentId(id);

    // Clear other defaults when creating a new default agent
    if (agent.default) {
      await clearOtherDefaults(id);
    }
  } else {
    const currentId = getCurrentAgentId();
    if (!currentId) return;

    const existing = await AgentStore.getAgent(currentId);
    if (!existing) return;

    const level = existing.level || "custom";

    // System agents cannot be saved
    if (level === "system") {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-agent-system-locked"));
      return;
    }

    // Preset agents: name and soul cannot be modified
    if (level === "preset") {
      existing.description = descInput?.value?.trim() || undefined;
      existing.tools = tools.length > 0 ? tools : undefined;
      existing.temperature = parseFloat(tempInput?.value) ?? 0.7;
    } else {
      // Custom: all fields editable
      existing.name = name;
      existing.description = descInput?.value?.trim() || undefined;
      existing.soul = soulData;
      existing.tools = tools.length > 0 ? tools : undefined;
      existing.temperature = parseFloat(tempInput?.value) ?? 0.7;
    }

    existing.updatedAt = now;

    // Handle default change
    const isDefault = defaultCb?.checked || false;
    if (isDefault && !existing.default) {
      await clearOtherDefaults(existing.id);
    }
    existing.default = isDefault;

    await AgentStore.saveAgent(existing);
  }

  showFeedback(doc, `${PREFIX}-feedback-agent`, getString("pref-agent-saved"), false);
  const { renderAgentList } = await import("./prefAgentList");
  await renderAgentList(doc, { handleCloneAgent, handleDeleteAgent });
  hideAgentDetail(doc);
}

// ==================== Delete Agent ====================

export async function handleDeleteAgent(doc: Document, agentId: string) {
  const agent = await AgentStore.getAgent(agentId);
  if (!agent) return;

  // Only custom agents can be deleted
  const level = agent.level || "custom";
  if (level !== "custom") return;

  const confirmed = Services.prompt.confirm(
    NULL_WIN,
    "Leadero",
    getString("pref-agent-delete-confirm", { args: { name: agent.name } }),
  );
  if (!confirmed) return;

  await AgentStore.removeAgent(agentId);
  showFeedback(doc, `${PREFIX}-feedback-agent`, getString("pref-agent-deleted"), false);
  if (getCurrentAgentId() === agentId) {
    setCurrentAgentId(null);
  }
  const { renderAgentList } = await import("./prefAgentList");
  await renderAgentList(doc, { handleCloneAgent, handleDeleteAgent });
  hideAgentDetail(doc);
}

// ==================== Clone Agent ====================

export async function handleCloneAgent(doc: Document, sourceAgentId: string) {
  const source = await AgentStore.getAgent(sourceAgentId);
  if (!source) return;

  const now = Date.now();
  const cloned: AgentConfig = {
    id: `custom_${now}`,
    name: `${source.name} (${getString("pref-agent-clone-name")})`,
    description: source.description,
    soulId: source.soulId || "",
    level: "custom",
    soul: source.soul ? { ...source.soul } : undefined,
    tools: source.tools ? [...source.tools] : undefined,
    temperature: source.temperature,
    default: false,
    permissions: source.permissions ? { ...source.permissions } : undefined,
    params: source.params ? { ...source.params } : undefined,
    createdAt: now,
    updatedAt: now,
  };

  await AgentStore.saveAgent(cloned);
  showFeedback(doc, `${PREFIX}-feedback-agent`, getString("pref-agent-cloned"), false);
  setCurrentAgentId(cloned.id);
  const { renderAgentList } = await import("./prefAgentList");
  await renderAgentList(doc, { handleCloneAgent, handleDeleteAgent });

  // Open the cloned agent for editing
  showAgentDetail(doc, cloned.id);
}

// ==================== Restore Default ====================

async function handleRestoreDefault(doc: Document) {
  const currentId = getCurrentAgentId();
  if (!currentId) return;

  const agent = await AgentStore.getAgent(currentId);
  if (!agent) return;

  const level = agent.level || "custom";
  if (level !== "preset") return;

  const confirmed = Services.prompt.confirm(
    NULL_WIN,
    "Leadero",
    getString("pref-agent-restore-confirm", { args: { name: agent.name } }),
  );
  if (!confirmed) return;

  // Re-read soul data from SoulManager
  if (agent.soulId) {
    const embeddedSoul = SoulManager.buildEmbeddedSoul(agent.soulId);
    if (embeddedSoul) {
      agent.soul = embeddedSoul;
    }
  }

  agent.updatedAt = Date.now();
  await AgentStore.saveAgent(agent);
  showFeedback(doc, `${PREFIX}-feedback-agent`, getString("pref-agent-restored"), false);

  // Refresh the detail view
  showAgentDetail(doc, currentId);
}

// ==================== Event Binding ====================

function bindAgentEvents(doc: Document) {
  const agentList = doc.getElementById("leadero-agent-list") as any;
  if (agentList) {
    agentList.addEventListener("select", () => {
      if (getAgentFormIsNew()) {
        setAgentFormIsNew(false);
      }
      const selected = agentList.selectedItem;
      if (selected) {
        const value = selected.getAttribute("value");
        setCurrentAgentId(value);
        showAgentDetail(doc, value);
      }
    });
  }

  doc.getElementById("leadero-agent-add-btn")?.addEventListener("click", () => {
    if (agentList) agentList.clearSelection();
    showAgentDetail(doc);
  });

  doc.getElementById("leadero-agent-confirm-btn")?.addEventListener("click", async () => {
    try { await handleAgentConfirm(doc); } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || String(e));
    }
  });

  doc.getElementById("leadero-agent-cancel-btn")?.addEventListener("click", () => {
    hideAgentDetail(doc);
  });

  // Restore default button
  doc.getElementById("leadero-agent-restore-btn")?.addEventListener("click", async () => {
    try { await handleRestoreDefault(doc); } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || String(e));
    }
  });

  // Clone button in modal footer
  doc.getElementById("leadero-agent-clone-btn")?.addEventListener("click", async () => {
    const currentId = getCurrentAgentId();
    if (currentId) {
      await handleCloneAgent(doc, currentId);
    }
  });

  // Agent modal close button (×)
  doc.getElementById("leadero-agent-modal-close")?.addEventListener("click", () => {
    hideAgentDetail(doc);
  });

  // Agent modal backdrop click
  const agentBackdrop = doc.getElementById("leadero-agent-backdrop");
  if (agentBackdrop) {
    agentBackdrop.addEventListener("click", () => {
      hideAgentDetail(doc);
    });
  }

  // Section toggle for collapsible sections
  const soulSection = doc.querySelector('.pref-detail-section[data-section="soul"]');
  if (soulSection) {
    const toggle = soulSection.querySelector('[data-action="toggle-section"]');
    if (toggle) {
      toggle.addEventListener("click", async () => {
        const { toggleSection } = await import("./prefAgentList");
        toggleSection(doc, soulSection as HTMLElement);
      });
    }
  }

  // ESC key to close agent modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      const agentDetail = doc.getElementById("leadero-agent-detail") as HTMLElement | null;
      if (agentDetail && agentDetail.style.display !== "none") {
        // If user is editing a text field, ESC just blurs instead of closing the modal
        const active = doc.activeElement;
        if (active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT")) {
          (active as HTMLElement).blur();
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        hideAgentDetail(doc);
        e.preventDefault();
      }
    }
  });
}

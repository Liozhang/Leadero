import SoulManager from "../../core/soul/SoulManager";
import SkillManager from "../../core/skill/SkillManager";
import * as AgentStore from "../../core/routing/AgentStore";
import type { AgentConfig } from "../../core/routing/types";
import { getString } from "../../utils/locale";
import { createXUL, NULL_WIN } from "./prefUtils";

// ==================== Agent Configuration Panel ====================

let agentFormIsNew = false;
let currentAgentId: string | null = null;
let loadSeq = 0;

export async function initAgentUI(doc: Document) {
  // Ensure DB table exists (prefs window may open before main startup completes)
  await AgentStore.initialize();
  await renderAgentList(doc);
  bindAgentEvents(doc);
}

// ==================== Agent List ====================

export async function renderAgentList(doc: Document) {
  const list = doc.getElementById("leadero-agent-list");
  if (!list) return;

  while (list.firstChild) list.removeChild(list.firstChild);

  const agents = await AgentStore.listAgents();

  if (agents.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = "-- No agents --";
    emptyItem.appendChild(emptyDiv);
    list.appendChild(emptyItem);
    return;
  }

  for (const agent of agents) {
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", agent.id);

    const wrapper = doc.createElement("div");
    wrapper.style.cssText = "display: flex; align-items: center;";

    // Name (flex:1)
    const nameSpan = doc.createElement("span");
    nameSpan.textContent = agent.name;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    // Soul (100px)
    const soulSpan = doc.createElement("span");
    const soulObj = SoulManager.listSouls().find(s => s.id === agent.soulId);
    soulSpan.textContent = soulObj?.name || agent.soulId || "-";
    soulSpan.style.cssText = "width: 100px; color: var(--fill-secondary); font-size: 12px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;";

    // Skills count (50px)
    const skillSpan = doc.createElement("span");
    skillSpan.textContent = String(agent.skills?.length || 0);
    skillSpan.style.cssText = "width: 50px; color: var(--fill-secondary); font-size: 12px; text-align: center;";

    // Default badge (40px)
    const defaultSpan = doc.createElement("span");
    if (agent.default) {
      const badge = doc.createElement("span");
      badge.textContent = "Default";
      badge.className = "feature-badge";
      defaultSpan.appendChild(badge);
    }
    defaultSpan.style.cssText = "width: 40px; text-align: center;";

    wrapper.appendChild(nameSpan);
    wrapper.appendChild(soulSpan);
    wrapper.appendChild(skillSpan);
    wrapper.appendChild(defaultSpan);
    item.appendChild(wrapper);
    list.appendChild(item);
  }

  // Restore selection
  if (currentAgentId) {
    const items = list.querySelectorAll("richlistitem");
    for (const item of items) {
      if (item.getAttribute("value") === currentAgentId) {
        (list as any).selectedItem = item;
        break;
      }
    }
  }
}

// ==================== Soul Dropdown ====================

function populateSoulDropdown(doc: Document, selectedSoulId?: string) {
  const select = doc.getElementById("leadero-agent-soul") as any;
  if (!select) return;

  let popup = select.menupopup;
  if (!popup) popup = select.querySelector("menupopup");
  if (!popup) return;

  while (popup.firstChild) popup.removeChild(popup.firstChild);

  const souls = SoulManager.listSouls();
  for (const soul of souls) {
    const item = createXUL(doc, "menuitem");
    item.setAttribute("label", soul.name);
    item.setAttribute("value", soul.id);
    popup.appendChild(item);
  }

  if (selectedSoulId) {
    select.value = selectedSoulId;
  }
}

// ==================== Skills Checklist ====================

function populateSkillsList(doc: Document, selectedSkills?: string[]) {
  const container = doc.getElementById("leadero-agent-skills-list");
  if (!container) return;

  while (container.firstChild) container.removeChild(container.firstChild);

  const skills = SkillManager.listSkills();
  const selected = new Set(selectedSkills || []);

  for (const skill of skills) {
    const row = doc.createElement("div");
    row.style.cssText = "display: flex; align-items: center; gap: 6px; padding: 2px 0;";

    const checkbox = doc.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selected.has(skill.id);
    checkbox.setAttribute("data-skill-id", skill.id);
    checkbox.style.cssText = "margin: 0;";

    const label = doc.createElement("span");
    label.textContent = skill.name || skill.id;
    label.style.cssText = "font-size: 12px;";

    row.appendChild(checkbox);
    row.appendChild(label);
    container.appendChild(row);
  }
}

function readSelectedSkills(doc: Document): string[] {
  const container = doc.getElementById("leadero-agent-skills-list");
  if (!container) return [];

  const skills: string[] = [];
  const checkboxes = container.querySelectorAll("input[type=checkbox]");
  for (const cb of checkboxes) {
    if ((cb as HTMLInputElement).checked) {
      const id = cb.getAttribute("data-skill-id");
      if (id) skills.push(id);
    }
  }
  return skills;
}

// ==================== Show Agent Detail ====================

function showAgentDetail(doc: Document, agentId?: string) {
  const detail = doc.getElementById("leadero-agent-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-agent-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-agent-cancel-btn") as HTMLElement | null;
  if (!detail || !confirmBtn) return;

  if (!agentId) {
    // New agent mode
    agentFormIsNew = true;
    currentAgentId = null;
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-agent-confirm-add");
    if (cancelBtn) cancelBtn.style.display = "";

    // Clear fields
    const nameInput = doc.getElementById("leadero-agent-name") as HTMLInputElement;
    const descInput = doc.getElementById("leadero-agent-description") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-agent-temperature") as HTMLInputElement;
    const defaultCb = doc.getElementById("leadero-agent-default") as any;
    if (nameInput) nameInput.value = "";
    if (descInput) descInput.value = "";
    if (tempInput) tempInput.value = "0.7";
    if (defaultCb) defaultCb.checked = false;

    populateSoulDropdown(doc);
    populateSkillsList(doc);
    return;
  }

  // Edit existing agent
  agentFormIsNew = false;
  currentAgentId = agentId;
  detail.style.display = "";
  confirmBtn.textContent = getString("pref-agent-save");
  if (cancelBtn) cancelBtn.style.display = "";

  const seq = ++loadSeq;
  AgentStore.getAgent(agentId).then(agent => {
    // Discard stale result if user clicked another agent before this resolved
    if (seq !== loadSeq) return;

    if (!agent) {
      detail.style.display = "none";
      return;
    }

    const nameInput = doc.getElementById("leadero-agent-name") as HTMLInputElement;
    const descInput = doc.getElementById("leadero-agent-description") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-agent-temperature") as HTMLInputElement;
    const defaultCb = doc.getElementById("leadero-agent-default") as any;

    if (nameInput) nameInput.value = agent.name;
    if (descInput) descInput.value = agent.description || "";
    if (tempInput) tempInput.value = String(agent.temperature ?? 0.7);
    if (defaultCb) defaultCb.checked = agent.default || false;

    populateSoulDropdown(doc, agent.soulId);
    populateSkillsList(doc, agent.skills);
  }).catch(() => {
    // Agent data failed to load — hide the detail panel
    detail.style.display = "none";
  });
}

function hideAgentDetail(doc: Document) {
  agentFormIsNew = false;
  currentAgentId = null;
  const detail = doc.getElementById("leadero-agent-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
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

async function handleAgentConfirm(doc: Document) {
  const nameInput = doc.getElementById("leadero-agent-name") as HTMLInputElement;
  const soulSelect = doc.getElementById("leadero-agent-soul") as any;
  const descInput = doc.getElementById("leadero-agent-description") as HTMLInputElement;
  const tempInput = doc.getElementById("leadero-agent-temperature") as HTMLInputElement;
  const defaultCb = doc.getElementById("leadero-agent-default") as any;

  const name = nameInput?.value?.trim();
  const soulId = soulSelect?.value;

  if (!name || !soulId) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-agent-name-soul-required"));
    return;
  }

  const skills = readSelectedSkills(doc);

  if (agentFormIsNew) {
    const id = `agent_${Date.now()}`;
    const agent: AgentConfig = {
      id,
      name,
      description: descInput?.value?.trim() || undefined,
      soulId,
      skills: skills.length > 0 ? skills : undefined,
      temperature: parseFloat(tempInput?.value) || 0.7,
      default: defaultCb?.checked || false,
    };

    await AgentStore.saveAgent(agent);
    currentAgentId = id;

    // Clear other defaults when creating a new default agent
    if (agent.default) {
      await clearOtherDefaults(id);
    }
  } else if (currentAgentId) {
    const existing = await AgentStore.getAgent(currentAgentId);
    if (!existing) return;

    existing.name = name;
    existing.description = descInput?.value?.trim() || undefined;
    existing.soulId = soulId;
    existing.skills = skills.length > 0 ? skills : undefined;
    existing.temperature = parseFloat(tempInput?.value) || 0.7;

    // Handle default change
    const isDefault = defaultCb?.checked || false;
    if (isDefault && !existing.default) {
      await clearOtherDefaults(existing.id);
    }
    existing.default = isDefault;

    await AgentStore.saveAgent(existing);
  }

  await renderAgentList(doc);
  hideAgentDetail(doc);
}

// ==================== Delete Agent ====================

async function handleDeleteAgent(doc: Document, agentId: string) {
  const agent = await AgentStore.getAgent(agentId);
  if (!agent) return;

  const confirmed = Services.prompt.confirm(
    NULL_WIN,
    "Leadero",
    getString("pref-agent-delete-confirm", { args: { name: agent.name } }),
  );
  if (!confirmed) return;

  await AgentStore.removeAgent(agentId);
  if (currentAgentId === agentId) {
    currentAgentId = null;
  }
  await renderAgentList(doc);
  hideAgentDetail(doc);
}

// ==================== Event Binding ====================

function bindAgentEvents(doc: Document) {
  const agentList = doc.getElementById("leadero-agent-list") as any;
  if (agentList) {
    agentList.addEventListener("select", () => {
      if (agentFormIsNew) {
        agentFormIsNew = false;
      }
      const selected = agentList.selectedItem;
      if (selected) {
        currentAgentId = selected.getAttribute("value");
        showAgentDetail(doc, currentAgentId!);
      }
    });
  }

  doc.getElementById("leadero-agent-add-btn")?.addEventListener("click", () => {
    if (agentList) agentList.clearSelection();
    showAgentDetail(doc);
  });

  doc.getElementById("leadero-agent-confirm-btn")?.addEventListener("click", async () => {
    await handleAgentConfirm(doc);
  });

  doc.getElementById("leadero-agent-cancel-btn")?.addEventListener("click", () => {
    hideAgentDetail(doc);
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

  // ESC key to close agent modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      const agentDetail = doc.getElementById("leadero-agent-detail") as HTMLElement | null;
      if (agentDetail && agentDetail.style.display !== "none") {
        hideAgentDetail(doc);
        e.preventDefault();
      }
    }
  });
}

import SoulManager from "../../core/soul/SoulManager";
import SkillManager from "../../core/skill/SkillManager";
import * as AgentStore from "../../core/routing/AgentStore";
import type { AgentConfig, AgentLevel, EmbeddedSoul } from "../../core/routing/types";
import { getString } from "../../utils/locale";
import { createXUL, NULL_WIN, showFeedback, PREFIX } from "./prefUtils";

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

// ==================== Level Helpers ====================

function getLevelLabel(level?: AgentLevel): string {
  if (!level || level === "custom") return getString("pref-agent-level-custom");
  return getString(`pref-agent-level-${level}` as any);
}

function getLevelTagClass(level?: AgentLevel): string {
  switch (level) {
    case "system": return "adapter-tag adapter-openai";
    case "preset": return "adapter-tag adapter-google";
    case "custom": return "adapter-tag adapter-anthropic";
    default: return "adapter-tag adapter-openai";
  }
}

/** Apply readonly/disabled state to an element based on agent level. */
function setFieldState(el: HTMLElement, readonly: boolean) {
  if (readonly) {
    el.classList.add("field-readonly");
    (el as any).disabled = true;
  } else {
    el.classList.remove("field-readonly");
    (el as any).disabled = false;
  }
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

    // Skills count (50px)
    const skillSpan = doc.createElement("span");
    skillSpan.textContent = String(agent.skills?.length || 0);
    skillSpan.style.cssText = "width: 50px; color: var(--fill-secondary); font-size: var(--pref-font-size-small); text-align: center;";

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
      cloneSpan.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        handleCloneAgent(doc, agent.id);
      });
    }
    cloneSpan.style.cssText = "width: 30px; text-align: center;";

    // Delete button (30px) — only for custom agents
    const deleteSpan = doc.createElement("span");
    if (level === "custom") {
      deleteSpan.textContent = "\u00d7";
      deleteSpan.className = "list-row-delete";
      deleteSpan.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        handleDeleteAgent(doc, agent.id);
      });
    }
    deleteSpan.style.cssText = "width: 30px; text-align: center; flex-shrink: 0;";

    wrapper.appendChild(nameSpan);
    wrapper.appendChild(levelSpan);
    wrapper.appendChild(skillSpan);
    wrapper.appendChild(defaultSpan);
    wrapper.appendChild(cloneSpan);
    wrapper.appendChild(deleteSpan);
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

// ==================== Skills Checklist ====================

function populateSkillsList(doc: Document, selectedSkills?: string[]) {
  const container = doc.getElementById("leadero-agent-skills-list");
  if (!container) return;

  while (container.firstChild) container.removeChild(container.firstChild);

  const skills = SkillManager.listSkills();
  const selected = new Set(selectedSkills || []);

  for (const skill of skills) {
    const enabled = SkillManager.isSkillEnabled(skill.id);
    const row = doc.createElement("div");
    row.className = "skill-checkbox-row";
    if (!enabled) row.classList.add("disabled");

    const checkbox = doc.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selected.has(skill.id);
    checkbox.setAttribute("data-skill-id", skill.id);
    checkbox.style.margin = "0";

    const label = doc.createElement("span");
    label.textContent = skill.name || skill.id;
    if (!enabled) {
      label.style.opacity = "0.5";
      label.style.color = "gray";
    }

    row.appendChild(checkbox);
    row.appendChild(label);
    if (!enabled) {
      const tag = doc.createElement("span");
      tag.textContent = ` (${getString("toolbar-skill-disabled")})`;
      tag.style.cssText = "font-size: 10px; color: gray; font-style: italic;";
      row.appendChild(tag);
    }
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

// ==================== Soul Editor ====================

function fillSoulEditor(doc: Document, soul?: EmbeddedSoul) {
  const personality = doc.getElementById("leadero-agent-personality") as HTMLTextAreaElement;
  const values = doc.getElementById("leadero-agent-values") as HTMLTextAreaElement;
  const constraints = doc.getElementById("leadero-agent-constraints") as HTMLTextAreaElement;
  const guidelines = doc.getElementById("leadero-agent-guidelines") as HTMLTextAreaElement;

  if (personality) personality.value = soul?.personality || "";
  if (values) values.value = soul?.values || "";
  if (constraints) constraints.value = soul?.constraints || "";
  if (guidelines) guidelines.value = soul?.guidelines || "";
}

function readSoulEditor(doc: Document): EmbeddedSoul {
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

function setSoulEditorReadonly(doc: Document, readonly: boolean) {
  const ids = ["leadero-agent-personality", "leadero-agent-values", "leadero-agent-constraints", "leadero-agent-guidelines"];
  for (const id of ids) {
    const el = doc.getElementById(id) as HTMLElement;
    if (el) setFieldState(el, readonly);
  }
}

// ==================== Level Badge ====================

function updateLevelBadge(doc: Document, level?: AgentLevel) {
  const badge = doc.getElementById("leadero-agent-level-badge");
  if (!badge) return;

  badge.textContent = getLevelLabel(level);
  badge.className = "agent-level-badge " + getLevelTagClass(level);
}

// ==================== Section Toggle ====================

function toggleSection(doc: Document, sectionEl: HTMLElement) {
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

// ==================== Show Agent Detail ====================

function showAgentDetail(doc: Document, agentId?: string) {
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
    agentFormIsNew = true;
    currentAgentId = null;
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-agent-confirm-add");
    if (cancelBtn) cancelBtn.style.display = "";

    // Clear fields
    if (nameInput) nameInput.value = "";
    if (descInput) descInput.value = "";
    if (tempInput) tempInput.value = "0.7";
    if (defaultCb) defaultCb.checked = false;

    fillSoulEditor(doc);
    populateSkillsList(doc);
    updateLevelBadge(doc, "custom");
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

    const level = agent.level || "custom";

    if (nameInput) nameInput.value = agent.name;
    if (descInput) descInput.value = agent.description || "";
    if (tempInput) tempInput.value = String(agent.temperature ?? 0.7);
    if (defaultCb) defaultCb.checked = agent.default || false;

    // Fill soul editor from embedded soul
    fillSoulEditor(doc, agent.soul);
    populateSkillsList(doc, agent.skills);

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
      // Disable skill checkboxes
      setSkillsReadonly(doc, true);
    } else if (level === "preset") {
      // Preset: name/description disabled, soul disabled, skills/temperature editable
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

function setSkillsReadonly(doc: Document, readonly: boolean) {
  const container = doc.getElementById("leadero-agent-skills-list");
  if (!container) return;
  const checkboxes = container.querySelectorAll("input[type=checkbox]");
  for (const cb of checkboxes) {
    (cb as HTMLInputElement).disabled = readonly;
  }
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
  const descInput = doc.getElementById("leadero-agent-description") as HTMLInputElement;
  const tempInput = doc.getElementById("leadero-agent-temperature") as HTMLInputElement;
  const defaultCb = doc.getElementById("leadero-agent-default") as any;

  const name = nameInput?.value?.trim();

  if (!name) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-agent-name-soul-required"));
    return;
  }

  const skills = readSelectedSkills(doc);
  const soulData = readSoulEditor(doc);
  const now = Date.now();

  if (agentFormIsNew) {
    const id = `custom_${now}`;
    const agent: AgentConfig = {
      id,
      name,
      description: descInput?.value?.trim() || undefined,
      soulId: "",
      level: "custom",
      soul: soulData,
      skills: skills.length > 0 ? skills : undefined,
      temperature: parseFloat(tempInput?.value) || 0.7,
      default: defaultCb?.checked || false,
      createdAt: now,
      updatedAt: now,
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

    const level = existing.level || "custom";

    // System agents cannot be saved
    if (level === "system") {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-agent-system-locked"));
      return;
    }

    // Preset agents: name and soul cannot be modified
    if (level === "preset") {
      existing.description = descInput?.value?.trim() || undefined;
      existing.skills = skills.length > 0 ? skills : undefined;
      existing.temperature = parseFloat(tempInput?.value) || 0.7;
    } else {
      // Custom: all fields editable
      existing.name = name;
      existing.description = descInput?.value?.trim() || undefined;
      existing.soul = soulData;
      existing.skills = skills.length > 0 ? skills : undefined;
      existing.temperature = parseFloat(tempInput?.value) || 0.7;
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
  await renderAgentList(doc);
  hideAgentDetail(doc);
}

// ==================== Delete Agent ====================

async function handleDeleteAgent(doc: Document, agentId: string) {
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
  if (currentAgentId === agentId) {
    currentAgentId = null;
  }
  await renderAgentList(doc);
  hideAgentDetail(doc);
}

// ==================== Clone Agent ====================

async function handleCloneAgent(doc: Document, sourceAgentId: string) {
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
    skills: source.skills ? [...source.skills] : undefined,
    temperature: source.temperature,
    default: false,
    permissions: source.permissions ? { ...source.permissions } : undefined,
    params: source.params ? { ...source.params } : undefined,
    createdAt: now,
    updatedAt: now,
  };

  await AgentStore.saveAgent(cloned);
  showFeedback(doc, `${PREFIX}-feedback-agent`, getString("pref-agent-cloned"), false);
  currentAgentId = cloned.id;
  await renderAgentList(doc);

  // Open the cloned agent for editing
  showAgentDetail(doc, cloned.id);
}

// ==================== Restore Default ====================

async function handleRestoreDefault(doc: Document) {
  if (!currentAgentId) return;

  const agent = await AgentStore.getAgent(currentAgentId);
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
  showAgentDetail(doc, currentAgentId);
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
    if (currentAgentId) {
      await handleCloneAgent(doc, currentAgentId);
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
      toggle.addEventListener("click", () => {
        toggleSection(doc, soulSection as HTMLElement);
      });
    }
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

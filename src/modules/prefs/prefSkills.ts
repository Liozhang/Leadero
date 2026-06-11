import { getString } from "../../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import SkillManager from "../../core/skill/SkillManager";
import { PREFIX, safeJsonParse, createXUL } from "./prefUtils";

export function updateSkillsList(doc: Document) {
  const skillsList = doc.getElementById(`${PREFIX}-skills-list`);
  if (!skillsList) return;

  while (skillsList.firstChild) {
    skillsList.removeChild(skillsList.firstChild);
  }

  const skills = SkillManager.listSkills();
  if (skills.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("prefs-no-skills-loaded");
    emptyItem.appendChild(emptyDiv);
    skillsList.appendChild(emptyItem);
    return;
  }

  // Migrate renamed skill IDs in skills.disabled preference (run once)
  let disabledSkills: string[] = safeJsonParse<string[]>((getPref("skills.disabled") as string) || "[]", []);
  if (!getPrefDynamic("skills.migrationV2Done")) {
    const skillIdMapping: Record<string, string> = {
      "search-items": "search-library",
      "smart-summary": "summarize-paper",
      "smart-recommend": "recommend-papers",
      "list-items-without-pdf": "list-missing-pdfs",
      "sort-by-relevance": "rank-items-by-relevance",
    };
    const migrated = disabledSkills.map((id: string) => skillIdMapping[id] || id);
    if (migrated.some((id, i) => id !== disabledSkills[i])) {
      setPref("skills.disabled", JSON.stringify(migrated));
      disabledSkills = migrated;
    }
    setPrefDynamic("skills.migrationV2Done", true);
  }

  const grouped = new Map<string, typeof skills>();
  for (const skill of skills) {
    const cat = skill.category || getString("pref-skills-category-other");
    if (!grouped.has(cat)) {
      grouped.set(cat, []);
    }
    grouped.get(cat)!.push(skill);
  }

  for (const [category, items] of grouped) {
    const headerItem = createXUL(doc, "richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerDiv = doc.createElement("div");
    headerDiv.className = "list-empty";
    headerDiv.style.fontWeight = "600";
    headerDiv.textContent = category;
    headerItem.appendChild(headerDiv);
    skillsList.appendChild(headerItem);

    for (const skill of items) {
      const item = createXUL(doc, "richlistitem");
      (item as any).value = skill.id;

      const wrapper = doc.createElement("div");
      wrapper.style.display = "flex";
      wrapper.style.alignItems = "center";

      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = !disabledSkills.includes(skill.id);
      checkbox.style.cssText = "width: 24px; margin: 0;";
      checkbox.addEventListener("change", () => {
        toggleSkill(skill.id, checkbox.checked);
      });

      const nameSpan = doc.createElement("span");
      nameSpan.textContent = skill.name;
      nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

      const typeSpan = doc.createElement("span");
      if (skill.isPreset) {
        typeSpan.textContent = getString("prefs-skill-tag-preset");
        typeSpan.style.cssText = "width: 60px; color: var(--accent-blue, #2196f3); font-size: 12px; white-space: nowrap; text-align: center;";
      } else {
        typeSpan.textContent = getString("prefs-skill-tag-builtin");
        typeSpan.style.cssText = "width: 60px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";
      }

      wrapper.appendChild(checkbox);
      wrapper.appendChild(nameSpan);
      wrapper.appendChild(typeSpan);
      item.appendChild(wrapper);
      skillsList.appendChild(item);
    }
  }
}

export function toggleSkill(skillId: string, enabled: boolean) {
  const disabled: string[] = safeJsonParse<string[]>((getPref("skills.disabled") as string) || "[]", []);
  if (enabled) {
    const idx = disabled.indexOf(skillId);
    if (idx >= 0) disabled.splice(idx, 1);
  } else {
    if (!disabled.includes(skillId)) disabled.push(skillId);
  }
  setPref("skills.disabled", JSON.stringify(disabled));
}

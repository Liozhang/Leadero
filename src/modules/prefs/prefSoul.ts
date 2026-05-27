import { getString } from "../../utils/locale";
import SoulManager from "../../core/soul/SoulManager";
import { parseSoulMarkdown, soulFromParsed } from "../../core/soul/SoulParser";
import { PREFIX, createXUL, NULL_WIN } from "./prefUtils";

let soulFormIsNew = false;

// ==================== Soul ====================

export function renderSoulList(doc: Document) {
  const soulList = doc.getElementById(`${PREFIX}-soul-list`);
  if (!soulList) return;

  const souls = SoulManager.listSouls();
  const activeSoulId = SoulManager.getActiveSoulId();

  while (soulList.firstChild) {
    soulList.removeChild(soulList.firstChild);
  }

  if (souls.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = "-- No souls --";
    emptyItem.appendChild(emptyDiv);
    soulList.appendChild(emptyItem);
    return;
  }

  souls.forEach((soul) => {
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", soul.id);

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    // Radio indicator
    const radio = doc.createElement("span");
    radio.textContent = soul.id === activeSoulId ? "\u25cf" : "\u25cb";
    radio.className = "soul-radio" + (soul.id === activeSoulId ? " active" : "");
    radio.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      SoulManager.switchSoul(soul.id);
      renderSoulList(doc);
    });
    wrapper.appendChild(radio);

    // Name
    const nameSpan = doc.createElement("span");
    nameSpan.textContent = soul.name;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(nameSpan);

    // Type tag
    const typeSpan = doc.createElement("span");
    typeSpan.textContent = soul.isPreset ? getString("pref-skills-preset") : getString("pref-skills-custom-tag");
    typeSpan.className = soul.isPreset ? "adapter-tag adapter-openai" : "adapter-tag adapter-anthropic";
    typeSpan.style.cssText = "width: 60px; text-align: center; font-size: 11px; flex-shrink: 0;";
    wrapper.appendChild(typeSpan);

    // Delete button (custom only)
    if (!soul.isPreset) {
      const deleteSpan = doc.createElement("span");
      deleteSpan.textContent = "\u00d7";
      deleteSpan.style.cssText = "width: 30px; text-align: center;";
      deleteSpan.className = "list-row-delete";
      deleteSpan.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        const msg = getString("pref-soul-delete-confirm") || "Delete this custom Soul?";
        const ok = Services.prompt.confirm(NULL_WIN, "Leadero", msg);
        if (!ok) return;
        SoulManager.removeCustomSoul(soul.id).then(() => {
          const detail = doc.getElementById(`${PREFIX}-soul-detail`) as HTMLElement | null;
          if (detail) detail.style.display = "none";
          renderSoulList(doc);
        }).catch(() => {
          Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-soul-delete-failed") || "Failed to delete soul");
        });
      });
      wrapper.appendChild(deleteSpan);
    } else {
      const placeholder = doc.createElement("span");
      placeholder.style.cssText = "width: 30px; flex-shrink: 0;";
      wrapper.appendChild(placeholder);
    }

    item.appendChild(wrapper);
    soulList.appendChild(item);
  });

  (soulList as any).onselect = () => {
    if (soulFormIsNew) {
      soulFormIsNew = false;
      const cancelBtn = doc.getElementById(`${PREFIX}-soul-cancel-btn`) as HTMLElement | null;
      if (cancelBtn) cancelBtn.style.display = "none";
    }
    const selectedItem = (soulList as any).selectedItem;
    if (selectedItem) {
      showSoulDetail(doc, selectedItem.getAttribute("value"));
    }
  };
}

export function showSoulDetail(doc: Document, soulId?: string) {
  const detail = doc.getElementById(`${PREFIX}-soul-detail`) as HTMLElement | null;
  const viewLayer = doc.getElementById(`${PREFIX}-soul-view`) as HTMLElement | null;
  const editLayer = doc.getElementById(`${PREFIX}-soul-edit`) as HTMLElement | null;
  const confirmBtn = doc.getElementById(`${PREFIX}-soul-confirm-btn`);
  const cancelBtn = doc.getElementById(`${PREFIX}-soul-cancel-btn`) as HTMLElement | null;
  const editBtn = doc.getElementById(`${PREFIX}-soul-edit-btn`) as HTMLElement | null;
  if (!detail || !viewLayer || !editLayer || !confirmBtn) return;

  const nameInput = doc.getElementById(`${PREFIX}-soul-name`) as HTMLInputElement;
  const styleInput = doc.getElementById(`${PREFIX}-soul-style`) as HTMLTextAreaElement;
  const boundaryInput = doc.getElementById(`${PREFIX}-soul-boundary`) as HTMLTextAreaElement;
  const promptInput = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement;

  if (!soulId) {
    // New soul mode — show edit layer directly, skip view
    soulFormIsNew = true;
    detail.style.display = "";
    viewLayer.style.display = "none";
    editLayer.style.display = "";
    confirmBtn.textContent = getString("pref-soul-add");
    if (cancelBtn) cancelBtn.style.display = "";
    if (nameInput) { nameInput.value = ""; nameInput.readOnly = false; }
    if (styleInput) { styleInput.value = ""; styleInput.readOnly = false; }
    if (boundaryInput) { boundaryInput.value = ""; boundaryInput.readOnly = false; }
    if (promptInput) { promptInput.value = ""; promptInput.readOnly = false; }
    return;
  }

  // Existing soul — show view layer
  soulFormIsNew = false;
  const soul = SoulManager.getSoul(soulId);
  if (!soul) {
    detail.style.display = "none";
    return;
  }

  detail.style.display = "";
  viewLayer.style.display = "";
  editLayer.style.display = "none";

  // Fill view layer content
  const viewName = doc.getElementById(`${PREFIX}-soul-view-name`);
  const viewStyle = doc.getElementById(`${PREFIX}-soul-view-style`);
  const viewBoundary = doc.getElementById(`${PREFIX}-soul-view-boundary`);
  const viewPrompt = doc.getElementById(`${PREFIX}-soul-view-prompt`);

  if (viewName) viewName.textContent = soul.name;
  if (viewStyle) viewStyle.textContent = soul.personality || "";
  if (viewBoundary) viewBoundary.textContent = soul.constraints || "";
  if (viewPrompt) viewPrompt.textContent = SoulManager.buildSystemPrompt(soulId);

  // Edit button: show only for custom souls
  if (editBtn) editBtn.style.display = soul.isPreset ? "none" : "";
}

export function switchToSoulEdit(doc: Document) {
  const viewLayer = doc.getElementById(`${PREFIX}-soul-view`) as HTMLElement | null;
  const editLayer = doc.getElementById(`${PREFIX}-soul-edit`) as HTMLElement | null;
  const confirmBtn = doc.getElementById(`${PREFIX}-soul-confirm-btn`);
  const cancelBtn = doc.getElementById(`${PREFIX}-soul-cancel-btn`) as HTMLElement | null;
  if (!viewLayer || !editLayer || !confirmBtn) return;

  // Fill edit form from current soul
  const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
  const selected = soulList?.selectedItem;
  if (!selected) return;
  const soulId = selected.getAttribute("value");
  const soul = SoulManager.getSoul(soulId);
  if (!soul) return;

  const nameInput = doc.getElementById(`${PREFIX}-soul-name`) as HTMLInputElement;
  const styleInput = doc.getElementById(`${PREFIX}-soul-style`) as HTMLTextAreaElement;
  const boundaryInput = doc.getElementById(`${PREFIX}-soul-boundary`) as HTMLTextAreaElement;
  const promptInput = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement;

  if (nameInput) { nameInput.value = soul.name; nameInput.readOnly = false; }
  if (styleInput) { styleInput.value = soul.personality || ""; styleInput.readOnly = false; }
  if (boundaryInput) { boundaryInput.value = soul.constraints || ""; boundaryInput.readOnly = false; }
  if (promptInput) { promptInput.value = SoulManager.buildSystemPrompt(soulId); promptInput.readOnly = false; }

  viewLayer.style.display = "none";
  editLayer.style.display = "";
  confirmBtn.textContent = getString("pref-soul-save");
  (confirmBtn as HTMLElement).style.display = "";
  if (cancelBtn) (cancelBtn as HTMLElement).style.display = "";
}

export function handleSoulConfirm(doc: Document) {
  const nameInput = doc.getElementById(`${PREFIX}-soul-name`) as HTMLInputElement;
  const styleInput = doc.getElementById(`${PREFIX}-soul-style`) as HTMLTextAreaElement;
  const boundaryInput = doc.getElementById(`${PREFIX}-soul-boundary`) as HTMLTextAreaElement;
  const promptInput = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement;

  if (soulFormIsNew) {
    const name = nameInput?.value?.trim();
    if (!name) {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-soul-fields-required") || "Name is required");
      return;
    }

    const newSoul: any = {
      id: `custom-${Date.now()}`,
      name,
      personality: styleInput?.value?.trim() || name,
      constraints: boundaryInput?.value?.trim() || "",
      systemPrompt: promptInput?.value || "",
      isPreset: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    SoulManager.addCustomSoul(newSoul).then(() => {
      renderSoulList(doc);
      const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
      if (soulList) {
        const items = soulList.getElementsByAttribute("value", newSoul.id);
        if (items.length) soulList.selectedItem = items[0];
      }
      showSoulDetail(doc, newSoul.id);
    }).catch(() => {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-soul-save-failed") || "Failed to save soul");
    });
  } else {
    const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
    const selected = soulList?.selectedItem;
    if (!selected) return;

    const soulId = selected.getAttribute("value");
    const soul = SoulManager.getSoul(soulId);
    if (!soul || soul.isPreset) return;

    SoulManager.updateSoul(soulId, {
      name: nameInput?.value?.trim() || soul.name,
      personality: styleInput?.value?.trim() || "",
      constraints: boundaryInput?.value?.trim() || "",
      systemPrompt: promptInput?.value || "",
    }).then(() => {
      renderSoulList(doc);
      const restored = (soulList as any).getElementsByAttribute("value", soulId);
      if (restored.length) soulList.selectedItem = restored[0];
      showSoulDetail(doc, soulId);
    }).catch(() => {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-soul-save-failed") || "Failed to save soul");
    });
  }
}

export function handleSoulCancel(doc: Document) {
  if (soulFormIsNew) {
    // New mode cancel → hide detail entirely
    const detail = doc.getElementById(`${PREFIX}-soul-detail`) as HTMLElement | null;
    if (detail) detail.style.display = "none";
    soulFormIsNew = false;
  } else {
    // Edit mode cancel → switch back to view for current soul
    const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
    const selected = soulList?.selectedItem;
    const soulId = selected?.getAttribute("value");
    showSoulDetail(doc, soulId);
  }
}

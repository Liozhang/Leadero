import { getString } from "../../utils/locale";
import { showFeedback, createXUL, NULL_WIN } from "./prefUtils";

// ==================== Dictionary Manager ====================

const DICT_LIST_ID = "zotero-prefpane-__addonRef__-dict-list";
const DICT_STATS_ID = "zotero-prefpane-__addonRef__-dict-stats";
const DICT_CUSTOM_ID = "zotero-prefpane-__addonRef__-dict-custom-words";
const DICT_SAVE_CUSTOM_ID = "zotero-prefpane-__addonRef__-dict-save-custom";
const DICT_IMPORT_ID = "zotero-prefpane-__addonRef__-dict-import";

function getDictManager() {
  return import("../../core/research/DictionaryManager").then(m => m.default);
}

function bindDictEvents(doc: Document) {
  // Import button
  const importBtn = doc.getElementById(DICT_IMPORT_ID);
  if (importBtn && !importBtn.hasAttribute("data-bound")) {
    importBtn.setAttribute("data-bound", "true");
    importBtn.addEventListener("click", async () => {
      try {
        const { openFile } = await import("../../utils/filePicker");
        const filePath = await openFile({
          title: getString("pref-dict-import-title") || "Import Dictionary",
          filters: [{ name: "Text", extensions: ["txt", "csv", "tsv"] }],
        });
        if (!filePath) return;

        // Ask for name
        const nameInput = { value: "" };
        const ok = Services.prompt.prompt(
          NULL_WIN, "Leadero",
          getString("pref-dict-import-name-prompt") || "Enter dictionary name",
          nameInput, null as any, null as any,
        );
        if (!ok || !nameInput.value.trim()) return;

        const dm = await getDictManager();
        const pathStr = Array.isArray(filePath) ? filePath[0] : filePath;
        const fileName = pathStr.split(/[\\/]/).pop() || "dictionary.txt";
        await dm.importDictionary(pathStr, fileName, nameInput.value.trim(), "zh");
        renderDictList(doc);
        Services.prompt.alert(NULL_WIN, "Leadero",
          getString("pref-dict-import-success", { args: { name: nameInput.value.trim(), count: "?" } })
          || `Dictionary "${nameInput.value.trim()}" imported`);
      } catch (err: any) {
        Services.prompt.alert(NULL_WIN, "Leadero",
          getString("pref-dict-import-failed", { args: { error: err.message } }) || `Import failed: ${err.message}`);
      }
    });
  }

  // Save custom words button
  const saveBtn = doc.getElementById(DICT_SAVE_CUSTOM_ID);
  if (saveBtn && !saveBtn.hasAttribute("data-bound")) {
    saveBtn.setAttribute("data-bound", "true");
    saveBtn.addEventListener("click", async () => {
      const textarea = doc.getElementById(DICT_CUSTOM_ID) as HTMLTextAreaElement | null;
      if (!textarea) return;

      const words = textarea.value.split("\n")
        .map(w => w.trim())
        .filter(w => w.length >= 2);

      const dm = await getDictManager();
      dm.setCustomWords(words);
      showFeedback(doc, DICT_SAVE_CUSTOM_ID, getString("pref-dict-saved") || "Saved", false);
    });
  }
}

export async function renderDictList(doc: Document) {
  const list = doc.getElementById(DICT_LIST_ID);
  if (!list) return;
  while (list.firstChild) list.removeChild(list.firstChild);

  const dm = await getDictManager();
  const dicts = dm.getAllDictionaries();

  for (const dict of dicts) {
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", dict.id);

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    // Checkbox
    const checkbox = doc.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = dm.isEnabled(dict.id);
    checkbox.style.cssText = "width: 14px; height: 14px; margin: 0 4px;";
    if (dict.source === "builtin") {
      checkbox.checked = true; // always enabled
    }
    checkbox.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      if (dict.source !== "builtin") {
        dm.toggleDict(dict.id, (e.target as HTMLInputElement).checked);
        updateDictStats(doc);
      }
    });
    wrapper.appendChild(checkbox);

    // Name
    const nameSpan = doc.createElement("span");
    nameSpan.textContent = dict.name;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(nameSpan);

    // Language
    const langSpan = doc.createElement("span");
    const langKey = dict.lang === "zh" ? "pref-dict-lang-zh" : dict.lang === "en" ? "pref-dict-lang-en" : "pref-dict-lang-mixed";
    langSpan.textContent = getString(langKey) || dict.lang;
    langSpan.style.cssText = "width: 50px; color: var(--fill-secondary); font-size: 12px; text-align: center; white-space: nowrap;";
    wrapper.appendChild(langSpan);

    // Word count
    const wordsSpan = doc.createElement("span");
    if (dict.source === "builtin") {
      wordsSpan.textContent = String(dict.estimatedWords || 0);
    } else if (dm.isInstalled(dict.id)) {
      wordsSpan.textContent = "...";
      dm.getWordCount(dict.id).then((count: number) => {
        wordsSpan.textContent = String(count);
      }).catch(() => { wordsSpan.textContent = "-"; });
    } else {
      wordsSpan.textContent = "-";
    }
    wordsSpan.style.cssText = "width: 70px; font-size: 12px; text-align: center;";
    wrapper.appendChild(wordsSpan);

    // Source
    const sourceSpan = doc.createElement("span");
    if (dict.source === "builtin") {
      sourceSpan.textContent = getString("pref-dict-source-builtin") || "Built-in";
    } else if (dict.source === "imported") {
      sourceSpan.textContent = getString("pref-dict-source-imported") || "Imported";
    } else {
      // Extract short source name from id (e.g., "thuocl-it" → "THUOCL")
      const sourceName = dict.id.split("-")[0].toUpperCase();
      sourceSpan.textContent = sourceName;
    }
    sourceSpan.style.cssText = "width: 70px; color: var(--fill-secondary); font-size: 11px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(sourceSpan);

    // License
    const licenseSpan = doc.createElement("span");
    licenseSpan.textContent = dict.license === "Built-in" ? "" : dict.license;
    licenseSpan.style.cssText = "width: 60px; color: var(--fill-secondary); font-size: 11px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(licenseSpan);

    // Action button area
    const actionSpan = doc.createElement("span");
    actionSpan.style.cssText = "width: 80px; text-align: center;";

    if (dict.source === "builtin") {
      // No action for built-in
    } else if (!dm.isInstalled(dict.id) && dict.source === "downloadable") {
      const downloadBtn = doc.createElement("span");
      downloadBtn.textContent = getString("pref-dict-download") || "Download";
      downloadBtn.style.cssText = "color: var(--color-accent); cursor: pointer; font-size: 12px;";
      downloadBtn.addEventListener("click", async (e: Event) => {
        e.stopPropagation();
        downloadBtn.textContent = getString("pref-dict-downloading") || "Downloading...";
        downloadBtn.style.pointerEvents = "none";
        try {
          await dm.downloadDictionary(dict.id, (msg: string) => {
            downloadBtn.textContent = msg;
          });
          renderDictList(doc);
          updateDictStats(doc);
        } catch (err: any) {
          downloadBtn.textContent = getString("pref-dict-download") || "Download";
          downloadBtn.style.pointerEvents = "";
          Services.prompt.alert(NULL_WIN, "Leadero",
            getString("pref-dict-download-failed", { args: { error: err.message } }) || `Download failed: ${err.message}`);
        }
      });
      actionSpan.appendChild(downloadBtn);
    } else if (dm.isInstalled(dict.id)) {
      const deleteBtn = doc.createElement("span");
      deleteBtn.textContent = getString("pref-dict-delete") || "Delete";
      deleteBtn.style.cssText = "color: var(--color-danger, #dc3545); cursor: pointer; font-size: 12px;";
      deleteBtn.addEventListener("click", async (e: Event) => {
        e.stopPropagation();
        const confirmed = Services.prompt.confirm(NULL_WIN, "Leadero",
          getString("pref-dict-delete-confirm", { args: { name: dict.name } }) || `Delete "${dict.name}"?`);
        if (confirmed) {
          await dm.deleteDictionary(dict.id);
          renderDictList(doc);
          updateDictStats(doc);
        }
      });
      actionSpan.appendChild(deleteBtn);
    }

    wrapper.appendChild(actionSpan);
    item.appendChild(wrapper);
    list.appendChild(item);
  }

  updateDictStats(doc);
  bindDictEvents(doc);
}

export async function updateDictStats(doc: Document) {
  const statsEl = doc.getElementById(DICT_STATS_ID);
  if (!statsEl) return;

  const dm = await getDictManager();
  const prefs = dm.getPrefs();
  const enabledCount = prefs.enabled.length;
  let totalWords = 0;

  for (const id of prefs.enabled) {
    try {
      const count = await dm.getWordCount(id);
      totalWords += count;
    } catch { /* skip */ }
  }

  statsEl.textContent = getString("pref-dict-stats", { args: { count: enabledCount, words: totalWords } })
    || `${enabledCount} dictionaries enabled, ${totalWords} words total`;
  statsEl.setAttribute("data-l10n-id", "");
}

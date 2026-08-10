import { config } from "../../package.json";
<<<<<<< HEAD
import { getString } from "../utils/locale";

export async function registerPrefsScripts(_window: Window) {
  // This function is called when the prefs window is opened
  // See addon/content/preferences.xhtml onpaneload
  if (!addon.data.prefs) {
    addon.data.prefs = {
      window: _window,
      columns: [
        {
          dataKey: "title",
          label: getString("prefs-table-title"),
          fixedWidth: true,
          width: 100,
        },
        {
          dataKey: "detail",
          label: getString("prefs-table-detail"),
        },
      ],
      rows: [
        {
          title: "Orange",
          detail: "It's juicy",
        },
        {
          title: "Banana",
          detail: "It's sweet",
        },
        {
          title: "Apple",
          detail: "I mean the fruit APPLE",
        },
      ],
    };
  } else {
    addon.data.prefs.window = _window;
  }
  updatePrefsUI();
  bindPrefEvents();
}

async function updatePrefsUI() {
  // You can initialize some UI elements on prefs window
  // with addon.data.prefs.window.document
  // Or bind some events to the elements
  const renderLock = ztoolkit.getGlobal("Zotero").Promise.defer();
  if (addon.data.prefs?.window == undefined) return;
  const tableHelper = new ztoolkit.VirtualizedTable(addon.data.prefs?.window)
    .setContainerId(`${config.addonRef}-table-container`)
    .setProp({
      id: `${config.addonRef}-prefs-table`,
      // Do not use setLocale, as it modifies the Zotero.Intl.strings
      // Set locales directly to columns
      columns: addon.data.prefs?.columns,
      showHeader: true,
      multiSelect: true,
      staticColumns: true,
      disableFontSizeScaling: true,
    })
    .setProp("getRowCount", () => addon.data.prefs?.rows.length || 0)
    .setProp(
      "getRowData",
      (index) =>
        addon.data.prefs?.rows[index] || {
          title: "no data",
          detail: "no data",
        },
    )
    // Show a progress window when selection changes
    .setProp("onSelectionChange", (selection) => {
      new ztoolkit.ProgressWindow(config.addonName)
        .createLine({
          text: `Selected line: ${addon.data.prefs?.rows
            .filter((v, i) => selection.isSelected(i))
            .map((row) => row.title)
            .join(",")}`,
          progress: 100,
        })
        .show();
    })
    // When pressing delete, delete selected line and refresh table.
    // Returning false to prevent default event.
    .setProp("onKeyDown", (event: KeyboardEvent) => {
      if (event.key == "Delete" || (Zotero.isMac && event.key == "Backspace")) {
        addon.data.prefs!.rows =
          addon.data.prefs?.rows.filter(
            (v, i) => !tableHelper.treeInstance.selection.isSelected(i),
          ) || [];
        tableHelper.render();
        return false;
      }
      return true;
    })
    // For find-as-you-type
    .setProp(
      "getRowString",
      (index) => addon.data.prefs?.rows[index].title || "",
    )
    // Render the table.
    .render(-1, () => {
      renderLock.resolve();
    });
  await renderLock.promise;
  ztoolkit.log("Preference table rendered!");
}

function bindPrefEvents() {
  addon.data
    .prefs!.window.document?.querySelector(
      `#zotero-prefpane-${config.addonRef}-enable`,
    )
    ?.addEventListener("command", (e: Event) => {
      ztoolkit.log(e);
      addon.data.prefs!.window.alert(
        `Successfully changed to ${(e.target as XUL.Checkbox).checked}!`,
      );
    });

  addon.data
    .prefs!.window.document?.querySelector(
      `#zotero-prefpane-${config.addonRef}-input`,
    )
    ?.addEventListener("change", (e: Event) => {
      ztoolkit.log(e);
      addon.data.prefs!.window.alert(
        `Successfully changed to ${(e.target as HTMLInputElement).value}!`,
      );
    });
=======
import SoulManager from "../core/soul/SoulManager";
import { initProviderModelUI } from "./prefs/prefProvider";
import { initAgentUI } from "./prefs/prefAgentActions";
import { updateToolsList } from "./prefs/prefTools";
import { updatePromptsList } from "./prefs/prefPrompts";
import { updateShortcutsUI } from "./prefs/prefShortcuts";
import {
  bindPrefEvents,
  bindActionButtons,
  bindListFilters,
  initCollapsiblePanels,
} from "./prefs/prefEvents";
import { initEmbeddingConfigUI } from "./prefs/prefEmbedding";
import { bindPdfParserAndDiscoveryEvents } from "./prefs/prefPdfParser";
import { bindApiKeyEvents } from "./prefs/prefApiKeys";
import { bindPdfDownloadPrefs } from "./prefs/prefPdfDownload";
import { getString } from "../utils/locale";
import { initToolApprovalUI } from "./prefs/prefToolApproval";
import {
  registerDynamicPrefObserver,
  unregisterDynamicPrefObserver,
} from "./prefs/prefDynamicSync";

const P = `zotero-prefpane-${config.addonRef}`;

export async function registerPrefsScripts(_window: Window) {
  // preferences FTL 由 prefs-l10n.js 在 PreferencePanes.register 的 scripts
  // 阶段同步注册（translateFragment 之前执行）。此处不再重复调用
  // insertFTLIfNeeded——重复注册会导致 Zotero 控制台输出
  // "Attempt to override an existing message" 警告。

  if (!addon.data.prefs) {
    addon.data.prefs = {
      window: _window,
      columns: [],
      rows: [],
      _healthDirty: false,
    };
  } else {
    // 重开面板前先清理上次的动态字段 observer（避免重复注册累积）
    if (addon.data.prefs._dynamicSyncObserver) {
      unregisterDynamicPrefObserver(addon.data.prefs._dynamicSyncObserver);
      addon.data.prefs._dynamicSyncObserver = null;
    }
    addon.data.prefs.window = _window;
    addon.data.prefs._healthDirty = false; // 每次面板打开重置脏标记
  }

  await updatePrefsUI();

  const doc = addon.data.prefs?.window.document;

  bindPrefEvents();
  bindActionButtons();
  if (doc) {
    bindPdfParserAndDiscoveryEvents(doc);
    bindApiKeyEvents(doc);
    bindPdfDownloadPrefs(doc);
    initCollapsiblePanels(doc);
    bindListFilters(doc);

    // 注册动态字段反向同步 observer：Hub 改 pref 后，没带 preference= 属性的
    // 动态字段（API Keys / OpenDataLoader PDF / PDF Download / discovery blacklist 等）自动刷新。
    // 带 preference= 属性的字段由 Zotero 框架的内置 observer 处理，无需此机制。
    addon.data.prefs!._dynamicSyncObserver = registerDynamicPrefObserver(doc);
  }
}

async function updatePrefsUI() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Make non-button action links keyboard-accessible
  // Fix native XUL menulist: data-l10n-id sets textContent but not label attribute,
  // causing the closed menulist to display blank. Set label from getString explicitly.
  doc
    .querySelectorAll('menulist[native="true"] menuitem[data-l10n-id]')
    .forEach((item: Element) => {
      const l10nId = item.getAttribute("data-l10n-id");
      if (l10nId) {
        item.setAttribute("label", getString(l10nId as any));
      }
    });

  doc.querySelectorAll(".pref-action-link").forEach((el: HTMLElement) => {
    if (el.tagName === "BUTTON") return;
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.click();
      }
    });
  });

  const safeInit = (name: string, fn: () => void | Promise<void>) => {
    try {
      const r = fn();
      if (r instanceof Promise)
        r.catch((e) =>
          Zotero.debug(`[Leadero] prefs init ${name} failed: ${e}`),
        );
    } catch (e) {
      Zotero.debug(`[Leadero] prefs init ${name} failed: ${e}`);
    }
  };

  // Each module initializes independently — one failure doesn't block others
  safeInit("SoulManager", () => SoulManager.initialize());
  safeInit("providerModel", () => initProviderModelUI(doc));
  safeInit("agent", () => initAgentUI(doc));
  safeInit("shortcuts", () => updateShortcutsUI(doc));
  safeInit("tools", () => updateToolsList(doc));
  safeInit("prompts", () => updatePromptsList(doc));
  safeInit("brain", () => initBrainUI(doc));
  safeInit("embeddingConfig", () => initEmbeddingConfigUI(doc));
  safeInit("toolApproval", () => initToolApprovalUI(doc));

  // Cascading disable: parent toggle off → children disabled
  safeInit("toggle-pdfAnalysis", () =>
    initToggleGating(doc, `${P}-pdfAnalysis-enabled`, [
      `${P}-pdfAnalysis-columnDetection`,
      `${P}-pdfAnalysis-tableDetection`,
      `${P}-pdfAnalysis-formulaDetection`,
      `${P}-pdfAnalysis-chartDetection`,
      `${P}-pdfAnalysis-headerFooterFilter`,
      `${P}-pdfAnalysis-citationDetection`,
    ]),
  );
  safeInit("toggle-opendataloader", () =>
    initToggleGating(doc, `${P}-opendataloader-enabled`, [
      `${P}-opendataloader-timeout`,
      `${P}-opendataloader-table-enable`,
      `${P}-opendataloader-images`,
    ]),
  );
  safeInit("toggle-mcp", () =>
    initToggleGating(doc, `${P}-mcp-client-enabled`, [
      `${P}-mcp-client-servers`,
      `${P}-mcp-client-relay-url`,
    ]),
  );
  safeInit("toggle-codeExec", () =>
    initToggleGating(doc, `${P}-code-exec-enabled`, [
      `${P}-code-exec-timeout`,
      `${P}-code-exec-max-output`,
    ]),
  );
  safeInit("toggle-autoScan", () =>
    initToggleGating(doc, `${P}-auto-scan-enabled`, [
      `${P}-auto-scan-create-note`,
    ]),
  );
  safeInit("toggle-translate", () =>
    initToggleGating(doc, `${P}-translate-enabled`, [`${P}-translate-auto`]),
  );
}

function initBrainUI(doc: Document): void {
  const enabledCheckbox = doc.getElementById(
    `${P}-brain-enabled`,
  ) as HTMLInputElement;
  const tokenAcceptedCheckbox = doc.getElementById(
    `${P}-brain-token-accepted`,
  ) as HTMLInputElement;
  if (!enabledCheckbox || !tokenAcceptedCheckbox) return;

  const subSettingIds = [
    `${P}-brain-manual-only`,
    `${P}-brain-source-papers`,
    `${P}-brain-source-annotations`,
    `${P}-brain-source-notes`,
    `${P}-brain-infer-relations`,
    `${P}-brain-batch-limit`,
    `${P}-brain-confidence`,
    `${P}-brain-abstraction`,
    `${P}-brain-extractL1`,
    `${P}-brain-excluded-tags`,
  ];

  const updateEnabledState = () => {
    const accepted = tokenAcceptedCheckbox.checked;
    enabledCheckbox.disabled = !accepted;
    // Sync wrapper label disabled class
    const enabledWrapper = enabledCheckbox.closest(
      "label.pref-checkbox",
    ) as HTMLElement | null;
    if (enabledWrapper) {
      enabledWrapper.classList.toggle("pref-checkbox-disabled", !accepted);
    }
    if (!accepted) {
      enabledCheckbox.checked = false;
      enabledCheckbox.dispatchEvent(new Event("change", { bubbles: true }));
    }
    updateSubSettingsState();
  };

  const updateSubSettingsState = () => {
    const brainEnabled = enabledCheckbox.checked;
    for (const id of subSettingIds) {
      const el = doc.getElementById(id) as HTMLElement;
      if (el) {
        if ("disabled" in el) {
          (el as any).disabled = !brainEnabled;
        }
        // Sync wrapper label disabled class
        const wrapper = el.closest("label.pref-checkbox") as HTMLElement | null;
        if (wrapper) {
          wrapper.classList.toggle("pref-checkbox-disabled", !brainEnabled);
        }
      }
    }
  };

  tokenAcceptedCheckbox.addEventListener("change", updateEnabledState);
  enabledCheckbox.addEventListener("change", updateSubSettingsState);
  updateEnabledState();
}

/**
 * Generic cascading disable: when parent checkbox is unchecked, disable all children.
 * Works with both XUL <checkbox> (command event) and HTML <html:input type="checkbox"> (change event).
 */
function initToggleGating(
  doc: Document,
  parentId: string,
  childIds: string[],
): void {
  const parent = doc.getElementById(parentId) as any;
  if (!parent) return;

  const children = childIds
    .map((id) => doc.getElementById(id))
    .filter(Boolean) as unknown[];

  const updateState = () => {
    const enabled = !!parent.checked;
    for (const child of children) {
      if ("disabled" in (child as any)) {
        (child as any).disabled = !enabled;
      }
      // Sync .pref-checkbox-disabled on wrapping label for CSS fallback (no :has())
      const wrapper = (child as any).closest(
        "label.pref-checkbox",
      ) as HTMLElement | null;
      if (wrapper) {
        wrapper.classList.toggle("pref-checkbox-disabled", !enabled);
      }
    }
  };

  // XUL checkboxes fire "command", HTML checkboxes fire "change"
  parent.addEventListener("command", updateState);
  parent.addEventListener("change", updateState);
  updateState();
>>>>>>> feat/baseui-reui-tailwind-migration
}

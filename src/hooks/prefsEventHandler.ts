// ==================== Preferences Event Handler ====================

import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { showFeedback, PREFIX, NULL_WIN } from "../modules/prefs/prefUtils";
import { registerPrefsScripts } from "../modules/preferenceScript";
import chatHistoryStore from "../core/memory/ChatHistoryStore";

/**
 * Handle events from preferences window
 */
async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  const { window: prefWindow } = data;

  switch (type) {
    case "load":
      // Preferences window loaded - initialize all button events and UI
      if (prefWindow) {
        registerPrefsScripts(prefWindow);
        // Initialize backup UI
        (async () => {
          try {
            const { initBackupUI } = await import("../modules/prefs/prefBackup");
            initBackupUI(prefWindow.document);
          } catch (e) {
            Zotero.debug(`[Leadero] Backup UI init failed: ${e}`);
          }
        })();
      }
      break;

    case "unload": {
      // 关闭所有打开的 modal，避免 overlay 留在已分离 DOM 上导致内存泄漏
      // （用户在 model/agent/prompt 编辑 modal 打开状态下关闭首选项窗口时发生）
      if (prefWindow) {
        try {
          const overlays = prefWindow.document.querySelectorAll(".modal-overlay");
          overlays.forEach((modal: Element) => {
            const el = modal as HTMLElement;
            if (el.style.display !== "none") {
              el.style.display = "none";
              el.style.animation = "";
              delete (el as any)._closing;
            }
          });
        } catch (e) {
          Zotero.debug(`[Leadero] unload modal cleanup failed: ${e}`);
        }
      }
      // 面板关闭时若 API key 有变更，后台异步触发 provider 健康检查
      if (addon.data.prefs?._healthDirty) {
        addon.data.prefs._healthDirty = false;
        import("../core/search/ProviderHealthChecker").then(({ default: hc }) => {
          hc.runAllTests().catch((e) => {
            Zotero.debug("[Leadero] auto health check on prefs close failed: " + e);
          });
        });
        import("../core/ai/AIProviderHealthChecker").then(({ default: hc }) => {
          hc.runCheck().catch((e) => {
            Zotero.debug("[Leadero] AI health recheck on prefs close failed: " + e);
          });
        });
      }
      // 清理动态字段反向同步 observer（与 registerPrefsScripts 末尾的注册配对）
      if (addon.data.prefs?._dynamicSyncObserver) {
        try {
          const { unregisterDynamicPrefObserver } = await import("../modules/prefs/prefDynamicSync");
          unregisterDynamicPrefObserver(addon.data.prefs._dynamicSyncObserver);
        } catch (e) {
          Zotero.debug(`[Leadero] unregister dynamic pref observer failed: ${e}`);
        }
        addon.data.prefs._dynamicSyncObserver = null;
      }
      addon.data.prefs = undefined;
      break;
    }

    case "clearChatHistory":
      try {
        const confirmed = Services.prompt.confirm(
          NULL_WIN,
          "Leadero",
          getString("pref-chat-clear-confirm"),
        );
        if (!confirmed) break;

        await chatHistoryStore.clearAllHistory();
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-chat-clear-history-success"));
      } catch (e) {
        Zotero.debug(`[Leadero] clearChatHistory failed: ${e}`);
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-chat-clear-history-failed", { args: { error: String(e) } }));
      }
      break;

    case "exportChatHistory":
      try {
        const { saveFile } = await import("../utils/filePicker");
        const exported = await chatHistoryStore.exportAllSessions("", "json");
        const filePath = await saveFile({
          title: getString("pref-chat-export-history"),
          defaultName: `leadero-chat-export-${new Date().toISOString().slice(0, 10)}.json`,
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (filePath) {
          const output = Zotero.File.pathToFile(filePath as string);
          await Zotero.File.putContentsAsync(output, exported);
        }
      } catch (e) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-chat-export-failed", { args: { error: String(e) } }));
      }
      break;

    case "testConnection":
      // Connection test is handled by preferences scripts
      break;

    case "clearCache": {
      try {
        const AICache = (await import("../core/cache/AICache")).default;
        AICache.clear();
        showFeedback(prefWindow!.document, `${PREFIX}-feedback-clear-cache`, getString("pref-clear-cache-success"), false);
      } catch (e) {
        Zotero.debug(`[Leadero] clearCache failed: ${e}`);
        showFeedback(prefWindow!.document, `${PREFIX}-feedback-clear-cache`, getString("pref-clear-cache-failed", { args: { error: String(e) } }), true);
      }
      break;
    }

    case "openBrainDashboard": {
      try {
        // Standalone Brain window removed — open Hub and switch to Brain tab.
        const { hubWindowManager } = await import("../ui/hub/HubWindowManager");
        await hubWindowManager.openHub();
        hubWindowManager.getBridge()?.setActiveTab('brain');
      } catch (e) {
        Zotero.debug(`[Leadero] openBrainDashboard failed: ${e}`);
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-brain-dashboard-failed", { args: { error: String(e) } }));
      }
      break;
    }

    case "openTokenUsage": {
      try {
        // Standalone Usage window removed — open Hub and switch to Stats tab.
        const { hubWindowManager } = await import("../ui/hub/HubWindowManager");
        await hubWindowManager.openHub();
        hubWindowManager.getBridge()?.setActiveTab('stats');
      } catch (e) {
        Zotero.debug(`[Leadero] openTokenUsage failed: ${e}`);
      }
      break;
    }

    case "brainExportKnowledge": {
      try {
        const { default: brainStore } = await import("../core/brain/AcademicBrainStore");
        const { saveFile } = await import("../utils/filePicker");
        const exported = await brainStore.exportKnowledge(undefined, 'json');
        const filePath = await saveFile({
          title: getString("pref-brain-export-title"),
          defaultName: `leadero-brain-export-${new Date().toISOString().slice(0, 10)}.json`,
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (filePath) {
          const output = Zotero.File.pathToFile(filePath as string);
          await Zotero.File.putContentsAsync(output, JSON.stringify(exported, null, 2));
        }
      } catch (e) {
        Zotero.debug(`[Leadero] brainExportKnowledge failed: ${e}`);
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-brain-export-failed", { args: { error: String(e) } }));
      }
      break;
    }

    case "brainClearKnowledge": {
      try {
        const confirmed = Services.prompt.confirm(
          NULL_WIN,
          "Leadero",
          getString("pref-brain-clear-confirm"),
        );
        if (!confirmed) break;

        const { default: brainStore } = await import("../core/brain/AcademicBrainStore");
        await brainStore.clearAll();
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-brain-clear-success"));
      } catch (e) {
        Zotero.debug(`[Leadero] brainClearKnowledge failed: ${e}`);
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-brain-clear-failed", { args: { error: String(e) } }));
      }
      break;
    }

    case "resetAllData": {
      try {
        // First confirmation: explain consequences
        const confirmed = Services.prompt.confirm(
          NULL_WIN,
          "Leadero",
          getString("pref-reset-all-confirm"),
        );
        if (!confirmed) break;

        // Second confirmation: require typing RESET
        const input = { value: "" };
        const ok = Services.prompt.prompt(
          NULL_WIN,
          "Leadero",
          getString("pref-reset-all-prompt"),
          input,
          "",
          { value: false },
        );
        if (!ok || input.value.trim() !== "RESET") break;

        // Drop all leadero_* tables (forward-compatible: query sqlite_master)
        // LIKE pattern must use bindings (Zotero DB layer requirement)
        const tables = (await Zotero.DB.columnQueryAsync(
          "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE ?",
          ["leadero_%"],
        )) as string[] | null;
        if (tables) {
          for (const table of tables) {
            const trimmed = String(table).trim();
            if (!trimmed) continue;
            await Zotero.DB.queryAsync(`DROP TABLE IF EXISTS "${trimmed}"`);
          }
        }

        // Delete all plugin preferences in one shot
        Services.prefs.deleteBranch(`${config.prefsPrefix}.`);

        showFeedback(prefWindow!.document, `${PREFIX}-feedback-reset-all`, getString("pref-reset-all-success"), false);
      } catch (e) {
        Zotero.debug(`[Leadero] resetAllData failed: ${e}`);
        showFeedback(prefWindow!.document, `${PREFIX}-feedback-reset-all`, getString("pref-reset-all-failed", { args: { error: String(e) } }), true);
      }
      break;
    }

    case "backupNow": {
      const feedbackEl = prefWindow?.document.getElementById(
        "leadero-backup-status",
      ) as HTMLElement | null;
      try {
        const { default: backupManager } = await import("../core/sync/WebDAVBackupManager");
        const { formatBytes } = await import("../utils/format");
        const { getSelectedGroups } = await import("../modules/prefs/prefBackup");
        const groups = getSelectedGroups(prefWindow!.document);

        await backupManager.backup({
          groups,
          progressCallback: (phase, detail) => {
            if (feedbackEl) {
              feedbackEl.textContent = detail;
              feedbackEl.className = "connection-message";
            }
          },
        });

        const status = backupManager.getLastStatus();
        const successMsg = getString("pref-webdav-backup-success", {
          args: { size: formatBytes(status.lastMainSize ?? 0) },
        });
        if (feedbackEl) {
          feedbackEl.textContent = successMsg;
          feedbackEl.className = "connection-message success";
        }
        Services.prompt.alert(NULL_WIN, "Leadero", successMsg);
        const { updateBackupStatusDisplay } = await import("../modules/prefs/prefBackup");
        await updateBackupStatusDisplay(prefWindow!.document);
      } catch (e) {
        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-failed", {
            args: { error: String(e) },
          });
          feedbackEl.className = "connection-message error";
        } else {
          Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-webdav-backup-failed", { args: { error: String(e) } }));
        }
      }
      break;
    }

    case "backupRestore": {
      const feedbackEl = prefWindow?.document.getElementById(
        "leadero-backup-status",
      ) as HTMLElement | null;
      try {
        const { default: backupManager } = await import("../core/sync/WebDAVBackupManager");
        const { getSelectedGroups } = await import("../modules/prefs/prefBackup");

        if (!backupManager.isConfigured() && !(await backupManager.init())) {
          if (feedbackEl) {
            feedbackEl.textContent = getString("pref-webdav-backup-not-configured");
            feedbackEl.className = "connection-message error";
          }
          break;
        }

        const manifest = await backupManager.getManifest();
        if (!manifest) {
          if (feedbackEl) {
            feedbackEl.textContent = getString("pref-webdav-backup-no-remote");
            feedbackEl.className = "connection-message error";
          }
          break;
        }

        const confirmed = Services.prompt.confirm(
          NULL_WIN,
          "Leadero",
          getString("pref-webdav-backup-restore-confirm"),
        );
        if (!confirmed) break;

        const groups = getSelectedGroups(prefWindow!.document);

        await backupManager.restore({
          groups,
          progressCallback: (phase, detail) => {
            if (feedbackEl) {
              feedbackEl.textContent = detail;
              feedbackEl.className = "connection-message";
            }
          },
        });

        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-restore-success", {
            args: { count: String(groups.length) },
          });
          feedbackEl.className = "connection-message success";
        }
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-webdav-backup-restore-success", { args: { count: String(groups.length) } }));
      } catch (e) {
        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-restore-failed", {
            args: { error: String(e) },
          });
          feedbackEl.className = "connection-message error";
        } else {
          Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-webdav-backup-restore-failed", { args: { error: String(e) } }));
        }
      }
      break;
    }

    case "backupDelete": {
      try {
        const confirmed = Services.prompt.confirm(
          NULL_WIN,
          "Leadero",
          getString("pref-webdav-backup-delete-confirm"),
        );
        if (!confirmed) break;

        const { default: backupManager } = await import("../core/sync/WebDAVBackupManager");
        await backupManager.deleteRemoteBackup();

        const feedbackEl = prefWindow?.document.getElementById(
          "leadero-backup-status",
        ) as HTMLElement | null;
        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-never");
          feedbackEl.className = "connection-message";
        }
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-webdav-backup-delete-success"));
        const { updateBackupStatusDisplay } = await import("../modules/prefs/prefBackup");
        await updateBackupStatusDisplay(prefWindow!.document);
      } catch (e) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-webdav-backup-delete-failed", { args: { error: String(e) } }));
      }
      break;
    }

    default:
      // Unknown preference event - ignore
  }
}

export { onPrefsEvent };

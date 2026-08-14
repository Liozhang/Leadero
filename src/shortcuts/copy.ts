import { ShortcutContext, ShortcutHandler } from "./types";
import { ensureSelection } from "./helpers";
import { ClipboardManager } from "../core/utils/ClipboardManager";
import { getString } from "../utils/locale";

export const copyShortcuts: Record<string, ShortcutHandler> = {
  copyItemFiles: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;

    const filePaths: string[] = [];
    for (const id of ids) {
      const item = Zotero.Items.get(id);
      if (!item) continue;

      if (item.isPDFAttachment()) {
        const path = item.getFilePath();
        if (path) filePaths.push(path);
      } else if (item.isRegularItem()) {
        const attachments = item.getAttachments();
        for (const attId of attachments) {
          const att = Zotero.Items.get(attId);
          if (att && att.isPDFAttachment()) {
            if (!ids.includes(attId)) {
              const path = att.getFilePath();
              if (path) filePaths.push(path);
            }
          }
        }
      }
    }

    if (filePaths.length === 0) {
      const pw = new Zotero.ProgressWindow();
      pw.changeHeadline(getString("copy-no-pdf"));
      pw.addDescription(getString("copy-no-pdf-desc"));
      pw.show();
      pw.startCloseTimer(3000);
      return;
    }

    const success = await ClipboardManager.getInstance().writeFiles(filePaths);
    if (success) {
      const pw = new Zotero.ProgressWindow();
      pw.changeHeadline(getString("copy-success"));
      pw.addDescription(
        getString("copy-success-desc", { args: { count: filePaths.length } }),
      );
      pw.show();
      pw.startCloseTimer(3000);
    } else {
      const pw = new Zotero.ProgressWindow();
      pw.changeHeadline(getString("copy-failed"));
      pw.addDescription(getString("copy-failed-desc"));
      pw.show();
      pw.startCloseTimer(5000);
    }
  },
};

/**
 * HTML storage handlers — store HTML as Zotero notes or snapshot attachments.
 */

import {
  wrapNoteHtml,
  wrapSnapshotHtml,
} from "../../atomic/html-storage";

const handlers = {

  async storeHTML(args: {
    html: string;
    title: string;
    mode: "note" | "snapshot";
    parentItemId?: number;
    collectionId?: number;
    /** URL metadata for snapshot mode. Auto-generated if omitted. */
    url?: string;
  }): Promise<any> {
    if (!args.html) {
      return { success: false, error: "HTML content is required" };
    }

    if (args.mode === "snapshot") {
      return storeAsSnapshot(args);
    }
    return storeAsNote(args);
  },

};

async function storeAsNote(args: {
  html: string;
  title: string;
  parentItemId?: number;
  collectionId?: number;
}): Promise<any> {
  const note = new Zotero.Item("note");
  note.setNote(wrapNoteHtml(args.html));

  if (args.parentItemId) {
    const parent = await Zotero.Items.getAsync(args.parentItemId);
    if (parent) {
      note.parentID = parent.id;
    }
  }

  if (!args.parentItemId && args.collectionId) {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (collection) {
      note.addToCollection(collection.id);
    }
  }

  await note.saveTx();

  return {
    id: note.id,
    title: args.title,
    mode: "note",
    success: true,
  };
}

async function storeAsSnapshot(args: {
  html: string;
  title: string;
  url?: string;
  parentItemId?: number;
  collectionId?: number;
}): Promise<any> {
  const snapshotContent = wrapSnapshotHtml(args.html, args.title);
  const url = args.url || `leadero://report/${Date.now()}`;

  const options: any = {
    url,
    title: args.title,
    snapshotContent,
  };

  if (args.parentItemId) {
    const parent = await Zotero.Items.getAsync(args.parentItemId);
    if (parent) {
      options.parentItemID = parent.id;
    }
  } else if (args.collectionId) {
    options.collections = [args.collectionId];
  }

  const attachment = await Zotero.Attachments.importFromSnapshotContent(options);

  return {
    id: attachment.id,
    title: args.title,
    mode: "snapshot",
    success: true,
  };
}

export default handlers;

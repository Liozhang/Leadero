/** notes skill handlers. */

const handlers = {

  async createNote(
    args: { content: string; parentItemId?: number },
  ): Promise<any> {
    const note = new Zotero.Item("note");
    note.setNote(args.content);

    if (args.parentItemId) {
      const parent = await Zotero.Items.getAsync(args.parentItemId);
      if (parent) {
        note.parentID = parent.id;
      }
    }

    await note.saveTx();
    return { id: note.id, success: true };
  },

  async updateNote(args: { noteId: number; content: string }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    note.setNote(args.content);
    await note.saveTx();

    return {
      id: note.id,
      success: true,
      updated: note.dateModified,
    };
  },

  async deleteNote(args: { noteId: number }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    note.deleted = true;
    await note.saveTx();

    return {
      id: args.noteId,
      success: true,
      deleted: true,
    };
  },

  async appendToNote(args: { noteId: number; content: string }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    const currentContent = note.getNote() || "";
    note.setNote(currentContent + "\n\n" + args.content);
    await note.saveTx();

    return {
      id: note.id,
      success: true,
      newLength: (note.getNote() || "").length,
    };
  },

};

export default handlers;

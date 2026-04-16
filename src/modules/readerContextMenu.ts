/**
 * Zotero 8 Reader Context Menu Integration
 *
 * Custom context menu options for PDF Reader using setContextMenuOptions
 */

import chatWindowManager from "../ui/chat/ChatWindowManager";
import { getString } from "../utils/locale";

interface ReaderAction {
  id: string;
  label: string;
  icon?: string;
  tooltip?: string;
  handler: (context: ReaderActionContext) => Promise<void> | void;
}

interface ReaderActionContext {
  itemType: "selection" | "annotation" | "image";
  itemID?: number;
  text?: string;
  annotationID?: number;
  annotationType?: string;
  position?: { page: number; x: number; y: number };
  readerInstance?: any;
}

function getBuiltinActions(): ReaderAction[] {
  return [
  {
    id: "ai-explain-selection",
    label: getString("reader-action-explain"),
    icon: "sparkle",
    tooltip: getString("reader-action-explain-tooltip"),
    handler: async (context) => {
      await handleExplainSelection(context);
    },
  },
  {
    id: "ai-translate-selection",
    label: getString("reader-action-translate"),
    icon: "globe",
    tooltip: getString("reader-action-translate-tooltip"),
    handler: async (context) => {
      await handleTranslateSelection(context);
    },
  },
  {
    id: "ai-summarize-selection",
    label: getString("reader-action-summarize"),
    icon: "file-text",
    tooltip: getString("reader-action-summarize-tooltip"),
    handler: async (context) => {
      await handleSummarizeSelection(context);
    },
  },
  {
    id: "ai-ask-selection",
    label: getString("reader-action-ask"),
    icon: "message-circle",
    tooltip: getString("reader-action-ask-tooltip"),
    handler: async (context) => {
      await handleAskAboutSelection(context);
    },
  },
  {
    id: "ai-add-to-notes",
    label: getString("reader-action-add-to-notes"),
    icon: "plus",
    tooltip: getString("reader-action-add-to-notes-tooltip"),
    handler: async (context) => {
      await handleAddToNotes(context);
    },
  },
];
}

function getAnnotationActions(): ReaderAction[] {
  return [
  {
    id: "ai-explain-annotation",
    label: getString("reader-action-explain-annotation"),
    icon: "sparkle",
    tooltip: getString("reader-action-explain-annotation-tooltip"),
    handler: async (context) => {
      await handleExplainAnnotation(context);
    },
  },
  {
    id: "ai-connect-annotation",
    label: getString("reader-action-find-related"),
    icon: "link",
    tooltip: getString("reader-action-find-related-tooltip"),
    handler: async (context) => {
      await handleFindRelated(context);
    },
  },
  {
    id: "ai-cite-annotation",
    label: getString("reader-action-generate-citation"),
    icon: "quote",
    tooltip: getString("reader-action-generate-citation-tooltip"),
    handler: async (context) => {
      await handleGenerateCitation(context);
    },
  },
];
}

const customActions: Map<string, ReaderAction> = new Map();

export async function registerReaderContextMenu(): Promise<void> {
  const Reader = (Zotero as any).Reader;

  if (!Reader) {
    return;
  }

  try {
    // Check if setContextMenuOptions is available (Zotero 8+)
    if (Reader.setContextMenuOptions) {
      await Reader.setContextMenuOptions({
        // Enable built-in Zotero options
        showAnnotations: true,
        showSidebar: true,
        showTools: true,

        customActions: [
          ...getBuiltinActions().map(action => ({
            id: action.id,
            label: action.label,
            icon: action.icon,
            onCommand: (event: Event, context: ReaderActionContext) => {
              Promise.resolve(action.handler(context)).catch(() => {});
            },
          })),
        ],

        // Configure when actions are shown
        selectionActions: getBuiltinActions().map(a => a.id),
        annotationActions: getAnnotationActions().map(a => a.id),

        actionGroups: [
          {
            id: "ai-actions",
            label: getString("reader-group-actions"),
            actions: getBuiltinActions().map(a => a.id),
          },
          {
            id: "ai-annotation-actions",
            label: getString("reader-group-analysis"),
            actions: getAnnotationActions().map(a => a.id),
          },
        ],
      });

    } else {
      // Fallback: use event listeners for older Zotero versions
      registerFallbackContextMenu(Reader);
    }

    for (const action of [...getBuiltinActions(), ...getAnnotationActions()]) {
      customActions.set(action.id, action);
    }
  } catch (e) {
    registerFallbackContextMenu(Reader);
  }
}

function registerFallbackContextMenu(Reader: any): void {

  try {
    Reader.registerEventListener("renderTextSelectionPopup", (event: any) => {
      const popup = event.popup || event.doc?.querySelector("#selection-popup");
      if (!popup) return;

      const doc = popup.ownerDocument;

      if (!doc.getElementById("leadero-actions-separator")) {
        const separator = doc.createElement("menuseparator");
        separator.id = "leadero-actions-separator";
        popup.appendChild(separator);
      }

      const actions = ["ai-explain-selection", "ai-translate-selection", "ai-summarize-selection"];

      for (const actionId of actions) {
        const elementId = `leadero-${actionId}`;
        if (doc.getElementById(elementId)) continue; // Skip if already exists

        const action = customActions.get(actionId);
        if (!action) continue;

        const menuItem = doc.createElement("menuitem");
        menuItem.setAttribute("id", elementId);
        menuItem.setAttribute("label", action.label);
        if (action.icon) {
          menuItem.setAttribute("class", `menuitem-iconic icon-${action.icon}`);
        }

        menuItem.addEventListener("command", () => {
          Promise.resolve(action.handler({
            itemType: "selection",
            text: event.selectedText,
            itemID: event.itemID,
          })).catch(() => {});
        });

        popup.appendChild(menuItem);
      }
    });

    Reader.registerEventListener("createAnnotationContextMenu", (event: any) => {
      const popup = event.popup;
      if (!popup) return;

      const doc = popup.ownerDocument;

      const annotationActions = ["ai-explain-annotation", "ai-connect-annotation", "ai-cite-annotation"];

      for (const actionId of annotationActions) {
        const elementId = `leadero-${actionId}`;
        if (doc.getElementById(elementId)) continue; // Skip if already exists

        const action = customActions.get(actionId);
        if (!action) continue;

        const menuItem = doc.createElement("menuitem");
        menuItem.setAttribute("id", elementId);
        menuItem.setAttribute("label", action.label);
        if (action.icon) {
          menuItem.setAttribute("class", `menuitem-iconic icon-${action.icon}`);
        }

        menuItem.addEventListener("command", () => {
          Promise.resolve(action.handler({
            itemType: "annotation",
            itemID: event.itemID,
            annotationID: event.annotationID,
            annotationType: event.type,
          })).catch(() => {});
        });

        popup.appendChild(menuItem);
      }
    });

  } catch (e) {
  }
}

export function addReaderAction(action: ReaderAction): void {
  customActions.set(action.id, action);
}

export function removeReaderAction(actionId: string): void {
  customActions.delete(actionId);
}

export function getReaderActions(): ReaderAction[] {
  return Array.from(customActions.values());
}

// ============================================================================
// ============================================================================

async function handleExplainSelection(context: ReaderActionContext): Promise<void> {
  if (!context.text) {
    return;
  }


  try {
    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    const response = await AgentEngine.execute({
      message: `Please explain this text from a research paper:\n\n"${context.text}"`,
      context: { itemId: context.itemID } as any,
    });

    showAIResponse(response.content || "Explanation generated", context.itemID);
  } catch (e) {
  }
}

async function handleTranslateSelection(context: ReaderActionContext): Promise<void> {
  if (!context.text) {
    return;
  }


  try {
    // Detect target language from preferences
    const targetLang = Zotero.Prefs.get("extensions.leadero.translationLanguage") as string || "Chinese";

    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    const response = await AgentEngine.execute({
      message: `Please translate the following text to ${targetLang}:\n\n"${context.text}"`,
      context: { itemId: context.itemID } as any,
    });

    showAIResponse(response.content || "Translation generated", context.itemID);
  } catch (e) {
  }
}

async function handleSummarizeSelection(context: ReaderActionContext): Promise<void> {
  if (!context.text) {
    return;
  }


  try {
    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    const response = await AgentEngine.execute({
      message: `Please provide a concise summary of this text:\n\n"${context.text}"`,
      context: { itemId: context.itemID } as any,
    });

    showAIResponse(response.content || "Summary generated", context.itemID);
  } catch (e) {
  }
}

async function handleAskAboutSelection(context: ReaderActionContext): Promise<void> {
  if (!context.text) {
    return;
  }


  // Open chat panel with pre-filled context
  openChatPanelWithContext(context.itemID, context.text);
}

async function handleAddToNotes(context: ReaderActionContext): Promise<void> {
  if (!context.text || !context.itemID) {
    return;
  }


  try {
    const item = Zotero.Items.get(context.itemID);
    if (!item) return;

    const notes = item.getNotes();
    let noteID: number;

    if (notes.length > 0) {
      noteID = notes[0];
    } else {
      const note = new Zotero.Item("note");
      note.parentID = context.itemID;
      note.setNote("");
      await note.saveTx();
      noteID = note.id;
    }

    const excerpt = `
## AI-Extracted Excerpt

> ${context.text}

*Added from PDF Reader via Leadero*
`;

    const note = Zotero.Items.get(noteID);
    if (note) {
      const currentNote = note.getNote();
      note.setNote(currentNote + excerpt);
      await note.saveTx();
    }

    showNotification(getString("reader-notification-excerpt-added"));
  } catch (e) {
  }
}

async function handleExplainAnnotation(context: ReaderActionContext): Promise<void> {
  if (!context.annotationID) {
    return;
  }


  try {
    const annotation = Zotero.Items.get(context.annotationID);
    if (!annotation) return;

    const annotationText = annotation.getNote() || "";
    const annotationType = annotation.annotationType || "highlight";

    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    const response = await AgentEngine.execute({
      message: `Please explain this ${annotationType} annotation:\n\n"${annotationText}"`,
      context: { itemId: context.itemID } as any,
    });

    showAIResponse(response.content || "Explanation generated", context.itemID);
  } catch (e) {
  }
}

async function handleFindRelated(context: ReaderActionContext): Promise<void> {
  if (!context.itemID) return;


  try {
    const FulltextSearch = (await import("../core/search/FulltextSearch")).default;
    const related = await FulltextSearch.findSimilar(context.itemID, 5);


    const RelationManager = (await import("../core/relations/RelationManager")).default;
    await RelationManager.addAIRelations(
      context.itemID as number,
      related.map(r => ({ relatedItemID: r.itemID, confidence: r.similarity }))
    );

    showNotification(getString("reader-notification-related-found", { args: { count: related.length } }));
  } catch (e) {
  }
}

async function handleGenerateCitation(context: ReaderActionContext): Promise<void> {
  if (!context.itemID) return;


  try {
    const item = Zotero.Items.get(context.itemID);
    if (!item) return;

    // Generate citation using Zotero's built-in citation
    const citation = Zotero.Cite.makeBibliography(
      [item],
      "APA",
      undefined,
      false,
      true
    );

    const citationText = citation[0][1][0] || "Could not generate citation";

    const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
    if (clipboard) {
      await clipboard.writeText(citationText);
      showNotification(getString("reader-notification-citation-copied"));
    }
  } catch (e) {
  }
}

// ============================================================================
// ============================================================================

function showAIResponse(content: string, itemId?: number): void {
  chatWindowManager.openChat({
    context: itemId ? { itemId } : undefined,
    initialPrompt: content.substring(0, 2000),
  });
}

function openChatPanelWithContext(itemID: number | undefined, text: string): void {
  chatWindowManager.openChat({
    context: {
      itemId: itemID,
      selectedText: text,
    },
    initialPrompt: getString("reader-ask-about-prompt", { args: { text: text.slice(0, 200) + (text.length > 200 ? "..." : "") } }),
  });
}

function showNotification(message: string): void {
  const win = Zotero.getMainWindow();
  if (win && (win as any).ZoteroPane) {
    (win as any).ZoteroPane.showZoteroNotification(message);
  }
}

export default {
  registerReaderContextMenu,
};
export type { ReaderAction, ReaderActionContext };

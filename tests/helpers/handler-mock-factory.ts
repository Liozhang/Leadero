/**
 * Handler mock factory — unified mock objects for skill handler tests.
 *
 * Provides createMockItem / createMockCollection / createMockAnnotation
 * and setupHandlerTest() for consistent test setup across all 24 handlers.
 */

import type * as sinon from "sinon";

// ─── Item ────────────────────────────────────────────────────────────

export interface MockItemConfig {
  id: number;
  title?: string;
  abstractNote?: string;
  firstCreator?: string;
  date?: string;
  itemType?: string;
  key?: string;
  libraryID?: number;
  parentID?: number;
  tags?: string[];
  deleted?: boolean;
  fields?: Record<string, string>;
  /** Attachment IDs returned by getAttachments() */
  attachmentIds?: number[];
  /** Note IDs returned by getNotes() */
  noteIds?: number[];
  /** Collection IDs returned by getCollections() */
  collectionIds?: number[];
  isPDF?: boolean;
  /** Annotation items returned by getAnnotations() */
  annotationItems?: any[];
}

export function createMockItem(config: MockItemConfig): any {
  const {
    id,
    title = "Test Item",
    abstractNote = "",
    firstCreator = "",
    date = "",
    itemType = "journalArticle",
    key = `ITEMKEY${id}`,
    libraryID = 1,
    parentID,
    tags = [],
    deleted = false,
    fields = {},
    attachmentIds = [],
    noteIds = [],
    collectionIds = [],
    isPDF = false,
    annotationItems = [],
  } = config;

  const tagObjects = tags.map((t) => ({ tag: t }));
  let noteContent = "";

  return {
    id,
    itemType,
    key,
    libraryID,
    parentID,
    dateAdded: "2025-01-01T00:00:00Z",
    dateModified: "2025-01-01T00:00:00Z",

    // Field access
    getField(name: string): string {
      if (name === "title") return title;
      if (name === "abstractNote") return abstractNote;
      if (name === "firstCreator") return firstCreator;
      if (name === "date") return date;
      if (name === "DOI") return fields.DOI || "";
      if (name === "url") return fields.url || "";
      return fields[name] ?? "";
    },

    setField(name: string, value: string): void {
      fields[name] = value;
    },

    // Tags
    getTags(): any[] {
      return [...tagObjects];
    },
    addTag(tag: string): void {
      if (!tagObjects.some((t) => t.tag === tag)) {
        tagObjects.push({ tag });
      }
    },
    removeTag(tag: string): void {
      const idx = tagObjects.findIndex((t) => t.tag === tag);
      if (idx !== -1) tagObjects.splice(idx, 1);
    },

    // Note content
    setNote(html: string): void {
      noteContent = html;
    },
    getNote(): string {
      return noteContent;
    },

    // Type checks
    isNote(): boolean {
      return itemType === "note";
    },
    isAttachment(): boolean {
      return itemType === "attachment";
    },
    isRegularItem(): boolean {
      return !this.isNote() && !this.isAttachment();
    },
    isPDFAttachment: isPDF
      ? () => true
      : undefined,

    // Children
    getAttachments(): number[] {
      return [...attachmentIds];
    },
    getNotes(): number[] {
      return [...noteIds];
    },
    getAnnotations(): any[] {
      return annotationItems;
    },
    getCollections(): any[] {
      return collectionIds.map((cid) => ({ id: cid }));
    },
    getChildItems(): any[] {
      return [];
    },

    // Display
    getDisplayTitle(): string {
      return title;
    },

    // Persistence
    async save(): Promise<void> {},
    async saveTx(): Promise<void> {},

    // Delete
    get deleted(): boolean {
      return deleted;
    },
    set deleted(val: boolean) {
      config.deleted = val;
    },

    // File path (for PDF tests)
    getFilePath(): string | null {
      return null;
    },
  };
}

// ─── Annotation ─────────────────────────────────────────────────────

export interface MockAnnotationConfig {
  id: number;
  type?: string;
  text?: string;
  comment?: string;
  color?: string;
  pageLabel?: string;
  parentItemId?: number;
  tags?: string[];
}

export function createMockAnnotation(config: MockAnnotationConfig): any {
  const {
    id,
    type = "highlight",
    text = "",
    comment = "",
    color = "#ffff00",
    pageLabel = "1",
    parentItemId,
    tags = [],
  } = config;

  const tagObjects = tags.map((t) => ({ tag: t }));

  return {
    id,
    annotationType: type,
    annotationText: text,
    annotationComment: comment,
    annotationColor: color,
    annotationPageLabel: pageLabel,
    parentItemID: parentItemId ?? null,
    isNote: () => false,
    isAttachment: () => false,
    isRegularItem: () => false,
    getField(name: string): string {
      return name === "text" ? text : "";
    },
    getTags(): any[] {
      return [...tagObjects];
    },
  };
}

// ─── Collection ─────────────────────────────────────────────────────

export interface MockCollectionConfig {
  id: number;
  name?: string;
  parentID?: number;
  childItemIds?: number[];
  deleted?: boolean;
}

export function createMockCollection(config: MockCollectionConfig): any {
  const {
    id,
    name = "Test Collection",
    parentID,
    childItemIds = [],
    deleted = false,
  } = config;

  const childItems = childItemIds.map((cid) => createMockItem({ id: cid }));

  return {
    id,
    name,
    parentID: parentID ?? null,
    deleted,
    getChildItems(): any[] {
      return childItems;
    },
    async addItems(itemIds: number[]): Promise<void> {
      for (const itemId of itemIds) {
        if (!childItemIds.includes(itemId)) {
          childItemIds.push(itemId);
        }
      }
    },
    async removeItems(itemIds: number[]): Promise<void> {
      for (const itemId of itemIds) {
        const idx = childItemIds.indexOf(itemId);
        if (idx !== -1) childItemIds.splice(idx, 1);
      }
    },
    async saveTx(): Promise<void> {
      // no-op
    },
  };
}

// ─── Test Setup Helper ──────────────────────────────────────────────

export interface HandlerTestSetup {
  sandbox: sinon.SinonSandbox;
  mockItems: Map<number, any>;
  mockCollections: Map<number, any>;
}

/**
 * Install common stubs for handler tests.
 * - Zotero.Items.getAsync → read from mockItems Map
 * - Zotero.Items.get (sync) → read from mockItems Map
 * - Zotero.DB.executeTransaction → execute fn directly
 * - Zotero.Collections.getAsync → read from mockCollections Map
 * - Zotero.Collection constructor → createMockCollection
 */
export function setupHandlerTest(sandbox: sinon.SinonSandbox): HandlerTestSetup {
  const mockItems = new Map<number, any>();
  const mockCollections = new Map<number, any>();

  const zotero = (globalThis as any).Zotero;

  // Save originals for restore
  const origItemsGetAsync = zotero.Items?.getAsync;
  const origItemsGet = zotero.Items?.get;
  const origDbExecuteTx = zotero.DB?.executeTransaction;
  const origCollectionsGetAsync = zotero.Collections?.getAsync;

  // Replace with mock implementations
  zotero.Items.getAsync = async (id: number) => mockItems.get(id) ?? null;
  zotero.Items.get = (idOrIds: number | number[]): any => {
    if (Array.isArray(idOrIds)) {
      return idOrIds.map((id: number) => mockItems.get(id)).filter(Boolean);
    }
    return mockItems.get(idOrIds) ?? null;
  };

  zotero.DB.executeTransaction = async (fn: () => Promise<any>) => fn();

  zotero.Collections.getAsync = async (id: number) => mockCollections.get(id) ?? null;

  // Zotero.Collection constructor mock
  let nextCollectionId = 1000;
  zotero.Collection = class MockCollection {
    id = nextCollectionId++;
    name = "";
    parentID: number | null = null;
    deleted = false;
    async saveTx(): Promise<void> {}
    async addItems(_itemIds: number[]): Promise<void> {}
    async removeItems(_itemIds: number[]): Promise<void> {}
    getChildItems(): any[] {
      return [];
    }
  };

  // Restore on sandbox restore
  const origRestore = sandbox.restore.bind(sandbox);
  sandbox.restore = () => {
    origRestore();
    if (origItemsGetAsync !== undefined) zotero.Items.getAsync = origItemsGetAsync;
    if (origItemsGet !== undefined) zotero.Items.get = origItemsGet;
    if (origDbExecuteTx !== undefined) zotero.DB.executeTransaction = origDbExecuteTx;
    if (origCollectionsGetAsync !== undefined) zotero.Collections.getAsync = origCollectionsGetAsync;
  };

  return { sandbox, mockItems, mockCollections };
}

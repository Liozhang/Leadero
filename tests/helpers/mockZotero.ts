/**
 * mockZotero — Minimal Zotero API mocks for pure-logic unit tests.
 *
 * Usage:
 *   import { mockItem, setMockItems } from "../helpers/mockZotero";
 *   setMockItems([ mockItem(1, { title: "Paper A", date: "2023" }) ]);
 *
 * The mock item API mirrors what Zotero.Item exposes:
 *   - getField(name) → stored value
 *   - isNote() / isAttachment() → false by default
 */

export interface MockItemFields {
  title?: string;
  date?: string;
  year?: string;
  firstCreator?: string;
  itemType?: string;
  key?: string;
  libraryID?: number;
  [key: string]: any;
}

export interface MockItem {
  id: number;
  getField: (name: string) => any;
  isNote: () => boolean;
  isAttachment: () => boolean;
  itemType: string;
  key: string;
}

/**
 * Create a mock Zotero.Item-like object.
 */
export function mockItem(id: number, fields: MockItemFields = {}): MockItem {
  const data: Record<string, any> = {
    id,
    itemType: "journalArticle",
    key: `ITEMKEY${id}`,
    libraryID: 1,
    title: "",
    date: "",
    year: "",
    firstCreator: "",
    ...fields,
  };

  return {
    id,
    itemType: data.itemType,
    key: data.key,
    getField(name: string): any {
      return data[name] ?? "";
    },
    isNote(): boolean {
      return data.itemType === "note";
    },
    isAttachment(): boolean {
      return data.itemType === "attachment";
    },
  };
}

/**
 * In-memory item store. Tests call setMockItems() to populate it.
 */
const itemStore = new Map<number, MockItem>();

/**
 * Populate the mock item store. Replaces all previous entries.
 */
export function setMockItems(items: MockItem[]): void {
  itemStore.clear();
  for (const item of items) {
    itemStore.set(item.id, item);
  }
}

/**
 * Add a single item to the store.
 */
export function addMockItem(item: MockItem): void {
  itemStore.set(item.id, item);
}

/**
 * Clear all mock items.
 */
export function clearMockItems(): void {
  itemStore.clear();
}

/**
 * Zotero.Items.get replacement that reads from the in-memory store.
 * Supports single id (number) and array of ids.
 */
export function getMockItems(idOrIds: number | number[]): any {
  if (Array.isArray(idOrIds)) {
    return idOrIds.map((id) => itemStore.get(id) ?? null).filter(Boolean);
  }
  return itemStore.get(idOrIds) ?? null;
}

/**
 * Install a minimal global Zotero object for tests that need it.
 * Call in before/beforeEach if the test file accesses globalThis.Zotero.
 */
export function installGlobalZotero(): void {
  if (!(globalThis as any).Zotero) {
    (globalThis as any).Zotero = {
      Items: { get: getMockItems },
      Prefs: { get: () => "", set: () => {} },
      debug: () => {},
    };
  }
}

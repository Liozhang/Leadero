/**
 * Zotero Test Environment — 真实 Zotero 环境的 setup/teardown 管理。
 *
 * 提供数据创建工厂和清理机制，确保测试隔离。
 * 所有创建的 Item/Note 用 TEST_TAG 标记，清理时按 tag 查找删除。
 * Collection 用命名前缀标记，通过 handle.collectionIds 跟踪清理。
 *
 * 注意：此文件在 Zotero JS 运行时中执行，Zotero 全局 API 可用。
 */

const TEST_TAG = "_leadero_test";

export interface TestEnvConfig {
  /** 启用 AI Mock 的场景 ID（可选，需要 ai-response-mock） */
  aiMockScenario?: string;
  /** 要临时覆盖的偏好设置 key → value（使用 getPref/setPref 的短 key） */
  prefs?: Record<string, any>;
}

export interface CleanupHandle {
  /** 创建的 Item/Note ID 列表（备份用，主要靠 tag 清理） */
  itemIds: number[];
  /** 创建的 Collection ID 列表 */
  collectionIds: number[];
  /** 被覆盖的偏好设置原始值 */
  savedPrefs: Map<string, any>;
  /** AI Mock 是否已启用 */
  mockActive: boolean;
}

// ── 工具函数：安全的 Zotero API 调用 ──

/** 获取用户 library ID */
function getUserLibraryID(): number {
  return (Zotero as any).Libraries.userLibraryID;
}

// ── 数据创建工厂 ──

/**
 * 创建带标记的 Zotero Item（如 journalArticle、book 等）。
 * 返回 item.id。
 */
export async function createTestItem(
  itemType: string,
  fields: Record<string, string>,
): Promise<number> {
  const ItemClass = (Zotero as any).Item;
  const item = new ItemClass(itemType);
  for (const [key, value] of Object.entries(fields)) {
    item.setField(key, value);
  }
  item.addTag(TEST_TAG);
  await item.saveTx();
  return item.id;
}

/**
 * 创建带标记的 Zotero Note。
 * 可选 parentItemId 将 Note 附加到父 Item。
 */
export async function createTestNote(
  content: string,
  parentItemId?: number,
): Promise<number> {
  const ItemClass = (Zotero as any).Item;
  const note = new ItemClass("note");
  note.setNote(content);
  if (parentItemId) {
    note.parentID = parentItemId;
  }
  note.addTag(TEST_TAG);
  await note.saveTx();
  return note.id;
}

/**
 * 创建带前缀标记的 Collection。
 * Collection 没有 addTag API，用名称前缀 _leadero_test_ 标记。
 */
export async function createTestCollection(name: string): Promise<number> {
  const CollectionClass = (Zotero as any).Collection;
  const collection = new CollectionClass();
  collection.name = `${TEST_TAG}_${name}`;
  await collection.saveTx();
  return collection.id;
}

// ── Setup / Teardown ──

/**
 * Setup 测试环境。
 * 保存偏好设置原值、启用 AI Mock（如配置）。
 */
export async function setupTestEnv(config?: TestEnvConfig): Promise<CleanupHandle> {
  const handle: CleanupHandle = {
    itemIds: [],
    collectionIds: [],
    savedPrefs: new Map(),
    mockActive: false,
  };

  // 覆盖偏好设置，保存原值以便恢复
  if (config?.prefs) {
    for (const [key, value] of Object.entries(config.prefs)) {
      const orig = Zotero.Prefs.get(`extensions.zotero.${key}`, true);
      handle.savedPrefs.set(key, orig);
      Zotero.Prefs.set(`extensions.zotero.${key}`, value, true);
    }
  }

  // 启用 AI Mock
  if (config?.aiMockScenario) {
    const { enableAIMock } = await import("./ai-response-mock");
    enableAIMock(config.aiMockScenario);
    handle.mockActive = true;
  }

  return handle;
}

/**
 * Teardown 测试环境。
 * 按 TEST_TAG 查找并删除所有标记数据，恢复偏好设置，禁用 Mock。
 * 所有操作 best-effort，不抛出异常。
 */
export async function teardownTestEnv(handle: CleanupHandle): Promise<void> {
  try {
    // 禁用 AI Mock
    if (handle.mockActive) {
      const { disableAIMock } = await import("./ai-response-mock");
      disableAIMock();
    }

    // 恢复偏好设置
    for (const [key, origValue] of handle.savedPrefs) {
      if (origValue === undefined) {
        Zotero.Prefs.clear(`extensions.zotero.${key}`, true);
      } else {
        Zotero.Prefs.set(`extensions.zotero.${key}`, origValue, true);
      }
    }

    // 按 tag 查找并删除所有标记的 Item（包括 Note）
    const libraryID = getUserLibraryID();
    const tagID = Zotero.Tags.getID(TEST_TAG);

    if (tagID) {
      try {
        const itemIDs = await Zotero.Tags.getTagItems(libraryID, tagID);
        if (itemIDs && itemIDs.length > 0) {
          // 分批删除（Zotero IN 子句限制 999）
          const BATCH = 999;
          for (let i = 0; i < itemIDs.length; i += BATCH) {
            const batch = itemIDs.slice(i, i + BATCH);
            const items = Zotero.Items.get(batch);
            for (const item of items) {
              try {
                await item.eraseTx();
              } catch {
                /* best-effort: 单个删除失败不阻塞其他 */
              }
            }
          }
        }
      } catch {
        /* best-effort: tag 查找失败跳过 */
      }
    }

    // 按 ID 删除标记的 Collection
    for (const collId of handle.collectionIds) {
      try {
        const coll = await Zotero.Collections.getAsync(collId);
        if (coll) {
          await coll.eraseTx();
        }
      } catch {
        /* best-effort */
      }
    }
  } catch (e) {
    // teardown 不应抛出异常
    Zotero.debug("[Leadero Test] teardownTestEnv error: " + (e as any).message);
  }
}

// ── 辅助：ID 注册 ──

/**
 * 注册创建的 ID 到 handle，供 teardown 使用。
 * createTestItem/createTestNote 已通过 tag 自动清理，
 * 此函数主要用于 Collection（无 tag）或其他需要显式跟踪的场景。
 */
export function trackId(
  handle: CleanupHandle,
  type: "item" | "collection",
  id: number,
): void {
  if (type === "item") {
    handle.itemIds.push(id);
  } else {
    handle.collectionIds.push(id);
  }
}

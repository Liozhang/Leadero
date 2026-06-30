/**
 * attachmentDedupe — 同一 Zotero item 内重复 PDF 检测与清理
 *
 * 三级筛选:item 内 ≥2 PDF → 文件大小相同 → MD5 相同
 * 保留策略:dateAdded 最早
 * 标注处理:迁移无冲突标注到保留 PDF;冲突标注随被删 PDF 一起 trash
 *
 * @module core/zotero/attachmentDedupe
 */

// ────────────────────────────────────────────────────────────
// 纯函数(不依赖 Zotero global,可单测)
// ────────────────────────────────────────────────────────────

/** 文件大小可识别的项(attachment 子集) */
export interface HasFileSize {
  fileSize: number;
}

/** MD5 已算出的项(md5=false 表示文件丢失) */
export interface HasHash {
  md5: string | false;
}

/** 有添加时间的项 */
export interface HasDateAdded {
  dateAdded: string;
}

/** 标注候选项(仅取迁移所需字段) */
export interface AnnotationCandidate {
  id: number;
  position: string;
}

/**
 * 按文件大小分组。
 * 第一级预筛:只有同大小的 PDF 才可能内容相同(MD5 相同 → 大小必然相同)。
 */
export function groupByFileSize<T extends HasFileSize>(
  items: T[],
): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const item of items) {
    const size = item.fileSize;
    if (!map.has(size)) map.set(size, []);
    map.get(size)!.push(item);
  }
  return map;
}

/**
 * 按 MD5 分组。md5=false(文件丢失)的项被排除,不参与任何分组。
 */
export function groupByHash<T extends HasHash>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    if (item.md5 === false) continue; // 文件丢失,跳过
    if (!map.has(item.md5)) map.set(item.md5, []);
    map.get(item.md5)!.push(item);
  }
  return map;
}

/**
 * 从一组(同 MD5)PDF 中选出保留项:dateAdded 最早的。
 * ISO/SQL datetime 字符串字典序与时间序一致,可直接比较。
 * 其余按原顺序作为 remove 返回。
 *
 * 平局处理:若多项共享最早的 dateAdded(例如批量导入同秒完成),
 * 保留数组中首先出现的那个(用严格 `<` 比较,只更新严格更小者)。
 * 调用方应保证传入数组顺序的稳定性才能得到确定性结果。
 *
 * 返回 null 表示输入为空。length=1 时返回 { keep: 唯一项, remove: [] }。
 */
export function pickKeepByDateAdded<T extends HasDateAdded>(
  items: T[],
): { keep: T; remove: T[] } | null {
  if (items.length === 0) return null;
  let keepIdx = 0;
  for (let i = 1; i < items.length; i++) {
    if (items[i].dateAdded < items[keepIdx].dateAdded) {
      keepIdx = i;
    }
  }
  const keep = items[keepIdx];
  const remove = items.filter((_, idx) => idx !== keepIdx);
  return { keep, remove };
}

/**
 * 把候选标注按"是否与现有位置冲突"二分。
 * 冲突判定:position 字符串完全相同。
 * (MD5 相同 → PDF 页面坐标系统相同 → position 字符串同即同位置)
 *
 * 返回 { migrated: 无冲突可迁移的, skipped: 冲突跳过的 }
 */
export function partitionAnnotationsByConflict(
  candidates: AnnotationCandidate[],
  existingPositions: Set<string>,
): { migrated: AnnotationCandidate[]; skipped: AnnotationCandidate[] } {
  const migrated: AnnotationCandidate[] = [];
  const skipped: AnnotationCandidate[] = [];
  for (const ann of candidates) {
    if (existingPositions.has(ann.position)) {
      skipped.push(ann);
    } else {
      migrated.push(ann);
    }
  }
  return { migrated, skipped };
}

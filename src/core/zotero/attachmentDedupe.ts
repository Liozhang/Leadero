/**
 * attachmentDedupe — 同一 Zotero item 内重复 PDF 检测与清理
 *
 * 三级筛选:item 内 ≥2 PDF → 文件大小相同 → MD5 相同
 * 保留策略:dateAdded 最早
 * 标注处理:迁移无冲突标注到保留 PDF;冲突标注随被删 PDF 一起 trash
 *
 * @module core/zotero/attachmentDedupe
 */

import { toErrorMessage } from '../../utils/error';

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

// ────────────────────────────────────────────────────────────
// 类型:扫描结果
// ────────────────────────────────────────────────────────────

/** 单组重复 PDF 的迁移计划 */
export interface DedupePlanSet {
  /** 保留的旧 PDF attachment(dateAdded 最早) */
  keep: Zotero.Item;
  /** 待移除的新 PDF attachment */
  remove: Zotero.Item;
  /** 计划迁移到 keep 的标注(无冲突) */
  migrated: Zotero.Item[];
  /** 冲突跳过的标注(将随 remove 一起 trash) */
  skipped: Zotero.Item[];
  /** 执行阶段的错误信息(若有); undefined 表示该 set 成功 */
  error?: string;
}

/** 单个 item 的扫描结果 */
export interface DedupePlan {
  itemID: number;
  itemTitle: string;
  /** 同 item 内可能多组(不同 MD5) */
  sets: DedupePlanSet[];
}

// ────────────────────────────────────────────────────────────
// 扫描(副作用,调用 Zotero API)
// ────────────────────────────────────────────────────────────

const Z = (globalThis as any).Zotero;

/**
 * 扫描某个 item 内的重复 PDF,返回迁移计划(不修改任何数据)。
 *
 * 三级筛选:
 *   1. item 内 ≥ 2 个 PDF attachment
 *   2. 文件大小相同的 PDF 才进一步算 MD5
 *   3. MD5 相同的 PDF 归为一组
 *
 * 多组场景:同 item 内可能有多组不同 MD5 的重复,全部进入 plan.sets。
 *
 * @returns DedupePlan,或 null 表示该 item 无重复(不报错)
 */
export async function scanDuplicatePdfsInItem(
  itemID: number,
): Promise<DedupePlan | null> {
  const parentItem = Z.Items.get(itemID);
  if (!parentItem) return null;
  if (!parentItem.isRegularItem()) return null;

  // 第一级筛选:PDF 数量
  const pdfs: Zotero.Item[] =
    parentItem.getFileAttachmentsWithContentType("application/pdf");
  if (pdfs.length < 2) return null;

  // 第二级筛选:文件大小分组,只对 size ≥ 2 的组继续
  const pdfsWithSize = pdfs.map((p) => ({
    item: p,
    fileSize: (p as any).attachmentFileSize ?? 0,
  }));
  const bySize = groupByFileSize(pdfsWithSize);
  const candidateGroups = [...bySize.values()].filter((g) => g.length >= 2);
  if (candidateGroups.length === 0) return null;

  const plan: DedupePlan = {
    itemID,
    itemTitle: parentItem.getField("title") || "",
    sets: [],
  };

  for (const sizeGroup of candidateGroups) {
    // 第三级筛选:逐个算 MD5(串行,避免并发 IO 压力)
    const pdfsWithHash: Array<{ item: Zotero.Item; md5: string | false }> = [];
    for (const p of sizeGroup) {
      try {
        const hash = await (p.item as any).attachmentHash;
        pdfsWithHash.push({ item: p.item, md5: hash ?? false });
      } catch (e) {
        Zotero.debug("[Leadero] src\core\zotero\attachmentDedupe: " + e);
        pdfsWithHash.push({ item: p.item, md5: false });
      }
    }

    const byHash = groupByHash(pdfsWithHash);
    for (const hashGroup of byHash.values()) {
      if (hashGroup.length < 2) continue;

      // 保留 dateAdded 最早
      const pdfDates = hashGroup.map((p) => ({
        item: p.item,
        dateAdded: String(p.item.dateAdded),
      }));
      const pick = pickKeepByDateAdded(pdfDates);
      if (!pick) continue;
      const keep = pick.keep.item;
      const removePdfs = pick.remove.map((r) => r.item);

      // 收集 keep 现有的标注位置集合(用于冲突检测)
      // reload 以确保拿到最新标注（avoid stale cache after saveTx）
      const keepItem = await Zotero.Items.getAsync(keep.id);
      const keepAnnotations = keepItem ? keepItem.getAnnotations(false) : [];
      const keepPositions = new Set<string>(
        (keepAnnotations || []).map(
          (a) => a.annotationPosition || "",
        ),
      );

      // 每个 remove PDF 单独成 set(因为标注归属不同 PDF)
      for (const removePdf of removePdfs) {
        // reload 以确保拿到最新标注（avoid stale cache after saveTx）
        const removeItem = await Zotero.Items.getAsync(removePdf.id);
        const anns = removeItem ? removeItem.getAnnotations(false) : [];
        const candidates = (anns || []).map((a) => ({
          id: a.id,
          position: a.annotationPosition || "",
        }));
        const { migrated, skipped } = partitionAnnotationsByConflict(
          candidates,
          keepPositions,
        );

        // 诊断：写文件查看标注情况
        try {
          if (typeof IOUtils !== "undefined" && IOUtils.writeUTF8) {
            IOUtils.writeUTF8(
              "D:\\github_code\\leadero\\.scaffold\\dedupe-diag.txt",
              `keep=${keep.id} keepAnns=${keepAnnotations.length} keepPositions=${[...keepPositions].join(",")}
remove=${removePdf.id} anns=${anns.length} candidates=${candidates.map(c => `${c.id}:${c.position}`).join(",")}
migrated=${migrated.length} skipped=${skipped.length}
`,
            );
          }
        } catch (e) {           Zotero.debug("[Leadero] src\core\zotero\attachmentDedupe: " + e);  /* ignore */ }

        // 通过 id 还原回 Zotero.Item
        const findById = (arr: Array<{ id: number; position: string }>) =>
          arr
            .map((c) => (anns || []).find((a) => a.id === c.id)!)
            .filter(Boolean);

        plan.sets.push({
          keep,
          remove: removePdf,
          migrated: findById(migrated),
          skipped: findById(skipped),
        });
      }
    }
  }

  if (plan.sets.length === 0) return null;
  return plan;
}

// ────────────────────────────────────────────────────────────
// 执行(副作用:迁移标注 + trash PDF)
// ────────────────────────────────────────────────────────────

/**
 * 执行 DedupePlan:迁移标注 + trash 新 PDF。
 *
 * 失败隔离:每个 set 独立 try-catch,单个失败不影响其他。
 * 关键约束:迁移阶段任何错误都会让该 set 跳过 trash 步骤
 * (保留 remove PDF 在原位,用户可重试)。
 *
 * 部分迁移语义:标注逐个 saveTx 落库,不打包在大事务里。若中途失败,
 * 已迁移的标注会留在 keep 上(不可回滚),未迁移的仍在 remove 上。
 * 重跑安全:再次 scan 时已迁移的标注 parentID 已是 keep,会被识别为
 * keep 的标注而不再进入迁移候选,所以重试是幂等的。
 *
 * @returns 原 plan,在每个 set 上附加 error 字段(若有失败);plan.errors 收集所有错误
 */
export async function executeDedupePlan(
  plan: DedupePlan,
): Promise<DedupePlan & { errors: string[] }> {
  const errors: string[] = [];

  for (const set of plan.sets) {
    try {
      // 整个迁移 + trash 包在一个事务里(参照 DuplicateAdapter.mergeItems 模式)
      // Zotero 7+ 修改 annotation parentID / 删除 item 都要求显式事务,
      // 否则报 "Not in transaction"
      await Z.DB.executeTransaction(async () => {
        // 1. 迁移标注(改 parentID,保留 tags/relations/缓存图片)
        for (const annot of set.migrated) {
          annot.parentID = set.keep.id;
          await annot.save();
        }

        // 2. trash 新 PDF — 跳过的标注随 PDF 进回收站,可恢复
        //    必须在所有标注迁移完成后才 trash(CASCADE 否则误删)
        //    用 deleted=true + save() 而非 Zotero.Items.trash,以便在同一事务内
        set.remove.deleted = true;
        await set.remove.save();
      });
    } catch (e: unknown) {
      const msg = `Item ${plan.itemID} set failed: ${toErrorMessage(e)}`;
      set.error = msg;
      errors.push(msg);
      Z.debug(`[Leadero] attachmentDedupe: ${msg}`);
    }
  }

  return { ...plan, errors };
}

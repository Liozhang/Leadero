/**
 * InlineCitationFormatter - 数字编号分配器 + 文末参考文献聚合
 *
 * 给定按段落组织好的引用候选，分配稳定的数字编号（按首次出现顺序），
 * 并调用 CiteManager 生成 CSL 格式的文末参考文献列表。
 *
 * 编号规则：
 * - 按段落顺序、段内顺序遍历
 * - 同一 itemId 首次出现时分配下一个编号
 * - 多个编号连续时用 [1-3]，不连续时用 [1,3,5]
 *
 * @module core/citation/InlineCitationFormatter
 */

export interface ParagraphCitationEntry {
  itemId: number;
  title: string;
  similarity: number;
  matchedSnippet?: string;
  matchedField?: "semantic" | "keyword" | "fulltext";
}

export interface ParagraphCitation {
  paragraphIndex: number;
  paragraphPreview: string;
  citations: ParagraphCitationEntry[];
}

export interface AssignResult {
  /** 按首次出现顺序去重的 itemId 列表，编号即 index+1 */
  citedItemIds: number[];
  /** itemId → 数字编号 的映射 */
  citationNumbers: Map<number, number>;
}

/**
 * 为段落引用候选分配数字编号。
 *
 * 遍历顺序：段落索引升序 → 段内 citations 数组顺序。
 * 首次遇到的 itemId 分配下一个连续编号（从 1 开始）。
 */
export function assignCitationNumbers(
  results: ParagraphCitation[],
): AssignResult {
  const citationNumbers = new Map<number, number>();
  const citedItemIds: number[] = [];
  let nextNumber = 1;

  for (const para of results) {
    for (const cite of para.citations) {
      if (!citationNumbers.has(cite.itemId)) {
        citationNumbers.set(cite.itemId, nextNumber++);
        citedItemIds.push(cite.itemId);
      }
    }
  }

  return { citedItemIds, citationNumbers };
}

/**
 * 生成数字编号格式的内联引用文本。
 *
 * - 单个：`[1]`
 * - 多个连续：`[1-3]`
 * - 多个不连续：`[1,3,5]`
 * - 空：`""`
 */
export function formatInlineNumber(itemIds: number[], citationNumbers: Map<number, number>): string {
  if (itemIds.length === 0) return "";

  const numbers = itemIds
    .map((id) => citationNumbers.get(id))
    .filter((n): n is number => typeof n === "number")
    .sort((a, b) => a - b);

  if (numbers.length === 0) return "";
  if (numbers.length === 1) return `[${numbers[0]}]`;

  const isConsecutive = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
  if (isConsecutive) {
    return `[${numbers[0]}-${numbers[numbers.length - 1]}]`;
  }
  return `[${numbers.join(",")}]`;
}

/**
 * 聚合生成 CSL 格式的文末参考文献列表。
 *
 * 调用 CiteManager.makeBibliography，按 citedItemIds 顺序输出。
 * 空数组时返回空字符串。
 *
 * @param citedItemIds 按编号顺序的 itemId 数组
 * @param style CSL 样式 id（apa/mla/ieee/gb7714 等），默认 "apa"
 */
export async function aggregateBibliography(
  citedItemIds: number[],
  style: string = "apa",
): Promise<string> {
  if (citedItemIds.length === 0) return "";

  const citeManager = (await import("./CiteManager")).default;
  return citeManager.makeBibliography(citedItemIds, style);
}

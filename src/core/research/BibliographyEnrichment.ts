/**
 * BibliographyEnrichment — Layer 2 open-format enrichment for BibliographyEntry.
 *
 * `BibliographyEntry.citation`（Layer 1：`zotero://select` 链接）在调用方保留，
 * 本模块负责补齐 Layer 2 —— 脱离 Zotero 后仍可识别的开放格式书目元数据
 * （author / year / title / doi / url / bibtex / csljson），以及把整份 bibliography
 * 序列化为自包含 Markdown 报告里的 YAML 附录，外加"验证边界"哈希标记。
 *
 * 所有 Zotero 访问均带守卫：单个不可解析的 item 永不拖垮整份报告。
 *
 * 参考：docs/archive/little_analysis.md §10.7（Layer 1 / Layer 2 双层诊断）。
 *
 * @module core/research/BibliographyEnrichment
 */

import type { BibliographyEntry } from "./types";
import { logError } from "../../utils/logger";

// ---------------------------------------------------------------------------
// 字段抽取
// ---------------------------------------------------------------------------

/** 把 Zotero creators 格式化为展示用作者串（"Smith, J.; Doe, A."）。 */
export function formatAuthors(creators: any[] | undefined): string | undefined {
  if (!Array.isArray(creators) || creators.length === 0) return undefined;
  const names = creators
    .filter((c) => c && (c.lastName || c.firstName))
    .map((c) => [c.lastName, c.firstName].filter(Boolean).join(", "))
    .filter(Boolean);
  return names.length > 0 ? names.join("; ") : undefined;
}

/** 从 Zotero date 字符串里抽取 4 位年份。 */
export function extractYear(dateStr: string | undefined): string | undefined {
  if (!dateStr) return undefined;
  const m = String(dateStr).match(/\d{4}/);
  return m ? m[0] : undefined;
}

/** Zotero itemType id → 类型名（如 "journalArticle"），失败回落到 journalArticle。 */
function itemTypeName(item: Zotero.Item): string {
  try {
    const id = (item as any).itemTypeID;
    if (id != null && (Zotero as any).ItemTypes?.getName) {
      return (Zotero as any).ItemTypes.getName(id) || "journalArticle";
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\research\BibliographyEnrichment: " + e);
    /* fall through */
  }
  return "journalArticle";
}

const BIBTEX_TYPE_MAP: Record<string, string> = {
  journalArticle: "article",
  conferencePaper: "inproceedings",
  paperConference: "inproceedings",
  book: "book",
  bookChapter: "incollection",
  bookSection: "incollection",
  thesis: "phdthesis",
  preprint: "misc",
  webpage: "misc",
  report: "techreport",
};

/**
 * 由 Zotero item 生成单条 BibTeX（同步、手动实现，不依赖 QuickCopy）。
 * 镜像 handlers/export/export.ts 的 fallback 路径，citeKey 追加 itemId 以避免同作者同年碰撞。
 */
export function generateBibtexEntry(item: Zotero.Item): string | undefined {
  try {
    const creators = item.getCreators() || [];
    const authors = creators
      .filter((c) => c && (c.lastName || c.firstName))
      .map((c) => `${c.lastName || ""}, ${c.firstName || ""}`.replace(/^,\s*/, "").trim())
      .filter(Boolean)
      .join(" and ");
    const year = extractYear(item.getField("date")) || "";
    const title = item.getField("title") || "";
    const journal = item.getField("publicationTitle") || "";
    const volume = item.getField("volume") || "";
    const issue = item.getField("issue") || "";
    const pages = item.getField("pages") || "";
    const doi = item.getField("DOI") || "";
    const itemType = itemTypeName(item);
    const bibType = BIBTEX_TYPE_MAP[itemType] || "misc";

    const firstAuthor = (creators[0]?.lastName || "unknown")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const id = (item as any).id;
    const citeKey = `${firstAuthor}${year}${id ? `_${id}` : ""}`;

    let entry = `@${bibType}{${citeKey},\n  title = {${title}},`;
    if (authors) entry += `\n  author = {${authors}},`;
    if (journal) entry += `\n  journal = {${journal}},`;
    if (year) entry += `\n  year = {${year}},`;
    if (volume) entry += `\n  volume = {${volume}},`;
    if (issue) entry += `\n  number = {${issue}},`;
    if (pages) entry += `\n  pages = {${pages}},`;
    if (doi) entry += `\n  doi = {${doi}},`;
    entry += "\n}";
    return entry;
  } catch (e) {
    // logError 内部守卫（Zotero 不可用时不再抛——错误路径不得造新错误）
    logError("src/core/research/BibliographyEnrichment:", e);
    return undefined;
  }
}

/**
 * 为单个 parentItemId 解析全部 Layer 2 开放格式字段（同步）。
 * item 不可解析或任意抽取失败时返回 {}（部分字段尽可能多填）。
 */
export function resolveLayer2Fields(parentItemId: number): Partial<BibliographyEntry> {
  const out: Partial<BibliographyEntry> = {};
  try {
    const item = Zotero.Items.get(parentItemId);
    if (!item) return out;

    const title = String(item.getField("title") || "").trim();
    if (title) out.title = title;
    const year = extractYear(item.getField("date"));
    if (year) out.year = year;
    const author = formatAuthors(item.getCreators());
    if (author) out.author = author;
    const journal = String(item.getField("publicationTitle") || "").trim();
    if (journal) out.journal = journal;
    const doi = String(item.getField("DOI") || "").trim();
    if (doi) out.doi = doi;
    const url = String(item.getField("url") || "").trim();
    if (url) out.url = url;

    try {
      const csl = (Zotero as any).Utilities?.Item?.itemToCSLJSON?.(item);
      if (csl && typeof csl === "object") out.csljson = csl;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\research\BibliographyEnrichment: " + e);
      /* csljson 非必需，跳过 */
    }
    const bibtex = generateBibtexEntry(item);
    if (bibtex) out.bibtex = bibtex;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\research\BibliographyEnrichment: " + e);
    /* 整条降级为空 Layer 2 */
  }
  return out;
}

// ---------------------------------------------------------------------------
// YAML 附录（自包含 Markdown 报告里的机器可读书目库）
// ---------------------------------------------------------------------------

/**
 * 把标量序列化为 YAML 安全值：数字裸写，字符串一律双引号并转义。
 * 选择"全双引号"是为了对外部工具（Pandoc / CSL 处理器）始终合法，
 * 并规避值内冒号 / 引号 / 换行导致的解析歧义。
 */
export function yamlScalar(value: string | number | undefined): string {
  if (value == null) return '""';
  if (typeof value === "number") return String(value);
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
}

function bibliographyYamlEntry(entry: BibliographyEntry, indent: string): string {
  const lines: string[] = [`${indent}- id: ${entry.itemId ?? entry.noteId ?? "unknown"}`];
  if (entry.title) lines.push(`${indent}  title: ${yamlScalar(entry.title)}`);
  if (entry.author) lines.push(`${indent}  author: ${yamlScalar(entry.author)}`);
  if (entry.year) lines.push(`${indent}  year: ${yamlScalar(entry.year)}`);
  if (entry.journal) lines.push(`${indent}  journal: ${yamlScalar(entry.journal)}`);
  if (entry.doi) lines.push(`${indent}  doi: ${yamlScalar(entry.doi)}`);
  if (entry.url) lines.push(`${indent}  url: ${yamlScalar(entry.url)}`);
  if (entry.type) lines.push(`${indent}  type: ${yamlScalar(entry.type)}`);
  if (entry.bibtex) lines.push(`${indent}  bibtex: ${yamlScalar(entry.bibtex)}`);
  return lines.join("\n");
}

/**
 * 构造自包含 Markdown 报告末尾的 YAML 书目附录（fenced code block，含围栏）。
 * 仅包含带 Layer 2 字段的条目（有 title 或 author 即视为可识别）。
 */
export function buildBibliographyYamlBlock(
  bibliography: BibliographyEntry[],
): string {
  const identifiable = bibliography.filter((e) => e && (e.title || e.author));
  if (identifiable.length === 0) return "";
  const body = identifiable.map((e) => bibliographyYamlEntry(e, "")).join("\n");
  return "```yaml\n" + body + "\n```\n";
}

// ---------------------------------------------------------------------------
// 验证边界哈希标记（§9.5A）
// ---------------------------------------------------------------------------

/** djb2 双哈希 → 十六进制（非密码学；crypto.subtle 不可用时的回落）。 */
function djb2Hex(s: string): string {
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) | 0;
    h2 = ((h2 << 5) + h2 + c) | 0;
  }
  return (
    Math.abs(h1).toString(16) + Math.abs(h2).toString(16)
  );
}

/**
 * 计算内容哈希，优先 SHA-256（crypto.subtle），不可用时回落 djb2。
 * 返回带算法前缀的 digest（如 "sha256:abcd..." 或 "djb2:..."），
 * 供 `<!-- leadero-verified-boundary: <digest> -->` 标记使用。
 */
export async function computeBoundaryHash(content: string): Promise<string> {
  const subtle = (typeof crypto !== "undefined" ? (crypto as any).subtle : undefined);
  if (subtle?.digest) {
    try {
      const data = new TextEncoder().encode(content);
      const buf: ArrayBuffer = await subtle.digest("SHA-256", data);
      const hex = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return `sha256:${hex}`;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\research\BibliographyEnrichment: " + e);
      /* fall through to djb2 */
    }
  }
  return `djb2:${djb2Hex(content)}`;
}

/**
 * 追加验证边界标记。标记声明"本标记之前的全部内容由 Leadero 生成并经验证"，
 * 其后任何追加内容即视为用户/第三方编辑。校验方对标记之前的内容重算哈希比对即可。
 *
 * 标记命名空间 `leadero-verified-boundary` 与现有 strip 规则（仅 claim-evidence-links /
 * self-review:）不冲突，不会被 result-builder 清除。
 */
export function buildBoundaryMarker(digest: string): string {
  return `<!-- leadero-verified-boundary: ${digest} -->`;
}

// ---------------------------------------------------------------------------
// 引用标记内嵌最小证据包（§8 跨设备韧性）
// ---------------------------------------------------------------------------

/**
 * 统一的 `[[itemId:N]]` 标记正则（带可选 `:page=`/`:ann=` 与 `|meta` 元数据块）。
 * 三个消费方（enrichCitationMarkers / citations.ts / markdown.ts）共用同一文法：
 *   [[itemId:123]]
 *   [[itemId:123:page=5]]
 *   [[itemId:123|title=…|doi=…|url=…|verified=2026-08-12]]
 *   [[itemId:123:page=5|title=…]]
 */
export const CITE_MARKER_RE =
  /\[\[itemId:(\d+)(?::([\w=]+))?(?:\|([^\]]*))?\]\]/g;

/**
 * 校验一个 `[[itemId:…]]` 内部串是否符合上述文法（含 `|meta` 扩展）。
 * 供各文件的 fallback stripper 判断"保留 vs 降级为纯文本"。
 */
export function isValidCiteMarkerInner(inner: string): boolean {
  return /^\d+(?::[\w=]+)?(?:\|[^|\]]+(?:=[^|\]]*)?)*$/.test(inner);
}

/** 解析 `|key=value|key=value` 元数据块为对象。 */
export function parseCiteMeta(blob: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!blob) return out;
  for (const seg of blob.split("|")) {
    const i = seg.indexOf("=");
    if (i > 0) {
      const k = seg.slice(0, i).trim();
      const v = seg.slice(i + 1).trim();
      if (k) out[k] = v;
    }
  }
  return out;
}

/** 把元数据值里的 `|` / `]` / 换行清成空格，避免破坏标记文法。 */
function sanitizeMetaValue(v: string): string {
  return String(v ?? "")
    .replace(/[\]|]/g, " ")
    .replace(/[\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 扫描 content 中的 `[[itemId:N]]` 标记，解析对应 Zotero item，把最小证据包
 * （title / doi / url / verified 核验日期）以 `|…` 形式内嵌进标记。
 *
 * 这样标记脱离生成设备后仍自带可读元数据：他设备 Zotero 库没有该 itemId 时，
 * 前端仍可由 data-* 展示标题/DOI（§8 跨设备韧性）。未解析的 item 标记保持原样。
 *
 * 幂等：已带元数据的标记会被合并（已存在的字段优先），可重复运行。
 */
export function enrichCitationMarkers(content: string): string {
  if (!content) return content;
  // 重置 lastIndex（全局正则复用安全）
  return content.replace(CITE_MARKER_RE, (match, idStr, extra, existingBlob) => {
    const id = parseInt(idStr, 10);
    if (!Number.isFinite(id)) return match;
    try {
      const item = Zotero.Items.get(id);
      if (!item) return match; // 无法解析——保持原标记，不破坏内容

      const meta = parseCiteMeta(existingBlob);
      const title = String(item.getField("title") || "").trim();
      const doi = String(item.getField("DOI") || "").trim();
      const url = String(item.getField("url") || "").trim();
      if (title) meta.title = meta.title || title;
      if (doi) meta.doi = meta.doi || doi;
      if (url) meta.url = meta.url || url;
      if (!meta.verified) meta.verified = new Date().toISOString().slice(0, 10);

      const blob = Object.keys(meta)
        .filter((k) => meta[k] != null && meta[k] !== "")
        .map((k) => `${k}=${sanitizeMetaValue(meta[k])}`)
        .join("|");
      const extraPart = extra ? `:${extra}` : "";
      return `[[itemId:${id}${extraPart}|${blob}]]`;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\research\BibliographyEnrichment: " + e);
      return match; // 单条失败不阻塞
    }
  });
}

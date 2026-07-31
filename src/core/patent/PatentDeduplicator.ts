/**
 * PatentDeduplicator — 按 patentNumber 归一化 key 去重专利检索结果
 *
 * 与学术 deduplicateArticles（handlers/academic-search/index.ts:302）的关键差异：
 * - 学术按 DOI/title 去重（专利无 DOI，title 雷同会误合并）
 * - 专利按 normalizePatentNumber 去重（处理 US9999999B2 / US-9999999-B2 等格式差异）
 * - 合并策略不同：发明人 union、法律状态按优先级、日期取最早
 */

import { normalizePatentNumber } from "./PatentNumberNormalizer";
import type { PatentArticle, PatentLegalStatus, PatentSource } from "./PatentArticle";

export function deduplicatePatents(patents: PatentArticle[]): PatentArticle[] {
  const seen = new Map<string, PatentArticle>();

  for (const patent of patents) {
    const key = normalizePatentNumber(patent.patentNumber);
    if (!key) continue; // 无法归一化的跳过，避免误合并

    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, { ...patent, sources: [patent.source] });
    } else {
      mergePatent(existing, patent);
    }
  }

  return Array.from(seen.values());
}

/**
 * 合并两个同专利（不同来源）的记录。
 * 策略：
 * - title/abstract：取更长
 * - inventors/ipcClass/cpcClass：union 去重
 * - legalStatus：active > pending > expired > withdrawn > unknown
 * - priorityDate/filingDate：取最早
 * - applicant/applicationNumber/familyId/pdfUrl/url/authority/country：优先非空
 * - citationCount：取最大
 * - sources：union
 */
function mergePatent(target: PatentArticle, source: PatentArticle): void {
  if ((source.title || "").length > (target.title || "").length) {
    target.title = source.title;
  }
  if ((source.abstract || "").length > (target.abstract || "").length) {
    target.abstract = source.abstract;
  }

  // inventors union
  if (source.inventors?.length) {
    const existing = new Set(target.inventors || []);
    target.inventors = [
      ...(target.inventors || []),
      ...source.inventors.filter((i) => !existing.has(i)),
    ];
  }

  // classification union
  if (source.ipcClass?.length) {
    target.ipcClass = [...new Set([...(target.ipcClass || []), ...source.ipcClass])];
  }
  if (source.cpcClass?.length) {
    target.cpcClass = [...new Set([...(target.cpcClass || []), ...source.cpcClass])];
  }

  // legalStatus precedence
  target.legalStatus = pickHigherLegalStatus(target.legalStatus, source.legalStatus);

  // dates: earliest
  if (source.priorityDate && (!target.priorityDate || source.priorityDate < target.priorityDate)) {
    target.priorityDate = source.priorityDate;
  }
  if (source.filingDate && (!target.filingDate || source.filingDate < target.filingDate)) {
    target.filingDate = source.filingDate;
  }

  // scalar fields: prefer non-empty
  if (!target.applicant && source.applicant) target.applicant = source.applicant;
  if (!target.applicationNumber && source.applicationNumber) target.applicationNumber = source.applicationNumber;
  if (!target.familyId && source.familyId) target.familyId = source.familyId;
  if (!target.pdfUrl && source.pdfUrl) target.pdfUrl = source.pdfUrl;
  if (!target.url && source.url) target.url = source.url;
  if (!target.authority && source.authority) target.authority = source.authority;
  if (!target.country && source.country) target.country = source.country;
  if (!target.grantDate && source.grantDate) target.grantDate = source.grantDate;

  // citationCount: max
  const tc = target.citationCount ?? 0;
  const sc = source.citationCount ?? 0;
  if (sc > tc) target.citationCount = source.citationCount;

  // sources union
  if (source.source && !(target.sources || []).includes(source.source)) {
    (target.sources as PatentSource[]).push(source.source);
  }
}

const LEGAL_STATUS_PRECEDENCE: Record<PatentLegalStatus, number> = {
  active: 4,
  pending: 3,
  expired: 2,
  withdrawn: 1,
  unknown: 0,
};

function pickHigherLegalStatus(
  a?: PatentLegalStatus,
  b?: PatentLegalStatus
): PatentLegalStatus | undefined {
  if (!a) return b;
  if (!b) return a;
  return (LEGAL_STATUS_PRECEDENCE[a] ?? 0) >= (LEGAL_STATUS_PRECEDENCE[b] ?? 0) ? a : b;
}

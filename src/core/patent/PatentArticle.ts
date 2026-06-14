/**
 * PatentArticle — 专利检索统一结果类型
 *
 * 与学术 article 形状保持部分同构（title/authors/year/abstract/url/source），
 * 方便复用现有 UI 渲染；扩展专利独有字段（patentNumber/IPC/CPC/family/legalStatus）。
 *
 * 与 discovery 系统的 PatentMetadata 互补：
 * - discovery PatentMetadata（src/types/discovery.ts:244）：从论文文本抽取的简陋专利信息
 * - 本 PatentArticle：从专利数据库检索的完整专利信息
 * 转换见 toDiscoveryMetadata()，可反哺 discovery 实体图谱。
 */

export type PatentSource =
  | "uspto-odp"
  | "epo-ops"
  | "lens"
  | "pqai"
  | "jpo"
  | "kipris";

export type PatentLegalStatus =
  | "active"
  | "expired"
  | "withdrawn"
  | "pending"
  | "unknown";

export interface PatentArticle {
  // ── 与学术 article 同形字段（UI 渲染复用） ──
  title: string;
  authors: string;          // 发明人列表（逗号拼接）
  year: string | number;    // 公开年
  abstract: string;
  url: string;              // 专利局详情页
  source: PatentSource;

  // ── 专利独有字段 ──
  patentNumber: string;           // 归一化后的专利号（见 PatentNumberNormalizer）
  patentNumberRaw?: string;       // API 原始格式（保留用于展示/调试）
  applicationNumber?: string;
  applicant?: string;             // 申请人/受让人（assignee）
  inventors?: string[];
  ipcClass?: string[];            // IPC 分类号
  cpcClass?: string[];            // CPC 分类号
  legalStatus?: PatentLegalStatus;
  familyId?: string;              // 专利家族号（INID 51 simple family）
  priorityDate?: string;          // ISO 优先权日
  filingDate?: string;            // ISO 申请日
  publicationDate?: string;       // ISO 公开日
  grantDate?: string;             // ISO 授权日（如已授权）
  country?: string;               // 国家/管辖区代码（US/EP/WO/CN/JP/KR）
  authority?: string;             // 授权机构
  pdfUrl?: string;                // 全文 PDF 链接
  citationCount?: number;         // 被引次数（部分 API 提供）

  // ── 多源合并标记（deduplicatePatents 填充） ──
  sources?: PatentSource[];
}

/**
 * 转换为 discovery 系统的 PatentMetadata（反哺实体图谱）
 * 兼容 src/types/discovery.ts 的 PatentMetadata 接口。
 */
export function toDiscoveryMetadata(p: PatentArticle): {
  patentNumber?: string;
  jurisdiction?: string;
  assignee?: string;
} {
  return {
    patentNumber: p.patentNumber,
    jurisdiction: p.country,
    assignee: p.applicant,
  };
}

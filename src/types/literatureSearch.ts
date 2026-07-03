/**
 * Shared types for Literature Search — imported by both:
 *   - React iframe side (src/react/components/LiteratureSearch/types.ts)
 *   - Zotero main-script bridge (src/ui/literature-search/LiteratureSearchWindowBridge.ts)
 *
 * Lives under src/types/ so it is reachable from both tsconfig scopes.
 *
 * @module types/literatureSearch
 */

export interface ArticleResult {
  title: string;
  authors: string;
  journal: string;
  year: string;
  doi: string;
  issn?: string;
  citationCount?: number;
  pdfUrl?: string;
  isOpenAccess: boolean;
  abstract?: string;
  source: string;
  // 期刊指标（来自内置 JCR/CASS/Warning DB，匹配失败则全 undefined，UI 静默不显示）
  jif?: number;             // 影响因子
  jcrQuartile?: string;     // JCR Q1-Q4
  cassQuartile?: number;    // 中科院大类 1-4
  cassCategory?: string;    // 中科院大类名
  cassIsTop?: boolean;      // 顶刊
  warningLevel?: string;    // 命中预警时的等级；前端仅作 truthy 信号，文案走 lit-warning
}

export interface ImportResult {
  success: boolean;
  itemId?: number;
  title: string;
  error?: string;
  imported: boolean;
}

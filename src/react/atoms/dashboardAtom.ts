/**
 * DashboardFocus — the "what is the AI currently looking at" state.
 *
 * Driven by tool-call results from the progress event stream
 * (useProgressEvents.ts → info.tools[].result). Each successful tool call
 * that produces visualizable data updates this atom; DashboardPanel reads
 * it to switch the right-side visualization.
 *
 * The atom stores the RAW tool result — DashboardPanel is responsible for
 * transforming it into the right renderable shape (e.g. brainToUnified for
 * concept graphs). This keeps the atom lean and the transform logic testable.
 */
import { atom } from 'jotai';

/** Visualization type — one per category of tool result. */
export type DashboardFocusType =
  | 'concept-graph'    // brain-get-network
  | 'search-results'   // search-online-papers / search-items
  | 'paper-card'       // summarize-paper / extract-paper-metrics
  | 'gap-list'         // brain-find-gaps
  | 'html'             // read-note / render-note / get-note-sections / any tool returning { html }
  | null;              // no visualizable tool called yet

export interface DashboardFocus {
  type: DashboardFocusType;
  /** Raw tool result data. Shape depends on `type`. */
  data: any;
  /** Tool name that produced this focus (for display/debugging). */
  toolName: string;
  /** When this focus was set (for debounce/staleness checks). */
  timestamp: number;
}

const NO_FOCUS: DashboardFocus = {
  type: null,
  data: null,
  toolName: '',
  timestamp: 0,
};

/** The single source of truth for what the Dashboard should show. */
export const dashboardFocusAtom = atom<DashboardFocus>(NO_FOCUS);

/**
 * Map a tool name + result to a DashboardFocus, or null if the tool doesn't
 * produce visualizable data (e.g. create-note, modify-items).
 *
 * Only tools whose results have a clear visual representation are mapped.
 * Tools that return only success/status (write operations) are skipped.
 */
export function mapToolToFocus(
  toolName: string,
  result: any,
): DashboardFocus | null {
  if (!result || typeof result !== 'object') return null;
  const now = Date.now();

  switch (toolName) {
    case 'brain-get-network':
      if (result.disabled) return null;
      if (Array.isArray(result.nodes) && result.nodes.length > 0) {
        return { type: 'concept-graph', data: result, toolName, timestamp: now };
      }
      return null;

    case 'search-online-papers':
      if (Array.isArray(result.papers) && result.papers.length > 0) {
        return { type: 'search-results', data: { articles: result.papers }, toolName, timestamp: now };
      }
      if (Array.isArray(result.articles) && result.articles.length > 0) {
        return { type: 'search-results', data: { articles: result.articles }, toolName, timestamp: now };
      }
      return null;

    case 'search-items':
      if (Array.isArray(result.items) && result.items.length > 0) {
        return { type: 'search-results', data: { items: result.items }, toolName, timestamp: now };
      }
      return null;

    case 'summarize-paper':
    case 'extract-paper-metrics':
      if (result.itemId || result.title) {
        return { type: 'paper-card', data: result, toolName, timestamp: now };
      }
      return null;

    case 'brain-find-gaps':
      if (Array.isArray(result.gaps) && result.gaps.length > 0) {
        return { type: 'gap-list', data: result, toolName, timestamp: now };
      }
      return null;

    // ── 第一批扩展：搜索/推荐/关系图谱 ──

    // deep-search / discover-related-papers：papers[] 字段完整（title/authors/year/doi/url），
    // 直接 reshape 成 SearchResultDisplay 需要的 { articles } 结构。
    case 'deep-search':
    case 'discover-related-papers':
      if (Array.isArray(result.papers) && result.papers.length > 0) {
        return { type: 'search-results', data: { articles: result.papers }, toolName, timestamp: now };
      }
      return null;

    // recommend-papers：recommendations[] 字段稀疏（无 year/doi/url），
    // 映射 firstCreator→authors、score+matchedBy→relevanceReason 让卡片有可读信息。
    case 'recommend-papers':
      if (Array.isArray(result.recommendations) && result.recommendations.length > 0) {
        const articles = result.recommendations.map((r: any) => ({
          title: r.title,
          authors: r.firstCreator,
          relevanceReason: r.matchedBy
            ? `Score ${r.score?.toFixed(2)} · ${r.matchedBy}`
            : `Score ${r.score?.toFixed(2)}`,
        }));
        return { type: 'search-results', data: { articles }, toolName, timestamp: now };
      }
      return null;

    // build-relationship-graph：{nodes,edges} 结构与 brain-get-network 不同
    //（string id / weight 非 strength / 无 confidence），但复用 concept-graph 类型。
    // DashboardPanel 的 concept-graph case 按 toolName 分流到 relationshipToUnified 适配器。
    case 'build-relationship-graph':
      if (Array.isArray(result.nodes) && result.nodes.length > 0) {
        return { type: 'concept-graph', data: result, toolName, timestamp: now };
      }
      return null;

    // get-note-sections：每个 section.content 是 Zotero 笔记 HTML 片段，
    // 拼接后由 DashboardPanel 的 html case 用 MarkdownRenderer 安全渲染。
    case 'get-note-sections':
      if (Array.isArray(result.sections) && result.sections.length > 0) {
        const joined = result.sections
          .map((s: any) => s.content)
          .filter((c: any): c is string => typeof c === 'string' && c.length > 0)
          .join('\n\n');
        if (joined) {
          return { type: 'html', data: { html: joined }, toolName, timestamp: now };
        }
      }
      return null;

    default:
      // Any tool that returns { html: string } can be rendered as HTML.
      if (typeof result.html === 'string' && result.html.length > 0) {
        return { type: 'html', data: result, toolName, timestamp: now };
      }
      return null;
  }
}

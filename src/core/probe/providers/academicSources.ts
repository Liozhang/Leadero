/**
 * 学术检索锚点源 —— 适配 search-online-papers（并发查 10 个学术库）。
 *
 * 学术审计 profile 使用。每篇论文 → 一个 Anchor（doi/url 作 id，标题+摘要作 content）。
 */

import type { Anchor, AnchorFetchOpts } from "../types";
import { ToolBackedAnchorProvider } from "./base";

export class AcademicSearchProvider extends ToolBackedAnchorProvider {
  id = "academic-search";
  protected toolName = "search-online-papers";

  protected buildArgs(query: string, opts?: AnchorFetchOpts): Record<string, unknown> {
    return {
      query,
      maxResults: opts?.maxPerSource ?? 10,
      sort: "relevance",
    };
  }

  protected extractAnchors(data: any): Anchor[] {
    const payload = this.normalize(data);
    const articles: any[] = Array.isArray(payload?.articles) ? payload.articles : [];
    return articles
      .map((a, i) => {
        const content = [a?.title, a?.abstract].filter(Boolean).join("\n\n");
        if (!content) return null;
        const id = a?.doi || a?.url || `academic-${i}`;
        const ts = a?.year ? Date.UTC(Number(a.year), 0) : undefined;
        return {
          id,
          content,
          source: a?.source || "academic",
          timestamp: ts,
        } as Anchor;
      })
      .filter((x): x is Anchor => x !== null);
  }
}

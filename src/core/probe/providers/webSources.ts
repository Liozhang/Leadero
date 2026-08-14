/**
 * 网页搜索锚点源 —— 适配 search-web（13 个通用搜索 provider）。
 *
 * 通用 / 商业 / 法律 profile 的兜底锚点源。任意领域的公开信息都能接入，
 * 是「领域通用」的保底证明：换任何领域都有锚点可拉。
 */

import type { Anchor } from "../types";
import { ToolBackedAnchorProvider } from "./base";

export class WebSearchProvider extends ToolBackedAnchorProvider {
  id = "web-search";
  protected toolName = "search-web";

  protected buildArgs(query: string): Record<string, unknown> {
    return { query, maxResults: 8 };
  }

  protected extractAnchors(data: any): Anchor[] {
    const payload = this.normalize(data);
    const results: any[] = Array.isArray(payload?.results)
      ? payload.results
      : Array.isArray(payload)
        ? payload
        : [];
    return results
      .map((r, i) => {
        const content = [r?.title, r?.snippet || r?.content || r?.description].filter(Boolean).join("\n\n");
        if (!content) return null;
        return {
          id: r?.url || r?.link || `web-${i}`,
          content,
          source: r?.source || "web",
        } as Anchor;
      })
      .filter((x): x is Anchor => x !== null);
  }
}

/**
 * Zotero 本地库锚点源 —— 适配 search-library。
 *
 * Zotero 集成的关键：用户已读文献库天然是高质量的「事实基线」，
 * 让本地库参与锚定 = 用用户自己的知识体系去偏。学术 profile 使用。
 */

import type { Anchor } from "../types";
import { ToolBackedAnchorProvider } from "./base";

export class LibrarySearchProvider extends ToolBackedAnchorProvider {
  id = "zotero-library";
  protected toolName = "search-library";

  protected buildArgs(query: string): Record<string, unknown> {
    return { query, maxResults: 10 };
  }

  protected extractAnchors(data: any): Anchor[] {
    const payload = this.normalize(data);
    const items: any[] = Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(payload?.results)
        ? payload.results
        : Array.isArray(payload)
          ? payload
          : [];
    return items
      .map((it, i) => {
        const content = [it?.title, it?.abstractNote || it?.abstract].filter(Boolean).join("\n\n");
        if (!content) return null;
        return {
          id: it?.id != null ? `zotero-${it.id}` : `lib-${i}`,
          content,
          source: "zotero-library",
        } as Anchor;
      })
      .filter((x): x is Anchor => x !== null);
  }
}

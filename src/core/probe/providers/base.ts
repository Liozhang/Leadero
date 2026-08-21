/**
 * AnchorProvider 适配基类 —— 通过 ToolManager 调用现成工具产出锚点。
 *
 * 任何检索 / 数据源工具（学术搜索、网页搜索、Zotero 本地库、MCP 行业库）
 * 只要能产出"带标识的文本片段"，都可继承本类成为一个 AnchorProvider。
 * 这是「领域通用」的接缝：新领域只需新增一个 provider，不改判决器核心。
 */

import toolManager from "../../tool/ToolManager";
import type { Anchor, AnchorFetchOpts, AnchorProvider } from "../types";

export abstract class ToolBackedAnchorProvider implements AnchorProvider {
  abstract id: string;
  protected abstract toolName: string;
  protected abstract buildArgs(
    query: string,
    opts?: AnchorFetchOpts,
  ): Record<string, unknown>;
  protected abstract extractAnchors(data: any, opts?: AnchorFetchOpts): Anchor[];

  async fetch(query: string, opts?: AnchorFetchOpts): Promise<Anchor[]> {
    if (opts?.signal?.aborted) return [];
    try {
      const res = await toolManager.executeToolCall({
        id: `probe-${this.id}-${Date.now()}`,
        type: "function",
        function: {
          name: this.toolName,
          arguments: JSON.stringify(this.buildArgs(query, opts)),
        },
      });
      if (!res?.success) return [];
      return this.extractAnchors(res.data, opts);
    } catch (e) {
      Zotero.debug(`[Leadero] AnchorProvider "${this.id}" fetch failed: ${e}`);
      return [];
    }
  }

  /** 工具结果可能是对象或 JSON 字符串，统一归一化。 */
  protected normalize(data: any): any {
    if (typeof data === "string") {
      try {
        return JSON.parse(data);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\probe\providers\base: " + e);
        return data;
      }
    }
    return data;
  }
}

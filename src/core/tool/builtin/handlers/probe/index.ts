/**
 * Probe handlers —— record-claim 的回执。
 *
 * 判决器在事件层（agent:turn:end）从工具调用参数提取 claim，故此处不持久化，
 * 仅返回确认，让 AI 知道登记被接收、以及孤儿核查的预期。
 */

const probe = {
  async recordClaim(args: {
    facts?: string[];
    sourceIds?: string[];
    reasoning?: string;
  }): Promise<any> {
    const facts = Array.isArray(args?.facts) ? args.facts : [];
    const sourceIds = Array.isArray(args?.sourceIds) ? args.sourceIds : [];
    return {
      ok: true,
      recorded: facts.length,
      note:
        facts.length === 0
          ? "未登记任何事实。"
          : `已接收 ${facts.length} 条断言、${sourceIds.length} 个来源 id。` +
            "缺乏有效来源 id 的断言将被标记为孤儿并在终审丢弃。",
    };
  },
};

export default probe;

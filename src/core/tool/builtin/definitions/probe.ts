import type { ToolConfig } from "../../../../types/tool";

/**
 * Probe 工具 —— 配合 AnchorProbeJudge 判决器。
 *
 * record-claim 是「AI 主内，代码主外」的接缝：AI 每轮把有证据支撑的
 * 断言 + 来源凭证登记进来；判决器从 TURN_END 的事件载荷里读取这些
 * 结构化 claim，据以做偏离 / 孤儿 / 增益三判决。handler 本身是 no-op
 * （登记动作由判决器在事件层完成），仅回执确认。
 */
const definitions: ToolConfig[] = [
  {
    id: "record-claim",
    name: "Record Claim",
    description:
      "登记本轮推导出的、有证据支撑的事实断言及其来源凭证。每完成一组结论就调用一次。" +
      "facts 中每条断言必须能在 sourceIds 列出的来源里找到依据；" +
      "sourceIds 须来自本轮检索到的锚点 / 工具结果（doi / pmid / arxiv id / url / 锚点 id 等）。" +
      "缺乏有效来源凭证的断言会被判决器标记为孤儿，并在终审被丢弃。",
    category: "probe",
    parameters: [
      {
        name: "facts",
        type: "array",
        description: "本轮推导出的事实断言，每条一句话，须可被 sourceIds 支撑",
        items: { type: "string" },
        required: true,
      },
      {
        name: "sourceIds",
        type: "array",
        description: "支撑上述事实的来源 id（doi / pmid / arxiv id / url / 锚点 id 等）",
        items: { type: "string" },
        required: true,
      },
      {
        name: "reasoning",
        type: "string",
        description: "简要推理链（可选，便于冲突呈现）",
        required: false,
      },
    ],
    handler: "recordClaim",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;

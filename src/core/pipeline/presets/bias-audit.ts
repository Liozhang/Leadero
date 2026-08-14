/**
 * Bias Audit Pipeline —— 去偏倚学术审计（Anchor-Probe 的 academic profile 编排层）。
 *
 * 与传统 pipeline 不同：判决逻辑不在 phase 里，而在 Agent 层的
 * AnchorProbeJudge 中间件（订阅 agent:turn:end，三判决）。本 preset 只负责：
 *   1. beforePipeline：代码层并行拉多源锚点 → primeSession 启用判决器
 *   2. audit phase：Agent 在锚点约束下深度审计（判决器自动每轮 steer/cancel）
 *   3. buildResult：收尾统计 + 关闭判决
 *
 * 学科 / 领域通用 —— 差异全在 academicProfile（evidenceTaxonomy 分流、凭证降级）。
 * 换 genericProfile 即可跑非学术场景。
 */

import type {
  PhaseContext,
  PhaseHooks,
  PipelinePreset,
  PipelineResult,
  RunState,
} from "../types";
import { createOutputCollections } from "../shared-hooks";
import { anchorProbeJudge } from "../../probe/AnchorProbeJudge";
import { academicProfile } from "../../probe/profiles";
import type { Anchor } from "../../probe/types";

const AUDIT_TOOLS = [
  "search-online-papers",
  "search-web",
  "trace-citation-chain",
  "get-citation-network",
  "get-item",
  "get-pdf-text",
  "read-section",
  "get-annotations",
  "record-claim",
  "brain-get-contradictions",
  "brain-get-arguments",
  "brain-get-uncertainty",
  "brain-check-source",
];

const auditHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config } = ctx;
    const m = ctx.mutable as Record<string, any>;
    const anchorSummary: string = m?.anchorSummary || "（锚定不足，已记录降级 — 仅凭谨慎推理）";
    return [
      "## 任务：对以下主题执行去偏倚学术审计",
      config.question,
      "",
      "## 事实基线（锚点 · 只读，不得编造、不得绕过）",
      anchorSummary,
      "",
      "## 铁律",
      "1. 参数归零：任何机制 / 论断必须有外部凭证；无凭证的描述视为幻觉。",
      "2. 负向优先：强制挖掘负向调节、反馈环、结论冲突；不得只输出正向激活路径。",
      "3. 强制溯源：每完成一组有证据的结论，立即调用 record-claim 登记事实 + 来源 id（doi/pmid/arxiv id/url 等）。",
      "4. 来源 id 必须来自上方锚点或本轮工具结果；否则判决器会标记孤儿并强制补证。",
      "",
      "围绕锚点做深度审计，主动寻找冲突、冷门分支与证据薄弱处。" +
        "证据充分后输出结构化审计结论（每条论断标注凭证与证据等级）。",
    ].join("\n");
  },

  parseOutput: (content: string) => ({ output: content }),
};

export const biasAuditPreset: PipelinePreset = {
  definition: {
    type: "bias-audit",
    label: "Bias Audit",
    description:
      "去偏倚学术审计：Anchor-Probe 代码主外判决器（学科/领域通用），" +
      "强制溯源、负向优先、异见挖掘；饱和与转向由确定性代码判定。",
    phases: [
      {
        id: "audit",
        label: "Anchor-Probe Audit",
        allowedTools: AUDIT_TOOLS,
        fallbackPrompt:
          "You are an Anti-Hallucination Academic Auditor. 你的唯一信源是外部检索到的文献。" +
          "严禁使用训练数据中的具体机制描述；每条结论必须有可溯源的外部凭证。" +
          "强制挖掘负向调节与结论冲突。每完成一组结论调用 record-claim 登记事实与来源 id。",
        disableVerification: true,
        disableForceSynthesis: false,
      },
    ],
  },

  hooks: { audit: auditHooks },

  beforePipeline: async (config, sessionId) => {
    const { outputCollectionId, subCollectionId } = await createOutputCollections({
      prefix: "Bias Audit",
      subName: "Audit Report",
      question: config.question,
    });

    // 锚定 = 代码职责（Anchor-Probe「Anchor」层）：并行拉多源，不让 AI 决定锚点。
    const query = config.question;
    const results = await Promise.all(
      academicProfile.anchorProviders.map((p) =>
        p.fetch(query, { maxPerSource: 8 }).catch(() => [] as Anchor[]),
      ),
    );
    let anchors: Anchor[] = results.flat();
    // 按 id 去重
    const seen = new Set<string>();
    anchors = anchors.filter((a) => {
      if (!a?.id || seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });

    // 锚点不足：透明降级（Zotero 真实环境：空库 / 限流不应硬失败）
    const degradations: string[] = [];
    if (anchors.length < academicProfile.minAnchors) {
      if (academicProfile.onAnchorInsufficient === "fail") {
        throw new Error(
          `AnchorProbe: insufficient anchors (${anchors.length} < ${academicProfile.minAnchors})`,
        );
      }
      degradations.push(`anchor-insufficient:${anchors.length}`);
    }

    // 启用判决器：预算锚点 embedding + 注册 session 状态。
    // 此后该 session 的 Agent 每轮自动受三判决约束。
    await anchorProbeJudge.primeSession(sessionId, "academic", anchors, degradations);

    return {
      initialState: { anchors, anchorCount: anchors.length },
      outputCollectionId,
      subCollectionId,
    };
  },

  afterInit: async (state: RunState): Promise<void> => {
    // 把锚点摘要写进 mutable → buildMessage 作为只读基线注入（替代 ContextBuilder 改造）。
    const session = anchorProbeJudge.getSession(state.sessionId);
    const anchors = session?.anchors ?? [];
    (state.mutable as any).anchorSummary = anchors
      .slice(0, 12)
      .map((a: Anchor, i: number) => `[${i + 1}] (${a.source}) ${a.content.slice(0, 400)}`)
      .join("\n\n");
    (state.mutable as any).anchorCount = anchors.length;
    (state.mutable as any).anchorDegradations = session?.degradations ?? [];
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const reportContent = state.phaseOutputs["audit"] || "";
    const session = anchorProbeJudge.getSession(state.sessionId);
    // 审计结束 → 关闭判决，防 session 残留串到后续 Agent
    anchorProbeJudge.disableSession(state.sessionId);

    const claims = session?.claims ?? [];
    const orphanClaimCount = claims.filter(
      (c) => !c.sourceIds || c.sourceIds.length === 0,
    ).length;

    return {
      sessionId: state.sessionId,
      pipelineType: "bias-audit",
      data: {
        anchorCount: (state.mutable as any)?.anchorCount ?? 0,
        claimCount: claims.length,
        orphanClaimCount,
        degradations: [
          ...((state.mutable as any)?.anchorDegradations ?? []),
          ...(session?.degradations ?? []),
        ],
      },
      reportContent:
        typeof reportContent === "string" ? reportContent : String(reportContent),
      completedAt: Date.now(),
    };
  },
};

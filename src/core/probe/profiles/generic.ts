/**
 * 通用 profile —— 领域无关的兜底配置。
 *
 * 任何 Agent / 任何领域都能用：网页锚点源 + 最宽松凭证（url/other/none）。
 * 这是「领域通用」的保底证明 —— 换任何学科/行业，判决器都不硬失败。
 */

import { WebSearchProvider } from "../providers/webSources";
import { DEFAULT_THRESHOLDS } from "../types";
import type { JudgeProfile } from "../types";

export const genericProfile: JudgeProfile = {
  id: "generic",
  anchorProviders: [new WebSearchProvider()],
  minAnchors: 3,
  thresholds: DEFAULT_THRESHOLDS,
  // 最宽松凭证：任意来源都能溯源（网页/报告/无 id），不硬失败
  credentialTypes: ["url", "other", "none"],
  claimToolName: "record-claim",
  onAnchorInsufficient: "degrade",
};

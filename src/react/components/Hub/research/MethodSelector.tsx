/**
 * MethodSelector — new-research method picker + form (spec §9).
 *
 * The enabled method (research-task) owns the main visual as a large card;
 * disabled methods (literature-scan / citation-trace / gap-analysis) are
 * collapsed into a compact muted "Upcoming" list below, so they no longer
 * compete for attention as full-size greyed cards. Only the enabled method
 * renders the NewResearchForm below.
 *
 * METHODS data and the `enabled` flag are unchanged — only the disabled
 * methods' render form is slimmed down.
 */

import { useState } from "react";
import { getString } from "../../../utils/locale";
import { useResearchHubContext } from "./ResearchHubContext";
import { NewResearchForm } from "../../Research/NewResearchForm";
import type { ResearchMethod } from "./methodBadge";
import {
  FlaskIconSvg,
  FileTextIconSvg,
  ShareNetworkIconSvg,
  BrainIconSvg,
} from "../../../utils/icons";

type MethodIcon = React.ComponentType<React.SVGProps<SVGSVGElement>>;

const METHODS: {
  id: ResearchMethod;
  labelKey: string;
  descKey: string;
  enabled: boolean;
  icon: MethodIcon;
  iconColor: string;
}[] = [
  {
    id: "research-task",
    labelKey: "hub-research-method-research",
    descKey: "hub-research-method-research-desc",
    enabled: true,
    icon: FlaskIconSvg,
    iconColor: "var(--leadero-brand)",
  },
  {
    id: "literature-scan",
    labelKey: "hub-research-method-scan",
    descKey: "hub-research-method-scan-desc",
    enabled: false,
    icon: FileTextIconSvg,
    iconColor: "var(--accent-blue)",
  },
  {
    id: "citation-trace",
    labelKey: "hub-research-method-cite",
    descKey: "hub-research-method-cite-desc",
    enabled: false,
    icon: ShareNetworkIconSvg,
    iconColor: "var(--accent-green)",
  },
  {
    id: "gap-analysis",
    labelKey: "hub-research-method-gap",
    descKey: "hub-research-method-gap-desc",
    enabled: false,
    icon: BrainIconSvg,
    iconColor: "var(--accent-purple)",
  },
];

export function MethodSelector({
  initialQuestion,
}: {
  initialQuestion?: string;
}): React.ReactElement {
  const [method, setMethod] = useState<ResearchMethod>("research-task");
  const { handleStartResearch, cancelNew } = useResearchHubContext();
  // 保持 METHODS 与 enabled 判断不变：仅将禁用方法从大卡缩为下方紧凑列表，
  // 让 research-task 独占主视觉。
  const enabledMethods = METHODS.filter((m) => m.enabled);
  const upcomingMethods = METHODS.filter((m) => !m.enabled);
  return (
    <div className="hub-research-method-selector">
      {/* 启用方法独占主视觉：大卡（当前仅 research-task）。 */}
      <div className="hub-research-method-grid">
        {enabledMethods.map((m) => {
          const EnabledIcon = m.icon;
          return (
            // eslint-disable-next-line no-restricted-syntax -- 立法豁免：与 check-ui-adoption ALLOWED_RAW 同步
            <button
              key={m.id}
              type="button"
              aria-pressed={method === m.id}
              className={`hub-research-method-card${method === m.id ? " is-active" : ""}`}
              onClick={() => setMethod(m.id)}
            >
              <span
                className="hub-research-method-icon"
                style={
                  { "--method-icon-color": m.iconColor } as React.CSSProperties
                }
              >
                <EnabledIcon />
              </span>
              <span className="hub-research-method-name">
                {getString(m.labelKey)}
              </span>
              <span className="hub-research-method-desc">
                {getString(m.descKey)}
              </span>
            </button>
          );
        })}
      </div>

      {/* 即将上线：禁用方法缩为下方紧凑小字列表（muted），不占主视觉。
          名称 + middot 分隔，弱化样式让 research-task 保持主视觉焦点。 */}
      {upcomingMethods.length > 0 && (
        <div className="hub-research-method-upcoming flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="hub-research-method-upcoming-label font-medium">
            {getString("hub-research-method-upcoming")}
          </span>
          {upcomingMethods.map((m, i) => (
            <span
              key={m.id}
              className="hub-research-method-upcoming-item inline-flex items-center gap-1"
            >
              {i > 0 && <span aria-hidden="true">·</span>}
              <span className="opacity-80">{getString(m.labelKey)}</span>
            </span>
          ))}
        </div>
      )}

      {/* research-task 生效 → 显示 NewResearchForm 表单；其他方法禁用不显示表单。
          initialQuestion 来自跨 func 跳转的 seed（如 graph 节点 label），预填研究问题。 */}
      {method === "research-task" && (
        <NewResearchForm
          onStart={handleStartResearch}
          onCancel={cancelNew}
          initialValues={
            initialQuestion ? { question: initialQuestion } : undefined
          }
        />
      )}
    </div>
  );
}

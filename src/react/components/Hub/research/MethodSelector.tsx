/**
 * MethodSelector — new-research method picker + form (spec §9).
 *
 * 2×2 preset grid: all 4 methods are shown. research-task is enabled (shows
 * NewResearchForm when selected); the other three (literature-scan /
 * citation-trace / gap-analysis) are disabled, rendered as greyed cards with a
 * "Coming soon" badge (non-interactive). Only the enabled method renders the
 * form below the grid.
 *
 * i18n keys + CSS classes are added in Task 7; this component only emits the
 * key/class strings.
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
import Button from "@/components/ui/button";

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
  return (
    <div className="hub-research-method-selector">
      <div className="hub-research-method-grid">
        {METHODS.map((m) => {
          // Disabled methods: greyed card with "Coming soon" badge, non-interactive.
          if (!m.enabled) {
            const DisabledIcon = m.icon;
            return (
              <Button
                key={m.id}
                variant="ghost"
                size="sm"
                className="hub-research-method-card is-disabled"
                disabled
              >
                <span
                  className="hub-research-method-icon"
                  style={{ background: m.iconColor }}
                >
                  <DisabledIcon />
                </span>
                <span className="hub-research-method-name">
                  {getString(m.labelKey)}
                </span>
                <span className="hub-research-method-desc">
                  {getString(m.descKey)}
                </span>
                <span className="hub-research-method-badge">
                  {getString("hub-research-method-coming-soon")}
                </span>
              </Button>
            );
          }
          const EnabledIcon = m.icon;
          return (
            <Button
              variant="ghost"
              size="sm"
              key={m.id}
              className={`hub-research-method-card${method === m.id ? " active" : ""}`}
              onClick={() => setMethod(m.id)}
            >
              <span
                className="hub-research-method-icon"
                style={{ background: m.iconColor }}
              >
                <EnabledIcon />
              </span>
              <span className="hub-research-method-name">
                {getString(m.labelKey)}
              </span>
              <span className="hub-research-method-desc">
                {getString(m.descKey)}
              </span>
            </Button>
          );
        })}
      </div>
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

/**
 * ConceptDetailDialog — Brain Concepts 概念详情弹窗。
 *
 * 头部带 relation 遍历历史栈回溯（后退按钮）；关系列表点击跳转
 * 对端概念（onOpenRelation）。焦点管理由 Base UI Dialog modal 接管。
 * 从 BrainConceptsTab.tsx 拆出（2026-08-22 组件复杂度整理批），JSX 逐字保留。
 *
 * @module react/components/Brain/tabs/ConceptDetailDialog
 */

import React from "react";
import { getString } from "../../../utils/locale";
import { formatDate } from "../../../utils/format";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import Button from "@/components/ui/button";
import { XIconSvg, ArrowLeftIconSvg } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { DEFAULT_LEVEL, LEVEL_NAMES } from "../shared";
import EmptyState from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import type { HubFunc } from "../../Hub/hubTypes";

interface ConceptDetailDialogProps {
  target: any;
  data: any;
  loading: boolean;
  hasHistory: boolean;
  onGoBack: () => void;
  onClose: () => void;
  /** relation 跳转：传对端概念的极简对象（id/concept/level）。 */
  onOpenRelation: (concept: any) => void;
  onSwitchFunc?: (func: HubFunc, seed?: string) => void;
  getTypeName: (t: string) => string;
}

export function ConceptDetailDialog({
  target,
  data,
  loading,
  hasHistory,
  onGoBack,
  onClose,
  onOpenRelation,
  onSwitchFunc,
  getTypeName,
}: ConceptDetailDialogProps): React.ReactElement {
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      modal
    >
      <DialogContent
        className="leadero-brain-detail-dialog p-[var(--space-6)]"
        ariaLabel={target.concept}
      >
        <div className="leadero-brain-row-between">
          <div className="flex flex-1 items-center gap-2">
            {hasHistory && (
              <Button
                variant="ghost"
                size="icon"
                onClick={onGoBack}
                tooltip={getString("common-back")}
                aria-label={getString("common-back")}
              >
                <ArrowLeftIconSvg size={ICON.base} />
              </Button>
            )}
            <h3>{target.concept}</h3>
          </div>
          <div className="flex items-center gap-2">
            {onSwitchFunc && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSwitchFunc("research", target.concept)}
                tooltip={getString("hub-flow-open-in-research")}
              >
                {getString("hub-flow-open-in-research")}
              </Button>
            )}
            <Button
              variant="ghost"
              className="leadero-brain-dialog-close"
              onClick={onClose}
              tooltip={getString("btn-close")}
              ariaLabel={getString("btn-close")}
            >
              <XIconSvg size={ICON.sm} />
            </Button>
          </div>
        </div>
        <div className="leadero-brain-concept-stats">
          <span
            className={`leadero-brain-concept-level ${target.level || DEFAULT_LEVEL}`}
          >
            {LEVEL_NAMES(target.level || DEFAULT_LEVEL)}
          </span>
          {target.knowledgeType && (
            <span
              className={`leadero-brain-concept-type type-${target.knowledgeType}`}
            >
              {getTypeName(target.knowledgeType)}
            </span>
          )}
          {target.domain && (
            <span className="leadero-brain-concept-domain">
              {target.domain}
            </span>
          )}
          {target.confidence != null && (
            <span className="leadero-brain-concept-confidence">
              {getString("brain-confidence")}{" "}
              {(target.confidence * 100).toFixed(0)}%
            </span>
          )}
        </div>
        {target.description && (
          <p className="leadero-brain-detail-desc">
            {target.description}
          </p>
        )}
        {target.keywords?.length > 0 && (
          <div className="leadero-brain-detail-keywords-section">
            <span className="leadero-brain-label-secondary">
              {getString("brain-detail-keywords")}:
            </span>
            {target.keywords.map((k: string) => (
              <span
                key={k}
                className="leadero-brain-seed-chip leadero-brain-domain-tag"
              >
                {k}
              </span>
            ))}
          </div>
        )}
        {target.createdAt && (
          <div className="leadero-brain-detail-date">
            {getString("brain-detail-created")}:{" "}
            {formatDate(target.createdAt)}
          </div>
        )}
        {loading ? (
          <div className="leadero-brain-concept-center">
            <Spinner size={16} />
          </div>
        ) : data?.relations?.length > 0 ? (
          <div>
            <div className="leadero-brain-section-title">
              {getString("brain-detail-relations")} ({data.relations.length})
            </div>
            <div className="leadero-brain-relation-list">
              {data.relations.map((r: any) => (
                <Button
                  key={r.id}
                  className="leadero-brain-relation-item"
                  /* v1.53 审计 P2：裸概念名读屏用户无法得知点击后果，补导航语义 */
                  aria-label={getString("brain-open-concept-detail", {
                    name: r.conceptName,
                  })}
                  title={getString("brain-open-concept-detail", {
                    name: r.conceptName,
                  })}
                  onClick={() =>
                    onOpenRelation({
                      id: r.sourceId === target.id ? r.targetId : r.sourceId,
                      concept: r.conceptName,
                      level: r.conceptLevel,
                    })
                  }
                >
                  <span className="leadero-brain-relation-type">
                    {r.relationType?.replace(/_/g, " ")}
                  </span>
                  <span className="leadero-brain-relation-name">
                    {r.conceptName}
                  </span>
                  {r.conceptLevel && (
                    <span
                      className={`leadero-brain-concept-level ${r.conceptLevel} leadero-brain-text-2xs`}
                    >
                      {LEVEL_NAMES(r.conceptLevel)}
                    </span>
                  )}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          !loading && <EmptyState desc={getString("brain-detail-no-relations")} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * BrainAnatomyTab — 论文解剖浏览器（PMR + Toulmin 论证 + 不确定性信号）。
 *
 * PaperAnalyzer 在概念提取后异步触发，把每篇论文的 PMR 四元组、Toulmin
 * 六元组论证、不确定性信号写入三张表（leadero_paper_structures /
 * leadero_arguments / leadero_uncertainty_signals）。此前这些数据只能通过
 * AI 对话工具（brain-get-paper-structure 等）间接访问，用户无法在界面上
 * 直接浏览。
 *
 * 本 tab 通过四个已有 RPC handler 把这些数据暴露到 Hub 界面：
 *   - brain.getProcessedItems  → 论文列表
 *   - brain.getPaperStructure  → 单篇 PMR
 *   - brain.getArguments       → 单篇所有 Toulmin 论证
 *   - brain.getArgumentChain   → 单条 claim 的论证链 + 不确定性聚合
 *
 * 遵循 BrainGapsTab（自包含 tab）+ BrainConceptsTab（延迟 fetch + Dialog
 * 详情）两个现有模式。
 *
 * @module react/components/Brain/tabs/BrainAnatomyTab
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../utils/locale";
import { brainRequest } from "../shared";
import { toErrorMessage } from "../../../utils/error";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/button";
import { SearchInput } from "@/components/ui/SearchInput";
import { LoadingState } from "@/components/ui/LoadingState";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Spinner } from "@/components/ui/Spinner";
import { ModalityBadge, EvidenceStrengthBar } from "../ModalityBadge";
import {
  XIconSvg,
  ChevronDownIconSvg,
  ChevronRightIconSvg,
  RefreshIconSvg,
} from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import type {
  PaperStructure,
  ToulminArgument,
  StoredUncertaintySignal,
  ResultMetric,
  Modality,
} from "../../../../types/paperAnatomy";
import { MODALITY_ORDER } from "../../../../types/paperAnatomy";
import { safeDebug } from "../../../../utils/logger";

// ── Types ──────────────────────────────────────────────

interface ProcessedItem {
  id: number;
  title: string;
  /**
   * 论文年份（仅当后端返回时存在）。当前 brain.getProcessedItems 仅返回
   * {id, title}，故该字段通常为 undefined；保留以向前兼容。
   */
  year?: string | number | null;
  /**
   * 第一作者（仅当后端返回时存在）。当前 brain.getProcessedItems 仅返回
   * {id, title}，故该字段通常为 undefined；保留以向前兼容。
   */
  firstAuthor?: string | null;
}

interface ArgumentChainResult {
  argument: ToulminArgument | null;
  relatedClaims: string[];
  evidenceStrength: number;
  modality: Modality;
  netConfidence: number;
  uncertaintySignals: StoredUncertaintySignal[];
}

// ── Helpers ─────────────────────────────────────────────

/** modality → 排序权重（definitive=0 … speculative=3），用于论证排序。 */
function modalityWeight(m: Modality | null | undefined): number {
  if (!m) return 4;
  return MODALITY_ORDER.indexOf(m);
}

// ── Main Component ──────────────────────────────────────

export const BrainAnatomyTab: React.FC<{ isActive?: boolean }> = ({
  isActive = true,
}) => {
  const [items, setItems] = useState<ProcessedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"title" | "date" | "author">("title");

  // Dialog detail state
  const [detailTarget, setDetailTarget] = useState<ProcessedItem | null>(null);
  const [paperStructure, setPaperStructure] = useState<PaperStructure | null>(
    null,
  );
  const [arguments_, setArguments] = useState<ToulminArgument[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // ── Fetch processed items list ──
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await brainRequest<ProcessedItem[]>(
        "brain.getProcessedItems",
      );
      setItems(Array.isArray(res) ? res : []);
    } catch (e: any) {
      setError(toErrorMessage(e, getString("brain-anatomy-load-failed")));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isActive) refresh();
  }, [isActive, refresh]);

  // ── Open detail dialog (lazy fetch PMR + arguments) ──
  const openDetail = useCallback(async (item: ProcessedItem) => {
    setDetailTarget(item);
    setPaperStructure(null);
    setArguments([]);
    setDetailLoading(true);
    try {
      const [structRes, argsRes] = await Promise.allSettled([
        brainRequest<PaperStructure>("brain.getPaperStructure", {
          itemId: item.id,
        }),
        brainRequest<ToulminArgument[]>("brain.getArguments", {
          itemId: item.id,
        }),
      ]);
      if (structRes.status === "fulfilled") setPaperStructure(structRes.value);
      if (argsRes.status === "fulfilled")
        setArguments(Array.isArray(argsRes.value) ? argsRes.value : []);
    } catch (e) {
      safeDebug("[Leadero] BrainAnatomyTab: " + e);
      // 非致命：Dialog 仍然打开，只是显示空状态
    }
    setDetailLoading(false);
  }, []);

  const closeDetail = useCallback(() => {
    setDetailTarget(null);
    setPaperStructure(null);
    setArguments([]);
  }, []);

  // ── Filtered items ──
  const filteredItems = useMemo(() => {
    let list = items;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((it) => it.title.toLowerCase().includes(q));
    }
    list = list.slice().sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "author") {
        const aa = a.firstAuthor || "";
        const bb = b.firstAuthor || "";
        const cmp = aa.localeCompare(bb);
        return cmp !== 0 ? cmp : a.title.localeCompare(b.title);
      }
      if (sortBy === "date") {
        const ya = typeof a.year === "number" ? a.year : Number(a.year) || 0;
        const yb = typeof b.year === "number" ? b.year : Number(b.year) || 0;
        if (ya !== yb) return ya - yb;
        return a.title.localeCompare(b.title);
      }
      return 0;
    });
    return list;
  }, [items, searchQuery, sortBy]);

  const hasData = paperStructure != null || arguments_.length > 0;

  // ── Render ──
  return (
    <>
      <div className="leadero-brain-anatomy flex flex-col flex-1 min-h-0">
        {/* 搜索 + 刷新同一工具行（原 search 独占左侧 320px、刷新挤在标题行） */}
        <div className="leadero-brain-anatomy-toolbar">
          <SearchInput
            className="leadero-brain-anatomy-search"
            placeholder={getString("brain-anatomy-search-placeholder")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <ToggleGroup
            variant="filter"
            value={[sortBy]}
            onValueChange={(v) => {
              if (v.length) setSortBy(v[0] as "title" | "date" | "author");
            }}
          >
            <ToggleGroupItem value="title" aria-label={getString("brain-sort-title")}>
              {getString("brain-sort-title")}
            </ToggleGroupItem>
            <ToggleGroupItem value="date" aria-label={getString("brain-sort-date")}>
              {getString("brain-sort-date")}
            </ToggleGroupItem>
            <ToggleGroupItem value="author" aria-label={getString("brain-sort-author")}>
              {getString("brain-sort-author")}
            </ToggleGroupItem>
          </ToggleGroup>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={refresh}
            loading={loading}
            tooltip={getString("btn-refresh")}
            aria-label={getString("btn-refresh")}
          >
            <RefreshIconSvg size={ICON.sm} />
          </Button>
        </div>

        {/* States */}
        <div className="leadero-brain-readable-content">
        {loading ? (
          <LoadingState inline title={getString("common-loading")} />
        ) : error ? (
          <ErrorBanner message={error} onRetry={refresh} />
        ) : filteredItems.length === 0 ? (
          <EmptyState
            title={getString("brain-anatomy-empty")}
            desc={searchQuery.trim() ? "" : getString("brain-anatomy-desc")}
          />
        ) : (
          <ul className="leadero-brain-anatomy-list">
            {filteredItems.map((item) => (
              <PaperListItem
                key={item.id}
                item={item}
                onClick={() => openDetail(item)}
              />
            ))}
          </ul>
        )}
        </div>
      </div>

      {detailTarget && (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) closeDetail();
          }}
          modal
        >
          <DialogContent
            className="leadero-brain-anatomy-dialog p-[var(--space-6)]"
            ariaLabel={detailTarget.title}
          >
            <div className="leadero-brain-row-between">
              <h3
                className="leadero-brain-flex-1 leadero-brain-anatomy-dialog-title"
                title={detailTarget.title}
              >
                {detailTarget.title}
              </h3>
              <Button
                variant="ghost"
                className="leadero-brain-dialog-close"
                onClick={closeDetail}
                tooltip={getString("btn-close")}
                ariaLabel={getString("btn-close")}
              >
                <XIconSvg size={ICON.sm} />
              </Button>
            </div>

            {detailLoading ? (
              <div className="leadero-brain-anatomy-dialog-loading">
                <Spinner size={16} />
                <span>{getString("brain-anatomy-loading")}</span>
              </div>
            ) : !hasData ? (
              <EmptyState title={getString("brain-anatomy-no-data")} />
            ) : (
              <div className="leadero-brain-anatomy-dialog-body">
                {/* PMR Section — 可折叠，默认收起 */}
                {paperStructure && (
                  <CollapsibleSection title={getString("brain-anatomy-pmr")}>
                    <PmrSection structure={paperStructure} />
                  </CollapsibleSection>
                )}

                {/* Arguments Section — 可折叠，默认展开（用户最关心） */}
                <CollapsibleSection
                  title={getString("brain-anatomy-arguments")}
                  defaultOpen
                  badge={
                    arguments_.length > 0 ? (
                      <span className="hub-section-count">
                        {arguments_.length}
                      </span>
                    ) : undefined
                  }
                >
                  {arguments_.length === 0 ? (
                    <p className="leadero-brain-anatomy-muted">
                      {getString("brain-anatomy-no-arguments")}
                    </p>
                  ) : (
                    <div className="leadero-brain-anatomy-arguments">
                      {arguments_
                        .slice()
                        .sort((a, b) => {
                          // modality (definitive first) → confidence DESC
                          const mw =
                            modalityWeight(a.modality) -
                            modalityWeight(b.modality);
                          if (mw !== 0) return mw;
                          return (b.confidence || 0) - (a.confidence || 0);
                        })
                        .map((arg) => (
                          <ArgumentItem key={arg.id} argument={arg} />
                        ))}
                    </div>
                  )}
                </CollapsibleSection>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};

// ── Sub-components ──────────────────────────────────────

/** 论文列表行。 */
function PaperListItem({
  item,
  onClick,
}: {
  item: ProcessedItem;
  onClick: () => void;
}): React.ReactElement {
  // 元信息行：仅当后端返回 year/firstAuthor 时渲染（中间以 · 分隔）。
  // 当前 brain.getProcessedItems 仅返回 {id, title}，故 meta 为空、不渲染，
  // 保留逻辑以向前兼容（后端扩展返回字段后界面即自动显示）。
  const metaParts: string[] = [];
  if (item.year != null && item.year !== "") metaParts.push(String(item.year));
  if (item.firstAuthor) metaParts.push(item.firstAuthor);
  const meta = metaParts.join(" · ");
  return (
    <li className="leadero-brain-anatomy-item">
      <span className="leadero-brain-anatomy-item-title">{item.title}</span>
      {meta && <span className="leadero-brain-anatomy-item-meta">{meta}</span>}
      <Button variant="ghost" size="sm" onClick={onClick}>
        {getString("brain-anatomy-view")}
      </Button>
    </li>
  );
}

/**
 * 可折叠分区：header = chevron + 标题 + 可选 badge，点击切换展开。
 * 复用既有 .leadero-brain-anatomy-section / .-section-title 样式（后者已是
 * flex 横排 + gap），故无需新增 CSS。默认收起；Arguments 由调用方传 defaultOpen。
 */
function CollapsibleSection({
  title,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="leadero-brain-anatomy-section">
      <Button
        variant="ghost"
        className="leadero-brain-anatomy-section-title"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? (
          <ChevronDownIconSvg size={ICON.xs} />
        ) : (
          <ChevronRightIconSvg size={ICON.xs} />
        )}
        <span>{title}</span>
        {badge}
      </Button>
      {open && children}
    </div>
  );
}

/** PMR 四元组 + metrics + reproducibility 区块。 */
function PmrSection({
  structure,
}: {
  structure: PaperStructure;
}): React.ReactElement {
  return (
    <div className="leadero-brain-anatomy-pmr">
      {structure.problem && (
        <div className="leadero-brain-anatomy-field">
          <span className="leadero-brain-anatomy-field-label">
            {getString("brain-anatomy-problem")}
          </span>
          <span className="leadero-brain-anatomy-field-value">
            {structure.problem}
          </span>
        </div>
      )}
      {structure.method && (
        <div className="leadero-brain-anatomy-field">
          <span className="leadero-brain-anatomy-field-label">
            {getString("brain-anatomy-method")}
          </span>
          <span className="leadero-brain-anatomy-field-value">
            {structure.method}
          </span>
          {structure.methodType && (
            <span className="leadero-brain-anatomy-tag">{structure.methodType}</span>
          )}
          {structure.designType && (
            <span className="leadero-brain-anatomy-tag">{structure.designType}</span>
          )}
        </div>
      )}
      {structure.result && (
        <div className="leadero-brain-anatomy-field">
          <span className="leadero-brain-anatomy-field-label">
            {getString("brain-anatomy-result")}
          </span>
          <span className="leadero-brain-anatomy-field-value">
            {structure.result}
          </span>
        </div>
      )}
      {structure.resultMetrics && structure.resultMetrics.length > 0 && (
        <div className="leadero-brain-anatomy-field">
          <span className="leadero-brain-anatomy-field-label">
            {getString("brain-anatomy-metrics")}
          </span>
          <MetricTable metrics={structure.resultMetrics} />
        </div>
      )}
      {structure.limitation && (
        <div className="leadero-brain-anatomy-field">
          <span className="leadero-brain-anatomy-field-label">
            {getString("brain-anatomy-limitation")}
          </span>
          <span className="leadero-brain-anatomy-field-value">
            {structure.limitation}
          </span>
        </div>
      )}
      {structure.reproducibility && (
        <div className="leadero-brain-anatomy-field">
          <span className="leadero-brain-anatomy-field-label">
            {getString("brain-anatomy-reproducibility")}
          </span>
          <div className="leadero-brain-anatomy-repro">
            {structure.reproducibility.codeUrl && (
              <a
                href={structure.reproducibility.codeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="leadero-brain-anatomy-link"
              >
                {getString("brain-anatomy-code")}
              </a>
            )}
            {structure.reproducibility.dataUrl && (
              <a
                href={structure.reproducibility.dataUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="leadero-brain-anatomy-link"
              >
                {getString("brain-anatomy-data")}
              </a>
            )}
            {structure.reproducibility.preregistered && (
              <span className="leadero-brain-anatomy-tag">{getString("brain-anatomy-preregistered")}</span>
            )}
            {structure.reproducibility.seed && (
              <span className="leadero-brain-anatomy-muted">
                seed: {structure.reproducibility.seed}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** ResultMetric[] 表格。 */
function MetricTable({
  metrics,
}: {
  metrics: ResultMetric[];
}): React.ReactElement {
  return (
    <Table className="leadero-brain-anatomy-metrics-table">
      <TableHeader>
        <TableRow>
          <TableHead>{getString("brain-anatomy-metric-name")}</TableHead>
          <TableHead>{getString("brain-anatomy-metric-value")}</TableHead>
          <TableHead>{getString("brain-anatomy-metric-ci")}</TableHead>
          <TableHead>
            {getString("brain-anatomy-metric-significance")}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {metrics.map((m, i) => (
          <TableRow key={i}>
            <TableCell>{m.name}</TableCell>
            <TableCell>
              {m.value}
              {m.unit && (
                <span className="leadero-brain-anatomy-muted"> {m.unit}</span>
              )}
            </TableCell>
            <TableCell>{m.ci || "—"}</TableCell>
            <TableCell>{m.significance || "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** 单条 Toulmin 论证，可展开显示不确定性信号。 */
function ArgumentItem({
  argument,
}: {
  argument: ToulminArgument;
}): React.ReactElement {
  const [expanded, setExpanded] = useState(false);
  const [chain, setChain] = useState<ArgumentChainResult | null>(null);
  const [chainLoading, setChainLoading] = useState(false);
  const [chainError, setChainError] = useState(false);

  const toggleExpand = useCallback(async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    // 首次展开时延迟 fetch 不确定性信号
    if (!chain && !chainLoading) {
      setChainLoading(true);
      setChainError(false);
      try {
        const res = await brainRequest<ArgumentChainResult>(
          "brain.getArgumentChain",
          { claimId: argument.claimId },
        );
        setChain(res || null);
      } catch (e) {
        safeDebug("[Leadero] BrainAnatomyTab: " + e);
        // 非致命，但显式提示（旧代码静默，用户误判"无不确定性"）
        setChainError(true);
      }
      setChainLoading(false);
    }
  }, [expanded, chain, chainLoading, argument.claimId]);

  return (
    <div className="leadero-brain-anatomy-argument">
      {/* Claim header */}
      <Button
        variant="ghost"
        className="leadero-brain-anatomy-argument-header"
        aria-expanded={expanded}
        onClick={toggleExpand}
      >
        {expanded ? (
          <ChevronDownIconSvg size={ICON.xs} />
        ) : (
          <ChevronRightIconSvg size={ICON.xs} />
        )}
        <span className="leadero-brain-anatomy-argument-claim">
          {argument.claimText}
        </span>
        <div className="leadero-brain-anatomy-argument-badges">
          <ModalityBadge modality={argument.modality} />
          {argument.argumentType && (
            <span className="leadero-brain-anatomy-tag">{argument.argumentType}</span>
          )}
          {argument.confidence != null && (
            <span className="leadero-brain-anatomy-muted">
              {(argument.confidence * 100).toFixed(0)}%
            </span>
          )}
        </div>
      </Button>

      {/* Toulmin six-tuple fields */}
      <div className="leadero-brain-anatomy-argument-body">
        {argument.datum && (
          <ToulminField
            label={getString("brain-anatomy-datum")}
            value={argument.datum}
          />
        )}
        {argument.warrant && (
          <ToulminField
            label={getString("brain-anatomy-warrant")}
            value={argument.warrant}
          />
        )}
        {argument.backing && (
          <ToulminField
            label={getString("brain-anatomy-backing")}
            value={argument.backing}
          />
        )}
        {argument.qualifier && (
          <ToulminField
            label={getString("brain-anatomy-qualifier")}
            value={argument.qualifier}
          />
        )}
        {argument.rebuttal && (
          <ToulminField
            label={getString("brain-anatomy-rebuttal")}
            value={argument.rebuttal}
          />
        )}
        {argument.section && (
          <div className="leadero-brain-anatomy-argument-meta">
            <span className="leadero-brain-anatomy-muted">
              {getString("brain-anatomy-section")}: {argument.section}
            </span>
          </div>
        )}
      </div>

      {/* Expandable uncertainty signals */}
      {expanded && (
        <div className="leadero-brain-anatomy-argument-uncertainty">
          <div className="leadero-brain-anatomy-uncertainty-header">
            <span className="leadero-brain-anatomy-uncertainty-title">
              {getString("brain-anatomy-uncertainty")}
            </span>
            {chain && <EvidenceStrengthBar strength={chain.evidenceStrength} />}
          </div>
          {chainLoading ? (
            <Spinner size={14} />
          ) : chainError ? (
            <p className="leadero-brain-anatomy-muted">
              {getString("brain-anatomy-chain-failed")}
            </p>
          ) : chain && chain.uncertaintySignals.length > 0 ? (
            <UncertaintyList signals={chain.uncertaintySignals} />
          ) : (
            <p className="leadero-brain-anatomy-muted">
              {getString("brain-anatomy-no-uncertainty")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Toulmin 六元组字段（label + value）。 */
function ToulminField({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.ReactElement {
  return (
    <div className="leadero-brain-anatomy-toulmin-field">
      <span className="leadero-brain-anatomy-toulmin-label">{label}</span>
      <span className="leadero-brain-anatomy-toulmin-value">{value}</span>
    </div>
  );
}

/** 不确定性信号列表。 */
function UncertaintyList({
  signals,
}: {
  signals: StoredUncertaintySignal[];
}): React.ReactElement {
  return (
    <ul className="leadero-brain-anatomy-signals">
      {signals.map((sig) => (
        <li key={sig.id} className="leadero-brain-anatomy-signal">
          <span className="leadero-brain-anatomy-tag">{sig.signalType}</span>
          {sig.modality && <ModalityBadge modality={sig.modality} />}
          <span className="leadero-brain-anatomy-signal-reason">
            {sig.reason}
          </span>
          {sig.hedgingWords && sig.hedgingWords.length > 0 && (
            <span className="leadero-brain-anatomy-muted">
              ({sig.hedgingWords.join(", ")})
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

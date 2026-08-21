/**
 * CompletedResearchView — Shows a completed research report.
 * Tab bar: Report | References.
 * Actions: Copy, Export Markdown, Open Collection, Delete.
 *
 * Bibliography entries with itemId are rendered as clickable links
 * that open Zotero items via bridge. All evidence types are included.
 */

import React, { useState } from "react";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import { getString } from "../../utils/locale";
import { formatDateTime } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import type { ResearchSessionSummary } from "../../atoms/researchWindow";
import type {
  ResearchReport,
  BibliographyEntry,
} from "../../../core/research/types";
import { researchRequest } from "./researchRequest";
import Button from "@/components/ui/button";
import { TabBar } from "@/components/ui/tabs";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { EvidenceMapTab, type EvidenceMapEntry } from "./EvidenceMapTab";

/** UX-L19: 报告 warnings 默认最多展示条数，超出可展开。 */
const MAX_VISIBLE_WARNINGS = 10;
import {
  FileTextIconSvg,
  BookOpenIconSvg,
  ShareNetworkIconSvg,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";

function statusLabel(status: string): string {
  switch (status) {
    case "completed":
      return "research-status-completed";
    case "failed":
      return "research-status-failed";
    case "cancelled":
      return "research-status-cancelled";
    default:
      return "research-status-" + status;
  }
}

type ReportTab =
  | "report"
  | "bibliography"
  | "evidence-map"
  | "anatomy"
  | "arguments";

interface CompletedResearchViewProps {
  session: ResearchSessionSummary;
  onCopy: () => void;
  onExport: () => void;
  onDelete: () => void;
  onRetry: () => void;
}

export function CompletedResearchView({
  session,
  onCopy,
  onExport,
  onDelete,
  onRetry,
}: CompletedResearchViewProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<ReportTab>("report");
  // UX-L19: 报告 warnings 默认只展示前 10 条，可展开看全部。
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [addToFollowingState, setAddToFollowingState] = useState<
    "idle" | "pending" | "success"
  >("idle");
  // copy/retry 进行中禁用按钮（防重复点击）。onCopy/onRetry 是同步回调（clipboard/视图切换），
  // 完成后立即 reset，避免按钮永久禁用。
  const [actionLoading, setActionLoading] = useState(false);
  const handleCopy = () => {
    if (actionLoading) return;
    setActionLoading(true);
    try {
      onCopy();
    } finally {
      setActionLoading(false);
    }
  };
  const handleRetry = () => {
    if (actionLoading) return;
    setActionLoading(true);
    try {
      onRetry();
    } finally {
      setActionLoading(false);
    }
  };
  const [exportLoading, setExportLoading] = useState(false);
  const handleExport = () => {
    if (exportLoading) return;
    setExportLoading(true);
    try {
      onExport();
    } finally {
      setExportLoading(false);
    }
  };
  const report = session.report;

  const handleOpenCollection = async () => {
    if (!session.researchCollectionId) return;
    await researchRequest("research.openCollection", {
      collectionId: session.researchCollectionId,
    });
  };

  const handleOpenItem = async (itemId: number) => {
    await researchRequest("research.openItem", { itemId });
  };

  const handleAddToFollowing = async () => {
    setAddToFollowingState("pending");
    try {
      await researchRequest("research.addToFollowing", {
        sessionId: session.sessionId,
        topicName: session.topicName,
        keywords: session.keywords,
        field: session.field,
        researchCollectionId: session.researchCollectionId,
      });
      setAddToFollowingState("success");
    } catch (e: any) {
      setAddToFollowingState("idle");
      // Surface error via Zotero.ProgressWindow (iframe-safe; leadero:toast has no listener here)
      try {
        const pw = new Zotero.ProgressWindow({ closeOnClick: true });
        pw.changeHeadline(getString("research-add-to-following-failed"));
        pw.addDescription(toErrorMessage(e));
        pw.show();
        pw.startCloseTimer(4000);
      } catch (e) {
        Zotero.debug("[Leadero] src/react/components/Research/CompletedResearchView: " + e);
        // ProgressWindow unavailable — fail silently (error already in console via React)
      }
    }
  };

  const TABS: {
    id: ReportTab;
    // UX-H14: anatomy tab renders a JSX badge next to the label — widened
    // from `string` so both plain labels and badge labels typecheck.
    label: string | React.ReactNode;
    icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  }[] = [
    {
      id: "report",
      label: getString("research-report-tab-report"),
      icon: FileTextIconSvg,
    },
    {
      id: "bibliography",
      label: getString("research-report-tab-bibliography"),
      icon: BookOpenIconSvg,
    },
    {
      id: "evidence-map",
      label: getString("research-report-tab-evidence-map"),
      icon: ShareNetworkIconSvg,
    },
    // Paper Anatomy: anatomy tab shows PMR extraction summary.
    // UX-H14: also render when only evidenceErrors exist (PDF 解析失败、抓取错误
    // 是唯一展示在 anatomy tab 的数据)——否则"只有证据失败、论证为 0"的研究
    // 完全看不到部分失败上下文。
    ...(report?.toulminArgCount ||
    report?.uncertaintySignalCount ||
    (report?.evidenceErrors?.length ?? 0) > 0
      ? [
          {
            id: "anatomy" as const,
            label: (
              <span className="inline-flex items-center gap-1.5">
                {getString("research-report-tab-anatomy")}
                {/* UX-H14: 红色徽标计数 — 有证据收集失败时让用户一眼看到 */}
                {(report?.evidenceErrors?.length ?? 0) > 0 && (
                  <span
                    className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive/15 px-1 [font:var(--ui-font-caption)] font-semibold leading-none text-destructive"
                    title={getString("research-anatomy-issues")}
                  >
                    {report!.evidenceErrors!.length}
                  </span>
                )}
              </span>
            ),
            icon: ShareNetworkIconSvg,
          },
        ]
      : []),
    // Paper Anatomy: arguments tab shows Toulmin extraction
    ...(report?.toulminArgCount
      ? [
          {
            id: "arguments" as const,
            label: getString("research-report-tab-arguments", {
              args: { count: report.toulminArgCount },
            }),
            icon: BookOpenIconSvg,
          },
        ]
      : []),
  ];

  return (
    <div className="research-dash-report">
      <div className="research-dash-report-header">
        <div className="research-dash-report-question">
          {session.topicName || session.question}
        </div>
        {session.topicName && session.question !== session.topicName && (
          <div className="research-dash-report-subtitle">
            {session.question}
          </div>
        )}
        {session.error && session.status !== "completed" && (
          <ErrorBanner message={session.error} />
        )}
        <div className="research-dash-report-meta">
          <Badge
            tone={
              session.status === "completed"
                ? "success"
                : session.status === "failed"
                  ? "danger"
                  : "neutral"
            }
          >
            {getString(statusLabel(session.status))}
          </Badge>
          {getString("research-report-date", {
            date: formatDateTime(session.updatedAt || session.createdAt),
          })}
          {report?.confidence != null && (
            <>
              {" "}
              ·{" "}
              {getString("research-report-confidence", {
                confidence: Math.round(report.confidence * 100),
              })}
            </>
          )}
          {session.researchCollectionId && (
            <>
              {" · "}
              <Button
                variant="ghost"
                size="sm"
                className="research-dash-collection-link research-dash-collection-link-inline"
                onClick={handleOpenCollection}
              >
                {getString("research-open-collection")}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Warnings — UX-L19: 默认截 10 条，超出部分显示"还有 N 条"可展开 */}
      {report?.warnings && report.warnings.length > 0 && (
        <div className="research-dash-report-warnings">
          <div className="research-dash-report-warnings-header">
            {getString("research-warnings-title", {
              count: report.warnings.length,
            })}
          </div>
          <ul className="research-dash-report-warnings-list">
            {(warningsExpanded
              ? report.warnings
              : report.warnings.slice(0, MAX_VISIBLE_WARNINGS)
            ).map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
          {!warningsExpanded &&
            report.warnings.length > MAX_VISIBLE_WARNINGS && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setWarningsExpanded(true)}
              >
                {getString("ux3-research-warnings-more", {
                  count: report.warnings.length - MAX_VISIBLE_WARNINGS,
                })}
              </Button>
            )}
        </div>
      )}

      {/* Tab bar */}
      <TabBar
        variant="underline"
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as ReportTab)}
        tabs={TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon }))}
        className="research-dash-report-tabs"
      />

      {/* Tab content */}
      <div className="research-dash-report-content">
        {activeTab === "report" && renderReportTab(report)}
        {activeTab === "bibliography" &&
          renderBibliographyTab(report, handleOpenItem)}
        {activeTab === "evidence-map" && renderEvidenceMapTab(report)}
        {activeTab === "anatomy" && renderAnatomyTab(report)}
        {activeTab === "arguments" && renderArgumentsTab(report)}
      </div>

      {/* Actions */}
      <div className="research-dash-report-actions">
        <Button
          variant="outline"
          size="default"
          disabled={actionLoading}
          loading={actionLoading}
          loadingText={getString("common-loading")}
          onClick={handleCopy}
        >
          {getString("research-report-copy")}
        </Button>
        <Button
          variant="outline"
          size="default"
          disabled={exportLoading}
          loading={exportLoading}
          loadingText={getString("common-loading")}
          onClick={handleExport}
        >
          {getString("research-report-export")}
        </Button>
        {addToFollowingState === "idle" && !session.addedToDomainId && (
          <Button
            variant="outline"
            size="default"
            onClick={handleAddToFollowing}
          >
            {getString("research-add-to-following")}
          </Button>
        )}
        {addToFollowingState === "pending" && (
          <Button
            variant="outline"
            size="default"
            disabled
            loading
            loadingText={getString("research-add-to-following-pending")}
          >
            {getString("research-add-to-following")}
          </Button>
        )}
        {addToFollowingState === "success" && (
          <span
            className="research-dash-following-success"
            title={getString("research-following-open-hint")}
          >
            {getString("research-add-to-following-success")}
          </span>
        )}
        {session.addedToDomainId && addToFollowingState === "idle" && (
          <span
            className="research-dash-following-success"
            title={getString("research-following-open-hint")}
          >
            {getString("research-add-to-following-success")}
          </span>
        )}
        {session.status === "failed" && (
          <Button
            variant="default"
            size="default"
            disabled={actionLoading}
            loading={actionLoading}
            loadingText={getString("common-loading")}
            onClick={handleRetry}
          >
            {getString("research-retry")}
          </Button>
        )}
        <ConfirmButton
          variant="outline"
          tone="danger"
          size="md"
          className="research-dash-delete-auto"
          confirmMessage={getString("research-delete-confirm")}
          confirmLabel={getString("research-delete-session")}
          cancelLabel={getString("research-delete-cancel")}
          onConfirm={onDelete}
        >
          {getString("research-delete-session")}
        </ConfirmButton>
      </div>
    </div>
  );
}

function renderReportTab(
  report: ResearchReport | null | undefined,
): React.ReactNode {
  if (!report) {
    return (
      <EmptyState
        icon={<FileTextIconSvg size={ICON.xl} />}
        desc={getString("research-report-empty")}
      />
    );
  }
  const fallbackToSummary = !report.fullContent && !!report.summary;
  const content = report.fullContent || report.summary || "";
  if (!content) {
    return (
      <EmptyState
        icon={<FileTextIconSvg size={ICON.xl} />}
        desc={getString("research-report-empty")}
      />
    );
  }

  // L4-1: Paragraph-level evidence badges when the backend supplied a map.
  const evidenceMap = report.paragraphEvidenceMap;
  if (evidenceMap && Object.keys(evidenceMap).length > 0 && report.fullContent) {
    const bibByItemId = new Map<number, BibliographyEntry>(
      (report.bibliography || [])
        .filter(b => b.itemId != null)
        .map(b => [b.itemId!, b]),
    );

    const sectionBlocks = content.split(/\n(?=##\s)/);
    const sections: React.ReactNode[] = [];

    for (const block of sectionBlocks) {
      const titleMatch = block.match(/^##\s+(.+)/m);
      if (!titleMatch) {
        // Leading text without a heading — render as-is.
        if (block.trim()) {
          sections.push(
            <div
              key={"lead-" + sections.length}
              className="research-dash-report-section"
            >
              <MarkdownRenderer content={block.trim()} />
            </div>,
          );
        }
        continue;
      }

      const title = titleMatch[1].trim();
      const body = block.replace(/^##\s+.+$/m, "").trim();
      if (!body) continue;

      const entries = evidenceMap[title] || [];
      const paragraphs = body.split(/\n\n+/).filter((p) => p.trim());

      const paragraphNodes = paragraphs.map((para, pIdx) => {
        const evidence = entries.find(e => e.paraIndex === pIdx);
        return (
          <div
            key={pIdx}
            className="research-dash-report-paragraph"
          >
            <MarkdownRenderer content={para} />
            {evidence && evidence.itemIds.length > 0 && (
              <span className="research-dash-evidence-badge">
                {evidence.itemIds.length}
                <span className="research-dash-evidence-tooltip">
                  {evidence.itemIds.map(id => {
                    const bib = bibByItemId.get(id);
                    return (
                      <span
                        key={id}
                        className="research-dash-evidence-tooltip-item"
                      >
                        {bib
                          ? getString("research-evidence-item-full", {
                              args: { id, title: bib.title },
                            })
                          : getString("research-evidence-item-id", {
                              args: { id },
                            })}
                      </span>
                    );
                  })}
                </span>
              </span>
            )}
          </div>
        );
      });

      sections.push(
        <div key={title} className="research-dash-report-section">
          <h2>{title}</h2>
          {paragraphNodes}
        </div>,
      );
    }

    return (
      <>
        {fallbackToSummary && (
          <div className="research-dash-report-summary-fallback [font:var(--ui-font-meta)] text-muted-foreground">
            {getString("research-report-summary-fallback")}
          </div>
        )}
        <div className="research-dash-report-content">{sections}</div>
      </>
    );
  }

  // Fallback: no paragraph evidence map, render as a single block.
  return (
    <>
      {fallbackToSummary && (
        <div className="research-dash-report-summary-fallback text-[length:var(--text-xs)] text-muted-foreground">
          {getString("research-report-summary-fallback")}
        </div>
      )}
      <MarkdownRenderer content={content} />
    </>
  );
}

/**
 * Parse a markdown link [text](url) into components.
 * If the URL is zotero://select?itemId=N, render as a clickable span
 * that opens the item via bridge (zotero:// doesn't work in iframe).
 */
function BibliographyLink({
  entry,
  onOpenItem,
}: {
  entry: BibliographyEntry;
  onOpenItem: (itemId: number) => void;
}): React.ReactElement {
  const md = entry.citation || "";
  const match = md ? md.match(/^\[([^\]]+)\]\(([^)]+)\)$/) : null;

  if (match && match[2].startsWith("zotero://select?itemId=") && entry.itemId) {
    const text = match[1];
    return (
      <Button
        variant="ghost"
        size="sm"
        className="research-dash-bib-link"
        onClick={() => onOpenItem(entry.itemId!)}
        tooltip={`itemId: ${entry.itemId}`}
      >
        {text}
      </Button>
    );
  }

  // Not a zotero link — render as-is (M-29: protocol whitelist — this raw
  // <a> bypasses MarkdownRenderer's sanitizeSchema, and the link target comes
  // from research-pipeline-assembled citations, i.e. external metadata)
  if (match) {
    const href = match[2];
    if (!/^https?:\/\//i.test(href)) {
      // javascript:/data:/anything-else — render as plain text, not a link
      return (
        <span className="research-dash-bib-link research-dash-bib-plain">
          {match[1]}
        </span>
      );
    }
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="research-dash-bib-link"
      >
        {match[1]}
      </a>
    );
  }

  return <>{md}</>;
}

function renderBibliographyTab(
  report: ResearchReport | null | undefined,
  onOpenItem: (itemId: number) => void,
): React.ReactNode {
  if (!report?.bibliography?.length) {
    return <EmptyState desc={getString("research-bibliography-empty")} />;
  }
  return (
    <ol className="research-dash-bibliography-list">
      {report.bibliography.map((entry, i) => (
        <li key={i} className="research-dash-bibliography-item">
          <BibliographyLink entry={entry} onOpenItem={onOpenItem} />
          {entry.type && entry.type !== "pdf-text" && (
            <span className="research-dash-evidence-type-badge">
              {entry.type}
            </span>
          )}
          {entry.confidence && (
            <span className={`research-dash-confidence-badge research-dash-confidence-${entry.confidence}`}>
              {entry.confidence}
            </span>
          )}
          {entry.excerpt && (
            <div className="research-dash-bib-excerpt">{entry.excerpt}</div>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * Extract a plain-text title from a bibliography citation.
 * buildResult emits citations like "[Title](zotero://select?itemId=N)" or
 * "[Title](https://...)"; for plain-text citations the whole string is the title.
 */
function extractCitationTitle(citation: string | undefined | null): string {
  if (!citation) return "";
  const match = citation.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  return match ? match[1] : citation;
}

/**
 * Map report bibliography entries to the EvidenceMapEntry shape expected by
 * EvidenceMapTab. Phase A has no direct access to PipelineResult.data.evidenceEntries
 * (the CompletedResearchView only receives ResearchSessionSummary.report), so we
 * derive the evidence list from report.bibliography which carries the same
 * title/type/excerpt/itemId/noteId fields.
 */
function renderEvidenceMapTab(
  report: ResearchReport | null | undefined,
): React.ReactNode {
  const bibliography = report?.bibliography ?? [];
  const entries: EvidenceMapEntry[] = bibliography.map((entry) => ({
    title: extractCitationTitle(entry.citation),
    excerpt: entry.excerpt,
    source: entry.itemId
      ? `zotero://select?itemId=${entry.itemId}`
      : entry.noteId
        ? `note:${entry.noteId}`
        : undefined,
    type: entry.type,
    parentItemId: entry.itemId,
    noteId: entry.noteId,
    confidence: entry.confidence,
  }));
  const warnings = report?.warnings ?? [];
  const dimensionCoverage = report?.dimensionCoverage;
  return (
    <EvidenceMapTab
      evidenceEntries={entries}
      warnings={warnings}
      dimensionCoverage={dimensionCoverage}
    />
  );
}

/**
 * Paper Anatomy — Anatomy tab: shows PMR extraction summary and uncertainty stats.
 * Displays aggregate counts of Toulmin arguments and uncertainty signals
 * extracted during the research pipeline.
 */
function renderAnatomyTab(
  report: ResearchReport | null | undefined,
): React.ReactNode {
  const argCount = report?.toulminArgCount ?? 0;
  const uncertaintyCount = report?.uncertaintySignalCount ?? 0;
  const evidenceErrors = report?.evidenceErrors;

  // UX-H14: 只有 evidenceErrors（无任何论证/不确定性数据）时也渲染本 tab
  // 内容（错误清单），而不是吞成 EmptyState。
  if (argCount === 0 && uncertaintyCount === 0 && !evidenceErrors?.length) {
    return (
      <EmptyState
        title={getString("research-anatomy-empty-title")}
        desc={getString("research-anatomy-empty-desc")}
      />
    );
  }

  return (
    <div className="research-dash-anatomy">
      <div className="research-dash-anatomy-summary">
        <div className="research-dash-anatomy-stat">
          <span className="research-dash-anatomy-stat-value">{argCount}</span>
          <span className="research-dash-anatomy-stat-label">
            {getString("research-anatomy-args-label")}
          </span>
        </div>
        <div className="research-dash-anatomy-stat">
          <span className="research-dash-anatomy-stat-value">
            {uncertaintyCount}
          </span>
          <span className="research-dash-anatomy-stat-label">
            {getString("research-anatomy-uncertainty-label")}
          </span>
        </div>
      </div>

      {evidenceErrors && evidenceErrors.length > 0 && (
        <div className="research-dash-anatomy-warnings">
          <h4>{getString("research-anatomy-issues")}</h4>
          <ul>
            {evidenceErrors.slice(0, 5).map((err: string, i: number) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="research-dash-anatomy-hint">
        {getString("research-anatomy-hint")}
      </div>
    </div>
  );
}

/**
 * Paper Anatomy — Arguments tab: shows Toulmin argument count and instructs
 * the user how to query detailed arguments.
 */
function renderArgumentsTab(
  report: ResearchReport | null | undefined,
): React.ReactNode {
  const argCount = report?.toulminArgCount ?? 0;

  if (argCount === 0) {
    return (
      <EmptyState
        title={getString("research-arguments-empty-title")}
        desc={getString("research-arguments-empty-desc")}
      />
    );
  }

  return (
    <div className="research-dash-arguments">
      <div className="research-dash-arguments-summary">
        {getString("research-arguments-summary", {
          args: { count: argCount },
        })}
      </div>
      <div className="research-dash-arguments-hint">
        {getString("research-arguments-structure")}
      </div>
      <div className="research-dash-arguments-action">
        {getString("research-arguments-action")}
      </div>
    </div>
  );
}

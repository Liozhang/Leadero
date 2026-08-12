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
  ReportHypothesisNode,
} from "../../../core/research/types";
import { researchRequest } from "./researchRequest";
import Button from "@/components/ui/button";
import { TabBar } from "@/components/ui/tabs";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { EvidenceMapTab, type EvidenceMapEntry } from "./EvidenceMapTab";
import {
  FileTextIconSvg,
  BookOpenIconSvg,
  ShareNetworkIconSvg,
} from "../../utils/icons";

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
  | "hypothesis"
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
      } catch {
        // ProgressWindow unavailable — fail silently (error already in console via React)
      }
    }
  };

  const TABS: {
    id: ReportTab;
    label: string;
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
    // Paper Anatomy: anatomy tab shows PMR extraction summary
    ...(report?.toulminArgCount || report?.uncertaintySignalCount
      ? [
          {
            id: "anatomy" as const,
            label: "Anatomy",
            icon: ShareNetworkIconSvg,
          },
        ]
      : []),
    // Paper Anatomy: arguments tab shows Toulmin extraction
    ...(report?.toulminArgCount
      ? [
          {
            id: "arguments" as const,
            label: `Arguments (${report.toulminArgCount})`,
            icon: BookOpenIconSvg,
          },
        ]
      : []),
    // Hypothesis tab only when the pipeline explored forks (C6)
    ...(report?.hypothesisTree && report.hypothesisTree.nodes.length > 1
      ? [
          {
            id: "hypothesis" as const,
            label: getString("research-report-tab-hypothesis"),
            icon: ShareNetworkIconSvg,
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

      {/* Warnings */}
      {report?.warnings && report.warnings.length > 0 && (
        <div className="research-dash-report-warnings">
          <div className="research-dash-report-warnings-header">
            {getString("research-warnings-title", {
              count: report.warnings.length,
            })}
          </div>
          <ul className="research-dash-report-warnings-list">
            {report.warnings.slice(0, 10).map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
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
        {activeTab === "hypothesis" && renderHypothesisTab(report)}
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
        icon={<FileTextIconSvg size={24} />}
        desc={getString("research-report-empty")}
      />
    );
  }
  const content = report.fullContent || report.summary || "";
  if (!content) {
    return (
      <EmptyState
        icon={<FileTextIconSvg size={24} />}
        desc={getString("research-report-empty")}
      />
    );
  }
  return <MarkdownRenderer content={content} />;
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

  // Not a zotero link — render as-is
  if (match) {
    return (
      <a
        href={match[2]}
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
 * Hypothesis tab (C6) — renders the persisted hypothesis tree as a timeline.
 * Shows which hypotheses were explored (fork/abandon/complete), their evidence
 * links, and confidence — preserving the evolution history that would otherwise
 * be lost when the pipeline session ends.
 */
function renderHypothesisTab(
  report: ResearchReport | null | undefined,
): React.ReactNode {
  const tree = report?.hypothesisTree;
  if (!tree || tree.nodes.length === 0) {
    return (
      <div className="research-dash-hypothesis-empty">
        {getString("research-hypothesis-empty")}
      </div>
    );
  }

  // Build a parent→children map for tree traversal.
  const byId = new Map<string, ReportHypothesisNode>();
  for (const n of tree.nodes) byId.set(n.id, n);
  const childrenOf = (id: string) =>
    tree.nodes.filter((n) => n.parentId === id);

  // Render recursively as indented timeline rows.
  const renderNode = (
    node: ReportHypothesisNode,
    depth: number,
  ): React.ReactNode => {
    const statusLabel =
      node.status === "completed"
        ? getString("research-hypothesis-status-completed")
        : node.status === "abandoned"
          ? getString("research-hypothesis-status-abandoned")
          : getString("research-hypothesis-status-active");
    const kids = childrenOf(node.id);
    return (
      <li
        key={node.id}
        className={`research-dash-hypothesis-node depth-${Math.min(depth, 3)}`}
      >
        <div className="research-dash-hypothesis-node-row">
          <span className={`research-dash-hypothesis-status is-${node.status}`}>
            {statusLabel}
          </span>
          <span className="research-dash-hypothesis-text">
            {node.hypothesis || `(${node.id})`}
          </span>
          {node.confidence > 0 && (
            <span className="research-dash-hypothesis-confidence">
              {Math.round(node.confidence * 100)}%
            </span>
          )}
        </div>
        {node.evidenceIds.length > 0 && (
          <div className="research-dash-hypothesis-evidence">
            {getString("research-hypothesis-evidence", {
              args: { count: node.evidenceIds.length },
            })}
          </div>
        )}
        {kids.length > 0 && (
          <ul className="research-dash-hypothesis-children">
            {kids.map((k) => renderNode(k, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  const root = byId.get(tree.rootId);
  return (
    <div className="research-dash-hypothesis">
      <div className="research-dash-hypothesis-summary">
        {getString("research-hypothesis-summary", {
          args: {
            total: tree.nodes.length,
            forks: tree.nodes.length - 1,
            active: tree.nodes.filter((n) => n.status === "active").length,
            completed: tree.nodes.filter((n) => n.status === "completed")
              .length,
            abandoned: tree.nodes.filter((n) => n.status === "abandoned")
              .length,
          },
        })}
      </div>
      <ul className="research-dash-hypothesis-tree">
        {root ? renderNode(root, 0) : tree.nodes.map((n) => renderNode(n, 0))}
      </ul>
    </div>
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

  if (argCount === 0 && uncertaintyCount === 0) {
    return (
      <EmptyState
        title="No anatomy data"
        desc="Toulmin arguments and uncertainty signals were not extracted for this report."
      />
    );
  }

  return (
    <div className="research-dash-anatomy">
      <div className="research-dash-anatomy-summary">
        <div className="research-dash-anatomy-stat">
          <span className="research-dash-anatomy-stat-value">{argCount}</span>
          <span className="research-dash-anatomy-stat-label">
            Toulmin arguments extracted
          </span>
        </div>
        <div className="research-dash-anatomy-stat">
          <span className="research-dash-anatomy-stat-value">
            {uncertaintyCount}
          </span>
          <span className="research-dash-anatomy-stat-label">
            Uncertainty signals detected
          </span>
        </div>
      </div>

      {evidenceErrors && evidenceErrors.length > 0 && (
        <div className="research-dash-anatomy-warnings">
          <h4>Extraction Issues</h4>
          <ul>
            {evidenceErrors.slice(0, 5).map((err: string, i: number) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="research-dash-anatomy-hint">
        Use the <strong>Arguments</strong> tab or run{" "}
        <code>brain-get-argument-chain</code> with a claim ID to see the full
        Toulmin structure (datum, warrant, backing, qualifier, rebuttal) and
        uncertainty analysis.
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
        title="No arguments extracted"
        desc="No Toulmin arguments were found in this report's sources."
      />
    );
  }

  return (
    <div className="research-dash-arguments">
      <div className="research-dash-arguments-summary">
        <strong>{argCount}</strong> Toulmin arguments were extracted from this
        report's sources.
      </div>
      <div className="research-dash-arguments-hint">
        Each argument includes a six-tuple structure: <strong>claim</strong>,{" "}
        <strong>datum</strong> (evidence),
        <strong> warrant</strong> (logical bridge), <strong>backing</strong>{" "}
        (foundation),
        <strong> qualifier</strong> (strength modifier), and{" "}
        <strong>rebuttal</strong> (exceptions). Arguments are classified by type
        (deductive/inductive/abductive/analogical) and modality
        (definitive/probable/possible/speculative).
      </div>
      <div className="research-dash-arguments-action">
        Ask the AI agent:{" "}
        <em>"Show me the arguments for claim about [topic]"</em> or use the{" "}
        <code>brain-get-arguments</code> tool to query by claim or item ID.
      </div>
    </div>
  );
}

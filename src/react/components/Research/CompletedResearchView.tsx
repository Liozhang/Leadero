/**
 * CompletedResearchView — Shows a completed research report.
 * Tab bar: Report | References.
 * Actions: Copy, Export Markdown, Open Collection, Delete.
 *
 * Bibliography entries with itemId are rendered as clickable links
 * that open Zotero items via bridge. All evidence types are included.
 *
 * 五个 tab 内容渲染器在 CompletedResearchTabs.tsx；本文件只做
 * 页头/tab 切换/动作区组装。
 */

import React, { useState } from "react";
import { getString } from "../../utils/locale";
import { formatDateTime } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { Badge } from "@/components/ui/Badge";
import type { ResearchSessionSummary } from "../../atoms/researchWindow";
import { researchRequest } from "./researchRequest";
import Button from "@/components/ui/button";
import { TabBar } from "@/components/ui/tabs";
import ConfirmButton from "@/components/ui/ConfirmButton";
import {
  renderReportTab,
  renderBibliographyTab,
  renderEvidenceMapTab,
  renderAnatomyTab,
  renderArgumentsTab,
} from "./CompletedResearchTabs";

/** UX-L19: 报告 warnings 默认最多展示条数，超出可展开。 */
const MAX_VISIBLE_WARNINGS = 10;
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
        Zotero.debug("[Leadero] CompletedResearchView addToFollowing: " + e);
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

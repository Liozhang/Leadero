/**
 * CompletedResearchTabs — CompletedResearchView 的五个 tab 内容渲染器。
 *
 * Report（段落级证据徽章分节）/ Bibliography（zotero 链接协议白名单）/
 * Evidence Map（bibliography → EvidenceMapTab 适配）/ Anatomy / Arguments。
 * 从 CompletedResearchView.tsx 拆出（2026-08-22 组件复杂度整理批），逐字保留。
 *
 * @module react/components/Research/CompletedResearchTabs
 */

import React from "react";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import { getString } from "../../utils/locale";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/button";
import type {
  ResearchReport,
  BibliographyEntry,
} from "../../../core/research/types";
import { EvidenceMapTab, type EvidenceMapEntry } from "./EvidenceMapTab";
import { FileTextIconSvg } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";

export function renderReportTab(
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

export function renderBibliographyTab(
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
export function renderEvidenceMapTab(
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
export function renderAnatomyTab(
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
export function renderArgumentsTab(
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

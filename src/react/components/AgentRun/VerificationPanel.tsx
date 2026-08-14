/**
 * VerificationPanel — structured rendering of AgentVerifier results.
 *
 * Replaces reliance on the appended text banners: renders which verification
 * layers ran (citations / claims / metadata), their pass-vs-flagged counts,
 * degradation reasons, and MetadataVerifier mismatch details as a collapsible
 * panel under the assistant message.
 *
 * Data source: ChatMessageMetadata.verificationReport / metadataMismatches,
 * persisted by sendMessage.ts (saveAssistantResult + regenerate paths).
 *
 * @module react/components/AgentRun/VerificationPanel
 */

import React, { useState } from "react";
import {
  ShieldCheckIconSvg,
  AlertCircleIconSvg,
  ChevronDownIconSvg,
  ChevronRightIconSvg,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import type { ChatMessageMetadata } from "../../../types/chat";

type LayerStatus = "clean" | "flagged" | "skipped";

interface VerificationPanelProps {
  report?: ChatMessageMetadata["verificationReport"];
  mismatches?: ChatMessageMetadata["metadataMismatches"];
}

interface LayerRow {
  key: "citation" | "claim" | "metadata";
  label: string;
  status: LayerStatus;
  detail: string;
}

function citationStatus(
  r: NonNullable<VerificationPanelProps["report"]>,
): LayerStatus {
  if (!r.citation?.ran) return "skipped";
  return r.citation.flagged > 0 ? "flagged" : "clean";
}

function claimStatus(
  r: NonNullable<VerificationPanelProps["report"]>,
): LayerStatus {
  if (!r.claim?.ran) return "skipped";
  return r.claim.flagged > 0 ? "flagged" : "clean";
}

function metadataStatus(
  r: NonNullable<VerificationPanelProps["report"]>,
  mismatchCount: number,
): LayerStatus {
  if (!r.metadata?.ran) return "skipped";
  return mismatchCount > 0 ? "flagged" : "clean";
}

const STATUS_DOT: Record<LayerStatus, string> = {
  clean: "bg-[color:var(--accent-green)]",
  flagged: "bg-[color:var(--accent-red)]",
  skipped: "bg-[color:var(--fill-tertiary)]",
};

const MAX_MISMATCH_ROWS = 5;

export function VerificationPanel({
  report,
  mismatches,
}: VerificationPanelProps) {
  // Default expanded when the report has issues (flagged citations/claims,
  // metadata mismatches, or degradation) so errors aren't hidden behind the
  // collapsed header; collapsed when everything is clean.
  const [open, setOpen] = useState(() => {
    const flaggedTotal =
      (report?.citation?.flagged ?? 0) +
      (report?.claim?.flagged ?? 0) +
      (mismatches?.length ?? 0);
    return flaggedTotal > 0 || (report?.degraded?.length ?? 0) > 0;
  });

  // Nothing renderable: no report at all, or a report whose every layer is
  // absent (e.g. { ran: false }) with no mismatch details — a header-only
  // panel with an empty body would be noise.
  const hasAnyLayer = !!(report?.citation || report?.claim || report?.metadata);
  if (!hasAnyLayer && !report?.degraded?.length && !mismatches?.length) {
    return null;
  }

  const mismatchCount = mismatches?.length ?? 0;
  const rows: LayerRow[] = [];
  if (report) {
    if (report.citation) {
      rows.push({
        key: "citation",
        label: getString("verification-layer-citation"),
        status: citationStatus(report),
        detail: report.citation.ran
          ? getString("verification-citation-stat", {
              valid: report.citation.valid,
              total: report.citation.total,
            })
          : getString("verification-status-skipped"),
      });
    }
    if (report.claim) {
      rows.push({
        key: "claim",
        label: getString("verification-layer-claim"),
        status: claimStatus(report),
        detail: report.claim.ran
          ? getString("verification-claim-stat", {
              verified: report.claim.verified,
              total: report.claim.total,
            }) +
            (report.claim.embeddingUsed
              ? ` · ${getString("verification-claim-semantic")}`
              : "")
          : getString("verification-status-skipped"),
      });
    }
    if (report.metadata) {
      rows.push({
        key: "metadata",
        label: getString("verification-layer-metadata"),
        status: metadataStatus(report, mismatchCount),
        detail: report.metadata.ran
          ? mismatchCount > 0
            ? getString("verification-metadata-flagged", {
                count: mismatchCount,
              })
            : getString("verification-metadata-clean")
          : getString("verification-status-skipped"),
      });
    }
  }

  const flaggedTotal =
    (report?.citation?.flagged ?? 0) +
    (report?.claim?.flagged ?? 0) +
    mismatchCount;
  const hasIssues = flaggedTotal > 0 || (report?.degraded?.length ?? 0) > 0;
  // "not run" beats "clean" when every layer was skipped / short-circuited.
  const ranCount = rows.filter((r) => r.status !== "skipped").length;
  const ranAny = ranCount > 0;
  // When some layers were skipped, show how many actually ran instead of
  // misleadingly saying "all layers passed".
  const summaryText = !ranAny
    ? getString("verification-panel-notrun")
    : hasIssues
      ? getString("verification-panel-flagged", { count: flaggedTotal })
      : ranCount < rows.length
        ? getString("verification-panel-partial", {
            ran: ranCount,
            total: rows.length,
          })
        : getString("verification-panel-clean");

  return (
    <div className="leadero-verification-panel mt-[var(--space-1)] rounded-[var(--radius-md)] border border-[color:var(--fill-quinary)] bg-[color:var(--fill-senary)] text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)] overflow-hidden">
      <Button
        variant="ghost"
        className="flex w-full items-center justify-start gap-[var(--space-1)] rounded-none px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-2xs)] font-[var(--font-weight-normal)] hover:bg-[color:var(--fill-quinary)]"
        onClick={() => setOpen((v) => !v)}
        ariaLabel={getString("verification-panel-title")}
        title={
          ranAny && !hasIssues
            ? getString("verification-panel-clean-tooltip")
            : undefined
        }
      >
        {open ? (
          <ChevronDownIconSvg size={ICON.xs} className="shrink-0 opacity-70" />
        ) : (
          <ChevronRightIconSvg size={ICON.xs} className="shrink-0 opacity-70" />
        )}
        {hasIssues ? (
          <AlertCircleIconSvg
            size={ICON.xs}
            className="shrink-0 text-[color:var(--accent-red-strong)]"
          />
        ) : ranAny ? (
          <ShieldCheckIconSvg
            size={ICON.xs}
            className="shrink-0 text-[color:var(--accent-green-dark)]"
          />
        ) : (
          <ShieldCheckIconSvg size={ICON.xs} className="shrink-0 opacity-50" />
        )}
        <span className="font-[var(--font-weight-semibold)]">
          {getString("verification-panel-title")}
        </span>
        <span className="ml-auto opacity-80">{summaryText}</span>
      </Button>

      {open && (
        <div className="px-[var(--space-2)] pb-[var(--space-2)] pt-[var(--space-0-5)] space-y-[var(--space-1)]">
          {rows.map((row) => (
            <div
              key={row.key}
              className="flex items-center gap-[var(--space-1)]"
            >
              <span
                className={`inline-block h-[6px] w-[6px] shrink-0 rounded-full ${STATUS_DOT[row.status]}`}
              />
              <span className="min-w-[4.5em] font-[var(--font-weight-semibold)]">
                {row.label}
              </span>
              <span className="opacity-85">{row.detail}</span>
            </div>
          ))}

          {report?.degraded?.length ? (
            <div className="pt-[var(--space-0-5)] text-[color:var(--accent-yellow-text)]">
              <div className="font-[var(--font-weight-semibold)]">
                {getString("verification-degraded-title")}
              </div>
              {report.degraded.slice(0, 4).map((reason, i) => (
                <div key={i} className="opacity-90">
                  · {reason}
                </div>
              ))}
            </div>
          ) : null}

          {mismatches?.length ? (
            <div className="pt-[var(--space-0-5)]">
              <div className="font-[var(--font-weight-semibold)] text-[color:var(--accent-red-strong)]">
                {getString("verification-mismatch-title")}
              </div>
              {mismatches.slice(0, MAX_MISMATCH_ROWS).map((m, i) => (
                <div key={i} className="opacity-90 break-words">
                  ·{" "}
                  {getString("verification-mismatch-line", {
                    field: m.field,
                    ai: m.aiSaid,
                    actual: m.zoteroSays,
                  })}
                </div>
              ))}
              {mismatches.length > MAX_MISMATCH_ROWS && (
                <div className="opacity-70">
                  {getString("verification-mismatch-more", {
                    count: mismatches.length - MAX_MISMATCH_ROWS,
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

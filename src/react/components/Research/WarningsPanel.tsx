/**
 * WarningsPanel — shared collapsible warnings panel for Active + Completed
 * research views.
 *
 * One-line summary row (⚠ + count + chevron), collapsed by default — the
 * warnings are ancillary metadata and must not crowd out the report body.
 * Each warning string is parsed by warningDisplay.parseResearchWarning so
 * machine-format templates render as localized, structured text; anything
 * unrecognized renders verbatim.
 *
 * @module react/components/Research/WarningsPanel
 */

import React, { useState } from "react";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import {
  parseResearchWarning,
  KNOWN_FINDING_TYPES,
  type ParsedWarning,
  type WarningSeverity,
  type RevisionInstructionView,
} from "./warningDisplay";

/** Severity → text color class (§23.4: data color lives on text only). */
const SEV_CLASS: Record<WarningSeverity, string> = {
  critical: "research-warning-sev-critical",
  major: "research-warning-sev-major",
  minor: "research-warning-sev-minor",
};

function findingTypeLabel(type: string): string {
  return (KNOWN_FINDING_TYPES as readonly string[]).includes(type)
    ? getString(`research-warning-type-${type}`)
    : type;
}

function actionLabel(action: string): string {
  return action
    ? getString(`research-warning-action-${action}`)
    : getString("research-warning-action-general");
}

function RevisionInstruction({
  instr,
}: {
  instr: RevisionInstructionView;
}): React.ReactElement {
  return (
    <li>
      <span className={`${SEV_CLASS[instr.severity]} research-warning-type`}>
        {getString(`research-warning-sev-${instr.severity}`)}
      </span>{" "}
      {instr.location} — {instr.finding}
      {instr.action && (
        <div className="research-warning-action">
          {instr.detail
            ? getString("research-warning-revision-action", {
                action: actionLabel(instr.action),
                detail: instr.detail,
              })
            : getString("research-warning-revision-action-plain", {
                action: actionLabel(instr.action),
              })}
        </div>
      )}
    </li>
  );
}

function WarningItem({ parsed }: { parsed: ParsedWarning }): React.ReactElement {
  switch (parsed.kind) {
    case "crosssoul-summary":
      return (
        <span className={SEV_CLASS[parsed.severity]}>
          {getString(`research-warning-crosssoul-${parsed.severity}`, {
            count: parsed.count,
          })}
        </span>
      );
    case "crosssoul-finding":
      return (
        <>
          <span className="research-warning-type">
            {findingTypeLabel(parsed.type)}
          </span>{" "}
          {parsed.location} — {parsed.detail}
        </>
      );
    case "crosssoul-reject":
      return (
        <span className={SEV_CLASS.critical}>
          {getString("research-warning-crosssoul-reject")}
        </span>
      );
    case "retracted":
      return (
        <span className={SEV_CLASS.major}>
          {getString("research-warning-retracted", { count: parsed.count })}
        </span>
      );
    case "coverage":
      return (
        <>
          {getString("research-warning-coverage", {
            covered: parsed.covered,
            total: parsed.total,
            ratio: parsed.ratio,
            threshold: parsed.threshold,
          })}
        </>
      );
    case "epistemic":
      return (
        <>
          <span className={SEV_CLASS.major}>
            {getString("research-warning-epistemic", { count: parsed.count })}
          </span>
          {parsed.claims.length > 0 && (
            <ul className="research-warning-sublist">
              {parsed.claims.map((c, i) => (
                <li key={i}>
                  {getString("research-warning-epistemic-claim", {
                    claimId: c.claimId,
                    score: c.score,
                    signals: c.signals,
                  })}
                </li>
              ))}
            </ul>
          )}
        </>
      );
    case "revision":
      return (
        <>
          <div className="research-warning-type">
            {getString(
              parsed.assessment === "reject"
                ? "research-warning-revision-title-reject"
                : "research-warning-revision-title-revise",
            )}
          </div>
          <div>
            {getString("research-warning-revision-summary", {
              critical: parsed.counts.critical,
              major: parsed.counts.major,
              minor: parsed.counts.minor,
            })}
          </div>
          {parsed.instructions.length > 0 && (
            <ul className="research-warning-sublist">
              {parsed.instructions.map((instr, i) => (
                <RevisionInstruction key={i} instr={instr} />
              ))}
            </ul>
          )}
        </>
      );
    case "raw":
    default:
      return <>{parsed.text}</>;
  }
}

export function WarningsPanel({
  warnings,
}: {
  warnings: string[];
}): React.ReactElement | null {
  const [expanded, setExpanded] = useState(false);
  if (!warnings || warnings.length === 0) return null;
  return (
    <div className="research-dash-warnings">
      <Button
        variant="ghost"
        size="sm"
        className="research-dash-warnings-toggle"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <span className="research-dash-warnings-icon" aria-hidden="true">
          {"\u26A0"}
        </span>
        {getString("research-warnings-title", { count: warnings.length })}
        <span className="research-dash-warnings-chevron">
          {expanded ? "\u25B2" : "\u25BC"}
        </span>
      </Button>
      {expanded && (
        <ul className="research-dash-warnings-list">
          {warnings.map((w, i) => (
            <li key={i}>
              <WarningItem parsed={parseResearchWarning(w)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * DetailPanel — Right metadata panel: timestamps, parameters preview, version history.
 * Loads item + versions in parallel, shows loading skeleton during fetch.
 */

import React, { useState, useEffect } from "react";
import { useSetAtom } from "jotai";
import { bridgeRequest } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { addToastAtom } from "../../atoms/chat";
import type {
  Protocol,
  Pipeline,
  ProtocolVersion,
  PipelineVersion,
} from "../../../core/protocol/types";
import type { SelectionType } from "./Sidebar";

interface Props {
  selection: SelectionType;
  /** Bumped by parent after a save to trigger reload without remount. */
  refreshNonce?: number;
}

type LoadState = "idle" | "loading" | "ready" | "not-found";

type DetailItem = Protocol | Pipeline;
type DetailVersion = ProtocolVersion | PipelineVersion;

export default function DetailPanel({ selection, refreshNonce }: Props) {
  const [item, setItem] = useState<DetailItem | null>(null);
  const [versions, setVersions] = useState<DetailVersion[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const addToast = useSetAtom(addToastAtom);

  useEffect(() => {
    if (!selection) {
      setItem(null);
      setVersions([]);
      setLoadState("idle");
      return;
    }
    let cancelled = false;
    // Reset immediately on selection change so stale data does not leak through.
    setItem(null);
    setVersions([]);
    setLoadState("loading");

    const method =
      selection.kind === "protocol" ? "protocol.get" : "pipeline.get";
    const versionMethod =
      selection.kind === "protocol" ? "protocol.versions" : "pipeline.versions";

    Promise.all([
      bridgeRequest<DetailItem>(method, { id: selection.id }).catch(() => {
        if (!cancelled) {
          addToast({
            message: getString("pipeline-detail-load-failed"),
            severity: "error",
          });
        }
        return null;
      }),
      bridgeRequest<DetailVersion[]>(versionMethod, { id: selection.id }).catch(
        () => [],
      ),
    ]).then(([itemResult, versionsResult]) => {
      if (cancelled) return;
      setItem(itemResult);
      setVersions(Array.isArray(versionsResult) ? versionsResult : []);
      setLoadState(itemResult ? "ready" : "not-found");
    });

    return () => {
      cancelled = true;
    };
  }, [selection, refreshNonce]);

  return (
    <aside className="pipeline-dash-detail">
      {loadState === "idle" && (
        <div className="pipeline-empty">
          {getString("pipeline-detail-select-prompt")}
        </div>
      )}
      {loadState === "loading" && (
        <div className="common-loading">{getString("common-loading")}</div>
      )}
      {loadState === "not-found" && (
        <div className="pipeline-error">
          {getString("pipeline-detail-not-found")}
        </div>
      )}
      {loadState === "ready" && item && (
        <>
          <h3 className="pipeline-detail-title">
            {getString("pipeline-detail-title")}
          </h3>
          <div className="pipeline-detail-meta">
            <div>
              {getString("pipeline-detail-created")}:{" "}
              {new Date(item.createdAt).toLocaleDateString()}
            </div>
            <div>
              {getString("pipeline-detail-updated")}:{" "}
              {new Date(item.updatedAt).toLocaleDateString()}
            </div>
            <div>
              {getString("pipeline-detail-executions")}:{" "}
              {item.executionCount ?? 0}
            </div>
          </div>

          {selection?.kind === "protocol" &&
            "parameters" in item &&
            item.parameters && (
              <div>
                <div className="pipeline-detail-section-label">
                  {getString("pipeline-section-parameters")}
                </div>
                <pre className="pipeline-detail-params">
                  {JSON.stringify(item.parameters, null, 2)}
                </pre>
              </div>
            )}

          <div>
            <div className="pipeline-detail-section-label">
              {getString("pipeline-detail-version-history")}
            </div>
            {versions.length === 0 ? (
              <div className="pipeline-empty">
                {getString("pipeline-detail-no-versions")}
              </div>
            ) : (
              versions.map((v) => (
                <div key={v.id} className="pipeline-version-item">
                  v{v.version} · {new Date(v.createdAt).toLocaleDateString()}
                  {v.changeSummary && (
                    <div className="pipeline-version-summary">
                      {v.changeSummary}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}

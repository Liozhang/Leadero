/**
 * DetailPanel — 右侧: 元数据 + 引用关系区 + 版本历史。
 * 关系数据由父组件从全量 pipelines 派生传入（reverseRefs / protocolNameById），
 * 本组件不发额外请求。item + versions 仍按 selection 加载。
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
import type { ReverseRefs } from "./relationTree";

interface Props {
  selection: SelectionType;
  refreshNonce?: number;
  reverseRefs: ReverseRefs;
  protocolNameById: Map<string, string>;
}

type LoadState = "idle" | "loading" | "ready" | "not-found";

type DetailItem = Protocol | Pipeline;
type DetailVersion = ProtocolVersion | PipelineVersion;

export default function DetailPanel({
  selection,
  refreshNonce,
  reverseRefs,
  protocolNameById,
}: Props): React.ReactElement {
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
  }, [selection, refreshNonce, addToast]);

  /* ── 关系区数据（纯派生） ── */
  const refsIn =
    selection?.kind === "protocol" ? reverseRefs.get(selection.id) ?? [] : [];
  // 注意: 用 "markdownSource" in item（只 Pipeline 有）而非 "steps"（两者都有，不收窄类型）
  const refsOut =
    selection?.kind === "pipeline" && item && "markdownSource" in item
      ? item.steps
          .filter((s) => s.protocolId)
          .map((s) => ({
            stepOrder: s.order,
            name: s.protocolId ? protocolNameById.get(s.protocolId) : undefined,
          }))
      : [];

  return (
    <aside className="pipeline-dash-detail">
      {loadState === "idle" && (
        <div className="pipeline-empty">
          {getString("pipeline-detail-select-prompt")}
        </div>
      )}
      {loadState === "loading" && (
        <div className="pipeline-loading">
          <div className="leadero-spinner" />
          <span>{getString("common-loading")}</span>
        </div>
      )}
      {loadState === "not-found" && (
        <div className="pipeline-error">{getString("pipeline-detail-not-found")}</div>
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

          {/* 引用关系区 */}
          {selection?.kind === "protocol" && (
            <div className="pipeline-detail-relation">
              <div className="pipeline-detail-section-label">
                {getString("pipeline-detail-referenced-by")}
              </div>
              {refsIn.length === 0 ? (
                <div className="pipeline-empty">
                  {getString("pipeline-detail-not-referenced")}
                </div>
              ) : (
                refsIn.map((r) => (
                  <div key={`${r.pipelineId}-${r.stepOrder}`} className="pipeline-detail-relation-item">
                    {r.pipelineName}
                    <span className="pipeline-detail-relation-step">
                      {" "}{roman(r.stepOrder)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
          {selection?.kind === "pipeline" && (
            <div className="pipeline-detail-relation">
              <div className="pipeline-detail-section-label">
                {getString("pipeline-detail-includes-methods")}
              </div>
              {refsOut.length === 0 ? (
                <div className="pipeline-empty">
                  {getString("pipeline-detail-no-methods")}
                </div>
              ) : (
                refsOut.map((r) => (
                  <div key={r.stepOrder} className="pipeline-detail-relation-item">
                    {r.name ?? getString("pipeline-tree-deleted-method")}
                    <span className="pipeline-detail-relation-step">
                      {" "}{roman(r.stepOrder)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 参数预览（仅 protocol，保留现有行为） */}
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

          {/* 版本历史 */}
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

/** 罗马数字（与 PipelineEditor STEP_ROMAN 一致，>12 回退阿拉伯） */
const ROMAN = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ", "Ⅸ", "Ⅹ", "Ⅺ", "Ⅻ"];
function roman(n: number): string {
  return ROMAN[n - 1] ?? String(n);
}

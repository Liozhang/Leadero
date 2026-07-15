/**
 * PipelineDashboard — Root component for Methods window.
 *
 * 三栏布局: Sidebar（关系树+搜索+标签）+ Editor + DetailPanel（元数据+引用关系）。
 * 顶层并行拉全量 protocols + pipelines,派生 reverseRefs / protocolNameById,
 * 子组件全部走内存派生,无额外 Bridge 请求。
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useSetAtom } from "jotai";
import { bridgeRequest } from "../../utils/bridge";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { addToastAtom } from "../../atoms/chat";
import { ToastContainer } from "../Toast/ToastContainer";

import Sidebar, { type SelectionType } from "./Sidebar";
import ProtocolEditor from "./ProtocolEditor";
import PipelineEditor from "./PipelineEditor";
import DetailPanel from "./DetailPanel";
import EmptyState from "../ui/EmptyState";
import ErrorBoundary from "../ui/ErrorBoundary";
import Button from "../ui/Button";
import { buildReverseRefs } from "./relationTree";
import type { Protocol, Pipeline } from "../../../core/protocol/types";

export default function PipelineDashboard(): React.ReactElement {
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selection, setSelection] = useState<SelectionType>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const addToast = useSetAtom(addToastAtom);

  /* ── 并行加载全量 protocols + pipelines（部分失败不阻塞） ── */
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [protoRes, pipeRes] = await Promise.allSettled([
      bridgeRequest<Protocol[]>("protocol.list"),
      bridgeRequest<Pipeline[]>("pipeline.list"),
    ]);

    let protoFailed = false;
    let pipeFailed = false;

    if (protoRes.status === "fulfilled") {
      setProtocols(Array.isArray(protoRes.value) ? protoRes.value : []);
    } else {
      protoFailed = true;
      addToast({
        message: friendlyErrorMessage(
          protoRes.reason instanceof Error ? protoRes.reason.message : String(protoRes.reason),
        ),
        severity: "error",
      });
    }

    if (pipeRes.status === "fulfilled") {
      setPipelines(Array.isArray(pipeRes.value) ? pipeRes.value : []);
    } else {
      pipeFailed = true;
      addToast({
        message: friendlyErrorMessage(
          pipeRes.reason instanceof Error ? pipeRes.reason.message : String(pipeRes.reason),
        ),
        severity: "error",
      });
    }

    if (protoFailed && pipeFailed) {
      setError(getString("chat-error-generic"));
    }
    setLoading(false);
  }, [addToast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /* ── 派生: 反向引用表 + 方法名索引 ── */
  const reverseRefs = useMemo(() => buildReverseRefs(pipelines), [pipelines]);
  const protocolNameById = useMemo(
    () => new Map(protocols.map((p) => [p.id, p.name])),
    [protocols],
  );

  /* ── 本地刷新单项（保存后,无全量 reload） ── */
  const handleSaved = useCallback(
    (kind: "protocol" | "pipeline", id: string, changes: { updatedAt?: number; name?: string }) => {
      if (kind === "protocol") {
        setProtocols((prev) =>
          prev.map((p) => (p.id === id ? { ...p, ...changes } : p)),
        );
      } else {
        setPipelines((prev) =>
          prev.map((p) => (p.id === id ? { ...p, ...changes } : p)),
        );
      }
      setRefreshNonce((n) => n + 1);
    },
    [],
  );

  /* ── 新建（菜单选类型） ── */
  const handleNew = useCallback(
    async (kind: "protocol" | "pipeline") => {
      setError(null);
      try {
        let newId: string | null = null;
        if (kind === "protocol") {
          const created = await bridgeRequest<Protocol | null>("protocol.create", {
            name: getString("pipeline-default-protocol-name"),
            category: "custom",
            parameters: {},
            steps: [],
            sourceType: "manual",
          });
          newId = created?.id ?? null;
        } else {
          const pipelineName = getString("pipeline-default-pipeline-name");
          const created = await bridgeRequest<Pipeline | null>("pipeline.create", {
            name: pipelineName,
            markdownSource: `# ${pipelineName}\n\n## ${getString("pipeline-default-pipeline-steps-heading")}\n`,
            sourceType: "manual",
          });
          newId = created?.id ?? null;
        }
        if (newId) {
          await refresh();
          setSelection({ kind, id: newId });
        }
      } catch (e: any) {
        addToast({
          message: friendlyErrorMessage(toErrorMessage(e)),
          severity: "error",
        });
      }
    },
    [refresh, addToast],
  );

  return (
    <ErrorBoundary>
      <div className="pipeline-dash">
        <Sidebar
          protocols={protocols}
          pipelines={pipelines}
          selection={selection}
          onSelect={setSelection}
          loading={loading}
          onRefresh={refresh}
          onNew={handleNew}
        />

        <main className="pipeline-dash-main">
          {error && (
            <div className="pipeline-error-row">
              <div className="pipeline-error">{error}</div>
              <Button variant="outline" size="md" onClick={refresh}>
                {getString("btn-retry")}
              </Button>
            </div>
          )}

          {!error && !selection && (
            <EmptyState
              title={getString("pipeline-dashboard-empty-title")}
              desc={getString("pipeline-dashboard-empty-desc")}
            />
          )}

          {selection?.kind === "protocol" && (
            <ProtocolEditor
              protocolId={selection.id}
              onSave={(changes) => handleSaved("protocol", selection.id, changes)}
            />
          )}

          {selection?.kind === "pipeline" && (
            <PipelineEditor
              pipelineId={selection.id}
              protocolNameById={protocolNameById}
              onSave={(changes) => handleSaved("pipeline", selection.id, changes)}
            />
          )}
        </main>

        <DetailPanel
          selection={selection}
          refreshNonce={refreshNonce}
          reverseRefs={reverseRefs}
          protocolNameById={protocolNameById}
        />

        <ToastContainer />
      </div>
    </ErrorBoundary>
  );
}

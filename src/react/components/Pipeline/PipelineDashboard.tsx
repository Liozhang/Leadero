/**
 * PipelineDashboard — Root component for Methods window.
 *
 * Three-pane layout: Sidebar (left) + editor area (center) + DetailPanel (right).
 * Sidebar: section tabs (Protocol/Pipeline/Template), item list grouped by category.
 * Center: ProtocolEditor or PipelineEditor depending on selection.
 * Right: DetailPanel with metadata (stub for Tasks 13-14).
 *
 * Uses bridgeRequest for all backend communication (unwraps { success, data, error }).
 * Follows the same pattern as ResearchDashboard.
 */

import React, { useState, useEffect, useCallback } from "react";
import { useSetAtom } from "jotai";
import { bridgeRequest } from "../../utils/bridge";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { addToastAtom } from "../../atoms/chat";
import { ToastContainer } from "../Toast/ToastContainer";

import Sidebar, { type SidebarSection, type SelectionType } from "./Sidebar";
import ProtocolEditor from "./ProtocolEditor";
import PipelineEditor from "./PipelineEditor";
import DetailPanel from "./DetailPanel";
import EmptyState from "../ui/EmptyState";
import ErrorBoundary from "../ui/ErrorBoundary";
import type { Protocol, Pipeline } from "../../../core/protocol/types";

/* ── Item shape expected from bridge handlers ── */
interface ListItem {
  id: string;
  name: string;
  category?: string;
  updatedAt?: number;
}

/* ── Main Component ── */

export default function PipelineDashboard(): React.ReactElement {
  const [section, setSection] = useState<SidebarSection>("protocol");
  const [selection, setSelection] = useState<SelectionType>(null);
  const [protocols, setProtocols] = useState<ListItem[]>([]);
  const [pipelines, setPipelines] = useState<ListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const addToast = useSetAtom(addToastAtom);

  /* ── Load items for the active section ── */
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === "protocol") {
        const result = await bridgeRequest<ListItem[]>("protocol.list");
        setProtocols(Array.isArray(result) ? result : []);
      } else if (section === "pipeline") {
        const result = await bridgeRequest<ListItem[]>("pipeline.list");
        setPipelines(Array.isArray(result) ? result : []);
      }
    } catch (e: any) {
      setError(e?.message ?? getString("chat-error-generic"));
      addToast({
        message: friendlyErrorMessage(
          e instanceof Error ? e.message : String(e),
        ),
        severity: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [section, addToast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /* ── Section change: reset selection ── */
  const handleSectionChange = useCallback((s: SidebarSection) => {
    setSection(s);
    setSelection(null);
  }, []);

  /* ── Local refresh after save: update single list item + bump DetailPanel ── */
  const handleSaved = useCallback(
    (kind: "protocol" | "pipeline", id: string, changes: Partial<ListItem>) => {
      if (kind === "protocol") {
        setProtocols((prev) =>
          prev.map((p) => (p.id === id ? { ...p, ...changes } : p)),
        );
      } else if (kind === "pipeline") {
        setPipelines((prev) =>
          prev.map((p) => (p.id === id ? { ...p, ...changes } : p)),
        );
      }
      setRefreshNonce((n) => n + 1);
    },
    [],
  );

  /* ── Create new item (Protocol/Pipeline) ── */
  const handleNew = useCallback(async () => {
    setError(null);
    try {
      let newId: string | null = null;
      if (section === "protocol") {
        const created = await bridgeRequest<Protocol | null>(
          "protocol.create",
          {
            name: getString("pipeline-default-protocol-name"),
            category: "custom",
            parameters: {},
            steps: [],
            sourceType: "manual",
          },
        );
        newId = created?.id ?? null;
      } else if (section === "pipeline") {
        const pipelineName = getString("pipeline-default-pipeline-name");
        const created = await bridgeRequest<Pipeline | null>(
          "pipeline.create",
          {
            name: pipelineName,
            markdownSource: `# ${pipelineName}\n\n## ${getString("pipeline-default-pipeline-steps-heading")}\n`,
            sourceType: "manual",
          },
        );
        newId = created?.id ?? null;
      } else {
        return; // template section: Phase 3
      }
      if (newId) {
        await refresh();
        setSelection({ kind: section, id: newId });
      }
    } catch (e: any) {
      setError(e?.message ?? getString("chat-error-generic"));
      addToast({
        message: friendlyErrorMessage(
          e instanceof Error ? e.message : String(e),
        ),
        severity: "error",
      });
    }
  }, [section, refresh, addToast]);

  return (
    <ErrorBoundary>
      <div className="pipeline-dash">
        {/* Left: Sidebar */}
        <Sidebar
          section={section}
          onSectionChange={handleSectionChange}
          protocols={protocols}
          pipelines={pipelines}
          selection={selection}
          onSelect={setSelection}
          loading={loading}
          onRefresh={refresh}
          onNew={handleNew}
        />

        {/* Center: Editor area */}
        <main className="pipeline-dash-main">
          {error && <div className="pipeline-error">{error}</div>}

          {!selection && (
            <EmptyState
              title={getString("pipeline-dashboard-empty-title")}
              desc={getString("pipeline-dashboard-empty-desc")}
            />
          )}

          {selection?.kind === "protocol" && (
            <ProtocolEditor
              protocolId={selection.id}
              onSave={(changes) =>
                handleSaved("protocol", selection.id, changes)
              }
            />
          )}

          {selection?.kind === "pipeline" && (
            <PipelineEditor
              pipelineId={selection.id}
              onSave={(changes) =>
                handleSaved("pipeline", selection.id, changes)
              }
            />
          )}
        </main>

        {/* Right: DetailPanel — refreshNonce triggers reload after save */}
        <DetailPanel selection={selection} refreshNonce={refreshNonce} />

        {/* Toast notifications */}
        <ToastContainer />
      </div>
    </ErrorBoundary>
  );
}

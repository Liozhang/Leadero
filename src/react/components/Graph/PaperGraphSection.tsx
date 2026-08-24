/**
 * PaperGraphSection — Citation graph for item pane section.
 *
 * Runs in main XUL window (not iframe). Uses useLeaderoAPI() directly.
 * Compact mode for small section body.
 */

import React, { useEffect, useState, useCallback, useRef } from "react";
import { getString } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { useLeaderoAPI } from "../../hooks/useLeaderoAPI";
import PaperGraph from "../Brain/PaperGraph";
import Spinner from "@/components/ui/Spinner";
import Button from "@/components/ui/button";
import type { PaperGraphData } from "../../../core/citation/CitationGraphBuilder";
import { safeDebug } from "../../../utils/logger";

type Status = "idle" | "building" | "done" | "error";

interface Props {
  itemId: number;
}

export function PaperGraphSection({ itemId }: Props) {
  const api = useLeaderoAPI();
  const [status, setStatus] = useState<Status>("idle");
  const [graphData, setGraphData] = useState<PaperGraphData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const versionRef = useRef(0);

  const buildGraph = useCallback(
    async (id: number, version: number) => {
      if (!api?.citation) return;
      setStatus("building");
      setError(null);
      try {
        const data = await api.citation.buildGraph(id, 2);
        // Discard if a newer request was started while we waited
        if (versionRef.current !== version) return;
        setGraphData(data);
        setStatus("done");
      } catch (e: any) {
        if (versionRef.current !== version) return;
        setError(toErrorMessage(e));
        setStatus("error");
      }
    },
    [api],
  );

  useEffect(() => {
    const version = ++versionRef.current;
    buildGraph(itemId, version);
  }, [itemId, buildGraph]);

  const handleNodeClick = useCallback((nodeId: number) => {
    try {
      const pane = Zotero.getActiveZoteroPane();
      if (pane) pane.selectItem(nodeId);
    } catch (e) {
      safeDebug("[Leadero] PaperGraphSection: " + e);
      /* no active pane */
    }
  }, []);

  const handleNodeDoubleClick = useCallback(
    (nodeId: number) => {
      const version = ++versionRef.current;
      buildGraph(nodeId, version);
    },
    [buildGraph],
  );

  const handleRetry = useCallback(() => {
    const version = ++versionRef.current;
    buildGraph(itemId, version);
  }, [itemId, buildGraph]);

  if (status === "idle" || status === "building") {
    return (
      <div className="leadero-pg-section-loading">
        <Spinner size={16} />
        <span>{getString("paper-graph-building")}</span>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="leadero-pg-section-error">
        <span>{error}</span>
        <Button variant="outline" size="sm" onClick={handleRetry}>
          {getString("btn-retry")}
        </Button>
      </div>
    );
  }

  if (!graphData || graphData.nodes.length === 0) {
    return (
      <div className="leadero-pg-section-empty">
        {getString("paper-graph-no-relations")}
      </div>
    );
  }

  return (
    <div className="leadero-pg-section-root">
      <div className="leadero-pg-section-toolbar">
        <span className="leadero-pg-section-info">
          {graphData.nodes.length} papers &middot; {graphData.edges.length}{" "}
          edges
        </span>
      </div>
      <PaperGraph
        nodes={graphData.nodes}
        edges={graphData.edges}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        compact
      />
    </div>
  );
}

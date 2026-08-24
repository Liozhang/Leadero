import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { toErrorMessage } from "../../../utils/error";
import Button from "@/components/ui/button";
import { TabBar } from "@/components/ui/tabs";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { Checkbox } from "@/components/ui/checkbox";
import { PlayFillIconSvg, StopCircleIconSvg } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { Progress } from "@/components/ui/progress";
import {
  brainRequest,
  type BrainStats,
  type ExtractionMode,
  type ExtractionProgress,
  type ExtractionResult,
  type ExtractionStatus,
} from "../shared";
import { safeDebug } from "../../../../utils/logger";

/** Extraction control panel: pick scope, start/cancel, observe progress. */
export function ExtractionPanel({
  stats,
  status,
  progress,
  result,
  onSetStatus,
  onSetProgress,
  onSetResult,
}: {
  stats: BrainStats;
  status: ExtractionStatus;
  progress: ExtractionProgress;
  result: ExtractionResult | null;
  onSetStatus: (s: ExtractionStatus) => void;
  onSetProgress: (p: ExtractionProgress) => void;
  onSetResult: (
    r: { processed: number; failed: number; newConcepts: number } | null,
  ) => void;
}): React.ReactElement {
  const [mode, setMode] = useState<ExtractionMode>("all");
  const [collections, setCollections] = useState<
    Array<{
      id: number;
      name: string;
      itemCount: number;
      parentId: number | null;
      unprocessed?: number;
    }>
  >([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [extractionError, setExtractionError] = useState("");
  const prevStatusRef = useRef<string>(status);

  const loadCollections = useCallback(async () => {
    try {
      const cols = await brainRequest<
        Array<{
          id: number;
          name: string;
          itemCount: number;
          parentId: number | null;
        }>
      >("brain.getCollections");
      if (!cols) return;

      // Single batch query instead of N+1 individual calls
      const statsMap = await brainRequest<
        Record<
          number,
          { total: number; processed: number; unprocessed: number }
        >
      >("brain.getBatchCollectionStats", { collections: cols });
      const enriched = cols.map((c) => ({
        ...c,
        unprocessed: statsMap?.[c.id]?.unprocessed ?? 0,
      }));
      setCollections(enriched.filter((c) => c.itemCount > 0));
    } catch (e: any) {
      setExtractionError(
        getString("brain-extraction-load-failed", {
          message: toErrorMessage(e),
        }),
      );
    }
  }, []);

  // Load collections on mount
  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  // Refresh collection stats when extraction transitions to 'complete'
  useEffect(() => {
    if (status === "complete" && prevStatusRef.current !== "complete") {
      loadCollections();
    }
    prevStatusRef.current = status;
  }, [status, loadCollections]);

  const toggleCollection = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStart = async () => {
    onSetProgress({ done: 0, total: 0 });
    onSetResult(null);
    setExtractionError("");
    onSetStatus("running");

    try {
      if (mode === "collections") {
        if (selectedIds.size === 0) {
          onSetStatus("idle");
          return;
        }
        await brainRequest("brain.startExtraction", {
          collectionIds: Array.from(selectedIds),
          skipProcessed: true,
        });
      } else if (mode === "unprocessed") {
        await brainRequest("brain.startExtraction", { skipProcessed: true });
      } else {
        await brainRequest("brain.startExtraction", {
          skipProcessed: false,
          force: true,
        });
      }
    } catch (e: any) {
      onSetStatus("idle");
      const msg = e?.message || "";
      if (msg === "brain.notEnabled") {
        setExtractionError(getString("brain-extraction-not-enabled"));
      } else if (msg === "brain.alreadyExtracting") {
        setExtractionError(getString("brain-extraction-already-running"));
      } else if (msg === "brain.queueBusy") {
        setExtractionError(getString("brain-extraction-queue-busy"));
      } else if (msg === "brain.noAgentModel") {
        setExtractionError(getString("brain-extraction-no-agent-model"));
      } else {
        setExtractionError(
          getString("brain-extraction-error", { message: msg || String(e) }),
        );
      }
    }
  };

  const handleCancel = async () => {
    try {
      await brainRequest("brain.cancelExtraction");
    } catch (e) {
      safeDebug("[Leadero] ExtractionPanel: " + e);
      setExtractionError(getString("brain-extraction-cancel-failed"));
    }
  };

  const unprocessedCount = stats.totalLibraryItems - stats.processedItems;

  const isRunning = status === "running";

  return (
    <div className="leadero-brain-extraction-panel">
      {extractionError && (
        <ErrorBanner
          message={extractionError}
          onDismiss={() => setExtractionError("")}
        />
      )}
      <div className="leadero-brain-extraction-header">
        <h3>{getString("brain-extraction-title")}</h3>
        {stats.totalLibraryItems > 0 && (
          <span className="leadero-brain-extraction-header-meta">
            {getString("brain-extraction-processed-ratio", {
              processed: stats.processedItems,
              total: stats.totalLibraryItems,
            })}
          </span>
        )}
      </div>

      <div className="leadero-brain-extraction-controls">
        {/* 模式分段器：Hub 控制面唯一形态 TabBar pill（原自绘 radio 胶囊，
            spec v1.8 收编的最后一处）；count 并入 label 小字 */}
        <TabBar
          activeId={mode}
          onChange={(id) => setMode(id as ExtractionMode)}
          tabs={[
            {
              id: "all",
              label: (
                <>
                  {getString("brain-extraction-mode-all")}
                  <span className="leadero-brain-extraction-count">
                    {stats.processedItems}/{stats.totalLibraryItems}
                  </span>
                </>
              ),
              disabled: isRunning,
            },
            {
              id: "unprocessed",
              label: (
                <>
                  {getString("brain-extraction-mode-unprocessed")}
                  <span className="leadero-brain-extraction-count">
                    {unprocessedCount}
                  </span>
                </>
              ),
              disabled: isRunning,
            },
            {
              id: "collections",
              label: getString("brain-extraction-mode-collection"),
              disabled: isRunning,
            },
          ]}
        />
        {isRunning ? (
          <Button size="default" variant="outline" onClick={handleCancel}>
            <StopCircleIconSvg size={ICON.sm} />
            {getString("action-stop")}
          </Button>
        ) : (
          <Button
            size="default"
            variant="default"
            onClick={handleStart}
            disabled={mode === "collections" && selectedIds.size === 0}
          >
            <PlayFillIconSvg size={ICON.sm} />
            {getString("brain-extraction-start")}
          </Button>
        )}
      </div>

      {mode === "collections" && (
        <div className="leadero-brain-extraction-collections">
          {collections.length === 0 ? (
            <EmptyState
              className="usage-empty-compact"
              desc={getString("brain-extraction-no-items")}
            />
          ) : (
            collections.map((c) => (
              <label
                key={c.id}
                className={`leadero-brain-extraction-collection-item ${selectedIds.has(c.id) ? "selected" : ""}`}
              >
                <Checkbox
                  checked={selectedIds.has(c.id)}
                  onChange={() => toggleCollection(c.id)}
                  disabled={isRunning}
                />
                <span className="leadero-brain-collection-name">{c.name}</span>
                <span className="leadero-brain-collection-stats">
                  {c.itemCount} · {c.unprocessed ?? "?"}{" "}
                  {getString("brain-extraction-unprocessed-count")}
                </span>
              </label>
            ))
          )}
        </div>
      )}

      {(isRunning || status === "complete") && (
        <div className="leadero-brain-extraction-progress">
          <Progress
            className="leadero-brain-extraction-progress-bar"
            value={
              progress.total > 0 ? (progress.done / progress.total) * 100 : 0
            }
            aria-label={getString("brain-extraction-title")}
          />
          <div className="leadero-brain-extraction-progress-text">
            {isRunning
              ? /* done/total 由 BrainPane tab 栏的 extraction badge 展示，此处不再重复——
                 * 仅保留简洁的 "Running..." 文案（进度条在上方提供可视化）。 */
                getString("brain-extraction-running")
              : result
                ? getString("brain-extraction-complete") +
                  ` (${result.processed} ${getString("brain-extraction-processed-count")}` +
                  (result.failed > 0
                    ? `, ${result.failed} ${getString("brain-extraction-failed-count")}`
                    : "") +
                  (result.partial ? `, ${result.partial} ${getString("brain-extraction-partial-count")}` : "") +
                  `, ${result.newConcepts} ${getString("brain-extraction-new-concepts")})`
                : getString("brain-extraction-complete")}
          </div>
          {status === "complete" &&
            result?.failReasons &&
            result.failReasons.length > 0 && (
              <div className="leadero-brain-knowledge-item">
                {result.failReasons.map((r, i) => (
                  <div key={i}>{r}</div>
                ))}
              </div>
            )}
        </div>
      )}
    </div>
  );
}

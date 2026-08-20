/**
 * AddTrackerDialog — 类型驱动的「添加追踪」对话框（关注页追踪对象节入口）。
 *
 * 类型 pill 列表、输入模式、默认频率全部来自宿主侧 trackableTypes 注册表
 * （经 unifiedTracking.getTrackableTypes RPC）——加新类型零 UI 改动。
 * 四种输入模式：
 *   search（学者/期刊/机构/论文）→ RPC 候选列表，点选确认
 *   url（RSS / GitHub 仓库）→ 直接贴 URL
 *   query（主题检索式）→ 标签 + 检索式
 *   form（网页自定义）→ URL + 选择器 + 哈希/LLM 检测器 + 语义提示词
 * 提交走 unifiedTracking.addTracker（校验 + 基线播种在宿主侧）。
 *
 * @module react/components/Hub/following/AddTrackerDialog
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { toErrorMessage } from "../../../utils/error";
import {
  unifiedTrack,
  type TrackerCandidate,
} from "../../../utils/trackingBridge";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { useToast } from "@/components/ui/Toast";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { TabBar } from "@/components/ui/tabs";

/** 会议截止日预设：LLM 检测器的开箱提示词（custom 类型一键填充）。 */
const CONFERENCE_PROMPT =
  "Watch this page for changes to dates and deadlines only: " +
  "submission deadlines, notification dates, camera-ready dates, conference dates. " +
  "Notify only when one of these dates changes or a new one appears; ignore other edits.";

type Frequency = "hourly" | "daily" | "weekly" | "monthly";

const FREQUENCY_OPTIONS: { value: Frequency; label: string }[] = (
  ["hourly", "daily", "weekly", "monthly"] as const
).map((k) => ({ value: k, label: getString(`tracker-schedule-${k}`) }));

interface TrackableTypeMeta {
  type: string;
  kind: string;
  labelKey: string;
  descKey: string;
  inputMode: "search" | "url" | "query" | "form" | "none";
  defaultSchedule: Frequency;
}

export const AddTrackerDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  /** 成功添加后回调（列表刷新 + 可选联动）。 */
  onAdded?: (name: string) => void;
  /** 打开时预选的类型（如 Automation 入口预选 custom）。 */
  initialType?: string;
}> = ({ open, onClose, onAdded, initialType }) => {
  const toast = useToast();

  // ── 注册表元数据（类型 pill 行） ──
  const [types, setTypes] = useState<TrackableTypeMeta[]>([]);
  const [activeType, setActiveType] = useState<string>("");

  // ── 输入态（切换类型时整体重置） ──
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [selector, setSelector] = useState("");
  const [detector, setDetector] = useState<"content_hash" | "llm">(
    "content_hash",
  );
  const [detectorPrompt, setDetectorPrompt] = useState("");
  const [schedule, setSchedule] = useState<Frequency>("weekly");

  // ── 候选列表态 ──
  const [candidates, setCandidates] = useState<TrackerCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<TrackerCandidate | null>(null);

  const [adding, setAdding] = useState(false);
  const searchSeqRef = useRef(0);

  const activeDef = types.find((t) => t.type === activeType);

  // 打开时拉取类型表（stale-guard）
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    unifiedTrack
      .getTrackableTypes()
      .then((res) => {
        if (cancelled) return;
        const list = res?.types ?? [];
        setTypes(list);
        const preferred =
          (initialType && list.find((t) => t.type === initialType)?.type) ||
          list[0]?.type;
        if (preferred && !list.some((t) => t.type === activeType)) {
          switchType(
            preferred,
            list.find((t) => t.type === preferred)?.defaultSchedule,
          );
        }
      })
      .catch(() => {
        if (!cancelled) setTypes([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetInput = useCallback(() => {
    setQuery("");
    setName("");
    setIdentifier("");
    setSelector("");
    setDetector("content_hash");
    setDetectorPrompt("");
    setCandidates(null);
    setSearchError(null);
    setSelected(null);
    setAdding(false);
    setSearching(false);
  }, []);

  const switchType = useCallback(
    (type: string, defaultSchedule?: Frequency) => {
      setActiveType(type);
      const def = types.find((t) => t.type === type);
      setSchedule(defaultSchedule ?? def?.defaultSchedule ?? "weekly");
      resetInput();
    },
    [types, resetInput],
  );

  // ── 搜索模式 ──
  const runSearch = useCallback(async () => {
    if (!activeDef || activeDef.inputMode !== "search") return;
    const q = query.trim();
    if (!q) return;
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchError(null);
    setSelected(null);
    try {
      const res = await unifiedTrack.suggestTrackers(activeDef.type, q);
      if (seq !== searchSeqRef.current) return; // stale response
      setCandidates(res?.candidates ?? []);
    } catch (e) {
      if (seq !== searchSeqRef.current) return;
      setCandidates([]);
      setSearchError(toErrorMessage(e, getString("tracker-add-search-failed")));
    } finally {
      if (seq === searchSeqRef.current) setSearching(false);
    }
  }, [activeDef, query]);

  // ── 校验（驱动 Add 按钮 disabled） ──
  const canAdd = (() => {
    if (!activeDef || adding) return false;
    switch (activeDef.inputMode) {
      case "none":
        return true;
      case "search":
        return !!selected;
      case "url":
        return identifier.trim().length > 3;
      case "query":
        return identifier.trim().length >= 2;
      case "form":
        if (!/^https?:\/\/\S+$/i.test(identifier.trim())) return false;
        if (detector === "llm" && !detectorPrompt.trim()) return false;
        return true;
      default:
        return false;
    }
  })();

  const handleAdd = useCallback(async () => {
    if (!activeDef || !canAdd) return;
    setAdding(true);
    try {
      // none 模式（库级守望）没有输入，名称回退到类型标签的本地化文案
      const fallbackName =
        activeDef.inputMode === "none"
          ? getString(activeDef.labelKey)
          : undefined;
      await unifiedTrack.addTracker({
        type: activeDef.type,
        name: name.trim() || fallbackName,
        identifier: identifier.trim() || undefined,
        candidate: selected ?? undefined,
        selector: selector.trim() || undefined,
        detector,
        detectorPrompt: detector === "llm" ? detectorPrompt.trim() : undefined,
        schedule,
      });
      const addedName =
        name.trim() || selected?.name || identifier.trim() || activeDef.type;
      toast.success(
        getString("tracker-add-success", { args: { name: addedName } }),
      );
      onAdded?.(addedName);
      onClose();
      // 关闭后重置，下次打开是干净状态
      setTimeout(resetInput, 0);
    } catch (e) {
      toast.error(toErrorMessage(e, getString("tracker-add-failed")));
    } finally {
      setAdding(false);
    }
  }, [
    activeDef,
    canAdd,
    name,
    identifier,
    selected,
    selector,
    detector,
    detectorPrompt,
    schedule,
    toast,
    onAdded,
    onClose,
    resetInput,
  ]);

  if (!open) return null;
  const mode = activeDef?.inputMode;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      modal
    >
      <DialogContent
        className="w-[var(--form-dialog-width)] max-w-[90vw] max-h-[80vh] flex flex-col p-0 gap-0"
        ariaLabel={getString("tracker-add-title")}
      >
        <div className="py-[var(--space-3-5)] px-[var(--space-4-5)] flex justify-between items-center">
          <h2 className="text-[length:var(--text-lg)] font-semibold text-[color:var(--fill-primary)] m-0">
            {getString("tracker-add-title")}
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-[var(--space-4-5)] flex flex-col gap-[var(--space-3-5)]">
          {/* 类型选择（注册表驱动 pill 行） */}
          {types.length > 0 && (
            <TabBar
              variant="pill"
              activeId={activeType}
              tabs={types.map((t) => ({
                id: t.type,
                label: getString(t.labelKey),
              }))}
              onChange={(id) => {
                const def = types.find((t) => t.type === id);
                switchType(id, def?.defaultSchedule);
              }}
              ariaLabel={getString("tracker-add-title")}
              className="hub-tracker-type-pills"
            />
          )}
          {activeDef && (
            <p className="hub-tracker-type-desc">
              {getString(activeDef.descKey)}
            </p>
          )}

          {/* ── search 模式：检索 + 候选列表 ── */}
          {mode === "search" && (
            <>
              <div className="hub-tracker-search-row">
                <Input
                  className="leadero-form-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && query.trim() && !searching) {
                      void runSearch();
                    }
                  }}
                />
                <Button
                  variant="default"
                  size="sm"
                  onClick={runSearch}
                  loading={searching}
                  disabled={!query.trim()}
                >
                  {getString("tracker-add-search")}
                </Button>
              </div>

              {searchError && (
                <ErrorBanner
                  message={searchError}
                  onDismiss={() => setSearchError(null)}
                />
              )}

              {searching ? (
                <EmptyState busy icon={<Spinner size={16} />} />
              ) : candidates === null ? null : candidates.length === 0 ? (
                <EmptyState
                  title={getString("tracker-add-no-candidates")}
                  desc={getString("tracker-add-no-candidates-desc")}
                />
              ) : (
                <ul className="hub-tracker-candidates">
                  {candidates.map((c) => {
                    const isSel = selected?.identifier === c.identifier;
                    return (
                      <li key={`${c.source}-${c.identifier}`}>
                        <Button
                          variant="ghost"
                          size="sm"
                          className={`hub-tracker-candidate w-full${isSel ? " is-selected" : ""}`}
                          ariaLabel={c.name}
                          onClick={() => setSelected(isSel ? null : c)}
                        >
                          <span className="hub-tracker-candidate-name">
                            {c.name}
                          </span>
                          {c.subtitle && (
                            <span className="hub-tracker-candidate-sub">
                              {c.subtitle}
                            </span>
                          )}
                          <Badge
                            tone={
                              c.confidence >= 0.85
                                ? "success"
                                : c.confidence >= 0.6
                                  ? "neutral"
                                  : "warning"
                            }
                            size="sm"
                          >
                            {Math.round(c.confidence * 100)}%
                          </Badge>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          {/* ── url 模式（RSS / GitHub） ── */}
          {mode === "url" && (
            <>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-name")}</span>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={getString("tracker-add-name-optional-ph")}
                  aria-label={getString("tracker-add-name")}
                />
              </label>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-url")}</span>
                <Input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    activeType === "github"
                      ? "https://github.com/owner/repo"
                      : "https://example.com/feed.xml"
                  }
                  aria-label={getString("tracker-add-url")}
                  autoFocus
                />
              </label>
            </>
          )}

          {/* ── query 模式（主题） ── */}
          {mode === "query" && (
            <>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-name")}</span>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={getString("tracker-add-topic-name-ph")}
                  aria-label={getString("tracker-add-name")}
                />
              </label>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-query")}</span>
                <Input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={getString("tracker-add-query-ph")}
                  aria-label={getString("tracker-add-query")}
                  autoFocus
                />
              </label>
            </>
          )}

          {/* ── none 模式（库级守望：撤稿 / 群组文库） ── */}
          {mode === "none" && (
            <label className="hub-tracker-field">
              <span>{getString("tracker-add-name")}</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={activeDef ? getString(activeDef.labelKey) : ""}
                aria-label={getString("tracker-add-name")}
              />
            </label>
          )}

          {/* ── form 模式（自定义网页） ── */}
          {mode === "form" && (
            <>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-name")}</span>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={getString("tracker-add-name-optional-ph")}
                  aria-label={getString("tracker-add-name")}
                />
              </label>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-url")}</span>
                <Input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="https://example.com/page"
                  aria-label={getString("tracker-add-url")}
                  autoFocus
                />
              </label>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-selector")}</span>
                <Input
                  value={selector}
                  onChange={(e) => setSelector(e.target.value)}
                  placeholder=".main-content"
                  aria-label={getString("tracker-add-selector")}
                />
              </label>
              <label className="hub-tracker-field">
                <span>{getString("tracker-add-detector")}</span>
                <Select
                  value={detector}
                  onChange={(v) => setDetector(v as "content_hash" | "llm")}
                  options={[
                    {
                      value: "content_hash",
                      label: getString("tracker-add-detector-hash"),
                    },
                    {
                      value: "llm",
                      label: getString("tracker-add-detector-llm"),
                    },
                  ]}
                  ariaLabel={getString("tracker-add-detector")}
                />
              </label>
              {detector === "llm" && (
                <div className="hub-tracker-field">
                  <div className="flex items-center justify-between">
                    <span>{getString("tracker-add-prompt")}</span>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        setDetectorPrompt(CONFERENCE_PROMPT);
                        setName(
                          (prev) =>
                            prev.trim() ||
                            getString("tracker-add-conference-name"),
                        );
                      }}
                      tooltip={getString("tracker-add-conference-tip")}
                    >
                      {getString("tracker-add-conference-preset")}
                    </Button>
                  </div>
                  <Textarea
                    value={detectorPrompt}
                    onChange={(e) => setDetectorPrompt(e.target.value)}
                    placeholder={getString("tracker-add-prompt-ph")}
                    aria-label={getString("tracker-add-prompt")}
                    rows={3}
                  />
                </div>
              )}
            </>
          )}

          {/* 频率（全模式共用） */}
          {activeDef && (
            <label className="hub-tracker-field">
              <span>{getString("tracker-add-schedule")}</span>
              <Select
                value={schedule}
                onChange={(v) => setSchedule(v as Frequency)}
                options={FREQUENCY_OPTIONS}
                ariaLabel={getString("tracker-add-schedule")}
              />
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-[var(--space-4)] py-[var(--space-3)]">
          <Button variant="outline" size="sm" onClick={onClose}>
            {getString("common-cancel")}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={handleAdd}
            loading={adding}
            disabled={!canAdd}
          >
            {getString("tracker-add-confirm")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

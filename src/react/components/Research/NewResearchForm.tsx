/**
 * NewResearchForm — Form to create a new Deep Research task.
 * Includes topic name, question textarea, keywords tag input, field input,
 * scope textarea, collection selector, and start button.
 */

import React, { useState, useEffect, useCallback } from "react";
import { getString } from "../../utils/locale";
import { researchRequest } from "./researchRequest";
import type { ResearchConfig } from "../../../core/research/types";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import TagInput from "@/components/ui/TagInput";

interface NewResearchFormProps {
  onStart: (config: ResearchConfig) => void | Promise<void>;
  onCancel: () => void;
  /** Pre-filled values when launched from Domain Following or graph "open in research" */
  initialValues?: {
    topicName?: string;
    /** 预填研究问题（如 graph 选中的 concept 节点 label） */
    question?: string;
    keywords?: string[];
    field?: string;
    parentDomainId?: string;
    parentDomainName?: string;
  };
}

export function NewResearchForm({
  onStart,
  onCancel,
  initialValues,
}: NewResearchFormProps): React.ReactElement {
  const [topicName, setTopicName] = useState(initialValues?.topicName || "");
  const [question, setQuestion] = useState(initialValues?.question || "");
  const [keywords, setKeywords] = useState<string[]>(
    initialValues?.keywords || [],
  );
  const [field, setField] = useState(initialValues?.field || "");
  const [scope, setScope] = useState("");
  const [collectionId, setCollectionId] = useState<number | undefined>(
    undefined,
  );
  const [collections, setCollections] = useState<
    Array<{ id: number; name: string }>
  >([]);
  const [starting, setStarting] = useState(false);
  // UX-L21: collections 加载失败不再静默——控制台留痕 + 表单内轻量提示行
  //（否则选择器直接消失，用户不知道为什么、也不知道范围会退化为全库）。
  const [collectionsFailed, setCollectionsFailed] = useState(false);

  // Load collections on mount
  useEffect(() => {
    (async () => {
      try {
        const cols = await researchRequest<Array<{ id: number; name: string }>>(
          "research.getCollections",
        );
        if (Array.isArray(cols)) setCollections(cols);
      } catch (e) {
        console.warn(
          "[NewResearchForm] Failed to load collections for selector:",
          e,
        );
        setCollectionsFailed(true);
      }
    })();
  }, []);

  const handleStart = useCallback(async () => {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) return;

    setStarting(true);
    try {
      const config: ResearchConfig = {
        question: trimmedQuestion,
        scope: scope.trim() || undefined,
        collectionId,
        topicName: topicName.trim() || undefined,
        keywords: keywords.length > 0 ? keywords : undefined,
        field: field.trim() || undefined,
        parentDomainId: initialValues?.parentDomainId,
        parentDomainName: initialValues?.parentDomainName,
      };
      await onStart(config);
      // onStart succeeded — parent should switch view (unmounting this form).
      // UX-L21: 安全兜底。onStart（useResearchHub.handleStartResearch）内部
      // catch 了所有错误并走 Banner 通知、从不 rethrow，本表单无法感知失败，
      // 只能靠超时复位。原 5s 存在双击窗口（慢 RPC/大库 loadSessions 时
      // 5s 内按钮仍 disabled 结束后可重复提交同一研究），放宽到 15s——
      // 正常路径 parent 早已切换视图卸载本表单，兜底几乎不触发。
      setTimeout(() => setStarting(false), 15000);
    } catch (e) {
      if (typeof Zotero !== "undefined" && Zotero.debug) {
        Zotero.debug("[Leadero] NewResearchForm: " + e);
      }
      setStarting(false);
    }
  }, [
    question,
    scope,
    collectionId,
    topicName,
    keywords,
    field,
    initialValues,
    onStart,
  ]);

  const canStart = question.trim().length > 0 && !starting;

  return (
    <div className="research-dash-form">
      {/* Topic Name */}
      <div className="research-dash-form-group">
        <label className="leadero-form-label research-dash-form-label">
          {getString("research-form-topic-name")}
        </label>
        <Input
          className="leadero-form-input"
          type="text"
          placeholder={getString("research-form-topic-name-placeholder")}
          value={topicName}
          onChange={(e) => setTopicName(e.target.value)}
          autoFocus
        />
      </div>

      {/* Question */}
      <div className="research-dash-form-group research-dash-form-group-spaced">
        <label className="leadero-form-label research-dash-form-label">
          {getString("research-form-question")}{" "}
          <span className="leadero-form-required">*</span>
        </label>
        <Textarea
          className="leadero-form-textarea"
          rows={3}
          placeholder={getString("research-form-question-placeholder")}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canStart) {
              e.preventDefault();
              handleStart();
            }
          }}
        />
      </div>

      {/* Keywords */}
      <div className="research-dash-form-group research-dash-form-group-spaced">
        <TagInput
          values={keywords}
          onAdd={(kw) => setKeywords((prev) => [...prev, kw])}
          onRemove={(kw) => setKeywords((prev) => prev.filter((k) => k !== kw))}
          placeholder={getString("research-form-keywords-placeholder")}
          label={
            <span className="research-dash-form-label">
              {getString("research-form-keywords")}
            </span>
          }
        />
      </div>

      {/* Field */}
      <div className="research-dash-form-group research-dash-form-group-spaced">
        <label className="leadero-form-label research-dash-form-label">
          {getString("research-form-field")}
        </label>
        <Input
          className="leadero-form-input"
          type="text"
          placeholder={getString("research-form-field-placeholder")}
          value={field}
          onChange={(e) => setField(e.target.value)}
        />
      </div>

      {/* Scope */}
      <div className="research-dash-form-group research-dash-form-group-spaced">
        <label className="leadero-form-label research-dash-form-label">
          {getString("research-form-scope")}
        </label>
        <Textarea
          className="leadero-form-textarea"
          rows={2}
          placeholder={getString("research-form-scope-placeholder")}
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        />
      </div>

      {/* Collection — always show the selector so users understand the field exists.
          When loading fails or returns empty, render a disabled selector with an
          inline error notice; the research scope falls back to the entire library. */}
      <div className="research-dash-form-group research-dash-form-group-spaced">
        <label className="leadero-form-label research-dash-form-label">
          {getString("research-form-collection")}
        </label>
        <Select
          className="research-dash-form-select"
          value={collectionId != null ? String(collectionId) : ""}
          onChange={(v) => setCollectionId(v ? Number(v) : undefined)}
          disabled={collectionsFailed || collections.length === 0}
          options={[
            { value: "", label: getString("research-form-collection-all") },
            ...collections.map((c) => ({
              value: String(c.id),
              label: c.name,
            })),
          ]}
        />
        {(collectionsFailed || collections.length === 0) && (
          <div className="research-dash-form-hint" role="status">
            {getString("ux3-research-form-collections-failed")}
          </div>
        )}
      </div>

      {/* Hint & Actions */}
      <div className="research-dash-form-actions">
        <div className="research-dash-form-hint">
          {getString("research-form-hint")}
        </div>
        <div className="research-dash-form-actions-buttons">
          <Button variant="outline" size="default" onClick={onCancel}>
            {getString("btn-cancel")}
          </Button>
          <Button
            variant="default"
            size="default"
            disabled={!canStart}
            onClick={handleStart}
          >
            {starting
              ? getString("research-form-starting")
              : getString("research-form-start")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * ProtocolEditor — Center editor for a single Protocol.
 *
 * Edits: name / purpose / parameters (key-value) / steps (text + duration) / tags.
 * On save, sends full Protocol to backend and creates a version snapshot.
 */

import React, { useState, useEffect } from "react";
import { useSetAtom } from "jotai";
import { bridgeRequest } from "../../utils/bridge";
import { handleUiError } from "../../utils/errorHandler";
import { getString } from "../../utils/locale";
import { addToastAtom } from "../../atoms/chat";
import Button from "../ui/Button";
import { formatCategory } from "./categories";
import type { Protocol, ProtocolStep } from "../../../core/protocol/types";

/** Roman numerals for step indices — Academia 签名(学术工序仪式感);>12 步回退阿拉伯。 */
const STEP_ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ'];

interface Props {
  protocolId: string;
  /** Called with changed fields after a successful save (local refresh, no full reload). */
  onSave: (changes: { name?: string; updatedAt?: number }) => void;
}

type LoadState = "loading" | "ready" | "not-found" | "error";

export default function ProtocolEditor({ protocolId, onSave }: Props) {
  const [protocol, setProtocol] = useState<Protocol | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [saving, setSaving] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const addToast = useSetAtom(addToastAtom);

  useEffect(() => {
    let cancelled = false;
    setLoadState("loading");
    setProtocol(null);
    bridgeRequest<Protocol>("protocol.get", { id: protocolId })
      .then((p) => {
        if (cancelled) return;
        if (p) {
          setProtocol(p);
          setLoadState("ready");
        } else {
          setLoadState("not-found");
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadState("error");
        handleUiError(e, { toast: e?.message ? undefined : getString("pipeline-load-failed-protocol") });
      });
    return () => {
      cancelled = true;
    };
  }, [protocolId, addToast, retryCount]);

  const handleFieldChange = (field: string, value: unknown) => {
    setProtocol((prev) => (prev ? { ...prev, [field]: value } : prev));
  };

  /* ── Parameters: key is editable, value preserves original type on blur ── */
  const handleParamKeyChange = (oldKey: string, newKey: string) => {
    setProtocol((prev) => {
      if (!prev) return prev;
      const params = { ...prev.parameters };
      if (oldKey === newKey || params[newKey] !== undefined) return prev;
      const value = params[oldKey];
      delete params[oldKey];
      params[newKey] = value;
      return { ...prev, parameters: params };
    });
  };

  const handleParamValueCommit = (
    key: string,
    text: string,
    originalType: string,
  ) => {
    let parsed: unknown = text;
    if (
      originalType === "number" &&
      text.trim() !== "" &&
      !isNaN(Number(text))
    ) {
      parsed = Number(text);
    } else if (originalType === "object" || originalType === "boolean") {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    setProtocol((prev) =>
      prev
        ? {
            ...prev,
            parameters: { ...prev.parameters, [key]: parsed },
          }
        : prev,
    );
  };

  const handleParamRemove = (key: string) => {
    setProtocol((prev) => {
      if (!prev) return prev;
      const params = { ...prev.parameters };
      delete params[key];
      return { ...prev, parameters: params };
    });
  };

  const handleParamAdd = () => {
    setProtocol((prev) => {
      if (!prev) return prev;
      let n = 1;
      while (prev.parameters[`param-${n}`] !== undefined) n++;
      return {
        ...prev,
        parameters: { ...prev.parameters, [`param-${n}`]: "" },
      };
    });
  };

  /* ── Steps: text + duration two fields (decision: middle-ground) ── */
  const handleStepChange = (
    index: number,
    field: "text" | "duration",
    value: string,
  ) => {
    setProtocol((prev) => {
      if (!prev) return prev;
      const steps = (prev.steps ?? []).slice();
      steps[index] = { ...steps[index], order: index + 1, [field]: value };
      return { ...prev, steps };
    });
  };

  const handleStepRemove = (index: number) => {
    setProtocol((prev) => {
      if (!prev) return prev;
      const steps = (prev.steps ?? [])
        .filter((_: ProtocolStep, i: number) => i !== index)
        .map((s: ProtocolStep, i: number) => ({ ...s, order: i + 1 }));
      return { ...prev, steps };
    });
  };

  const handleStepAdd = () => {
    setProtocol((prev) => {
      if (!prev) return prev;
      const steps = (prev.steps ?? []).slice();
      steps.push({ order: steps.length + 1, text: "", duration: "" });
      return { ...prev, steps };
    });
  };

  /* ── Tags: comma-separated input → array ── */
  const handleTagsChange = (text: string) => {
    const tags = text
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    setProtocol((prev) => (prev ? { ...prev, tags } : prev));
  };

  const handleSave = async () => {
    if (!protocol) return;
    const snapshot = protocol; // freeze state at click time, isolate from in-flight edits
    setSaving(true);
    try {
      await bridgeRequest("protocol.update", {
        id: protocolId,
        changes: {
          name: snapshot.name,
          category: snapshot.category,
          subcategory: snapshot.subcategory,
          purpose: snapshot.purpose,
          parameters: snapshot.parameters,
          steps: snapshot.steps,
          tags: snapshot.tags,
        },
        changeSummary: getString("pipeline-editor-change-summary"),
      });
      addToast({
        message: getString("pipeline-protocol-saved"),
        severity: "success",
      });
      // Optimistic local update: backend created a new version snapshot.
      const newUpdatedAt = Date.now();
      setProtocol((prev) =>
        prev
          ? {
              ...prev,
              version: prev.version + 1,
              updatedAt: newUpdatedAt,
            }
          : prev,
      );
      onSave({ name: snapshot.name, updatedAt: newUpdatedAt });
    } catch (e: any) {
      handleUiError(e, { toast: e?.message ? undefined : getString("pipeline-save-failed-protocol") });
    } finally {
      setSaving(false);
    }
  };

  if (loadState === "loading") {
    return (
      <div className="pipeline-loading">
        <div className="leadero-spinner" />
        <span>{getString("common-loading")}</span>
      </div>
    );
  }
  if (loadState === "error") {
    return (
      <div className="pipeline-error-row">
        <div className="pipeline-error">
          {getString("pipeline-load-failed")}
        </div>
        <Button
          variant="outline"
          size="md"
          onClick={() => setRetryCount((c) => c + 1)}
        >
          {getString("btn-retry")}
        </Button>
      </div>
    );
  }
  if (loadState === "not-found" || !protocol) {
    return (
      <div className="pipeline-empty">
        {getString("pipeline-protocol-not-found")}
      </div>
    );
  }

  return (
    <div className="pipeline-section">
      <h2 className="pipeline-editor-title">{protocol.name}</h2>
      <div className="pipeline-editor-meta">
        <span>v{protocol.version}</span>
        <span>·</span>
        <span>{formatCategory(protocol.category)}</span>
        {protocol.subcategory && <span>· {protocol.subcategory}</span>}
        <span>·</span>
        <span>
          {getString("common-source")}: {protocol.source?.type ?? "-"}
        </span>
      </div>

      <label className="pipeline-field">
        <span className="pipeline-field-label">{getString("common-name")}</span>
        <input
          value={protocol.name ?? ""}
          onChange={(e) => handleFieldChange("name", e.target.value)}
          className="pipeline-input"
        />
      </label>

      <label className="pipeline-field">
        <span className="pipeline-field-label">
          {getString("pipeline-field-purpose")}
        </span>
        <textarea
          value={protocol.purpose ?? ""}
          onChange={(e) => handleFieldChange("purpose", e.target.value)}
          rows={2}
          className="pipeline-textarea"
        />
      </label>

      {/* Parameters */}
      <div>
        <div className="pipeline-section-title">
          {getString("pipeline-section-parameters")}
        </div>
        <div className="pipeline-block">
          {Object.entries(protocol.parameters ?? {}).map(
            ([key, value]: [string, any]) => {
              const originalType = Array.isArray(value)
                ? "object"
                : typeof value;
              const textValue =
                typeof value === "object"
                  ? JSON.stringify(value)
                  : String(value);
              return (
                <div key={key} className="pipeline-param-row">
                  <ParamKeyInput
                    keyText={key}
                    onCommit={(newKey) => handleParamKeyChange(key, newKey)}
                    styleClassName="pipeline-input pipeline-param-key"
                  />
                  <ParamValueInput
                    text={textValue}
                    originalType={originalType}
                    onCommit={(text) =>
                      handleParamValueCommit(key, text, originalType)
                    }
                    styleClassName="pipeline-input pipeline-param-value"
                  />
                  <button
                    onClick={() => handleParamRemove(key)}
                    className="pipeline-icon-btn"
                    aria-label={getString("pipeline-remove-param")}
                  >
                    ×
                  </button>
                </div>
              );
            },
          )}
          <Button variant="outline" size="md" onClick={handleParamAdd} style={{ marginTop: 'var(--space-1)' }}>
            {getString("pipeline-add-param")}
          </Button>
        </div>
      </div>

      {/* Steps */}
      <div>
        <div className="pipeline-section-title">
          {getString("pipeline-section-steps")}
        </div>
        <div className="pipeline-block">
          {(protocol.steps ?? []).map((step: ProtocolStep, index: number) => (
            <div key={index} className="pipeline-step-row">
              <span className="pipeline-step-index">{STEP_ROMAN[index] ?? index + 1}.</span>
              <input
                value={step.text ?? ""}
                onChange={(e) =>
                  handleStepChange(index, "text", e.target.value)
                }
                placeholder={getString("pipeline-step-text-placeholder")}
                className="pipeline-input pipeline-step-text"
              />
              <input
                value={step.duration ?? ""}
                onChange={(e) =>
                  handleStepChange(index, "duration", e.target.value)
                }
                placeholder={getString("pipeline-step-duration-placeholder")}
                className="pipeline-input pipeline-step-duration"
              />
              <button
                onClick={() => handleStepRemove(index)}
                className="pipeline-icon-btn"
                aria-label={getString("pipeline-remove-step")}
              >
                ×
              </button>
            </div>
          ))}
          <Button variant="outline" size="md" onClick={handleStepAdd} style={{ marginTop: 'var(--space-1)' }}>
            {getString("pipeline-add-step")}
          </Button>
        </div>
      </div>

      {/* Tags */}
      <label className="pipeline-field">
        <span className="pipeline-field-label">
          {getString("pipeline-field-tags")}
        </span>
        <input
          value={(protocol.tags ?? []).join(", ")}
          onChange={(e) => handleTagsChange(e.target.value)}
          placeholder={getString("pipeline-tags-placeholder")}
          className="pipeline-input"
        />
      </label>

      <div>
        <Button
          variant="solid"
          size="md"
          onClick={handleSave}
          disabled={saving}
        >
          {saving
            ? getString("pipeline-saving")
            : getString("pipeline-save-with-snapshot")}
        </Button>
      </div>
    </div>
  );
}

/**
 * ParamValueInput — keeps a local text buffer while editing,
 * commits on blur (preserves original type via parent's onCommit).
 */
function ParamValueInput({
  text,
  originalType,
  onCommit,
  styleClassName,
}: {
  text: string;
  originalType: string;
  onCommit: (text: string) => void;
  styleClassName: string;
}) {
  const [buffer, setBuffer] = useState(text);

  // Re-sync when external text changes (e.g. protocol swap)
  useEffect(() => {
    setBuffer(text);
  }, [text]);

  return (
    <input
      value={buffer}
      onChange={(e) => setBuffer(e.target.value)}
      onBlur={() => onCommit(buffer)}
      className={styleClassName}
      aria-label={getString("pipeline-param-value-aria", {
        type: originalType,
      })}
    />
  );
}

/**
 * ParamKeyInput — local buffer for parameter key, commits on blur.
 * Avoids onChange-time conflict checks during intermediate typing states.
 */
function ParamKeyInput({
  keyText,
  onCommit,
  styleClassName,
}: {
  keyText: string;
  onCommit: (newKey: string) => void;
  styleClassName: string;
}) {
  const [buffer, setBuffer] = useState(keyText);
  useEffect(() => {
    setBuffer(keyText);
  }, [keyText]);

  return (
    <input
      value={buffer}
      onChange={(e) => setBuffer(e.target.value)}
      onBlur={() => {
        if (buffer !== keyText) onCommit(buffer);
      }}
      className={styleClassName}
      aria-label={getString("pipeline-param-key-aria")}
    />
  );
}

/**
 * ModelQuickSwitch — Compact inline model switcher in the input area.
 *
 * Shows current model name as a small chip. On click, opens an upward
 * dropdown listing all available models grouped by provider.
 * Selecting a model switches the agent feature immediately and shows
 * a toast notification.
 *
 * Reuses the same API as ModelSelectionButton (api.model.list,
 * api.config.getModelForFeature, api.config.setModelForFeature).
 */

import React, { useState, useEffect, useRef, useMemo } from "react";
import { useSetAtom } from "jotai";
import { addToastAtom } from "../../atoms/chat";
import { useLeaderoAPI } from "../../hooks/useLeaderoAPI";
import { BrainIcon, ChevronDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";

interface ModelEntry {
  modelId: string;
  name: string;
  providerId: string;
}

/** Group models by providerId preserving insertion order. */
function groupByProvider(models: ModelEntry[]): Map<string, ModelEntry[]> {
  const map = new Map<string, ModelEntry[]>();
  for (const m of models) {
    const list = map.get(m.providerId);
    if (list) {
      list.push(m);
    } else {
      map.set(m.providerId, [m]);
    }
  }
  return map;
}

export function ModelQuickSwitch() {
  const api = useLeaderoAPI();
  const addToast = useSetAtom(addToastAtom);

  const [models, setModels] = useState<ModelEntry[]>([]);
  const [currentModelId, setCurrentModelId] = useState<string>("");
  const [isOpen, setIsOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load models + current selection on mount
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const raw = await api?.model?.list?.();
        const list: ModelEntry[] = Array.isArray(raw)
          ? raw.map((m: any) => ({
              modelId: m.modelId || m.id,
              name: m.name || m.modelId || m.id,
              providerId: m.providerId || "",
            }))
          : [];
        if (!cancelled) setModels(list);

        const current = await api?.config?.getModelForFeature?.("agent");
        if (!cancelled && current) setCurrentModelId(current);
      } catch (e) {
        Zotero.debug("[Leadero] src\react\components\Input\ModelQuickSwitch: " + e);
        // Models unavailable — component will render nothing
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [api]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  const grouped = useMemo(() => groupByProvider(models), [models]);

  const currentModel = useMemo(
    () => models.find((m) => m.modelId === currentModelId),
    [models, currentModelId],
  );

  async function handleSelect(modelId: string) {
    if (modelId === currentModelId || switching) {
      setIsOpen(false);
      return;
    }
    const prevId = currentModelId;
    setCurrentModelId(modelId);
    setIsOpen(false);
    setSwitching(true);
    try {
      await api?.config?.setModelForFeature?.("agent", modelId);
      const selected = models.find((m) => m.modelId === modelId);
      addToast({
        message: getString("model-switch-success", {
          name: selected?.name || modelId,
        }),
        severity: "success",
      });
    } catch (e) {
      Zotero.debug("[Leadero] src\react\components\Input\ModelQuickSwitch: " + e);
      setCurrentModelId(prevId);
      addToast({ message: getString("model-switch-error"), severity: "error" });
    } finally {
      setSwitching(false);
    }
  }

  // Don't render if no models loaded
  if (models.length === 0) return null;

  const displayName = currentModel?.name || currentModelId || "Model";

  return (
    <div className="model-quick-switch" ref={containerRef}>
      <Button
        variant="ghost"
        size="sm"
        className={`model-quick-switch-btn${switching ? " switching" : ""}`}
        onClick={() => !switching && setIsOpen(!isOpen)}
        disabled={switching}
        tooltip={getString("model-switch-label", { name: displayName })}
      >
        <BrainIcon size={ICON.sm} />
        <span className="model-quick-switch-name">{displayName}</span>
        <ChevronDownIcon size={ICON.xs} className={isOpen ? "expanded" : ""} />
      </Button>
      {isOpen && (
        <div className="model-quick-switch-dropdown">
          {Array.from(grouped.entries()).map(([providerId, providerModels]) => (
            <div key={providerId} className="model-quick-switch-group">
              <div className="model-quick-switch-group-label">
                {providerId.charAt(0).toUpperCase() + providerId.slice(1)}
              </div>
              {providerModels.map((model) => (
                <Button
                  key={model.modelId}
                  variant="ghost"
                  size="sm"
                  className={`model-quick-switch-item${model.modelId === currentModelId ? " selected" : ""}`}
                  onClick={() => handleSelect(model.modelId)}
                >
                  <span className="model-quick-switch-item-name">
                    {model.name}
                  </span>
                </Button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

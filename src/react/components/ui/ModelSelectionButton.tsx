/**
 * ModelSelectionButton — Inline model switcher in the header/input area.
 * Matches beaver-zotero's ModelSelectionButton pattern:
 * - Shows current model name
 * - Dropdown with available models
 */

import React, { useState, useRef, useEffect } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { ChevronDownIcon, BrainIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';

export interface ModelOption {
  modelId: string;
  name: string;
  provider?: string;
}

interface ModelSelectionButtonProps {
  disabled?: boolean;
  compact?: boolean;
}

export const ModelSelectionButton: React.FC<ModelSelectionButtonProps> = ({
  disabled = false,
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);
  const api = useLeaderoAPI();

  useEffect(() => {
    async function load() {
      try {
        const raw = await api.model?.list?.();
        const list = Array.isArray(raw) ? raw : [];
        setModels(list.map((m: any) => ({
          modelId: m.modelId || m.id,
          name: m.name || m.modelId || m.id,
          provider: m.provider,
        })));
        const current = await api.config?.getModelForFeature?.('agent');
        if (current) setSelectedModel(current);
      } catch {}
    }
    load();
  }, [api]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  const currentModel = models.find((m) => m.modelId === selectedModel);

  function handleSelect(modelId: string) {
    setSelectedModel(modelId);
    setIsOpen(false);
    try {
      api.config?.setModelForFeature?.('agent', modelId);
    } catch {}
  }

  if (models.length === 0) return null;

  return (
    <div className={`model-selection${compact ? ' compact' : ''}`} ref={containerRef}>
      <button
        className="variant-ghost-secondary has-text model-selection-btn"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
      >
        <BrainIcon size={ICON.base} />
        <span className="model-selection-name">{currentModel?.name || selectedModel || 'Model'}</span>
        <ChevronDownIcon size={ICON.xs} className={`chevron-toggle${isOpen ? ' expanded' : ''}`} />
      </button>
      {isOpen && (
        <div className="model-selection-dropdown">
          {models.map((model) => (
            <button
              key={model.modelId}
              className={`model-selection-item${model.modelId === selectedModel ? ' selected' : ''}`}
              onClick={() => handleSelect(model.modelId)}
            >
              <span className="model-selection-item-name">{model.name}</span>
              {model.provider && (
                <span className="model-selection-item-provider">{model.provider}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

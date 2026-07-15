/**
 * EntityDetailView — Full detail view for a single entity.
 *
 * Shows entity header (name, type, metadata), relations list,
 * and evidence timeline. Entered from EntityCard click.
 *
 * @module react/components/Discovery/EntityDetailView
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { discRequest } from '../../utils/discoveryBridge';
import { getString } from '../../utils/locale';
import { getEntityTypeLabel, getEntityIcon } from './constants';
import { Icon } from '../../utils/icons';
import Button from '../ui/Button';
import { TintedIcon } from '../ui/TintedIcon';
import { EvidenceList } from './EvidenceList';
import { MiningConfigModal } from './MiningConfigModal';
import { ContextMenu } from '../ui/ContextMenu';
import EmptyState from '../ui/EmptyState';
import type { ContextMenuItem } from '../ui/ContextMenu';
import type { DomainEntity, EntityRelation, EntityEvidence } from '../../../types/discovery';

/** Convert camelCase key to display format */
function formatMetaKey(key: string): string {
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

interface Props {
  entityId: number;
  domainId: string;
  onBack: () => void;
  domainConfig: string;
  domainStatus: string;
  onConfigChanged: () => void;
  onResearchStarted?: (sessionId: string) => void;
}

export const EntityDetailView: React.FC<Props> = ({ entityId, domainId, onBack, domainConfig, domainStatus, onConfigChanged, onResearchStarted }) => {
  const [entity, setEntity] = useState<DomainEntity | null>(null);
  const [relations, setRelations] = useState<EntityRelation[]>([]);
  const [evidence, setEvidence] = useState<EntityEvidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [researchStatus, setResearchStatus] = useState<'idle' | 'starting' | 'error'>('idle');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [miningConfigOpen, setMiningConfigOpen] = useState(false);
  // 30s timeout guard: ensures researchStatus cannot get stuck on 'starting'
  // if discRequest neither resolves nor rejects (e.g. bridge silently drops).
  const researchTimeoutRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (researchTimeoutRef.current !== null) {
        clearTimeout(researchTimeoutRef.current);
      }
    };
  }, []);
  const setResearchStarting = useCallback(() => {
    setResearchStatus('starting');
    if (researchTimeoutRef.current !== null) clearTimeout(researchTimeoutRef.current);
    researchTimeoutRef.current = window.setTimeout(() => {
      researchTimeoutRef.current = null;
      // Use functional update so we don't capture stale state
      setResearchStatus(prev => prev === 'starting' ? 'error' : prev);
    }, 30000);
  }, []);
  const clearResearchTimeout = useCallback(() => {
    if (researchTimeoutRef.current !== null) {
      clearTimeout(researchTimeoutRef.current);
      researchTimeoutRef.current = null;
    }
  }, []);

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await discRequest<{
        entity: DomainEntity;
        relations: EntityRelation[];
        evidence: EntityEvidence[];
      }>('discovery.getEntityDetail', { entityId });

      if (detail) {
        setEntity(detail.entity);
        setRelations(detail.relations || []);
        setEvidence(detail.evidence || []);
      } else {
        setError('Failed to load entity detail');
      }
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e));
    }
    setLoading(false);
  }, [entityId]);

  useEffect(() => { fetchDetail(); }, [fetchDetail]);

  const headerMenuItems = useMemo<ContextMenuItem[]>(() => [
    {
      label: getString('discovery-mining-config'),
      onClick: () => setMiningConfigOpen(true),
    },
  ], []);

  if (loading) {
    return (
      <div className="discovery-entity-detail-view">
        <div className="btn-back">
          <button onClick={onBack} className="discovery-back-btn">
            ← {getString('btn-back')}
          </button>
        </div>
        <EmptyState icon={<div className="leadero-spinner" />} title={getString('common-loading')} />
      </div>
    );
  }

  if (error || !entity) {
    return (
      <div className="discovery-entity-detail-view">
        <div className="btn-back">
          <button onClick={onBack} className="discovery-back-btn">
            ← {getString('btn-back')}
          </button>
        </div>
        <div className="discovery-error-state">{error || 'Entity not found'}</div>
      </div>
    );
  }

  let metadata: Record<string, any> = {};
  try { metadata = JSON.parse(entity.metadata || '{}'); } catch { /* empty */ }
  const metaEntries = Object.entries(metadata).filter(
    ([, v]) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0),
  );

  const confidencePct = Math.round(entity.confidence * 100);
  const confidenceLevel = confidencePct >= 80 ? 'high' : confidencePct >= 60 ? 'medium' : 'low';

  return (
    <div className="discovery-entity-detail-view">
      {/* Header with back + menu */}
      <div className="btn-back">
        <button onClick={onBack} className="discovery-back-btn">
          ← {getString('btn-back')}
        </button>
        <div className="discovery-header-actions">
          <button
            onClick={() => setHeaderMenuOpen(!headerMenuOpen)}
            className="discovery-back-btn"
            title={getString('discovery-entity-menu')}
          >
            <Icon name="moreVertical" />
          </button>
          {headerMenuOpen && (
            <ContextMenu
              items={headerMenuItems}
              onClose={() => setHeaderMenuOpen(false)}
            />
          )}
        </div>
      </div>

      {/* Entity Header */}
      <div className="discovery-entity-detail-header">
        <div className="discovery-entity-detail-name-row">
          <TintedIcon
            variant={entity.entity_type.replace(/_/g, '-')}
            size={36}
            title={getEntityTypeLabel(entity.entity_type)}
          >
            <Icon name={getEntityIcon(entity.entity_type)} size={20} />
          </TintedIcon>
          <span className="discovery-entity-detail-name">{entity.name}</span>
        </div>

        <div className="discovery-entity-detail-badges">
          <span className={`discovery-entity-confidence ${confidenceLevel}`}>
            <span className="discovery-confidence-bar">
              <span className={`discovery-confidence-fill ${confidenceLevel}`} style={{ width: `${confidencePct}%` }} />
            </span>
            {confidencePct}%
          </span>
          {entity.is_in_library === 1 && (
            <span className="discovery-entity-lib-badge">{getString('discovery-in-library-short')}</span>
          )}
          <span className={`discovery-entity-source-badge ${entity.source === 'manual' ? 'manual' : 'ai'}`}>
            {entity.source === 'manual' ? getString('discovery-source-manual') : getString('discovery-source-ai')}
          </span>
        </div>
      </div>

      {/* Description */}
      <div className="discovery-entity-detail-desc">{entity.description}</div>

      {/* Action Bar */}
      <div className="discovery-entity-detail-actions">
        <Button
          variant="solid"
          size="md"
          loading={researchStatus === 'starting'}
          onClick={async () => {
            setResearchStarting();
            try {
              const res = await discRequest<{ started: boolean; sessionId: string; rejected?: boolean }>('discovery.startDeepResearch', {
                entityName: entity.name,
                entityType: entity.entity_type,
                domainId,
                question: `Deep investigation: ${entity.name} (${entity.entity_type})`,
              });
              if (res?.rejected) {
                clearResearchTimeout();
                setResearchStatus('error');
                return;
              }
              if (res?.started && res.sessionId && onResearchStarted) {
                clearResearchTimeout();
                onResearchStarted(res.sessionId);
                return;
              }
              clearResearchTimeout();
              setResearchStatus('idle');
            } catch {
              clearResearchTimeout();
              setResearchStatus('error');
            }
          }}
        >
          {researchStatus === 'starting'
            ? getString('discovery-entity-deep-research-starting')
            : getString('discovery-entity-deep-research')}
        </Button>
        {researchStatus === 'error' && (
          <span className="discovery-action-error">{getString('discovery-action-failed')}</span>
        )}
      </div>

      {/* Metadata */}
      {metaEntries.length > 0 && (
        <div className="discovery-entity-detail-meta">
          {metaEntries.map(([key, val]) => (
            <div key={key} className="entity-card-meta-item">
              <span className="entity-card-meta-key">{formatMetaKey(key)}: </span>
              <span className="entity-card-meta-value">
                {Array.isArray(val) ? val.join(', ') : String(val)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Relations */}
      {relations.length > 0 && (
        <div className="discovery-entity-detail-section">
          <div className="discovery-section-heading">
            {getString('discovery-entity-relations-title')}
          </div>
          <div className="discovery-entity-relations-list">
            {relations.map((rel) => {
              // Determine the "other" entity (not the current one)
              const isSource = rel.source_type === entity.entity_type && rel.source_name === entity.name;
              const otherName = isSource ? rel.target_name : rel.source_name;
              const otherType = isSource ? rel.target_type : rel.source_type;
              const dir = isSource ? '→' : '←';

              return (
                <div key={rel.id} className="discovery-entity-relation-item">
                  <span className="discovery-relation-dir">{dir}</span>
                  <span className="discovery-relation-type">{rel.relation_type}</span>
                  <span className="discovery-entity-type-badge small">{getEntityTypeLabel(otherType)}</span>
                  <span className="discovery-relation-target">{otherName}</span>
                  {rel.strength > 0 && (
                    <span className="discovery-relation-strength">
                      {(rel.strength * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Evidence Timeline */}
      <div className="discovery-entity-detail-section">
        <div className="discovery-section-heading">
          {getString('common-evidence')}
        </div>
        <EvidenceList evidence={evidence} />
      </div>

      {/* Mining Config Modal */}
      {miningConfigOpen && (
        <MiningConfigModal
          domainId={domainId}
          domainConfig={domainConfig}
          domainStatus={domainStatus}
          onClose={() => setMiningConfigOpen(false)}
          onConfigChanged={onConfigChanged}
        />
      )}
    </div>
  );
};

export default EntityDetailView;

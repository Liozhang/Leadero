/**
 * EntityCard — Displays a single domain entity as a card.
 *
 * Shows entity name, description, confidence, source badge, and library status.
 * Supports expandable detail and action menu.
 *
 * @module react/components/Discovery/EntityCard
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import { ENTITY_TYPE_LABELS } from './constants';
import type { DomainEntity } from '../../../types/discovery';

interface Props {
  entity: DomainEntity;
  onEdit?: (entity: DomainEntity) => void;
  onDelete?: (entity: DomainEntity) => void;
}

export const EntityCard: React.FC<Props> = ({ entity, onEdit, onDelete }) => {
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const confidencePct = Math.round(entity.confidence * 100);
  const confidenceColor = confidencePct >= 80 ? '#16a34a' : confidencePct >= 60 ? '#ca8a04' : '#dc2626';

  let metadata: Record<string, any> = {};
  try { metadata = JSON.parse(entity.metadata || '{}'); } catch { /* use empty */ }

  const metadataEntries = Object.entries(metadata).filter(
    ([, v]) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0),
  );

  return (
    <div style={{
      padding: '12px 14px',
      borderRadius: 8,
      border: '1px solid var(--border-primary)',
      background: 'var(--fill-primary)',
      marginBottom: 6,
    }}>
      {/* Top row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <span style={{
              fontSize: 10, padding: '1px 6px', borderRadius: 4,
              background: 'var(--fill-tertiary)',
              color: 'var(--fill-secondary)',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              flexShrink: 0,
            }}>
              {ENTITY_TYPE_LABELS[entity.entity_type] || entity.entity_type}
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--fill-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {entity.name}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginLeft: 8 }}>
          {/* Confidence badge */}
          <span title={`Confidence: ${confidencePct}%`} style={{
            fontSize: 10, fontWeight: 600,
            color: confidenceColor,
            display: 'flex', alignItems: 'center', gap: 2,
          }}>
            <span style={{
              width: 6, height: 6, borderRadius: 3, display: 'inline-block',
              background: confidenceColor,
            }} />
            {confidencePct}%
          </span>

          {/* Library status */}
          {entity.is_in_library === 1 && (
            <span title={getString('discovery-in-library') || 'In your library'} style={{
              fontSize: 10, padding: '1px 5px', borderRadius: 4,
              background: '#dcfce7', color: '#166534',
            }}>
              ✓ Lib
            </span>
          )}

          {/* Source badge */}
          <span style={{
            fontSize: 9, padding: '1px 5px', borderRadius: 4,
            background: entity.source === 'manual' ? '#fef3c7' : '#dbeafe',
            color: entity.source === 'manual' ? '#92400e' : '#1e40af',
          }}>
            {entity.source === 'manual' ? 'Manual' : 'AI'}
          </span>

          {/* Action menu */}
          {(onEdit || onDelete) && (
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  padding: '2px 4px', fontSize: 14, color: 'var(--fill-secondary)',
                  lineHeight: 1,
                }}
              >
                ⋯
              </button>
              {menuOpen && (
                <>
                  <div
                    style={{ position: 'fixed', inset: 0, zIndex: 9 }}
                    onClick={() => setMenuOpen(false)}
                  />
                  <div style={{
                    position: 'absolute',
                    right: 0,
                    top: '100%',
                    zIndex: 10,
                    background: 'var(--fill-primary)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 6,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                    minWidth: 100,
                    overflow: 'hidden',
                  }}>
                    {onEdit && (
                      <button
                        onClick={() => { setMenuOpen(false); onEdit(entity); }}
                        style={{
                          display: 'block', width: '100%', padding: '8px 14px',
                          border: 'none', background: 'none', cursor: 'pointer',
                          fontSize: 12, color: 'var(--fill-primary)', textAlign: 'left',
                        }}
                      >
                        {getString('discovery-edit') || 'Edit'}
                      </button>
                    )}
                    {onDelete && (
                      <button
                        onClick={() => { setMenuOpen(false); onDelete(entity); }}
                        style={{
                          display: 'block', width: '100%', padding: '8px 14px',
                          border: 'none', background: 'none', cursor: 'pointer',
                          fontSize: 12, color: '#dc2626', textAlign: 'left',
                        }}
                      >
                        {getString('discovery-delete') || 'Delete'}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Description */}
      <div style={{ fontSize: 12, color: 'var(--fill-secondary)', marginTop: 4, lineHeight: 1.4 }}>
        {expanded ? entity.description : (
          entity.description.length > 120
            ? entity.description.slice(0, 120) + '...'
            : entity.description
        )}
      </div>

      {/* Metadata */}
      {expanded && metadataEntries.length > 0 && (
        <div style={{
          marginTop: 8, padding: '8px 10px', borderRadius: 6,
          background: 'var(--fill-tertiary)',
          display: 'flex', flexWrap: 'wrap', gap: 8,
        }}>
          {metadataEntries.map(([key, val]) => (
            <div key={key} style={{ fontSize: 11 }}>
              <span style={{ color: 'var(--fill-tertiary)', textTransform: 'capitalize' }}>{key}: </span>
              <span style={{ color: 'var(--fill-secondary)', fontWeight: 500 }}>
                {Array.isArray(val) ? val.join(', ') : String(val)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Expand toggle */}
      {entity.description.length > 120 && (
        <button
          onClick={() => setExpanded(!expanded)}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            fontSize: 11, color: 'var(--accent-primary)', padding: '2px 0', marginTop: 2,
          }}
        >
          {expanded
            ? (getString('discovery-show-less') || 'Show less')
            : (getString('discovery-show-more') || 'Show more')}
        </button>
      )}
    </div>
  );
};

export default EntityCard;
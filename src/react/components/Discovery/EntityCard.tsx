/**
 * EntityCard — Displays a single domain entity as a card.
 *
 * Shows entity name, description, confidence, source badge, and library status.
 * Supports expandable detail and action menu via ContextMenu.
 *
 * All visual styles are defined in leadero-discovery.css
 * (.discovery-entity-card, .discovery-entity-type-badge, etc.)
 *
 * @module react/components/Discovery/EntityCard
 */

import React, { useState, useRef, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { getEntityTypeLabel } from './constants';
import { ContextMenu } from '../ui/ContextMenu';
import { MoreVerticalIconSvg } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import type { DomainEntity } from '../../../types/discovery';

/** Convert camelCase key to display format: "hIndex" -> "H Index" */
function formatMetaKey(key: string): string {
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

interface Props {
  entity: DomainEntity;
  onEdit?: (entity: DomainEntity) => void;
  onDelete?: (entity: DomainEntity) => void;
  onViewDetail?: (entity: DomainEntity) => void;
}

export const EntityCard: React.FC<Props> = ({ entity, onEdit, onDelete, onViewDetail }) => {
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>();
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const handleMenuOpen = useCallback(() => {
    if (menuBtnRef.current) {
      const rect = menuBtnRef.current.getBoundingClientRect();
      setMenuPos({ top: rect.bottom + 4, left: rect.right - 140 });
    }
    setMenuOpen(true);
  }, []);

  const confidencePct = Math.round(entity.confidence * 100);
  const confidenceLevel = confidencePct >= 80 ? 'high' : confidencePct >= 60 ? 'medium' : 'low';

  let metadata: Record<string, any> = {};
  try { metadata = JSON.parse(entity.metadata || '{}'); } catch { /* use empty */ }

  const metadataEntries = Object.entries(metadata).filter(
    ([, v]) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0),
  );

  const menuItems = [
    ...(onEdit ? [{
      label: getString('discovery-edit') || 'Edit',
      onClick: () => onEdit(entity),
    }] : []),
    ...(onDelete ? [{
      label: getString('discovery-delete') || 'Delete',
      onClick: () => onDelete(entity),
      danger: true,
    }] : []),
  ];

  return (
    <div className="discovery-entity-card">
      {/* Top row */}
      <div className="entity-card-top-row">
        <div className="entity-card-name-col">
          <div className="entity-card-name-row">
            <span className="discovery-entity-type-badge">
              {getEntityTypeLabel(entity.entity_type)}
            </span>
            <span
              className="discovery-entity-name"
              onClick={onViewDetail ? () => onViewDetail(entity) : undefined}
              role={onViewDetail ? 'button' : undefined}
              tabIndex={onViewDetail ? 0 : undefined}
            >
              {entity.name}
            </span>
          </div>
        </div>

        <div className="discovery-entity-badges">
          {/* Confidence badge */}
          <span className={`discovery-entity-confidence ${confidenceLevel}`} title={`Confidence: ${confidencePct}%`}>
            <span className="discovery-entity-confidence-dot" />
            {confidencePct}%
          </span>

          {/* Library status */}
          {entity.is_in_library === 1 && (
            <span className="discovery-entity-lib-badge" title={getString('discovery-in-library') || 'In your library'}>
              {getString('discovery-in-library-short')}
            </span>
          )}

          {/* Source badge */}
          <span className={`discovery-entity-source-badge ${entity.source === 'manual' ? 'manual' : 'ai'}`}>
            {entity.source === 'manual' ? getString('discovery-source-manual') : getString('discovery-source-ai')}
          </span>

          {/* Action menu */}
          {menuItems.length > 0 && (
            <div className="entity-card-menu-wrap">
              <button
                ref={menuBtnRef}
                onClick={() => menuOpen ? setMenuOpen(false) : handleMenuOpen()}
                className="entity-card-menu-btn"
                title={getString('discovery-entity-card-menu')}
              >
                <MoreVerticalIconSvg size={ICON.sm} />
              </button>
              {menuOpen && menuPos && (
                <ContextMenu
                  items={menuItems}
                  onClose={() => setMenuOpen(false)}
                  position={menuPos}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Description */}
      <div className="discovery-entity-desc" style={expanded ? { WebkitLineClamp: 'unset' } : undefined}>
        {entity.description}
      </div>

      {/* Metadata */}
      {expanded && metadataEntries.length > 0 && (
        <div className="entity-card-meta">
          {metadataEntries.map(([key, val]) => (
            <div key={key} className="entity-card-meta-item">
              <span className="entity-card-meta-key">{formatMetaKey(key)}: </span>
              <span className="entity-card-meta-value">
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
          className="entity-card-expand-btn"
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

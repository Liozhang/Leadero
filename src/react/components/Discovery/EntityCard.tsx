/**
 * EntityCard — Displays a single domain entity as a card.
 *
 * Shows entity name, description, confidence, source badge, and library status.
 * Supports expandable detail and action menu via ContextMenu.
 *
 * All visual styles are defined in discovery-entity.css
 * (.discovery-entity-card, .discovery-entity-type-badge, etc.)
 *
 * @module react/components/Discovery/EntityCard
 */

import React, { useState, useRef, useCallback, useMemo } from 'react';
import { useSetAtom } from 'jotai';
import { getString } from '../../utils/locale';
import { toErrorMessage } from '../../utils/error';
import { getEntityTypeLabel, getEntityIcon } from './constants';
import { TintedIcon } from '../ui/TintedIcon';
import { ContextMenu } from '../ui/ContextMenu';
import { MoreVerticalIconSvg, Icon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { addToastAtom } from '../../atoms/chat';
import type { DomainEntity } from '../../../types/discovery';
import { entityTracker } from '../../../core/entityTracking';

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
  const [checking, setChecking] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const addToast = useSetAtom(addToastAtom);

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

  const menuItems = useMemo(() => [
    ...(onEdit ? [{
      label: getString('btn-edit'),
      onClick: () => onEdit(entity),
    }] : []),
    ...(onDelete ? [{
      label: getString('btn-delete'),
      onClick: () => onDelete(entity),
      danger: true,
    }] : []),
    ...(metadata.tracking ? [{
      label: getString('entity-check-updates') || '检查更新',
      onClick: async () => {
        setMenuOpen(false);
        setChecking(true);
        try {
          const result = await entityTracker.check(entity.id);
          if (result.error) {
            addToast({ message: result.error, severity: 'error' });
          } else if (result.added > 0) {
            addToast({
              message: getString('entity-new-papers', { args: { count: result.added } }) || `发现 ${result.added} 篇新论文`,
              severity: 'success',
            });
          } else {
            addToast({ message: getString('entity-no-new-papers') || '无新论文', severity: 'info' });
          }
        } catch (e: any) {
          addToast({
            message: (toErrorMessage(e) || getString('entity-check-error')) || '检查更新失败',
            severity: 'error',
          });
        } finally {
          setChecking(false);
        }
      },
      disabled: checking,
      danger: checking,
    }] : []),
  ], [onEdit, onDelete, entity, metadata.tracking, checking, addToast]);

  return (
    <div className="discovery-entity-card">
      {/* Top row */}
      <div className="entity-card-top-row">
        <div className="entity-card-name-col">
          <div className="entity-card-name-row">
            <TintedIcon
              variant={entity.entity_type.replace(/_/g, '-')}
              size={36}
              title={getEntityTypeLabel(entity.entity_type)}
            >
              <Icon name={getEntityIcon(entity.entity_type)} size={20} />
            </TintedIcon>
            <span
              className="common-name"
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
            <span className="discovery-confidence-bar">
              <span className={`discovery-confidence-fill ${confidenceLevel}`} style={{ width: `${confidencePct}%` }} />
            </span>
            {confidencePct}%
          </span>

          {/* Library status */}
          {entity.is_in_library === 1 && (
            <span className="discovery-entity-lib-badge" title={getString('discovery-in-library')}>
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
                aria-label={getString('discovery-entity-card-menu')}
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

      {/* Tracking status */}
      {expanded && metadata.tracking && (
        <div className="entity-tracking-status">
          <span className="tracking-source">{metadata.tracking.source}</span>
          {metadata.tracking.lastSeenDate && (
            <span className="tracking-last-seen">上次: {metadata.tracking.lastSeenDate}</span>
          )}
          {metadata.tracking.status === 'error' && (
            <span className="tracking-error">!</span>
          )}
        </div>
      )}

      {/* Expand toggle */}
      {entity.description.length > 120 && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="entity-card-expand-btn"
        >
          {expanded
            ? getString('btn-show-less')
            : getString('btn-show-more')}
        </button>
      )}
    </div>
  );
};

export default EntityCard;

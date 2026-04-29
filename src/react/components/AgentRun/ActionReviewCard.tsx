/**
 * ActionReviewCard — Visual review of agent actions before/after execution.
 * Matches beaver-zotero's CreateItemAgentActionDisplay + NoteAgentActionDisplay pattern.
 * Collapsible card showing what the AI created (items, notes, etc.) with apply/reject.
 */

import React, { useState } from 'react';
import { ChevronDownIcon, TickIcon, CancelIcon, PlusIcon, FileTextIcon } from '../../utils/icons';

export interface AgentActionItem {
  id: string;
  title: string;
  type: 'item' | 'note' | 'collection' | 'tag';
  status: 'pending' | 'applied' | 'rejected';
  detail?: string;
}

interface ActionReviewCardProps {
  title: string;
  icon?: 'item' | 'note';
  actions: AgentActionItem[];
  onApply?: (actionId: string) => void;
  onReject?: (actionId: string) => void;
  onApplyAll?: () => void;
  onRejectAll?: () => void;
}

export const ActionReviewCard: React.FC<ActionReviewCardProps> = ({
  title,
  icon = 'item',
  actions,
  onApply,
  onReject,
  onApplyAll,
  onRejectAll,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  if (actions.length === 0) return null;

  const pendingCount = actions.filter((a) => a.status === 'pending').length;

  return (
    <div className="action-review-card">
      <div
        className="action-review-header"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <span className="action-review-icon">
          {icon === 'note' ? <FileTextIcon size={14} /> : <PlusIcon size={14} />}
        </span>
        <span className="action-review-title">{title}</span>
        {pendingCount > 0 && (
          <span className="action-review-badge">{pendingCount}</span>
        )}
        <span className="flex-1" />
        <ChevronDownIcon
          size={12}
          className={`chevron-toggle${isExpanded ? ' expanded' : ''}`}
        />
      </div>

      {isExpanded && (
        <div className="action-review-content">
          {actions.map((action) => (
            <div
              key={action.id}
              className={`action-review-item${action.status === 'rejected' ? ' rejected' : ''}${action.status === 'applied' ? ' applied' : ''}`}
              onMouseEnter={() => setHoveredId(action.id)}
              onMouseLeave={() => setHoveredId(null)}
            >
              <div className="action-review-item-info">
                <span className="action-review-item-title">
                  {action.status === 'rejected' && <span className="line-through">{action.title}</span>}
                  {action.status !== 'rejected' && action.title}
                </span>
                {action.detail && (
                  <span className="action-review-item-detail">{action.detail}</span>
                )}
              </div>
              {action.status === 'pending' && hoveredId === action.id && (
                <div className="action-review-item-actions">
                  {onReject && (
                    <button
                      className="variant-ghost icon-only"
                      onClick={(e) => { e.stopPropagation(); onReject(action.id); }}
                      title="Reject"
                    >
                      <CancelIcon size={12} />
                    </button>
                  )}
                  {onApply && (
                    <button
                      className="variant-surface icon-only"
                      onClick={(e) => { e.stopPropagation(); onApply(action.id); }}
                      title="Apply"
                    >
                      <TickIcon size={12} />
                    </button>
                  )}
                </div>
              )}
              {action.status === 'applied' && (
                <span className="action-review-status font-color-green">Applied</span>
              )}
              {action.status === 'rejected' && (
                <span className="action-review-status font-color-red">Rejected</span>
              )}
            </div>
          ))}

          {pendingCount > 1 && (onApplyAll || onRejectAll) && (
            <div className="action-review-footer">
              <span className="flex-1" />
              {onRejectAll && (
                <button className="variant-ghost has-text" onClick={onRejectAll}>
                  Reject All
                </button>
              )}
              {onApplyAll && (
                <button className="variant-surface has-text" onClick={onApplyAll}>
                  Apply All
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

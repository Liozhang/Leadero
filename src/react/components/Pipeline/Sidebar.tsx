/**
 * Sidebar — Left navigation panel for PipelineDashboard.
 *
 * Three tabs: Protocol / Pipeline / Template.
 * Displays grouped item list, refresh, and new-item buttons.
 * Uses design tokens (CSS variables) for all colors/spacing.
 */

import React from 'react';
import EmptyState from '../ui/EmptyState';
import { getString } from '../../utils/locale';

export type SidebarSection = 'protocol' | 'pipeline' | 'template';

export type SelectionType =
  | { kind: 'protocol'; id: string }
  | { kind: 'pipeline'; id: string }
  | { kind: 'template'; id: string }
  | null;

interface SidebarProps {
  section: SidebarSection;
  onSectionChange: (s: SidebarSection) => void;
  protocols: Array<{ id: string; name: string; category?: string }>;
  pipelines: Array<{ id: string; name: string; category?: string }>;
  selection: SelectionType;
  onSelect: (s: SelectionType) => void;
  loading: boolean;
  onRefresh: () => void;
  onNew: () => void;
}

const SECTION_LABEL_KEYS: Record<SidebarSection, string> = {
  protocol: 'pipeline-sidebar-section-protocol',
  pipeline: 'pipeline-sidebar-section-pipeline',
  template: 'pipeline-sidebar-section-template',
};

/* Shared button styles (M2: extract repeated inline style) */
const actionBtnStyle: React.CSSProperties = {
  flex: 1,
  fontSize: '11px',
  padding: '4px 8px',
  background: 'transparent',
  border: '1px solid var(--fill-quinary)',
  borderRadius: '4px',
  cursor: 'pointer',
  color: 'var(--text-primary)',
};

const tabBtnBase: React.CSSProperties = {
  flex: 1,
  padding: '4px 8px',
  border: '1px solid var(--fill-quinary)',
  borderRadius: '4px',
  cursor: 'pointer',
  fontSize: '11px',
  color: 'var(--text-primary)',
};

export default function Sidebar(props: SidebarProps): React.ReactElement {
  const {
    section,
    onSectionChange,
    protocols,
    pipelines,
    selection,
    onSelect,
    loading,
    onRefresh,
    onNew,
  } = props;

  const items = section === 'protocol'
    ? protocols
    : section === 'pipeline'
      ? pipelines
      : []; // template section uses EmptyState, no list

  /* Group items by category */
  const grouped = items.reduce<Record<string, typeof items>>((acc, item) => {
    const key = item.category ?? 'uncategorized';
    (acc[key] ??= []).push(item);
    return acc;
  }, {});

  return (
    <aside style={{
      width: '240px',
      minWidth: '240px',
      borderRight: '1px solid var(--fill-quaternary)',
      overflow: 'auto',
      padding: '8px',
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Section tabs */}
      <div role="tablist" style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
        {(['protocol', 'pipeline', 'template'] as const).map(s => {
          const active = section === s;
          return (
            <button
              key={s}
              role="tab"
              aria-selected={active}
              onClick={() => onSectionChange(s)}
              style={{
                ...tabBtnBase,
                background: active ? 'var(--fill-secondary)' : 'transparent',
              }}
            >
              {getString(SECTION_LABEL_KEYS[s])}
            </button>
          );
        })}
      </div>

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
        <button
          onClick={onRefresh}
          disabled={loading}
          aria-label={getString('pipeline-sidebar-refresh')}
          style={{
            ...actionBtnStyle,
            cursor: loading ? 'not-allowed' : 'pointer',
            opacity: loading ? 0.5 : 1,
          }}
        >
          {loading ? '…' : getString('pipeline-sidebar-refresh')}
        </button>
        <button
          onClick={onNew}
          aria-label={getString('pipeline-sidebar-new')}
          style={actionBtnStyle}
        >
          {getString('pipeline-sidebar-new')}
        </button>
      </div>

      {/* Content area */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {section === 'template' ? (
          <EmptyState
            title={getString('pipeline-sidebar-templates-title')}
            desc={getString('pipeline-sidebar-templates-desc')}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title={getString('pipeline-sidebar-no-items')}
            desc={getString('pipeline-sidebar-no-items-desc', {
              type: getString(SECTION_LABEL_KEYS[section]),
            })}
          />
        ) : (
          Object.entries(grouped).map(([category, list]) => (
            <div key={category}>
              <div style={{
                fontSize: '10px',
                color: 'var(--text-secondary)',
                textTransform: 'uppercase' as const,
                margin: '8px 0 4px',
                letterSpacing: '0.5px',
              }}>
                {category}
              </div>
              {list.map(item => {
                const isSelected = selection?.id === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelect({ kind: section, id: item.id })}
                    aria-pressed={isSelected}
                    aria-label={item.name}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '6px 8px',
                      cursor: 'pointer',
                      borderRadius: '4px',
                      background: isSelected ? 'var(--fill-secondary)' : 'transparent',
                      border: 'none',
                      fontSize: '12px',
                      color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                      transition: 'background 0.15s',
                    }}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}

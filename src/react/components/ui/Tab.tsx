/**
 * Tab / TabBar — Shared tab molecule + container with WAI-ARIA keyboard nav.
 *
 * TabBar manages a tablist with roving tabindex + arrow/Home/End navigation
 * (extracted from HubTopTabs to serve all sub-tabs uniformly).
 *
 * Variants (visual weight, descending):
 *   - solid:   active tab = brand-red solid fill + white text (top-level functab)
 *   - pill:    active tab = brand-bg rounded fill (layer chips, segment controls)
 *   - underline (default): active tab = brand bottom-border (sub-tabs)
 *
 * Usage:
 *   <TabBar variant="underline" activeId={tab} onChange={setTab}
 *     tabs={[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]} />
 *
 * @module react/components/ui/Tab
 */

import React, { useCallback } from 'react';

export type TabVariant = 'solid' | 'underline' | 'pill';

export interface TabConfig {
  id: string;
  /** Label text (ReactNode allows icons). */
  label: React.ReactNode;
  /** Optional leading icon component. */
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  disabled?: boolean;
}

interface TabBarProps {
  /** Visual weight variant. underline=sub-tab, solid=top, pill=segment. */
  variant?: TabVariant;
  /** Currently active tab id. */
  activeId: string;
  /** Tab configs in display order. */
  tabs: TabConfig[];
  /** Called when user selects a tab (click or keyboard nav). */
  onChange: (id: string) => void;
  /** Optional aria-label for the tablist. */
  ariaLabel?: string;
  /** Extra className for the tablist container. */
  className?: string;
}

/**
 * TabBar — renders a role=tablist with full keyboard navigation.
 * ArrowLeft/Right cycle, Home/End jump to first/last. Roving tabindex
 * (only active tab has tabIndex=0, others -1).
 */
export function TabBar({
  variant = 'underline',
  activeId,
  tabs,
  onChange,
  ariaLabel,
  className = '',
}: TabBarProps): React.ReactElement {
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    const enabled = tabs.filter(t => !t.disabled);
    if (enabled.length === 0) return;
    const idx = enabled.findIndex(t => t.id === activeId);
    let nextIdx = -1;
    switch (e.key) {
      case 'ArrowRight': nextIdx = (idx + 1) % enabled.length; break;
      case 'ArrowLeft':  nextIdx = (idx - 1 + enabled.length) % enabled.length; break;
      case 'Home':       nextIdx = 0; break;
      case 'End':        nextIdx = enabled.length - 1; break;
      default: return;
    }
    e.preventDefault();
    onChange(enabled[nextIdx].id);
  }, [activeId, tabs, onChange]);

  return (
    <div
      className={`leadero-tabbar leadero-tabbar--${variant}${className ? ' ' + className : ''}`}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
    >
      {tabs.map(tab => {
        const isActive = tab.id === activeId;
        const Icon = tab.icon;
        return (
          <button
            type="button"
            key={tab.id}
            className={`leadero-tab${isActive ? ' active' : ''}`}
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
          >
            {Icon && <Icon />}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export default TabBar;

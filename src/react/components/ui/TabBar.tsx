/**
 * TabBar — Unified tab switching component with ARIA accessibility.
 *
 * Renders a horizontal tab strip with optional count badges.
 * Uses discovery CSS classes for styling.
 *
 * @module react/components/ui/TabBar
 */

import React from 'react';

export interface TabItem {
  key: string;
  label: React.ReactNode;
  count?: number | null;
}

interface TabBarProps {
  tabs: TabItem[];
  activeKey: string;
  onChange: (key: string) => void;
  className?: string;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeKey,
  onChange,
  className,
}) => {
  const containerClasses = [
    'discovery-tab-bar',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={containerClasses} role="tablist">
      {tabs.map((tab) => {
        const isActive = activeKey === tab.key;
        const btnClasses = [
          'discovery-tab-btn',
          isActive ? 'active' : '',
        ].filter(Boolean).join(' ');

        return (
          <button
            key={tab.key}
            className={btnClasses}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
          >
            {tab.label}
            {tab.count != null && (
              <span className="discovery-tab-count">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};

/**
 * Sidebar — Left navigation panel for PipelineDashboard.
 *
 * Three tabs: Protocol / Pipeline / Template.
 * Displays grouped item list, refresh, and new-item buttons.
 * Uses leadero-pipeline.css (token-driven, scoped under .leadero-root).
 */

import React from "react";
import EmptyState from "../ui/EmptyState";
import { getString } from "../../utils/locale";
import { formatCategory } from "./categories";

export type SidebarSection = "protocol" | "pipeline" | "template";

export type SelectionType =
  | { kind: "protocol"; id: string }
  | { kind: "pipeline"; id: string }
  | { kind: "template"; id: string }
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
  protocol: "pipeline-sidebar-section-protocol",
  pipeline: "pipeline-sidebar-section-pipeline",
  template: "pipeline-sidebar-section-template",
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

  const items =
    section === "protocol"
      ? protocols
      : section === "pipeline"
        ? pipelines
        : []; // template section uses EmptyState, no list

  /* Group items by category */
  const grouped = items.reduce<Record<string, typeof items>>((acc, item) => {
    const key = item.category ?? "uncategorized";
    (acc[key] ??= []).push(item);
    return acc;
  }, {});

  return (
    <aside className="pipeline-dash-sidebar">
      {/* Section tabs */}
      <div role="tablist" className="pipeline-tabs">
        {(["protocol", "pipeline", "template"] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={section === s}
            onClick={() => onSectionChange(s)}
            className={`pipeline-tab${section === s ? " active" : ""}`}
          >
            {getString(SECTION_LABEL_KEYS[s])}
          </button>
        ))}
      </div>

      {/* Action buttons */}
      <div className="pipeline-action-row">
        <button
          onClick={onRefresh}
          disabled={loading}
          aria-label={getString("btn-refresh")}
          className="pipeline-action-btn"
        >
          {loading ? "…" : getString("btn-refresh")}
        </button>
        <button
          onClick={onNew}
          aria-label={getString("pipeline-sidebar-new")}
          className="pipeline-action-btn"
        >
          {getString("pipeline-sidebar-new")}
        </button>
      </div>

      {/* Content area */}
      <div className="pipeline-list-content">
        {section === "template" ? (
          <EmptyState
            title={getString("pipeline-sidebar-templates-title")}
            desc={getString("pipeline-sidebar-templates-desc")}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title={getString("pipeline-sidebar-no-items")}
            desc={getString("pipeline-sidebar-no-items-desc", {
              type: getString(SECTION_LABEL_KEYS[section]),
            })}
          />
        ) : (
          Object.entries(grouped).map(([category, list]) => (
            <div key={category}>
              <div className="pipeline-list-group-title">
                {formatCategory(category)}
              </div>
              {list.map((item) => {
                const isSelected = selection?.id === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelect({ kind: section, id: item.id })}
                    aria-pressed={isSelected}
                    aria-label={item.name}
                    className={`pipeline-list-item${isSelected ? " selected" : ""}`}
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

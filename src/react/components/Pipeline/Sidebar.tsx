/**
 * Sidebar — 左侧关系树导航。
 *
 * 顶部: 搜索框（300ms 防抖） + 标签 chip（多选 OR） + 新建按钮（弹出菜单）。
 * 树: 「流程」组（可展开,显示引用的方法） + 「独立方法」组（未被引用的方法）。
 * 全部从传入的 protocols + pipelines 内存派生,无 Bridge 请求。
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import EmptyState from "../ui/EmptyState";
import Button from "../ui/Button";
import { getString } from "../../utils/locale";
import {
  buildRelationTree,
  collectAllTags,
  type RelationTree,
} from "./relationTree";
import type { Protocol, Pipeline } from "../../../core/protocol/types";

export type SelectionType =
  | { kind: "protocol"; id: string }
  | { kind: "pipeline"; id: string }
  | null;

interface SidebarProps {
  protocols: Protocol[];
  pipelines: Pipeline[];
  selection: SelectionType;
  onSelect: (s: SelectionType) => void;
  loading: boolean;
  onRefresh: () => void;
  onNew: (kind: "protocol" | "pipeline") => void;
}

export default function Sidebar(props: SidebarProps): React.ReactElement {
  const { protocols, pipelines, selection, onSelect, loading, onRefresh, onNew } = props;

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);

  /* 搜索防抖 300ms */
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  /* 点外部关闭新建菜单 */
  useEffect(() => {
    if (!newMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [newMenuOpen]);

  const allTags = useMemo(
    () => collectAllTags(pipelines, protocols),
    [pipelines, protocols],
  );
  const tree: RelationTree = useMemo(
    () => buildRelationTree(pipelines, protocols, { search, tags: selectedTags }),
    [pipelines, protocols, search, selectedTags],
  );

  const isEmpty =
    tree.workflows.length === 0 && tree.independentMethods.length === 0;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const toggleExpand = (pipelineId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pipelineId)) next.delete(pipelineId);
      else next.add(pipelineId);
      return next;
    });
  };

  const handleNewClick = (kind: "protocol" | "pipeline") => {
    setNewMenuOpen(false);
    onNew(kind);
  };

  return (
    <aside className="pipeline-dash-sidebar">
      {/* 搜索框 */}
      <input
        type="text"
        className="pipeline-search-input"
        placeholder={getString("pipeline-sidebar-search-placeholder")}
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />

      {/* 标签筛选 */}
      {allTags.length > 0 && (
        <div className="pipeline-tags-row">
          <div className="pipeline-tags-title">
            {getString("pipeline-sidebar-tags-title")}
          </div>
          <div className="pipeline-tags-chips">
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => toggleTag(tag)}
                className={`pipeline-tag-chip${selectedTags.includes(tag) ? " selected" : ""}`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 操作行: 刷新 + 新建（菜单） */}
      <div className="pipeline-action-row">
        <Button
          variant="outline"
          size="md"
          onClick={onRefresh}
          disabled={loading}
          aria-label={getString("btn-refresh")}
        >
          {loading ? "…" : getString("btn-refresh")}
        </Button>
        <div className="pipeline-new-wrap" ref={newMenuRef}>
          <Button
            variant="outline"
            size="md"
            onClick={() => setNewMenuOpen((v) => !v)}
            aria-label={getString("pipeline-sidebar-new")}
          >
            {getString("pipeline-sidebar-new")}
          </Button>
          {newMenuOpen && (
            <div className="pipeline-new-menu" role="menu">
              <button
                role="menuitem"
                className="pipeline-new-menu-item"
                onClick={() => handleNewClick("protocol")}
              >
                {getString("pipeline-sidebar-new-method")}
              </button>
              <button
                role="menuitem"
                className="pipeline-new-menu-item"
                onClick={() => handleNewClick("pipeline")}
              >
                {getString("pipeline-sidebar-new-workflow")}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 树内容 */}
      <div className="pipeline-tree">
        {isEmpty ? (
          <EmptyState
            title={getString("pipeline-tree-no-match")}
            desc={search || selectedTags.length > 0 ? "" : getString("pipeline-sidebar-no-items-desc")}
          />
        ) : (
          <>
            {tree.workflows.length > 0 && (
              <div className="pipeline-tree-group">
                <div className="pipeline-tree-group-title">
                  {getString("pipeline-tree-group-workflows")}
                </div>
                {tree.workflows.map((node) => {
                  const isExpanded = expanded.has(node.pipeline.id);
                  const isSel = selection?.kind === "pipeline" && selection.id === node.pipeline.id;
                  return (
                    <div key={node.pipeline.id} className="pipeline-tree-node">
                      <div className={`pipeline-tree-row${isSel ? " selected" : ""}`}>
                        <button
                          className="pipeline-tree-toggle"
                          onClick={() => toggleExpand(node.pipeline.id)}
                          aria-label={isExpanded ? "collapse" : "expand"}
                        >
                          {isExpanded ? "▾" : "▸"}
                        </button>
                        <button
                          className="pipeline-tree-label"
                          onClick={() => onSelect({ kind: "pipeline", id: node.pipeline.id })}
                          aria-pressed={isSel}
                        >
                          {node.pipeline.name}
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="pipeline-tree-children">
                          {node.referencedMethods.map((m) => (
                            <MethodChild
                              key={m.stepId}
                              name={m.protocol?.name}
                              deleted={m.protocol === null}
                              isSelected={
                                m.protocol !== null &&
                                selection?.kind === "protocol" &&
                                selection.id === m.protocol.id
                              }
                              onSelect={
                                m.protocol
                                  ? () => onSelect({ kind: "protocol", id: m.protocol!.id })
                                  : undefined
                              }
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tree.independentMethods.length > 0 && (
              <div className="pipeline-tree-group">
                <div className="pipeline-tree-group-title">
                  {getString("pipeline-tree-group-independent", {
                    count: tree.independentMethods.length,
                  })}
                </div>
                {tree.independentMethods.map((node) => {
                  const isSel =
                    selection?.kind === "protocol" && selection.id === node.protocol.id;
                  return (
                    <button
                      key={node.protocol.id}
                      onClick={() => onSelect({ kind: "protocol", id: node.protocol.id })}
                      aria-pressed={isSel}
                      className={`pipeline-tree-leaf${isSel ? " selected" : ""}`}
                    >
                      {node.protocol.name}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

/** 方法子节点（流程展开后的引用方法） */
function MethodChild({
  name,
  deleted,
  isSelected,
  onSelect,
}: {
  name?: string;
  deleted: boolean;
  isSelected: boolean;
  onSelect?: () => void;
}): React.ReactElement {
  if (deleted || !onSelect) {
    return (
      <div className="pipeline-tree-leaf pipeline-tree-deleted" aria-disabled="true">
        {getString("pipeline-tree-deleted-method")}
      </div>
    );
  }
  return (
    <button
      onClick={onSelect}
      aria-pressed={isSelected}
      className={`pipeline-tree-leaf${isSelected ? " selected" : ""}`}
    >
      {name}
    </button>
  );
}

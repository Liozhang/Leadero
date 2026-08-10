/**
 * SessionOutputSection — 会话产出追踪（独立窗口操作面板内）。
 *
 * 显示当前会话中 agent 执行的写操作汇总：按工具分组计数，并突出"生成笔记数"。
 * 让"本轮对话改了多少条目、生成多少笔记"可见——文库运维产出的会话级镜像。
 *
 * 数据获取：sessionId 变化时 fetchSessionOutput；订阅 onSessionOutput 接收结果，
 * 丢弃 sessionId 不匹配的过期结果。agent 一轮执行结束后会刷新（由调用方触发）。
 *
 * @module react/components/Sidebar/SessionOutputSection
 */

import { useState, useEffect } from "react";
import type {
  SessionOutputSummary,
  WriteActionGroup,
} from "../../../types/sessionOutput";
import {
  fetchSessionOutput,
  onSessionOutput,
} from "../../utils/sessionOutputBridge";
import { getString } from "../../utils/locale";
import { ICON } from "../../utils/iconSizes";
import {
  EditIcon,
  NoteIcon,
  TagIcon,
  ShareNetworkIcon,
  PaperclipIcon,
  ShieldCheckIcon,
  DownloadIcon,
  TrashIcon,
  SparklesIcon,
} from "../../utils/icons";

export interface SessionOutputSectionProps {
  /** Active session id — refetches when it changes. */
  sessionId: string;
}

/** Category → icon mapping for glanceable grouping. */
function categoryIcon(category: string) {
  switch (category) {
    case "note":
      return <NoteIcon size={ICON.xs} />;
    case "annotation":
      return <EditIcon size={ICON.xs} />;
    case "metadata":
      return <TagIcon size={ICON.xs} />;
    case "tags":
      return <TagIcon size={ICON.xs} />;
    case "citation":
      return <ShareNetworkIcon size={ICON.xs} />;
    case "attachment":
      return <PaperclipIcon size={ICON.xs} />;
    case "evaluation":
      return <ShieldCheckIcon size={ICON.xs} />;
    case "export":
      return <DownloadIcon size={ICON.xs} />;
    case "delete":
      return <TrashIcon size={ICON.xs} />;
    default:
      return <SparklesIcon size={ICON.xs} />;
  }
}

/** Human-readable label for a tool name, with count placeholder. */
function toolLabel(toolName: string): string {
  // Use localized key if available, otherwise fall back to the tool name
  const key = `session-output-tool-${toolName}`;
  const label = getString(key);
  // getString returns the key itself when not found — fall back to a cleaned tool name
  if (label === key) {
    return toolName.replace(/-/g, " ");
  }
  return label;
}

export function SessionOutputSection({
  sessionId,
}: SessionOutputSectionProps): React.ReactElement | null {
  const [summary, setSummary] = useState<SessionOutputSummary | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    setSummary(null);
    fetchSessionOutput(sessionId);
    const unsub = onSessionOutput((s) => {
      // Discard stale results from a previous session
      if (s.sessionId === sessionId) setSummary(s);
    });
    return unsub;
  }, [sessionId]);

  if (!summary || summary.totalWrites === 0) return null;

  return (
    <div className="leadero-session-output">
      <div className="leadero-session-output-header">
        <span className="leadero-session-output-title">
          {getString("session-output-title")}
        </span>
        {summary.generatedNotes > 0 && (
          <span className="leadero-session-output-notes-badge">
            {getString("session-output-generated-notes", {
              args: { count: summary.generatedNotes },
            })}
          </span>
        )}
      </div>
      <div className="leadero-session-output-list">
        {summary.groups.map((group) => (
          <OutputRow key={group.toolName} group={group} />
        ))}
      </div>
    </div>
  );
}

function OutputRow({ group }: { group: WriteActionGroup }): React.ReactElement {
  return (
    <div
      className="leadero-session-output-row"
      title={group.sample || group.toolName}
    >
      <span className="leadero-session-output-row-icon">
        {categoryIcon(group.category)}
      </span>
      <span className="leadero-session-output-row-label">
        {toolLabel(group.toolName)}
      </span>
      {group.sample && (
        <span className="leadero-session-output-row-sample">
          {group.sample}
        </span>
      )}
      <span className="leadero-session-output-row-count">{group.count}</span>
    </div>
  );
}

/**
 * AgentRail — 独立窗口的角色列表（可折叠左栏）。
 *
 * 把 8+ 个无自动路由的 preset 角色（peer-reviewer/writing-coach/...）显式列出，
 * 让独立窗口用户能发现并切换 agent 角色。侧边栏（reader/library）不渲染本组件
 * ——侧边栏锁定 reader-copilot，不该出现角色切换。
 *
 * 数据复用 agentsAtom（AgentInfo[]，已过滤 system 级 soul）。切换复用
 * setActiveSoul + sendToBackend("switchSoul")，与 useSessionActions.handleAgentSelect
 * 同链路。
 *
 * @module react/components/Sidebar/AgentRail
 */

import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { agentsAtom, selectedAgentIdAtom } from "../../atoms/sidebar";
import { activeSoulIdAtom } from "../../atoms/chat";
import { sendToBackend } from "../../utils/bridge";
import { getSoulName } from "../../utils/locale";
import { getSoulTags } from "../../utils/soulTags";
import { addToastAtom } from "../../atoms/chat";
import { getString } from "../../utils/locale";
import { ICON } from "../../utils/iconSizes";
import {
  BotIcon,
  BookOpenIcon,
  LightbulbIcon,
  NoteIcon,
  BroomIcon,
  ShieldCheckIcon,
  EditIcon,
  ChatBubbleIcon,
  GlobeIcon,
  UserIcon,
  AlertIcon,
  LayersIcon,
  FolderIcon,
  PanelLeftIcon,
} from "../../utils/icons";
import Button from "@/components/ui/button";

/** 图标组件类型（接受 size 等 props） */
type IconCmp = React.ComponentType<{
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}>;

/** soulId → 语义图标映射。未知 soul 兜底 BotIcon。 */
function soulIcon(soulId: string): IconCmp {
  const map: Record<string, IconCmp> = {
    "reader-copilot": BookOpenIcon,
    "synthesis-agent": LightbulbIcon,
    "digest-agent": NoteIcon,
    "organization-master": BroomIcon,
    "peer-reviewer": ShieldCheckIcon,
    "writing-coach": EditIcon,
    "rebuttal-strategist": ChatBubbleIcon,
    "translation-bridge": GlobeIcon,
    "lab-senior": UserIcon,
    "devils-advocate": AlertIcon,
    "design-advisor": LayersIcon,
    "datasource-manager": FolderIcon,
  };
  return map[soulId] ?? BotIcon;
}

export function AgentRail(): React.ReactElement | null {
  const agents = useAtomValue(agentsAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const setActiveSoul = useSetAtom(activeSoulIdAtom);
  const setSelectedAgentId = useSetAtom(selectedAgentIdAtom);
  const addToast = useSetAtom(addToastAtom);
  const [collapsed, setCollapsed] = useState(false);

  if (agents.length === 0) return null;

  async function handleSelect(soulId: string) {
    if (soulId === activeSoulId) return;
    const prev = activeSoulId;
    // Set both atoms: activeSoulIdAtom drives UI highlight,
    // selectedAgentIdAtom drives the agentId that sendMessage sends to the
    // backend for routing (resolveAgentConfig → getAgent(agentId) → tools + soul).
    // For preset/system agents, agent.id === agent.soulId, so the same value works.
    setActiveSoul(soulId);
    setSelectedAgentId(soulId);
    try {
      sendToBackend("switchSoul", { soulId });
    } catch {
      setActiveSoul(prev ?? "default");
      setSelectedAgentId(undefined);
      addToast({
        message: getString("sidebar-error-switch-soul"),
        severity: "error",
      });
    }
  }

  return (
    <nav
      className={`leadero-agent-rail${collapsed ? " is-collapsed" : ""}`}
      aria-label={getString("agent-rail-label")}
    >
      <Button
        variant="ghost"
        size="icon"
        className="leadero-agent-rail-toggle"
        onClick={() => setCollapsed((c) => !c)}
        aria-label={getString("agent-rail-toggle")}
        tooltip={getString("agent-rail-toggle")}
      >
        <PanelLeftIcon size={ICON.sm} />
      </Button>
      <div className="leadero-agent-rail-list">
        {agents.map((agent) => {
          const Icon = soulIcon(agent.soulId || agent.id);
          const isActive = (agent.soulId || agent.id) === activeSoulId;
          const name = getSoulName(agent.soulId || agent.id, agent.name);
          const tags = getSoulTags(agent.id);
          return (
            <Button
              key={agent.id}
              variant="ghost"
              size="icon"
              className={`leadero-agent-rail-item${isActive ? " is-active" : ""}`}
              onClick={() => handleSelect(agent.soulId || agent.id)}
              aria-current={isActive ? "true" : undefined}
              tooltip={tags ? `${name} · ${tags}` : name}
              aria-label={name}
            >
              <Icon size={ICON.base} />
              {!collapsed && (
                <span className="leadero-agent-rail-item-label">{name}</span>
              )}
            </Button>
          );
        })}
      </div>
    </nav>
  );
}

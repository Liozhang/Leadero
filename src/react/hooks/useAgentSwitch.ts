/**
 * useAgentSwitch — 唯一的 agent 角色切换逻辑（布局 P4：三入口收敛）。
 *
 * AgentRail（窗口左栏）、Toolbar（输入区下拉）、SessionPane（历史浮层 soul
 * 选择器）之前各自手写同一套 setActiveSoul + setSelectedAgentId + switchSoul
 * + 失败回滚，行为可能分叉。此 hook 收敛为单源实现：
 *
 *   - setActiveSoulIdAtom 驱动 UI 高亮 + prompt/history
 *   - setSelectedAgentIdAtom 驱动 sendMessage 的 agentId（resolveAgentConfig
 *     → getAgent(agentId) → tools + soul）；漏掉它会导致 agent 的工具白名单
 *     与权限矩阵静默丢失
 *   - 切换失败回滚到原 soul 并 toast
 *   - 目标即当前 soul 时直接跳过（幂等）
 *
 * 调用方通过可选回调接入各自的 UI 状态（busy 指示 / 关闭选择器）。
 */

import { useCallback } from "react";
import { useSetAtom } from "jotai";
import { addToastAtom, activeSoulIdAtom } from "../atoms/chat";
import { selectedAgentIdAtom } from "../atoms/sidebar";
import { sendToBackend } from "../utils/bridge";
import { getString } from "../utils/locale";

export interface UseAgentSwitchOptions {
  /** 切换期间置 busy（如 SessionPane 的 switchingSoul 状态） */
  onSwitching?: (busy: boolean) => void;
  /** 切换成功后收尾（如关闭 soul 下拉） */
  onSelected?: () => void;
}

export function useAgentSwitch(opts: UseAgentSwitchOptions = {}) {
  const setActiveSoul = useSetAtom(activeSoulIdAtom);
  const setSelectedAgentId = useSetAtom(selectedAgentIdAtom);
  const addToast = useSetAtom(addToastAtom);
  const { onSwitching, onSelected } = opts;

  const selectAgent = useCallback(
    async (soulId: string, activeSoulId: string | null) => {
      if (soulId === activeSoulId) return;
      const prev = activeSoulId;
      setActiveSoul(soulId);
      setSelectedAgentId(soulId);
      onSwitching?.(true);
      try {
        await sendToBackend("switchSoul", { soulId });
        onSelected?.();
      } catch (e) {
        Zotero.debug("[Leadero] useAgentSwitch: " + e);
        setActiveSoul(prev ?? "default");
        setSelectedAgentId(undefined);
        addToast({
          message: getString("sidebar-error-switch-soul"),
          severity: "error",
        });
      } finally {
        onSwitching?.(false);
      }
    },
    [setActiveSoul, setSelectedAgentId, addToast, onSwitching, onSelected],
  );

  return { selectAgent };
}

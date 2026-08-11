/**
 * AgentSection — agent.subAgentMaxConcurrent + soul 选择器。
 * 消费时机：A 类（constants.ts:23 getSubAgentMaxConcurrent 每次读；soul 切换实时）。
 *
 * Soul 列表从 SoulManager.listVisibleSouls() 拉（通过 soul.list bridge case），
 * 切换走 soul.switchSoul。SoulManager 的实现会即时更新活跃 soul。
 *
 * 注：完整的 Agent CRUD UI（agent 列表 + 详情 modal）属 Phase 后续工作，
 * 这里只迁全局参数 + soul 选择这两个轻量字段。
 */
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { NumberField } from "./PrefFields";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/button";

interface SoulConfig {
  id: string;
  name: string;
  // SoulConfig 真实字段是 personality（必填），无 description。
  // UI 展示用 personality 作为副文本（SoulManager.listVisibleSouls 返回完整字段）。
  personality?: string;
}

export function AgentSection(): React.ReactElement {
  const [souls, setSouls] = useState<SoulConfig[]>([]);
  const [activeSoul, setActiveSoul] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, active] = await Promise.all([
          hubRequest<SoulConfig[]>("soul.list"),
          hubRequest<string>("soul.getActive"),
        ]);
        if (cancelled) return;
        setSouls(list ?? []);
        setActiveSoul(active ?? "");
      } catch (e) {
        if (!cancelled) toast.error(toErrorMessage(e, "Load failed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const switchSoul = useCallback(
    async (id: string) => {
      if (id === activeSoul) return;
      try {
        await hubRequest("soul.switchSoul", { id });
        setActiveSoul(id);
        toast.success(getString("hub-settings-saved"));
      } catch (e) {
        toast.error(toErrorMessage(e, "Switch failed"));
      }
    },
    [activeSoul, toast],
  );

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-agent">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-agent")}
          </h2>
        </header>

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-global")}
          </div>
          <div className="hub-settings-card-body">
            <NumberField
              prefKey="agent.subAgentMaxConcurrent"
              labelKey="pref-agent-subagent-max-concurrent-label"
              descKey="pref-agent-subagent-max-concurrent-desc"
              defaultValue={3}
              min={1}
              max={10}
              step={1}
            />
          </div>
        </div>

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-soul")}
          </div>
          <div className="hub-settings-card-body">
            {loading ? (
              <EmptyState busy icon={<Spinner size={20} />} />
            ) : souls.length === 0 ? (
              <div className="hub-settings-empty-line">
                {getString("hub-settings-no-souls")}
              </div>
            ) : (
              <div className="hub-soul-list">
                {souls.map((soul) => {
                  const isActive = soul.id === activeSoul;
                  return (
                    <Button
                      variant="ghost"
                      size="sm"
                      key={soul.id}
                      className={`hub-soul-item${isActive ? " is-active" : ""}`}
                      onClick={() => switchSoul(soul.id)}
                    >
                      <span className="hub-soul-item-name">{soul.name}</span>
                      {soul.personality && (
                        <span className="hub-soul-item-desc">
                          {soul.personality}
                        </span>
                      )}
                      {isActive && (
                        <Badge tone="brand">
                          {getString("hub-settings-soul-active")}
                        </Badge>
                      )}
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}

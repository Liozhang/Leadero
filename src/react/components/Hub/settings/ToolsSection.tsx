/**
 * ToolsSection — tools.disabled 列表 + Enable/Disable all + Refresh。
 *
 * 消费时机：B 类（listTools 是动态从 ToolManager 拉）；改 disabled 数组是 A 类
 * （ToolManager.isToolEnabled 实时读 pref）。因此 disabled 改动走通用 setToolsDisabled
 * （JSON 数组写入 + 广播）；Refresh 按钮单独走 tools.reload bridge（重扫 builtin）。
 *
 * UI：按 category 分组的 checkbox 列表，工具名 + source 标签。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "./SectionHeader";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/switch";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useToast } from "@/components/ui/Toast";
import { prefsGetDynamic } from "../../../utils/prefsHelpers";
import { RefreshIconSvg } from "../../../utils/icons";
import Button from "@/components/ui/button";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";
import { ICON } from "../../../utils/iconSizes";

interface ToolRow {
  id: string;
  name: string;
  category?: string;
  description?: string;
  source?: string;
}

export function ToolsSection(): React.ReactElement {
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [gates, setGates] = useState<Record<string, { gate: string; active: boolean }>>({});
  const [disabled, setDisabled] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  const { query, highlight } = useSettingsSearch();

  const refresh = useCallback(async () => {
    try {
      const [list, disabledRaw, gates] = await Promise.all([
        hubRequest<ToolRow[]>("tools.list"),
        prefsGetDynamic("tools.disabled"),
        // 功能门控报告（translate-text/brain/vision/code-exec/reader）：
        // 门控未满足的工具在列表里显示"需先…"提示，而非静默失效。
        hubRequest<Record<string, { gate: string; active: boolean }>>("tools.gates").catch(() => null),
      ]);
      let arr: string[] = [];
      try {
        arr = JSON.parse(String(disabledRaw || "[]"));
      } catch {
        /* ignore */
      }
      setTools(list ?? []);
      setDisabled(new Set(Array.isArray(arr) ? arr : []));
      setGates(gates ?? {});
    } catch (e) {
      toast.error(toErrorMessage(e, "Load failed"));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // ref 跟踪最新 disabled set，消除闭包快照导致的并发覆盖（修 #4）。
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const commitDisabled = useCallback(
    async (next: Set<string>) => {
      const prev = disabledRef.current;
      disabledRef.current = next;
      setDisabled(next); // 乐观更新
      try {
        await hubRequest("settings.setToolsDisabled", {
          disabledIds: Array.from(next),
        });
      } catch (e) {
        // 写入失败：回滚到 prev，保证 UI 与 pref 一致（修 #7）。
        disabledRef.current = prev;
        setDisabled(prev);
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [toast],
  );

  const toggleTool = useCallback(
    (id: string, checked: boolean) => {
      // 从 ref 读最新值，避免闭包快照在快速连续点击时覆盖前序操作（修 #4）。
      const next = new Set(disabledRef.current);
      if (checked) next.delete(id);
      else next.add(id);
      commitDisabled(next);
    },
    [commitDisabled],
  );

  const enableAll = useCallback(
    () => commitDisabled(new Set()),
    [commitDisabled],
  );

  const disableAll = useCallback(() => {
    commitDisabled(new Set(tools.map((t) => t.id)));
  }, [tools, commitDisabled]);

  const [reloading, setReloading] = useState(false);
  const handleReload = useCallback(async () => {
    setReloading(true);
    try {
      await hubRequest("tools.reload");
      await refresh();
      toast.success(getString("hub-settings-saved"));
    } catch (e) {
      toast.error(toErrorMessage(e, "Reload failed"));
    } finally {
      setReloading(false);
    }
  }, [refresh, toast]);

  const filteredGrouped = useMemo(() => {
    const source = query
      ? tools.filter(
          (t) =>
            matchesQuery(t.name, query) ||
            matchesQuery(t.source || "", query) ||
            matchesQuery(t.description || "", query) ||
            matchesQuery(t.category || "", query),
        )
      : tools;
    const map = new Map<string, ToolRow[]>();
    for (const t of source) {
      const cat = t.category || "other";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(t);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [tools, query]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-tools">
        <SettingsSectionHeader
          title={getString("pref-tab-tools")}
          desc={getString("hub-settings-desc-tools")}
        />

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            <span>{getString("pref-tab-tools")}</span>
            <div className="hub-settings-card-actions">
              <Button
                variant="outline"
                size="sm"
                onClick={enableAll}
                disabled={loading}
              >
                {getString("pref-tools-enable-all")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={disableAll}
                disabled={loading}
              >
                {getString("pref-tools-disable-all")}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleReload}
                disabled={reloading}
                tooltip={getString("hub-settings-refresh")}
                aria-label={getString("hub-settings-refresh")}
              >
                {reloading ? (
                  <Spinner size={14} />
                ) : (
                  <RefreshIconSvg size={ICON.base} />
                )}
              </Button>
            </div>
          </div>
          <div className="hub-settings-card-body">
            {loading ? (
              <EmptyState busy icon={<Spinner size={20} />} />
            ) : tools.length === 0 ? (
              <div className="hub-settings-empty-line">
                {getString("hub-settings-no-tools")}
              </div>
            ) : filteredGrouped.length === 0 ? (
              <div className="hub-settings-empty-line">
                {getString("hub-settings-search-no-results", {
                  query,
                })}
              </div>
            ) : (
              filteredGrouped.map(([category, items]) => (
                <div className="hub-tools-group" key={category}>
                  <div className="hub-tools-group-label">{category}</div>
                  {items.map((t) => {
                    const enabled = !disabled.has(t.id);
                    // 功能门控未满足：用户开关打开也不会生效——显式提示
                    // 需要先满足的前置（如"需先指派翻译模型"），而非静默失效。
                    const gate = gates[t.id];
                    const gateInactive = gate && !gate.active;
                    const gateKey =
                      gateInactive && gate.gate !== "none"
                        ? `hub-tools-gate-${gate.gate}`
                        : null;
                    return (
                      <div className="hub-tools-item" key={t.id}>
                        <Toggle
                          checked={enabled}
                          onChange={(v) => toggleTool(t.id, v)}
                          ariaLabel={t.name}
                        />
                        <span className="hub-tools-item-name">
                          {highlight(t.name)}
                        </span>
                        {t.source && (
                          <Badge tone="neutral">{highlight(t.source)}</Badge>
                        )}
                        {gateKey && (
                          <Badge tone="warning">{getString(gateKey)}</Badge>
                        )}
                        {t.description && (
                          <span className="hub-tools-item-desc">
                            {highlight(t.description)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}

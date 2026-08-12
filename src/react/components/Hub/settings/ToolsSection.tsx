/**
 * ToolsSection — tools.disabled 列表 + Enable/Disable all + Refresh。
 *
 * 消费时机：B 类（listTools 是动态从 ToolManager 拉）；改 disabled 数组是 A 类
 * （ToolManager.isToolEnabled 实时读 pref）。因此 disabled 改动走通用 setToolsDisabled
 * （JSON 数组写入 + 广播）；Refresh 按钮单独走 tools.reload bridge（重扫 builtin）。
 *
 * UI：按 category 分组的 checkbox 列表，工具名 + source 标签。
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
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

interface ToolRow {
  id: string;
  name: string;
  category?: string;
  description?: string;
  source?: string;
}

export function ToolsSection(): React.ReactElement {
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [disabled, setDisabled] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  const { query, highlight } = useSettingsSearch();

  const refresh = useCallback(async () => {
    try {
      const [list, disabledRaw] = await Promise.all([
        hubRequest<ToolRow[]>("tools.list"),
        prefsGetDynamic("tools.disabled"),
      ]);
      let arr: string[] = [];
      try {
        arr = JSON.parse(String(disabledRaw || "[]"));
      } catch {
        /* ignore */
      }
      setTools(list ?? []);
      setDisabled(new Set(Array.isArray(arr) ? arr : []));
    } catch (e) {
      toast.error(toErrorMessage(e, "Load failed"));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const commitDisabled = useCallback(
    async (next: Set<string>) => {
      setDisabled(next);
      try {
        await hubRequest("settings.setToolsDisabled", {
          disabledIds: Array.from(next),
        });
      } catch (e) {
        toast.error(toErrorMessage(e, "Save failed"));
      }
    },
    [toast],
  );

  const toggleTool = useCallback(
    (id: string, checked: boolean) => {
      const next = new Set(disabled);
      if (checked) next.delete(id);
      else next.add(id);
      commitDisabled(next);
    },
    [disabled, commitDisabled],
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
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-tab-tools")}
          </h2>
        </header>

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
              >
                {reloading ? (
                  <Spinner size={14} />
                ) : (
                  <RefreshIconSvg size={14} />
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

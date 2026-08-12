/**
 * SecuritySection — security.codeExec.* + security.bypass* (mode + whitelist)。
 *
 * 消费时机：A 类（PermissionManager.checkToolApproval 每次读 bypass 三项；
 * CodeExecutor 每次 execute 读 codeExec.*）。
 *
 * bypass mode 联动（对齐原生 prefToolApproval.ts:43-93）：
 *  - bypassMode 总开关 off → options（mode radio + whitelist 编辑器）置灰禁用
 *  - bypassMode on → 默认选 whitelist mode；切到 all 时清空 whitelist
 *  - 启用 bypassMode 是破坏性操作（绕过工具审批），需 useConfirm 二次确认
 *
 * whitelist 列表与 ToolsSection 共用 tools.list bridge（按 category 分组 checkbox）。
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Toggle } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { NumberField, ToggleField, TextAreaField } from "./PrefFields";
import { usePref } from "../../../hooks/usePref";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { prefsGetDynamic } from "../../../utils/prefsHelpers";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";

interface ToolRow {
  id: string;
  name: string;
  category?: string;
  description?: string;
}

export function SecuritySection(): React.ReactElement {
  const [bypassMode] = usePref<boolean>("security.bypassMode", false);
  const [bypassModeKind] = usePref<string>(
    "security.bypassModeKind",
    "whitelist",
  );
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [whitelist, setWhitelist] = useState<Set<string>>(new Set());
  const [loadingTools, setLoadingTools] = useState(true);
  const toast = useToast();
  const confirm = useConfirm();
  const { query, highlight } = useSettingsSearch();

  // 拉工具列表 + 当前 whitelist
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, whitelistRaw] = await Promise.all([
          hubRequest<ToolRow[]>("tools.list"),
          prefsGetDynamic("security.bypassWhitelist"),
        ]);
        if (cancelled) return;
        let arr: string[] = [];
        try {
          arr = JSON.parse(String(whitelistRaw || "[]"));
        } catch {
          /* ignore */
        }
        setTools(list ?? []);
        setWhitelist(new Set(Array.isArray(arr) ? arr : []));
      } finally {
        if (!cancelled) setLoadingTools(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 开启 bypassMode（破坏性操作，二次确认）。
  // 走 hubRequest('settings.setGlobalParam') 触发 broadcastPrefChanged，让 Chat / Hub 跨窗口同步。
  // 涉及"绕过工具审批"这一高危设置，任一写入失败必须 toast 提示——不能让用户以为已生效。
  const toggleBypassMode = useCallback(
    async (next: boolean) => {
      if (next && !bypassMode) {
        const ok = await confirm({
          title: getString("hub-settings-section-security"),
          message: getString("pref-tool-approval-enable-confirm"),
          danger: true,
        });
        if (!ok) return;
        // 首次开启默认 whitelist + 清空白名单（对齐 prefToolApproval.ts:55-58）。
        // 批量原子写入（settings.setGlobalParams 在 host 端任一失败逆序回滚），
        // 避免"bypassMode=true 但 modeKind 未设"的半成品状态——那是安全敏感的：
        // 若旧 modeKind 恰为 'all'，会变成"绕过所有审批"。
        // 顺序上仍把 bypassMode 放最后作为纵深防御：即使回滚机制失效，
        // 失败时最坏也只落在"未开启 bypass"的安全侧。
        try {
          await hubRequest("settings.setGlobalParams", {
            entries: [
              { key: "security.bypassWhitelist", value: "[]" },
              { key: "security.bypassModeKind", value: "whitelist" },
              { key: "security.bypassMode", value: true },
            ],
          });
        } catch (e) {
          toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
        }
      } else {
        try {
          await hubRequest("settings.setGlobalParam", {
            key: "security.bypassMode",
            value: next,
          });
        } catch (e) {
          toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
        }
      }
    },
    [bypassMode, confirm, toast],
  );

  // 切换 bypass mode kind（whitelist / all）。切到 all 时清空 whitelist
  const setModeKind = useCallback(
    async (kind: "whitelist" | "all") => {
      try {
        await hubRequest("settings.setGlobalParam", {
          key: "security.bypassModeKind",
          value: kind,
        });
        if (kind === "all") {
          await hubRequest("settings.setGlobalParam", {
            key: "security.bypassWhitelist",
            value: "[]",
          });
          setWhitelist(new Set());
        }
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [toast],
  );

  // toggle whitelist item。先乐观更新本地 state，写入失败时回滚到旧 set，
  // 避免出现"UI 显示已勾选但 pref 未存"的不一致。
  const toggleWhitelistTool = useCallback(
    async (id: string, checked: boolean) => {
      const prev = whitelist;
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      setWhitelist(next);
      try {
        await hubRequest("settings.setGlobalParam", {
          key: "security.bypassWhitelist",
          value: JSON.stringify(Array.from(next)),
        });
      } catch (e) {
        setWhitelist(prev); // 回滚
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [whitelist, toast],
  );

  const filteredGrouped = useMemo(() => {
    const source = query
      ? tools.filter(
          (t) =>
            matchesQuery(t.name, query) ||
            matchesQuery(t.category || "", query) ||
            matchesQuery(t.description || "", query),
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
      <section className="hub-settings-view hub-settings-security">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-security")}
          </h2>
        </header>

        {/* 代码执行 */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("pref-code-exec-enabled-label")}
          </div>
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="security.codeExec.enabled"
              labelKey="pref-code-exec-enabled-label"
            />
            <NumberField
              prefKey="security.codeExec.timeout"
              labelKey="pref-code-exec-timeout"
              defaultValue={300000}
              min={1000}
              max={3600000}
              step={1000}
            />
            <NumberField
              prefKey="security.codeExec.maxOutputLength"
              labelKey="pref-code-exec-max-output"
              defaultValue={100000}
              min={1000}
              max={1000000}
              step={1000}
            />
            <ToggleField
              prefKey="security.autoApproveReadOps"
              labelKey="pref-security-auto-approve-label"
            />
            <ToggleField
              prefKey="security.remoteExec.enabled"
              labelKey="pref-security-remote-exec-label"
            />
            <TextAreaField
              prefKey="security.codeExec.whitelist"
              labelKey="pref-security-codeexec-whitelist-label"
              placeholderKey="pref-security-codeexec-whitelist-placeholder"
              rows={4}
              jsonValidate
            />
          </div>
        </div>

        {/* Tool Approval Bypass */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("pref-tool-approval-bypass-label")}
          </div>
          <div className="hub-settings-card-body">
            <label className="hub-settings-form-row">
              <span className="hub-settings-form-label">
                {getString("pref-tool-approval-bypass-label")}
              </span>
              <Toggle
                checked={!!bypassMode}
                onChange={toggleBypassMode}
                ariaLabel={getString("pref-tool-approval-bypass-label")}
              />
            </label>
            {bypassMode && (
              <div className="hub-settings-restart-hint">
                {getString("pref-tool-approval-bypass-warning")}
              </div>
            )}

            <div
              className={`hub-bypass-options${!bypassMode ? " is-disabled" : ""}`}
            >
              {/* mode 选择：whitelist / all（两选一 radio） */}
              <RadioGroup
                value={bypassModeKind}
                onValueChange={(v) => setModeKind(v as "whitelist" | "all")}
                disabled={!bypassMode}
                className="hub-bypass-mode-row flex flex-row gap-4"
              >
                <label className="hub-bypass-radio flex items-center gap-2">
                  <RadioGroupItem value="whitelist" />
                  <span>{getString("pref-tool-approval-mode-whitelist")}</span>
                </label>
                <label className="hub-bypass-radio flex items-center gap-2">
                  <RadioGroupItem value="all" />
                  <span>{getString("pref-tool-approval-mode-all")}</span>
                </label>
              </RadioGroup>

              {/* whitelist 工具列表（仅 whitelist mode 显示） */}
              {bypassMode && bypassModeKind !== "all" && (
                <div className="hub-bypass-whitelist">
                  {loadingTools ? (
                    <EmptyState busy icon={<Spinner size={20} />} />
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
                        {items.map((t) => (
                          <div className="hub-tools-item" key={t.id}>
                            <Toggle
                              checked={whitelist.has(t.id)}
                              onChange={(v) => toggleWhitelistTool(t.id, v)}
                              ariaLabel={t.name}
                            />
                            <span className="hub-tools-item-name">
                              {highlight(t.name)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}

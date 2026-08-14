/**
 * ApiKeysSection — Hub 设置页的 API Keys 分类（重新设计版）。
 *
 * 改进（vs 旧版）：
 *  - 顶部用 sticky header 显示分类标题 + 总配置计数 Badge
 *  - 每个分组卡片：标题 + 配置计数 Badge（已配置用 brand tone，未配置用 neutral）
 *  - 字段使用新的 ApiKeyInput（mask / show-hide / 复制 / 行内保存反馈）
 *  - 全局搜索态：自动展开所有分组、过滤掉不匹配字段、高亮匹配 label
 *  - 加载态用 EmptyState busy（取代纯文字 div）
 *
 * 行为契约（不变，由 HubPrefWriter 实现）：
 *  - 写入时机：onBlur（失焦/回车），不实时写
 *  - academic / tdm 任一字段变更 → 清 PDF 缓存
 *  - 任一 key 变更 → 触发 ProviderHealthChecker + AIProviderHealthChecker（debounce 500ms）
 *  - ASCII 校验：password 字段值含非 ASCII 时给红色提示
 *
 * 折叠状态持久化到 pref：ui.collapsedApiGroups。
 *
 * @module react/components/Hub/settings/ApiKeysSection
 */
import React, { useEffect, useState, useCallback } from "react";
import { getString } from "../../../utils/locale";
import {
  API_KEY_GROUPS,
  type ApiKeyField,
  type ApiKeyFieldGroup,
} from "../../../../utils/apiKeySchema";
import { hubRequest } from "../../../utils/hubBridge";
import { getBridge } from "../../../utils/bridge";
import { prefsGetDynamic } from "../../../utils/prefsHelpers";
import { useCollapseState } from "../../../hooks/useCollapseState";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "./SectionHeader";
import { Badge } from "@/components/ui/Badge";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";
import { ApiKeyInput } from "./ApiKeyInput";
import { SectionLoading } from "./SectionLoading";
import { ChevronDownIconSvg, ChevronUpIconSvg } from "./icons";
import Button from "@/components/ui/button";
import { ICON } from "../../../utils/iconSizes";

const NON_ASCII = /[^\x20-\x7E]/;

function countConfigured(
  values: Record<string, string>,
  fields: ApiKeyField[],
): number {
  return fields.reduce(
    (n, f) => n + ((values[f.prefKey] ?? "").trim() ? 1 : 0),
    0,
  );
}

/** 计算一个 group 的 label 是否命中搜索（字段 label 或 prefKey 任一命中即算）。 */
function groupMatchesSearch(group: ApiKeyFieldGroup, query: string): boolean {
  if (!query) return true;
  if (getString(group.labelKey).toLowerCase().includes(query)) return true;
  return group.fields.some(
    (f) =>
      matchesQuery(getString(f.labelKey), query) ||
      matchesQuery(f.prefKey, query),
  );
}

export function ApiKeysSection(): React.ReactElement | null {
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  // Collapse persistence moved out of prefs (ui.collapsedApiGroups) into
  // localStorage — view state, not configuration.
  const [collapsed, toggleGroup] = useCollapseState("apiGroups");
  const { query, isSearching, highlight } = useSettingsSearch();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const allFields = API_KEY_GROUPS.flatMap((g) => g.fields);
        const entries = await Promise.all(
          allFields.map(
            async (f) =>
              [
                f.prefKey,
                String((await prefsGetDynamic(f.prefKey)) ?? ""),
              ] as const,
          ),
        );
        const next: Record<string, string> = {};
        for (const [k, v] of entries) next[k] = v;
        if (!cancelled) {
          setValues(next);
          setLoading(false);
        }
      } catch {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // UX-M16：订阅跨窗口 pref 变更——原实现仅挂载时读一次，外部（原生偏好
  // 面板 / 其他窗口）改 key 后本表单永久陈旧。写法参照 SecuritySection
  // 的 prefChanged 订阅：命中本表单任一 prefKey 时重读该字段刷新 values。
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    const watched = new Set(
      API_KEY_GROUPS.flatMap((g) => g.fields.map((f) => f.prefKey)),
    );
    const unsub = bridge.on(
      "leadero:prefChanged",
      (payload: { key?: string } | undefined) => {
        const key = payload?.key;
        if (!key || !watched.has(key)) return;
        (async () => {
          try {
            const v = String((await prefsGetDynamic(key)) ?? "");
            setValues((prev) => ({ ...prev, [key]: v }));
          } catch {
            /* 读取失败保持旧值 */
          }
        })();
      },
    );
    return unsub;
  }, []);

  const commitField = useCallback(
    async (group: ApiKeyFieldGroup, field: ApiKeyField, value: string) => {
      const prev = values[field.prefKey] ?? "";
      if (prev === value) return;
      setValues((v) => ({ ...v, [field.prefKey]: value }));
      try {
        await hubRequest("settings.setApiKey", {
          group: group.groupId,
          key: field.prefKey,
          value,
          clearsPdfCache: !!group.clearsPdfCache,
        });
      } catch (e) {
        setValues((v) => ({ ...v, [field.prefKey]: prev }));
        console.error("[ApiKeysSection] commit failed", e);
        // 失败 toast 由 ApiKeyInput 的 catch 统一弹出（本函数 rethrow 后
        // ApiKeyInput 捕获并提示 hub-settings-save-failed，避免双重 toast）。
        throw e;
      }
    },
    [values],
  );

  if (loading) {
    return <SectionLoading title={getString("common-loading")} />;
  }

  // 搜索态下：仅显示命中搜索的 group；展开所有 group；过滤掉不命中字段
  const visibleGroups = isSearching
    ? API_KEY_GROUPS.filter((g) => groupMatchesSearch(g, query))
    : API_KEY_GROUPS;

  const totalConfigured = API_KEY_GROUPS.reduce(
    (n, g) => n + countConfigured(values, g.fields),
    0,
  );
  const totalFields = API_KEY_GROUPS.reduce((n, g) => n + g.fields.length, 0);

  // UX-L18：搜索态下 SettingsPane 顶部已渲染全局「N 个分区匹配 / 无结果」
  // 摘要，本分区内不再重复渲染自己的无结果 EmptyState（双重"无结果"叠加）。
  // 本分区无命中 group 时留白即可（分区可见性由 SettingsPane 的 searchMatches 控制）。
  if (isSearching && visibleGroups.length === 0) {
    return null;
  }

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-apikeys">
        <SettingsSectionHeader
          title={getString("hub-settings-section-apikeys")}
          desc={getString("pref-api-keys-description")}
        >
          <Badge tone={totalConfigured > 0 ? "brand" : "neutral"} size="md">
            {getString("hub-settings-group-configured", {
              configured: totalConfigured,
              total: totalFields,
            })}
          </Badge>
        </SettingsSectionHeader>

        <div className="hub-api-groups">
          {visibleGroups.map((group) => {
            const isCollapsed = isSearching
              ? false
              : !!collapsed[group.groupId];
            const configured = countConfigured(values, group.fields);
            const total = group.fields.length;
            // 搜索态下过滤字段
            const fields = isSearching
              ? group.fields.filter(
                  (f) =>
                    matchesQuery(getString(f.labelKey), query) ||
                    matchesQuery(f.prefKey, query),
                )
              : group.fields;
            if (fields.length === 0) return null;
            return (
              <div
                className={`hub-api-group${isCollapsed ? " is-collapsed" : ""}`}
                key={group.groupId}
                data-group={group.groupId}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="hub-api-group-header"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(group.groupId)}
                >
                  <span className="hub-api-group-chevron" aria-hidden="true">
                    {isCollapsed ? (
                      <ChevronDownIconSvg size={ICON.base} />
                    ) : (
                      <ChevronUpIconSvg size={ICON.base} />
                    )}
                  </span>
                  <span className="hub-api-group-label">
                    {highlight(getString(group.labelKey))}
                  </span>
                  {group.consumedBy && group.consumedBy.length > 0 && (
                    <span className="hub-api-group-usedby">
                      {getString("hub-api-used-by")}
                      {group.consumedBy.map((k) => getString(k)).join(" · ")}
                    </span>
                  )}
                  <Badge tone={configured > 0 ? "success" : "neutral"}>
                    {configured > 0 ? `${configured}/${total}` : `${total}`}
                  </Badge>
                </Button>
                {!isCollapsed && (
                  <div className="hub-api-group-body">
                    {fields.map((field) => {
                      const val = values[field.prefKey] ?? "";
                      const isPassword =
                        (field.type ?? "password") === "password";
                      const badAscii = isPassword && NON_ASCII.test(val);
                      return (
                        <ApiKeyInput
                          key={field.fieldId}
                          field={field}
                          value={val}
                          badAscii={badAscii}
                          isSearching={isSearching}
                          renderLabel={isSearching ? highlight : undefined}
                          onCommit={(v) => commitField(group, field, v)}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </ErrorBoundary>
  );
}

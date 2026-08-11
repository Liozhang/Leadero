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
import { prefsGetDynamic, prefsSetDynamic } from "../../../utils/prefsHelpers";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";
import { ApiKeyInput } from "./ApiKeyInput";
import { ChevronDownIconSvg, ChevronUpIconSvg } from "./icons";
import Button from "@/components/ui/button";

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

export interface ApiKeysSectionProps {
  isActive?: boolean;
}

export function ApiKeysSection({
  isActive: _isActive,
}: ApiKeysSectionProps): React.ReactElement {
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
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
        const collapsedRaw = await prefsGetDynamic("ui.collapsedApiGroups");
        let collapsedMap: Record<string, boolean> = {};
        if (typeof collapsedRaw === "string" && collapsedRaw) {
          try {
            collapsedMap = JSON.parse(collapsedRaw);
          } catch {
            /* ignore */
          }
        }
        if (!cancelled) {
          setValues(next);
          setCollapsed(collapsedMap);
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
        throw e;
      }
    },
    [values],
  );

  const toggleGroup = useCallback((groupId: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      prefsSetDynamic("ui.collapsedApiGroups", JSON.stringify(next)).catch(
        () => {},
      );
      return next;
    });
  }, []);

  if (loading) {
    return (
      <EmptyState
        busy
        icon={<Spinner size={24} />}
        title={getString("common-loading")}
      />
    );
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

  if (isSearching && visibleGroups.length === 0) {
    return (
      <EmptyState
        title={getString("hub-settings-search-no-results", { query })}
      />
    );
  }

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-apikeys">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-apikeys")}
          </h2>
          <Badge tone={totalConfigured > 0 ? "brand" : "neutral"} size="md">
            {getString("hub-settings-group-configured", {
              configured: totalConfigured,
              total: totalFields,
            })}
          </Badge>
        </header>
        <p className="hub-settings-view-desc">
          {getString("pref-api-keys-description")}
        </p>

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
                      <ChevronDownIconSvg size={14} />
                    ) : (
                      <ChevronUpIconSvg size={14} />
                    )}
                  </span>
                  <span className="hub-api-group-label">
                    {highlight(getString(group.labelKey))}
                  </span>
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

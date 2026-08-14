/**
 * PromptTemplatesSection — prompts.customDir + 浏览目录按钮 + 已加载模板列表。
 *
 * 消费时机：B 类（PromptTemplateManager 启动时读 customDir 加载 templates）。
 * 改 dir 后必须走 setPromptDir（host 侧 promptTemplateManager.reload）。
 *
 * 浏览按钮走 prompts.browseDir bridge（host 侧 selectFolder，弹原生目录选择器）。
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "./SectionHeader";
// PrefFields 不再直接用——prompts.customDir 改为只读 input + Browse 按钮，避免脱节 reload
import { usePref } from "../../../hooks/usePref";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/input";
import { SectionLoading } from "./SectionLoading";
import { FolderIconSvg, RefreshIconSvg } from "../../../utils/icons";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";
import Button from "@/components/ui/button";
import { ICON } from "../../../utils/iconSizes";

interface PromptTemplate {
  id: string;
  name: string;
  category?: string;
  description?: string;
}

export function PromptTemplatesSection(): React.ReactElement {
  const [customDir, setCustomDir] = usePref<string>("prompts.customDir", "");
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  const { query, highlight } = useSettingsSearch();

  const refreshTemplates = useCallback(async () => {
    try {
      const list = await hubRequest<PromptTemplate[]>("prompts.list");
      setTemplates(list ?? []);
    } catch {
      // prompts.list 失败（如 PromptTemplateManager 未就绪）静默处理
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshTemplates();
  }, [refreshTemplates]);

  const visibleTemplates = useMemo(() => {
    if (!query) return templates;
    return templates.filter(
      (t) =>
        matchesQuery(t.name, query) ||
        matchesQuery(t.category || "", query) ||
        matchesQuery(t.description || "", query),
    );
  }, [templates, query]);

  const handleBrowse = useCallback(async () => {
    try {
      const dir = await hubRequest<string>("prompts.browseDir", {
        title: getString("pref-prompts-custom-dir-label"),
      });
      if (dir) {
        // 走 setPromptDir（host 侧 promptTemplateManager.reload），不能直接 usePref setter
        await hubRequest("settings.setPromptDir", { path: dir });
        setCustomDir(dir);
        await refreshTemplates();
        toast.success(getString("hub-settings-saved"));
      }
    } catch (e) {
      toast.error(toErrorMessage(e, "Browse failed"));
    }
  }, [toast, refreshTemplates, setCustomDir]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-prompt-templates">
        <SettingsSectionHeader
          title={getString("pref-prompts-title")}
        />
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("pref-prompts-custom-dir-label")}
          </div>
          <div className="hub-settings-card-body">
            <div className="hub-prompt-dir-row">
              {/*
                路径用只读 display（非 TextField），原因：直接编辑路径会走 setGlobalParam
                但不触发 promptTemplateManager.reload，导致模板列表与 dir 脱节。
                路径只能通过 Browse 按钮（走完整 setPromptDir + reload）改。
              */}
              <label className="hub-settings-form-row">
                <span className="hub-settings-form-label">
                  {getString("pref-prompts-custom-dir-label")}
                </span>
                <Input
                  className="hub-settings-form-input"
                  type="text"
                  value={customDir || ""}
                  placeholder={getString("pref-prompts-custom-dir-placeholder")}
                  readOnly
                  spellCheck={false}
                />
              </label>
              <Button
                variant="outline"
                size="sm"
                onClick={handleBrowse}
                tooltip={getString("pref-prompts-browse")}
              >
                <FolderIconSvg size={ICON.base} />
                {getString("pref-prompts-browse")}
              </Button>
            </div>
            <p className="hub-settings-view-desc">{customDir || getString("pref-prompts-default-dir")}</p>
          </div>
        </div>

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            <span>{getString("pref-prompts-title")}</span>
            <Button
              variant="ghost"
              size="icon"
              onClick={refreshTemplates}
              tooltip={getString("pref-prompts-refresh")}
              aria-label={getString("pref-prompts-refresh")}
            >
              <RefreshIconSvg size={ICON.base} />
            </Button>
          </div>
          <div className="hub-settings-card-body">
            {loading ? (
              <SectionLoading />
            ) : templates.length === 0 ? (
              <div className="hub-settings-empty-line">
                {getString("hub-settings-no-templates")}
              </div>
            ) : (
              <div className="hub-prompt-list">
                {visibleTemplates.map((tpl) => (
                  <div className="hub-prompt-item" key={tpl.id}>
                    <span className="hub-prompt-item-name">
                      {highlight(tpl.name)}
                    </span>
                    {tpl.category && (
                      <Badge tone="neutral">{tpl.category}</Badge>
                    )}
                    {tpl.description && (
                      <span className="hub-prompt-item-desc">
                        {highlight(tpl.description)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}

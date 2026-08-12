/**
 * SettingsPane — Hub 设置功能区（Phase 1 起迁移自 Zotero 原生偏好面板）。
 *
 * ============ 重新设计（R1+） ============
 * 主布局：左侧分类导航 + 右侧内容区（VS Code / Discord / Linear 模式），
 * 取代原顶部 tab。原因：Phase 2+ 会加 Brain/Discovery/Automation/Security/
 * Shortcuts 至少 5 个分类，顶部 tab 会撑爆；左导航可平滑扩展。
 *
 * 顶部全局搜索（VS Code 风格）：实时过滤字段、高亮匹配、自动展开匹配分组。
 *
 * Phase 1 范围：
 *  - API Keys（完整迁移，22 字段 × 4 分组；新设计含 mask/show-hide/复制/计数）
 *  - AI Models 子集（全局参数 + Provider 卡片堆叠 + model 详情页 + feature 映射）
 *
 * 反馈体系：useToast / useConfirm / Badge / Toggle / EmptyState 全套接入，
 * 与 FollowingPane / BrainPane 等成熟 pane 保持一致。
 *
 * 原生 Zotero 偏好面板作为 fallback 保留——两端写同一 pref，最后写者生效。
 *
 * @module react/components/Hub/SettingsPane
 */
import React, { useDeferredValue, useMemo, useState } from "react";
import { getString } from "../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ApiKeysSection } from "./settings/ApiKeysSection";
import { AiModelsSection } from "./settings/AiModelsSection";
import { ChatSection } from "./settings/ChatSection";
import { TranslationSection } from "./settings/TranslationSection";
import { ResearchSection } from "./settings/ResearchSection";
import { AgentSection } from "./settings/AgentSection";
import { AdvancedPdfSection } from "./settings/AdvancedPdfSection";
import { AdvancedSection } from "./settings/AdvancedSection";
import { ItemColumnsSection } from "./settings/ItemColumnsSection";
import { CustomPdfSourcesSection } from "./settings/CustomPdfSourcesSection";
import { ScihubSection } from "./settings/ScihubSection";
import { PdfDownloadSection } from "./settings/PdfDownloadSection";
import { DiscoverySection } from "./settings/DiscoverySection";
import { OpenDataLoaderPdfSection } from "./settings/OpenDataLoaderPdfSection";
import { AutoAnalysisSection } from "./settings/AutoAnalysisSection";
import { AutoScanSection } from "./settings/AutoScanSection";
import { AutoActionsSection } from "./settings/AutoActionsSection";
import { BrainSection } from "./settings/BrainSection";
import { HooksSection } from "./settings/HooksSection";
import { PromptTemplatesSection } from "./settings/PromptTemplatesSection";
import { ToolsSection } from "./settings/ToolsSection";
import { ShortcutsSection } from "./settings/ShortcutsSection";
import { SecuritySection } from "./settings/SecuritySection";
import { BackupSection } from "./settings/BackupSection";
import { McpSection } from "./settings/McpSection";
import { AboutSection } from "./settings/AboutSection";
import {
  ShieldIconSvg,
  BotIconSvg,
  SearchIconSvg,
  MessageIconSvg,
  RefreshIconSvg,
  FileTextIconSvg,
  TerminalIconSvg,
  BoltIconSvg,
  DownloadIconSvg,
  MicroscopeIconSvg,
  RssIconSvg,
  TagIconSvg,
  BookIconSvg,
  ClockIconSvg,
  XIconSvg,
  BrainIconSvg,
  ShieldCheckIconSvg,
  ShareNetworkIconSvg,
  EyeIconSvg,
  LinkIconSvg,
} from "../../utils/icons";

/** 当前生效的分类。完整 25 个 section。 */
export type SettingsCategoryId =
  | "apikeys"
  | "ai-models"
  | "chat"
  | "translation"
  | "research"
  | "agent"
  | "advanced-pdf"
  | "advanced"
  | "item-columns"
  | "custom-pdf-sources"
  | "scihub"
  | "pdf-download"
  | "discovery"
  | "opendataloader-pdf"
  | "auto-analysis"
  | "auto-scan"
  | "auto-actions"
  | "brain"
  | "hooks"
  | "prompt-templates"
  | "tools"
  | "shortcuts"
  | "security"
  | "backup"
  | "mcp"
  | "about";

interface SettingsCategory {
  id: SettingsCategoryId;
  labelKey: string;
  icon: React.ComponentType<
    React.SVGProps<SVGSVGElement> & { size?: number | string }
  >;
}

/**
 * 分类注册表。后续 Phase 加 Brain/Discovery/Automation/Security/Shortcuts 时
 * 只需在此追加 + 在下面 switch 加渲染分支。分组（section）也在此声明。
 */
const NAV_GROUPS: { labelKey: string; items: SettingsCategory[] }[] = [
  {
    labelKey: "hub-settings-nav-section-config",
    items: [
      {
        id: "apikeys",
        labelKey: "hub-settings-tab-apikeys",
        icon: ShieldIconSvg,
      },
      {
        id: "ai-models",
        labelKey: "hub-settings-tab-ai-models",
        icon: BotIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-tab-chat",
    items: [
      {
        id: "chat",
        labelKey: "hub-settings-section-chat",
        icon: MessageIconSvg,
      },
      {
        id: "translation",
        labelKey: "hub-settings-section-translation",
        icon: RefreshIconSvg,
      },
      {
        id: "research",
        labelKey: "hub-settings-section-research",
        icon: BookIconSvg,
      },
      { id: "agent", labelKey: "hub-settings-section-agent", icon: BotIconSvg },
      {
        id: "prompt-templates",
        labelKey: "hub-settings-section-prompt-templates",
        icon: FileTextIconSvg,
      },
      {
        id: "tools",
        labelKey: "hub-settings-section-tools",
        icon: TerminalIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-tab-automation",
    items: [
      {
        id: "auto-analysis",
        labelKey: "hub-settings-section-auto-analysis",
        icon: BoltIconSvg,
      },
      {
        id: "auto-scan",
        labelKey: "hub-settings-section-auto-scan",
        icon: FileTextIconSvg,
      },
      {
        id: "auto-actions",
        labelKey: "hub-settings-section-auto-actions",
        icon: BoltIconSvg,
      },
      {
        id: "discovery",
        labelKey: "hub-settings-section-discovery",
        icon: RssIconSvg,
      },
      {
        id: "brain",
        labelKey: "hub-settings-section-brain",
        icon: BrainIconSvg,
      },
      {
        id: "hooks",
        labelKey: "hub-settings-section-hooks",
        icon: LinkIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-tab-security-shortcuts",
    items: [
      {
        id: "security",
        labelKey: "hub-settings-section-security",
        icon: ShieldCheckIconSvg,
      },
      {
        id: "shortcuts",
        labelKey: "hub-settings-section-shortcuts",
        icon: ClockIconSvg,
      },
      {
        id: "backup",
        labelKey: "hub-settings-section-backup",
        icon: DownloadIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-tab-pdf",
    items: [
      {
        id: "opendataloader-pdf",
        labelKey: "hub-settings-section-opendataloader-pdf",
        icon: FileTextIconSvg,
      },
      {
        id: "advanced-pdf",
        labelKey: "hub-settings-section-advanced-pdf",
        icon: TerminalIconSvg,
      },
      {
        id: "pdf-download",
        labelKey: "hub-settings-tab-pdf-download",
        icon: DownloadIconSvg,
      },
      {
        id: "custom-pdf-sources",
        labelKey: "hub-settings-section-custom-pdf-sources",
        icon: MicroscopeIconSvg,
      },
      {
        id: "scihub",
        labelKey: "hub-settings-section-scihub",
        icon: BookIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-tab-system",
    items: [
      {
        id: "item-columns",
        labelKey: "hub-settings-section-item-columns",
        icon: TagIconSvg,
      },
      {
        id: "advanced",
        labelKey: "hub-settings-section-advanced",
        icon: BoltIconSvg,
      },
      { id: "mcp", labelKey: "pref-mcp-client", icon: TerminalIconSvg },
      {
        id: "about",
        labelKey: "hub-settings-section-about",
        icon: ShieldCheckIconSvg,
      },
    ],
  },
];

/**
 * Section id → 组件映射 + 是否需要 isActive prop。
 * 新增 section 时：① 在 SettingsCategoryId 加 id ② 在 NAV_GROUPS 加导航项
 * ③ 在此表加 renderer。其余（lazy mount / display 切换 / 搜索）自动生效。
 */
const SECTION_RENDERERS: {
  id: SettingsCategoryId;
  Comp: React.ComponentType<{ isActive?: boolean }>;
  hasActive?: boolean;
}[] = [
  { id: "apikeys", Comp: ApiKeysSection, hasActive: true },
  { id: "ai-models", Comp: AiModelsSection, hasActive: true },
  { id: "chat", Comp: ChatSection },
  { id: "translation", Comp: TranslationSection },
  { id: "research", Comp: ResearchSection },
  { id: "agent", Comp: AgentSection },
  { id: "advanced-pdf", Comp: AdvancedPdfSection },
  { id: "pdf-download", Comp: PdfDownloadSection },
  { id: "custom-pdf-sources", Comp: CustomPdfSourcesSection },
  { id: "scihub", Comp: ScihubSection },
  { id: "discovery", Comp: DiscoverySection },
  { id: "item-columns", Comp: ItemColumnsSection },
  { id: "advanced", Comp: AdvancedSection },
  { id: "opendataloader-pdf", Comp: OpenDataLoaderPdfSection },
  { id: "auto-analysis", Comp: AutoAnalysisSection },
  { id: "auto-scan", Comp: AutoScanSection },
  { id: "auto-actions", Comp: AutoActionsSection },
  { id: "brain", Comp: BrainSection },
  { id: "hooks", Comp: HooksSection },
  { id: "prompt-templates", Comp: PromptTemplatesSection },
  { id: "tools", Comp: ToolsSection },
  { id: "shortcuts", Comp: ShortcutsSection },
  { id: "security", Comp: SecuritySection },
  { id: "backup", Comp: BackupSection },
  { id: "mcp", Comp: McpSection },
  { id: "about", Comp: AboutSection },
];

import {
  SettingsSearchContext,
  SettingsSearchState,
} from "./settings/SettingsSearch";
import { useKeepAlive } from "../../hooks/useKeepAlive";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface SettingsPaneProps {
  /** keep-alive 下告知本 pane 是否为当前激活 func */
  isActive?: boolean;
}

export function SettingsPane({
  isActive,
}: SettingsPaneProps): React.ReactElement {
  const [activeCategory, setActiveCategory] =
    useState<SettingsCategoryId>("apikeys");
  // 搜索态：rawInput 是用户输入（含空格），query 是 trim 后小写的工作值。
  // useDeferredValue 延迟搜索计算到空闲帧，避免快速输入时 25 个 section 同步重渲染。
  const [rawInput, setRawInput] = useState("");
  const query = useDeferredValue(rawInput.trim().toLowerCase());

  // lazy mount：首次切到某分类才挂载对应 section（与 BrainPane / FollowingPane 一致），
  // 之后用 display 切换保留各自 state。修复 Bug-7：避免首次进 Settings 就同时拉两份全量数据。
  // mounted Set + effect 由 useKeepAlive hook 统一提供。
  const { mounted } = useKeepAlive<SettingsCategoryId>(activeCategory);

  // 切换分类时清空搜索（避免上一个分类的 query 残留）
  const handleSelectCategory = (id: SettingsCategoryId) => {
    setRawInput("");
    setActiveCategory(id);
  };

  const searchState = useMemo<SettingsSearchState>(
    () => ({
      query,
      isSearching: query.length > 0,
      highlight: (text: string) => {
        if (!query) return text;
        const lowerText = text.toLowerCase();
        const idx = lowerText.indexOf(query);
        if (idx === -1) return text;
        const before = text.slice(0, idx);
        const match = text.slice(idx, idx + query.length);
        const after = text.slice(idx + query.length);
        return (
          <>
            {before}
            <mark className="hub-settings-highlight">{match}</mark>
            {after}
          </>
        );
      },
    }),
    [query],
  );

  // Esc 清空搜索
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && rawInput) {
      e.preventDefault();
      setRawInput("");
    }
  };

  return (
    <ErrorBoundary>
      <SettingsSearchContext.Provider value={searchState}>
        <div className="hub-settings-pane" data-active={isActive ? "1" : "0"}>
          {/* ---- 顶部搜索条 ---- */}
          <div className="hub-settings-topbar">
            <div className={`hub-settings-search${query ? " has-input" : ""}`}>
              <SearchIconSvg className="hub-settings-search-icon" size={14} />
              <Input
                type="text"
                className="hub-settings-search-input"
                placeholder={getString("hub-settings-search-placeholder")}
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                spellCheck={false}
              />
              {rawInput && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="hub-settings-search-clear"
                  aria-label={getString("hub-settings-key-clear")}
                  onClick={() => setRawInput("")}
                >
                  <XIconSvg size={14} />
                </Button>
              )}
            </div>
          </div>

          {/* ---- 主布局：左导航 + 右内容 ---- */}
          <div className="hub-settings-layout">
            <nav
              className="hub-settings-nav"
              aria-label={getString("hub-tab-settings")}
            >
              {NAV_GROUPS.map((group) => (
                <div className="hub-settings-nav-group" key={group.labelKey}>
                  <div className="hub-settings-nav-group-label">
                    {getString(group.labelKey)}
                  </div>
                  {group.items.map((item) => {
                    const active = item.id === activeCategory;
                    const Icon = item.icon;
                    return (
                      <Button
                        key={item.id}
                        variant="ghost"
                        size="sm"
                        className={`hub-settings-nav-item${active ? " is-active" : ""}`}
                        aria-current={active ? "page" : undefined}
                        onClick={() => handleSelectCategory(item.id)}
                      >
                        <Icon
                          className="hub-settings-nav-item-icon"
                          size={16}
                        />
                        <span className="hub-settings-nav-item-label">
                          {getString(item.labelKey)}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              ))}
            </nav>

            <main className="hub-settings-content">
              {/* lazy mount + keep-alive：首次切到某分类才挂载；之后用 .hidden 切换保留 state。
                  每个分类用 SLOT 宏展开，避免每段重复样板。 */}
              {SECTION_RENDERERS.map(({ id, Comp, hasActive }) =>
                mounted.has(id) ? (
                  <div
                    key={id}
                    className={`hub-settings-section-slot${activeCategory === id ? "" : " hidden"}`}
                  >
                    <Comp
                      isActive={
                        hasActive
                          ? isActive && activeCategory === id
                          : undefined
                      }
                    />
                  </div>
                ) : null,
              )}
            </main>
          </div>
        </div>
      </SettingsSearchContext.Provider>
    </ErrorBoundary>
  );
}

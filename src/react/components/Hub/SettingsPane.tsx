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
import React, { useEffect, useMemo, useState } from "react";
import { getString } from "../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ApiKeysSection } from "./settings/ApiKeysSection";
import { AiModelsSection } from "./settings/AiModelsSection";
import { ChatSection } from "./settings/ChatSection";
import { TranslationSection } from "./settings/TranslationSection";
import { ResearchSection } from "./settings/ResearchSection";
import { AgentSection } from "./settings/AgentSection";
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
  BrainIconSvg,
  ShieldCheckIconSvg,
  LinkIconSvg,
  SearchIconSvg,
  XIconSvg,
} from "../../utils/icons";

/** 当前生效的分类。完整 26 个 section。 */
export type SettingsCategoryId =
  | "apikeys"
  | "ai-models"
  | "chat"
  | "translation"
  | "research"
  | "agent"
  | "advanced"
  | "item-columns"
  | "custom-pdf-sources"
  | "scihub"
  | "pdf-download"
  | "discovery"
  | "pdf-parser"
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
 * 分类注册表（任务中心制 IA）。
 *
 * 分组原则（settings 重设计）：按用户目标而非内部架构组织——
 *  - 「AI 模型」置顶：首次使用的起点（QuickStartWizard + 功能指派都在这）
 *  - 「功能」：模型就绪后用户想做的事（聊天/翻译/研究/学术脑）
 *  - 「PDF 处理」「自动化」：按文献工作流阶段聚合
 *  - 「扩展」：智能体/工具/MCP/提示词等能力扩展（进阶用户）
 *  - 「数据与安全」：密钥/备份/安全等资产管理；密钥的就近发现由
 *    ApiKeysSection 的 consumedBy 反向标注 + 功能页 chips 补足
 *  - 「界面与系统」：杂项
 * 分区 id 保持不变（FeatureReadiness 深链 / 搜索注册表零破坏）。
 */
const NAV_GROUPS: { labelKey: string; items: SettingsCategory[] }[] = [
  {
    labelKey: "hub-settings-nav-models",
    items: [
      {
        id: "ai-models",
        labelKey: "hub-settings-tab-ai-models",
        icon: BotIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-nav-features",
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
      {
        id: "brain",
        labelKey: "hub-settings-section-brain",
        icon: BrainIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-tab-pdf",
    items: [
      {
        id: "pdf-parser",
        labelKey: "hub-settings-section-pdf-parser",
        icon: FileTextIconSvg,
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
        id: "hooks",
        labelKey: "hub-settings-section-hooks",
        icon: LinkIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-nav-extensions",
    items: [
      { id: "agent", labelKey: "hub-settings-section-agent", icon: BotIconSvg },
      {
        id: "tools",
        labelKey: "hub-settings-section-tools",
        icon: TerminalIconSvg,
      },
      { id: "mcp", labelKey: "pref-mcp-client", icon: LinkIconSvg },
      {
        id: "prompt-templates",
        labelKey: "hub-settings-section-prompt-templates",
        icon: FileTextIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-nav-data-security",
    items: [
      {
        id: "apikeys",
        labelKey: "hub-settings-tab-apikeys",
        icon: ShieldIconSvg,
      },
      {
        id: "backup",
        labelKey: "hub-settings-section-backup",
        icon: DownloadIconSvg,
      },
      {
        id: "security",
        labelKey: "hub-settings-section-security",
        icon: ShieldCheckIconSvg,
      },
    ],
  },
  {
    labelKey: "hub-settings-nav-interface",
    items: [
      {
        id: "shortcuts",
        labelKey: "hub-settings-section-shortcuts",
        icon: ClockIconSvg,
      },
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
  Comp: React.ComponentType;
}[] = [
  { id: "apikeys", Comp: ApiKeysSection },
  { id: "ai-models", Comp: AiModelsSection },
  { id: "chat", Comp: ChatSection },
  { id: "translation", Comp: TranslationSection },
  { id: "research", Comp: ResearchSection },
  { id: "agent", Comp: AgentSection },
  { id: "pdf-download", Comp: PdfDownloadSection },
  { id: "custom-pdf-sources", Comp: CustomPdfSourcesSection },
  { id: "scihub", Comp: ScihubSection },
  { id: "discovery", Comp: DiscoverySection },
  { id: "item-columns", Comp: ItemColumnsSection },
  { id: "advanced", Comp: AdvancedSection },
  { id: "pdf-parser", Comp: OpenDataLoaderPdfSection },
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
  useSettingsSearchInput,
  useSettingsSearch,
  matchesQuery,
} from "./settings/SettingsSearch";
import {
  onSettingsSectionFocus,
  consumePendingSectionFocus,
} from "./settingsNavigation";

// ─── Settings 搜索框（导航顶部，替代原 Hub 全局 header 搜索框） ───────────────
//
// 原 HubSettingsSearchBox 位于 HubShellV2 全局 header，仅 func==="settings" 时渲染。
// 改动后下沉到本处，紧贴 hub-settings-nav 顶部，视觉关联更强。
// 状态仍由顶层 SettingsSearchProvider（HubShellV2）持有，保证 keep-alive 下
// 切走 settings 再切回仍保留搜索词。

function SettingsSearchBox(): React.ReactElement {
  const { rawInput, setRawInput } = useSettingsSearchInput();
  return (
    <div className="relative mb-2">
      <SearchIconSvg className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="text"
        className="h-8 pl-8 pr-7"
        placeholder={getString("hub-settings-search-placeholder")}
        value={rawInput}
        onChange={(e) => setRawInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && rawInput) {
            e.preventDefault();
            setRawInput("");
          }
        }}
        spellCheck={false}
        aria-label={getString("hub-settings-search-placeholder")}
      />
      {rawInput && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-1 top-1/2 size-6 -translate-y-1/2 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => setRawInput("")}
          aria-label={getString("hub-settings-key-clear")}
        >
          <XIconSvg className="size-3.5" />
        </Button>
      )}
    </div>
  );
}

// ─── 搜索：跨全部 26 个 section 的匹配注册表 ──────────────────────────────

/** 所有导航项的扁平查找表（用于搜索时按 id 取 labelKey）。
 *  导出供 hubCommands 把设置分区注册进 ⌘K 命令面板（修 UX-M20）。 */
export const ALL_NAV_ITEMS: SettingsCategory[] = NAV_GROUPS.flatMap(
  (g) => g.items,
);

/**
 * 每个 section 的额外搜索关键词（英文技术术语）。用户常按功能名搜索，
 * 而本地化 label/desc 可能不含这些术语。关键词覆盖常见功能名、pref 名、
 * provider 名等。仅英文——中英文用户都能按技术术语搜到对应 section。
 */
const SECTION_SEARCH_TERMS: Partial<Record<SettingsCategoryId, string[]>> = {
  apikeys: [
    "api key",
    "secret",
    "token",
    "semantic scholar",
    "crossref",
    "unpaywall",
    "openalex",
    "core",
    "patent",
    "tdm",
  ],
  "ai-models": [
    "model",
    "provider",
    "temperature",
    "context window",
    "embedding",
    "vision",
    "thinking",
    "capabilities",
    "openai",
    "anthropic",
    "gemini",
    "ollama",
  ],
  chat: [
    "chat",
    "memory",
    "context",
    "export",
    "history",
    "conversation",
    "stream",
  ],
  translation: ["translation", "translate", "language", "pair", "target"],
  research: ["research", "search", "literature", "provider", "result", "query"],
  agent: ["agent", "soul", "persona", "iteration", "concurrency"],
  "prompt-templates": ["prompt", "template", "directory", "custom prompt"],
  tools: ["tool", "enable", "disable", "builtin", "function calling"],
  "auto-analysis": [
    "auto",
    "analysis",
    "extract",
    "metadata",
    "concept",
    "tag",
    "keyword",
  ],
  "auto-scan": ["auto", "scan", "monitor", "watch", "folder", "file"],
  "auto-actions": ["auto", "action", "trigger", "rule", "cron", "schedule"],
  discovery: ["discovery", "blacklist", "domain", "journal", "query rewrite"],
  brain: [
    "brain",
    "knowledge",
    "abstraction",
    "trigger",
    "relation",
    "concept",
  ],
  hooks: ["hook", "event", "trigger", "callback", "lifecycle"],
  security: [
    "security",
    "code execution",
    "sandbox",
    "bypass",
    "whitelist",
    "approval",
    "timeout",
  ],
  backup: ["backup", "restore", "webdav", "cloud", "sync"],
  shortcuts: ["shortcut", "keyboard", "hotkey", "keybinding"],
  "pdf-parser": ["opendataloader", "pdf", "java", "grobid", "parser"],
  "pdf-download": ["pdf", "download", "auto", "naming", "fetch", "rename"],
  "custom-pdf-sources": [
    "pdf",
    "source",
    "download",
    "url",
    "custom",
    "rewrite",
  ],
  scihub: ["scihub", "sci-hub", "mirror", "fulltext"],
  "item-columns": ["column", "metadata", "library", "field", "display"],
  advanced: [
    "advanced",
    "debug",
    "log",
    "experimental",
    "developer",
    "verbose",
  ],
  mcp: ["mcp", "model context protocol", "server", "extension"],
  about: ["about", "version", "credit", "license"],
};

/**
 * 部分 section 使用 legacy 描述 key（非 hub-settings-desc-{id} 模式）。
 * 搜索时需查这些 key 以覆盖全部 26 个 section 的描述文本。
 */
const SECTION_DESC_KEYS: Partial<Record<SettingsCategoryId, string>> = {
  apikeys: "pref-api-keys-description",
  "pdf-parser": "prefs-opendataloader-pdf-desc",
  "auto-scan": "pref-auto-scan-desc",
  "auto-actions": "pref-auto-actions-desc",
  hooks: "pref-hooks-desc",
};

/**
 * 判断某 section 是否匹配搜索词。三层匹配：
 *  1. 本地化分类名（nav labelKey）——中英文用户输入分类名时命中
 *  2. 本地化描述——先查 SECTION_DESC_KEYS（legacy），再查 hub-settings-desc-{id}
 *  3. 静态关键词——搜索技术术语时命中
 */
function sectionMatchesSearch(
  id: SettingsCategoryId,
  labelKey: string,
  query: string,
): boolean {
  if (matchesQuery(getString(labelKey), query)) return true;
  // 描述层：先查 legacy key，再查标准 key
  const legacyKey = SECTION_DESC_KEYS[id];
  if (legacyKey) {
    const desc = getString(legacyKey);
    if (desc !== legacyKey && matchesQuery(desc, query)) return true;
  }
  const stdKey = `hub-settings-desc-${id}`;
  const stdDesc = getString(stdKey);
  if (stdDesc !== stdKey && matchesQuery(stdDesc, query)) return true;
  const terms = SECTION_SEARCH_TERMS[id];
  if (terms && terms.some((t) => matchesQuery(t, query))) return true;
  return false;
}
import { useKeepAlive } from "../../hooks/useKeepAlive";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ICON } from "../../utils/iconSizes";

export interface SettingsPaneProps {
  /** keep-alive 下告知本 pane 是否为当前激活 func */
  isActive?: boolean;
}

export function SettingsPane({
  isActive,
}: SettingsPaneProps): React.ReactElement {
  // 默认落地「AI 模型」分区：导航设计将其定位为首次使用的起点
  // （QuickStartWizard + 功能指派都在这，见上方 NAV_GROUPS 注释）。
  const [activeCategory, setActiveCategory] =
    useState<SettingsCategoryId>("ai-models");
  // settings 搜索状态已上移到 HubShellV2 的 SettingsSearchProvider（跨 tab 持久）。
  const { setRawInput } = useSettingsSearchInput();
  const { isSearching, query } = useSettingsSearch();

  // lazy mount：首次切到某分类才挂载对应 section，之后用 display 切换保留 state。
  const { mounted } = useKeepAlive<SettingsCategoryId>(activeCategory);

  // 搜索态：计算哪些 section 匹配当前 query。跨全部 26 个 section 搜索，
  // 不再只依赖各 section 自身的 matchesQuery（仅 8/26 有）。
  const searchMatches = useMemo<Set<SettingsCategoryId> | null>(() => {
    if (!isSearching) return null;
    const matches = new Set<SettingsCategoryId>();
    for (const { id } of SECTION_RENDERERS) {
      const item = ALL_NAV_ITEMS.find((i) => i.id === id);
      if (item && sectionMatchesSearch(id, item.labelKey, query)) {
        matches.add(id);
      }
    }
    return matches;
  }, [isSearching, query]);

  // 切换分类时清空搜索（避免上一个分类的 query 残留）
  const handleSelectCategory = (id: SettingsCategoryId) => {
    setRawInput("");
    setActiveCategory(id);
  };

  // 深链：Home 就绪清单等外部调用方经 settingsNavigation 聚焦到具体分区。
  // keep-alive 保证本组件隐藏时订阅仍然存活，调用顺序无关；挂载时再消费一次
  // pending 槽位，覆盖"聚焦先于首次挂载"的首运行场景。
  useEffect(() => {
    const pending = consumePendingSectionFocus();
    if (pending) {
      const valid = SECTION_RENDERERS.some(
        ({ id }) => id === (pending as SettingsCategoryId),
      );
      if (valid) handleSelectCategory(pending as SettingsCategoryId);
    }
    return onSettingsSectionFocus((sectionId) => {
      const valid = SECTION_RENDERERS.some(
        ({ id }) => id === (sectionId as SettingsCategoryId),
      );
      if (valid) handleSelectCategory(sectionId as SettingsCategoryId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="hub-settings-pane" data-active={isActive ? "1" : "0"}>
      {/* ---- 主布局：左导航 + 右内容 ---- */}
      <div className="hub-settings-layout">
        <nav
          className="hub-settings-nav"
          aria-label={getString("hub-tab-settings")}
        >
          {/* 搜索框：位于导航顶部，过滤全部 26 个 section。
              窄屏（≤1024px）时 nav 收为 44px 图标条，搜索框隐藏；
              用户可改用 ⌘K 命令面板搜索设置项。 */}
          <div className="hub-settings-search-wrapper">
            <SettingsSearchBox />
          </div>
          {NAV_GROUPS.map((group) => {
            // 搜索态过滤：只显示匹配的导航项，空组自动隐藏。
            const items = searchMatches
              ? group.items.filter((item) => searchMatches.has(item.id))
              : group.items;
            if (items.length === 0) return null;
            return (
              <div className="hub-settings-nav-group" key={group.labelKey}>
                <div className="hub-settings-nav-group-label">
                  {getString(group.labelKey)}
                </div>
                {items.map((item) => {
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
                      <Icon className="hub-settings-nav-item-icon" size={ICON.md} />
                      <span className="hub-settings-nav-item-label">
                        {getString(item.labelKey)}
                      </span>
                    </Button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/*
          ErrorBoundary 只包裹 <main>（内容区），不包裹 <nav>。
          这样内容区渲染崩溃时左导航仍可用——用户可以切到其他分类或离开设置页。
          各 section 组件自身也有内部 ErrorBoundary（先于本层接住 section 内部错误）。
        */}
        <ErrorBoundary>
          <main className="hub-settings-content">
            {/* 搜索结果计数 / 无结果提示 */}
            {isSearching && (
              <div className="hub-settings-search-summary">
                {searchMatches && searchMatches.size > 0
                  ? getString("hub-settings-search-count", {
                      count: String(searchMatches.size),
                    })
                  : getString("hub-settings-search-no-results", { query })}
              </div>
            )}
            {/* lazy mount + keep-alive + 搜索态多 section 堆叠：
                  - 正常态：仅 activeCategory 可见，其余 mounted 的 slot hidden 保留 state
                  - 搜索态：所有匹配 section 可见（未 mount 的直接渲染），
                    不匹配的 mounted slot hidden */}
            {SECTION_RENDERERS.map(({ id, Comp }) => {
              const isVisible = isSearching
                ? (searchMatches?.has(id) ?? false)
                : activeCategory === id;
              const isKeptAlive = mounted.has(id);
              if (isVisible) {
                return (
                  <div key={id} className="hub-settings-section-slot">
                    <Comp />
                  </div>
                );
              }
              if (isKeptAlive) {
                return (
                  <div key={id} className="hub-settings-section-slot hidden">
                    <Comp />
                  </div>
                );
              }
              return null;
            })}
          </main>
        </ErrorBoundary>
      </div>
    </div>
  );
}

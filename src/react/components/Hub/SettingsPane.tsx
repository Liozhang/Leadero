/**
 * SettingsPane — Hub 设置功能区（Phase 1 起迁移自 Zotero 原生偏好面板)。
 *
 * ============ 重新设计（R1+) ============
 * 主布局：左侧分类导航 + 右侧内容区（VS Code / Discord / Linear 模式)，
 * 取代原顶部 tab。原因：Phase 2+ 会加 Brain/Discovery/Automation/Security/
 * Shortcuts 至少 5 个分类，顶部 tab 会撑爆；左导航可平滑扩展。
 *
 * Phase 1 范围：
 *  - API Keys（完整迁移，22 字段 × 4 分组；新设计含 mask/show-hide/复制/计数)
 *  - AI Models 子集（全局参数 + Provider 卡片堆叠 + model 详情页 + feature 映射)
 *
 * 反馈体系：useToast / useConfirm / Badge / Toggle / EmptyState 全套接入，
 * 与 FollowingPane / BrainPane 等成熟 pane 保持一致。
 *
 * 原生 Zotero 偏好面板作为 fallback 保留——两端写同一 pref，最后写者生效。
 *
 * @module react/components/Hub/SettingsPane
 */
import React, { useEffect, useState } from "react";
import { getString } from "../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ApiKeysSection } from "./settings/models/ApiKeysSection";
import { AiModelsSection } from "./settings/models/AiModelsSection";
import { ChatSection } from "./settings/ai/ChatSection";
import { TranslationSection } from "./settings/ai/TranslationSection";
import { ResearchSection } from "./settings/ai/ResearchSection";
import { AgentSection } from "./settings/ai/AgentSection";
import { AdvancedSection } from "./settings/general/AdvancedSection";
import { ItemColumnsSection } from "./settings/general/ItemColumnsSection";
import { CustomPdfSourcesSection } from "./settings/pdf/CustomPdfSourcesSection";
import { ScihubSection } from "./settings/pdf/ScihubSection";
import { PdfDownloadSection } from "./settings/pdf/PdfDownloadSection";
import { DiscoverySection } from "./settings/ai/DiscoverySection";
import { OpenDataLoaderPdfSection } from "./settings/pdf/OpenDataLoaderPdfSection";
import { AutoAnalysisSection } from "./settings/automation/AutoAnalysisSection";
import { AutoScanSection } from "./settings/pdf/AutoScanSection";
import { AutoActionsSection } from "./settings/automation/AutoActionsSection";
import { BrainSection } from "./settings/ai/BrainSection";
import { KeepAliveSlot } from "./KeepAliveSlot";
import { HooksSection } from "./settings/automation/HooksSection";
import { PromptTemplatesSection } from "./settings/ai/PromptTemplatesSection";
import { ToolsSection } from "./settings/general/ToolsSection";
import { ShortcutsSection } from "./settings/automation/ShortcutsSection";
import { SecuritySection } from "./settings/general/SecuritySection";
import { BackupSection } from "./settings/general/BackupSection";
import { McpSection } from "./settings/automation/McpSection";
import { AboutSection } from "./settings/general/AboutSection";
import {
  ShieldIconSvg,
  BotIconSvg,
  MessageIconSvg,
  RefreshIconSvg,
  FileTextIconSvg,
  FileDownIconSvg,
  GlobeIconSvg,
  PlayIconSvg,
  QuoteIconSvg,
  ImportIconSvg,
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
 *  - 「AI 模型」置顶：首次使用的起点（QuickStartWizard + 功能指派都在这)
 *  - 「功能」：模型就绪后用户想做的事（聊天/翻译/研究/学术脑)
 *  - 「PDF 处理」「自动化」：按文献工作流阶段聚合
 *  - 「扩展」：智能体/工具/MCP/提示词等能力扩展（进阶用户)
 *  - 「数据与安全」：密钥/备份/安全等资产管理；密钥的就近发现由
 *    ApiKeysSection 的 consumedBy 反向标注 + 功能页 chips 补足
 *  - 「界面与系统」：杂项
 * 分区 id 保持不变（FeatureReadiness 深链 / 搜索注册表零破坏)。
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
        icon: GlobeIconSvg,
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
        icon: FileDownIconSvg,
      },
      {
        id: "auto-actions",
        labelKey: "hub-settings-section-auto-actions",
        icon: PlayIconSvg,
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
      { id: "mcp", labelKey: "hub-settings-section-mcp", icon: LinkIconSvg },
      {
        id: "prompt-templates",
        labelKey: "hub-settings-section-prompt-templates",
        icon: QuoteIconSvg,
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
        icon: ImportIconSvg,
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

/** 所有导航项的扁平查找表（用于 ⌘K 命令面板注册设置分区)。 */
export const ALL_NAV_ITEMS: SettingsCategory[] = NAV_GROUPS.flatMap(
  (g) => g.items,
);

import { useKeepAlive } from "../../hooks/useKeepAlive";
import { onSettingsSectionFocus, consumePendingSectionFocus } from "./settingsNavigation";
import { SidebarMenuButton } from "@/components/ui/sidebar";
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

  // lazy mount：首次切到某分类才挂载对应 section，之后用 display 切换保留 state。
  const { mounted } = useKeepAlive<SettingsCategoryId>(activeCategory);


  const handleSelectCategory = (id: SettingsCategoryId) => {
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
  }, []);

  return (
    <div className="hub-settings-pane" data-active={isActive ? "1" : "0"}>
      {/* ---- 主布局：左导航 + 右内容 ---- */}
      <div className="hub-settings-layout">
        <nav
          className="hub-settings-nav"
          aria-label={getString("hub-tab-settings")}
        >
          {NAV_GROUPS.map((group) => {
            return (
              <div className="hub-settings-nav-group" key={group.labelKey}>
                <div className="hub-settings-nav-group-label">
                  {getString(group.labelKey)}
                </div>
                {group.items.map((item) => {
                  const active = item.id === activeCategory;
                  const Icon = item.icon;
                  return (
                    <SidebarMenuButton
                      key={item.id}
                      variant="lean"
                      isActive={active}
                      className="hub-settings-nav-item"
                      aria-current={active ? "page" : undefined}
                      onClick={() => handleSelectCategory(item.id)}
                    >
                      <Icon className="hub-settings-nav-item-icon" size={ICON.md} />
                      <span className="hub-settings-nav-item-label">
                        {getString(item.labelKey)}
                      </span>
                    </SidebarMenuButton>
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
            {/* lazy mount + keep-alive：
                  - 仅 activeCategory 可见，其余 mounted 的 slot hidden 保留 state
                  - v1.53：双分支手写 hidden 切换收编 KeepAliveSlot（与 HubMainArea/
                    SearchPane/BrainPane 同构；.hub-settings-section-slot.hidden
                    显式覆盖约定由该组件的字符串拼接保持） */}
            {SECTION_RENDERERS.map(({ id, Comp }) =>
              mounted.has(id) ? (
                <KeepAliveSlot
                  key={id}
                  active={activeCategory === id}
                  className="hub-settings-section-slot"
                >
                  <Comp />
                </KeepAliveSlot>
              ) : null,
            )}
          </main>
        </ErrorBoundary>
      </div>
    </div>
  );
}

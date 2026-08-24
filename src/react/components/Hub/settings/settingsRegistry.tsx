/**
 * settingsRegistry — 设置页单源注册表（v1.53 审计批 C2）。
 *
 * 原 SettingsPane.tsx 内联的 NAV_GROUPS（150 行）+ SECTION_RENDERERS（30 行）+
 * 22 个图标 import 下沉至此：新增 section 从「三处同步」
 * （CategoryId 类型 + NAV_GROUPS + SECTION_RENDERERS）收敛为「本文件一处注册」。
 * SettingsPane.tsx 只保留布局 / 搜索 / keep-alive / 深链逻辑。
 *
 * 新增 section 时：在本文件的 SettingsCategoryId 联合类型加 id，
 * NAV_GROUPS 加导航项，SECTION_RENDERERS 加 renderer——其余
 * （lazy mount / display 切换 / ⌘K 注册）自动生效。
 */

import React from "react";
import { ApiKeysSection } from "./models/ApiKeysSection";
import { AiModelsSection } from "./models/AiModelsSection";
import { ChatSection } from "./ai/ChatSection";
import { TranslationSection } from "./ai/TranslationSection";
import { ResearchSection } from "./ai/ResearchSection";
import { AgentSection } from "./ai/AgentSection";
import { AdvancedSection } from "./general/AdvancedSection";
import { ItemColumnsSection } from "./general/ItemColumnsSection";
import { CustomPdfSourcesSection } from "./pdf/CustomPdfSourcesSection";
import { ScihubSection } from "./pdf/ScihubSection";
import { PdfDownloadSection } from "./pdf/PdfDownloadSection";
import { DiscoverySection } from "./ai/DiscoverySection";
import { OpenDataLoaderPdfSection } from "./pdf/OpenDataLoaderPdfSection";
import { AutoAnalysisSection } from "./automation/AutoAnalysisSection";
import { AutoScanSection } from "./pdf/AutoScanSection";
import { AutoActionsSection } from "./automation/AutoActionsSection";
import { BrainSection } from "./ai/BrainSection";
import { HooksSection } from "./automation/HooksSection";
import { PromptTemplatesSection } from "./ai/PromptTemplatesSection";
import { ToolsSection } from "./general/ToolsSection";
import { ShortcutsSection } from "./automation/ShortcutsSection";
import { SecuritySection } from "./general/SecuritySection";
import { BackupSection } from "./general/BackupSection";
import { McpSection } from "./automation/McpSection";
import { AboutSection } from "./general/AboutSection";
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
} from "../../../utils/icons";

/** 当前生效的分类。完整 25 个 section。 */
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

export interface SettingsCategory {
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
export const NAV_GROUPS: { labelKey: string; items: SettingsCategory[] }[] = [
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
 */
export const SECTION_RENDERERS: {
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

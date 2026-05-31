# Leadero 命令模式详细设计

> **注意：本设计文档基于已删除的 `src/core/command/` 和 `src/ui/command/` 模块。这些模块在代码重构中已被移除。当前 Roadmap 中的命令模式以简化 `/plan` 斜杠命令形式规划。本文档仅作历史设计参考。**

## 1. 架构设计

### 1.1 系统架构图

```
┌─────────────────────────────────────────────────────────────────┐
│                         ChatPanel                                │
│  ┌────────────┐  ┌─────────────┐  ┌─────────────────────────┐   │
│  │ Soul       │  │ Message     │  │ Command Mode Toggle     │   │
│  │ Selector   │  │ List        │  │  [聊天模式] [命令模式]   │   │
│  └────────────┘  └─────────────┘  └─────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │ Input Box                                                │  │
│  └──────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      CommandModeEngine                           │
│  ┌──────────────┐  ┌─────────────┐  ┌─────────────────────┐   │
│  │ Intent       │  │ Plan        │  │ Execution           │   │
│  │ Analyzer     │→ │ Generator   │→ │ Coordinator         │   │
│  └──────────────┘  └─────────────┘  └─────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                        Existing Systems                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐    │
│  │ AgentEngine │  │ Skill       │  │ Memory              │    │
│  │ (ReAct)     │  │ Manager     │  │ Manager             │    │
│  └─────────────┘  └─────────────┘  └─────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 新增模块结构

```
src/core/command/
├── CommandModeEngine.ts      # 命令模式核心引擎
├── IntentAnalyzer.ts         # 意图分析器
├── PlanGenerator.ts          # 计划生成器
├── ExecutionCoordinator.ts   # 执行协调器
├── PlanPresenter.ts          # 计划展示组件
└── types.ts                  # 命令模式专用类型

src/ui/components/
├── CommandPlanView.tsx       # 计划展示 UI
├── ProgressBar.tsx           # 进度条组件
└── ConfirmationDialog.tsx    # 确认对话框

addon/content/skills/
└── commands/
    ├── analyze-research.md   # 研究分析命令
    ├── organize-library.md   # 文献整理命令
    ├── export-work.md        # 导出工作命令
    └── batch-process.md      # 批处理命令
```

### 1.3 核心类型定义

```typescript
// src/core/command/types.ts

/**
 * 用户意图类型
 */
export enum IntentType {
  // 查询类 - 直接回答，不需要执行计划
  QUERY = "query",
  INFO = "info",

  // 操作类 - 需要生成执行计划
  SEARCH = "search",           // 搜索文献
  ORGANIZE = "organize",       // 整理文献
  EXPORT = "export",           // 导出数据
  BATCH = "batch",             // 批量操作
  ANALYZE = "analyze",         // 分析处理
  CUSTOM = "custom",           // 自定义复合操作

  // 创建类
  CREATE = "create",           // 创建笔记/收藏夹
  UPDATE = "update",           // 更新内容

  // 未知
  UNKNOWN = "unknown",
}

/**
 * 意图分析结果
 */
export interface IntentAnalysis {
  type: IntentType;
  confidence: number;          // 0-1
  entities: {
    // 提取的实体
    query?: string;
    itemIds?: number[];
    collectionId?: number;
    tags?: string[];
    count?: number;
    format?: string;
    // 自定义参数
    [key: string]: any;
  };
  suggestedSkills: string[];   // 建议使用的技能
  reasoning: string;           // 分析原因（向用户展示）
}

/**
 * 执行步骤
 */
export interface ExecutionStep {
  id: string;
  description: string;         // 用户友好的描述
  skill: string;               // 使用的技能
  params: Record<string, any>; // 技能参数
  dependsOn: string[];         // 依赖的步骤 ID
  expectedOutput?: string;     // 预期输出描述
  timeout?: number;            // 超时时间（毫秒）
}

/**
 * 执行计划
 */
export interface ExecutionPlan {
  id: string;
  title: string;               // 计划标题
  description: string;         // 计划描述
  estimatedSteps: number;      // 预计步骤数
  estimatedTime: number;       // 预计耗时（毫秒）
  steps: ExecutionStep[];
  requiresConfirmation: boolean; // 是否需要用户确认
  riskLevel: "low" | "medium" | "high"; // 风险等级
}

/**
 * 执行状态
 */
export enum ExecutionStatus {
  PENDING = "pending",
  RUNNING = "running",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
  PAUSED = "paused",
}

/**
 * 执行进度
 */
export interface ExecutionProgress {
  planId: string;
  currentStep: number;
  totalSteps: number;
  currentStepId: string;
  status: ExecutionStatus;
  startTime: number;
  elapsed: number;
  results: Map<string, any>;   // 步骤结果
  errors: Array<{
    stepId: string;
    error: string;
    recoverable: boolean;
  }>;
}

/**
 * 命令模式配置
 */
export interface CommandModeConfig {
  autoConfirm: boolean;        // 低风险操作自动确认
  showThinking: boolean;       // 显示思考过程
  maxConcurrentSteps: number;  // 最大并发步骤数
  timeout: number;             // 默认超时
  retryOnFailure: boolean;     // 失败重试
  maxRetries: number;          // 最大重试次数
}
```

## 2. 用户交互流程

### 2.1 完整交互时序图

```
用户                    ChatPanel              CommandModeEngine      SkillManager
 │                         │                          │                   │
 │  "帮我整理最近50篇论文"  │                          │                   │
 │───────────────────────→│                          │                   │
 │                         │  analyzeIntent()         │                   │
 │                         │─────────────────────────→│                   │
 │                         │                          │  getSkills()      │
 │                         │                          │──────────────────→│
 │                         │                          │←──────────────────│
 │                         │  Intent: {              │                   │
 │                         │    type: ORGANIZE,      │                   │
 │                         │    entities: {          │                   │
 │                         │      count: 50          │                   │
 │                         │    }                    │                   │
 │                         │  }                      │                   │
 │                         │←─────────────────────────│                   │
 │                         │                          │                   │
 │                         │  generatePlan()          │                   │
 │                         │─────────────────────────→│                   │
 │                         │                          │  buildSteps()     │
 │                         │←─────────────────────────│                   │
 │  ┌─────────────────────────────────────────────────────────────────┐ │
 │  │ 📋 执行计划                                                     │ │
 │  │                                                                │ │
 │  │ 标题: 整理最近50篇文献                                         │ │
 │  │ 预计时间: ~2分钟                                               │ │
 │  │ 风险等级: 低 (不会修改现有内容)                                 │ │
 │  │                                                                │ │
 │  │ 步骤:                                                          │ │
 │  │ 1. 搜索最近50篇文献                          │ │
 │  │ 2. 分析每篇文献的主题并提取关键词                          │ │
 │  │ 3. 自动添加主题标签                         │ │
 │  │ 4. 创建主题收藏夹                                  │ │
 │  │ 5. 将文献分类到对应收藏夹                          │ │
 │  │                                                                │ │
 │  │  [开始执行]  [修改计划]  [取消]                              │ │
 │  └─────────────────────────────────────────────────────────────────┘ │
 │  [点击"开始执行"]       │                          │                   │
 │───────────────────────→│                          │                   │
 │                         │  executePlan()           │                   │
 │                         │─────────────────────────→│                   │
 │  ┌─────────────────────────────────────────────────────────────────┐ │
 │  │ ✓ 步骤 1/5: 搜索中...                                          │ │
 │  │   找到 50 篇文献                                               │ │
 │  │                                                                │ │
 │  │ ⋙ 步骤 2/5: 分析主题中... (23/50)                             │ │
 │  │   当前: Deep Learning in NLP                                  │ │
 │  └─────────────────────────────────────────────────────────────────┘ │
 │                         │                          │                   │
 │                         │                          │  executeSkill()  │
 │                         │                          │──────────────────→│
 │                         │                          │←──────────────────│
 │                         │  onStepComplete()        │                   │
 │                         │←─────────────────────────│                   │
 │  ┌─────────────────────────────────────────────────────────────────┐ │
 │  │ ✅ 执行完成！                                                   │ │
 │  │                                                                │ │
 │  │ 结果摘要:                                                      │ │
 │  │ • 处理了 50 篇文献                                            │ │
 │  │ • 识别出 5 个主题                                              │ │
 │  │ • 创建了 5 个收藏夹                                           │ │
 │  │ • 添加了 127 个标签                                            │ │
 │  │                                                                │ │
 │  │ [查看详情]  [撤销操作]  [保存为模板]                          │ │
 │  └─────────────────────────────────────────────────────────────────┘ │
```

### 2.2 交互状态机

```
                    ┌─────────────┐
                    │   IDLE      │  聊天模式，等待输入
                    └──────┬──────┘
                           │ 用户输入
                           ▼
              ┌────────────────────────┐
              │  ANALYZING_INTENT      │  分析意图
              └──────────┬─────────────┘
                         │
           ┌─────────────┴─────────────┐
           │                           │
           ▼                           ▼
    ┌──────────────┐          ┌─────────────────┐
    │ QUERY/CHAT   │          │ COMMAND_DETECT  │
    └──────┬───────┘          └────────┬────────┘
           │                           │
           │                           ▼
           │                  ┌─────────────────┐
           │                  │  PLANNING       │  生成计划
           │                  └────────┬────────┘
           │                           │
           │                           ▼
           │                  ┌─────────────────┐
           │                  │  AWAITING_CONFIRM│ 等待确认
           │                  └────────┬────────┘
           │                           │
           │              ┌────────────┴────────────┐
           │              │                         │
           │              ▼                         ▼
           │       ┌──────────────┐         ┌──────────────┐
           │       │ REJECTED     │         │ APPROVED     │
           │       └──────┬───────┘         └──────┬───────┘
           │              │                        │
           │              │                        ▼
           │              │                ┌─────────────────┐
           │              │                │  EXECUTING      │  执行中
           │              │                └────────┬────────┘
           │              │                         │
           │              │         ┌───────────────┴──────────────┐
           │              │         │                              │
           │              │         ▼                              ▼
           │              │  ┌──────────────┐              ┌──────────────┐
           │              │  │ COMPLETED    │              │ FAILED       │
           │              │  └──────┬───────┘              └──────┬───────┘
           │              │         │                             │
           └──────────────┴─────────┴─────────────────────────────┘
                           │
                           ▼
                    ┌─────────────┐
                    │   IDLE      │
                    └─────────────┘
```

### 2.3 用户输入示例

```typescript
// 示例 1: 简单查询
输入: "我有多少篇关于机器学习的论文？"
分析: IntentType.QUERY
响应: 直接调用搜索技能，返回结果，无需计划

// 示例 2: 单步操作
输入: "为这篇论文添加标签：深度学习"
分析: IntentType.UPDATE
响应: 直接执行，简单确认

// 示例 3: 多步骤命令
输入: "帮我把最近30篇论文按主题分组"
分析: IntentType.ORGANIZE
计划:
  1. 搜索最近30篇文献
  2. 分析每篇主题
  3. 创建主题收藏夹
  4. 分类文献
响应: 需要用户确认

// 示例 4: 复杂复合操作
输入: "分析我最近的研究方向，生成一份包含摘要和核心观点的报告"
分析: IntentType.ANALYZE + IntentType.EXPORT
计划:
  1. 获取最近文献
  2. 提取主题分布
  3. 生成摘要
  4. 生成报告
  5. 导出为 Markdown
响应: 需要用户确认

// 示例 5: 批量操作
输入: "把这20篇论文的标签从'待读'改为'已读'"
分析: IntentType.BATCH
计划:
  1. 获取选中文献
  2. 批量移除'待读'标签
  3. 批量添加'已读'标签
响应: 中等风险，需要确认
```

## 3. 意图分析系统

### 3.1 IntentAnalyzer 实现

```typescript
// src/core/command/IntentAnalyzer.ts

import { AIProviderRegistry } from "../ai/AIProviderRegistry";
import { SkillManager } from "../skill/SkillManager";
import { IntentType, IntentAnalysis } from "./types";

export class IntentAnalyzer {
  private static instance: IntentAnalyzer;
  private skillDescriptions: Map<string, string> = new Map();

  private constructor() {
    this.buildSkillDescriptions();
  }

  static getInstance(): IntentAnalyzer {
    if (!this.instance) {
      this.instance = new IntentAnalyzer();
    }
    return this.instance;
  }

  /**
   * 构建技能描述缓存
   */
  private buildSkillDescriptions(): void {
    const skills = SkillManager.listSkills();
    skills.forEach(skill => {
      const metadata = SkillManager.getSkillMetadata(skill);
      if (metadata) {
        this.skillDescriptions.set(skill, metadata.description);
      }
    });
  }

  /**
   * 分析用户意图
   * @param userInput 用户输入
   * @param context 上下文信息（选中的文献、当前收藏夹等）
   */
  async analyzeIntent(
    userInput: string,
    context: {
      selectedItems?: number[];
      currentCollection?: number;
      soulId: string;
    }
  ): Promise<IntentAnalysis> {
    // 1. 使用规则进行快速分类
    const ruleBased = this.ruleBasedClassification(userInput, context);
    if (ruleBased.confidence > 0.8) {
      return ruleBased;
    }

    // 2. 使用 LLM 进行增强分析
    const llmBased = await this.llmBasedClassification(userInput, context);

    // 3. 合并结果
    return this.mergeAnalyses(ruleBased, llmBased);
  }

  /**
   * 基于规则的分类
   */
  private ruleBasedClassification(
    input: string,
    context: any
  ): IntentAnalysis {
    const lowerInput = input.toLowerCase();

    // 查询类关键词
    const queryKeywords = ["多少", "有哪些", "是否", "有没有", "查找", "搜索", "是什么"];
    if (queryKeywords.some(kw => lowerInput.includes(kw))) {
      return {
        type: IntentType.QUERY,
        confidence: 0.7,
        entities: this.extractEntities(input),
        suggestedSkills: ["search-items"],
        reasoning: "检测到查询关键词"
      };
    }

    // 整理类关键词
    const organizeKeywords = ["整理", "分组", "分类", "归类", "组织"];
    if (organizeKeywords.some(kw => lowerInput.includes(kw))) {
      return {
        type: IntentType.ORGANIZE,
        confidence: 0.75,
        entities: this.extractEntities(input),
        suggestedSkills: ["search-items", "add-tags", "create-collection"],
        reasoning: "检测到整理操作关键词"
      };
    }

    // 导出类关键词
    const exportKeywords = ["导出", "生成报告", "保存为", "输出"];
    if (exportKeywords.some(kw => lowerInput.includes(kw))) {
      return {
        type: IntentType.EXPORT,
        confidence: 0.8,
        entities: this.extractEntities(input),
        suggestedSkills: ["export-notes", "get-collections"],
        reasoning: "检测到导出操作关键词"
      };
    }

    // 批量操作关键词
    const batchKeywords = ["批量", "全部", "所有", "这些", "这20篇", "这50篇"];
    if (batchKeywords.some(kw => lowerInput.includes(kw))) {
      return {
        type: IntentType.BATCH,
        confidence: 0.7,
        entities: this.extractEntities(input),
        suggestedSkills: this.determineBatchSkills(input),
        reasoning: "检测到批量操作"
      };
    }

    // 创建/更新关键词
    const createKeywords = ["创建", "新建", "添加", "生成"];
    if (createKeywords.some(kw => lowerInput.includes(kw))) {
      return {
        type: IntentType.CREATE,
        confidence: 0.65,
        entities: this.extractEntities(input),
        suggestedSkills: ["create-note", "create-collection"],
        reasoning: "检测到创建操作"
      };
    }

    // 默认为查询
    return {
      type: IntentType.QUERY,
      confidence: 0.4,
      entities: {},
      suggestedSkills: [],
      reasoning: "未匹配到特定意图，使用默认查询"
    };
  }

  /**
   * 基于 LLM 的分类
   */
  private async llmBasedClassification(
    input: string,
    context: any
  ): Promise<IntentAnalysis> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      throw new Error("No active AI provider");
    }

    const systemPrompt = `你是一个意图分析助手。分析用户的输入，判断他们想要做什么。

可用的意图类型：
- QUERY: 查询信息，不需要修改数据
- SEARCH: 搜索文献
- ORGANIZE: 整理、分类文献
- EXPORT: 导出数据或生成报告
- BATCH: 批量操作多个条目
- ANALYZE: 分析内容
- CREATE: 创建新的笔记或收藏夹
- UPDATE: 更新现有内容

请以 JSON 格式返回：
{
  "type": "意图类型",
  "confidence": 0.0-1.0,
  "entities": {
    "query": "搜索词",
    "count": 数量,
    "tags": ["标签1", "标签2"],
    ...
  },
  "suggestedSkills": ["技能1", "技能2"],
  "reasoning": "分析原因"
}

可用技能：
${Array.from(this.skillDescriptions.entries())
  .map(([name, desc]) => `- ${name}: ${desc}`)
  .join("\n")}`;

    try {
      const response = await provider.execute({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: input }
        ],
        temperature: 0.1, // 低温度以获得稳定结果
        maxTokens: 500
      });

      // 解析 LLM 返回的 JSON
      const jsonMatch = response.content.match(/```json\n([\s\S]*?)\n```/) ||
                       response.content.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[1] || jsonMatch[0]);
        return {
          type: this.parseIntentType(parsed.type),
          confidence: parsed.confidence || 0.5,
          entities: parsed.entities || {},
          suggestedSkills: parsed.suggestedSkills || [],
          reasoning: parsed.reasoning || "LLM 分析结果"
        };
      }
    } catch (e) {
      console.error("LLM intent analysis failed:", e);
    }

    // 降级到规则分类
    return this.ruleBasedClassification(input, context);
  }

  /**
   * 提取实体信息
   */
  private extractEntities(input: string): Record<string, any> {
    const entities: Record<string, any> = {};

    // 提取数量
    const countMatch = input.match(/(\d+)篇|(\d+)个|(\d+)条/);
    if (countMatch) {
      entities.count = parseInt(countMatch[1] || countMatch[2] || countMatch[3]);
    }

    // 提取搜索词
    const searchPatterns = [
      /关于["\"](.+?)["\""]的/,
      /搜索["\"]?(.+?)["\"]?/,
      /查找["\"]?(.+?)["\"]?/,
      /(.+?)相关的论文/
    ];

    for (const pattern of searchPatterns) {
      const match = input.match(pattern);
      if (match) {
        entities.query = match[1].trim();
        break;
      }
    }

    // 提取标签
    const tagMatch = input.match(/标签[:：]["\"]?(.+?)["\"]?/);
    if (tagMatch) {
      entities.tags = tagMatch[1].split(/[,，、]/).map(t => t.trim());
    }

    return entities;
  }

  /**
   * 确定批量操作需要的技能
   */
  private determineBatchSkills(input: string): string[] {
    const skills: string[] = [];
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes("标签")) {
      skills.push("add-tags", "remove-tags");
    }
    if (lowerInput.includes("收藏夹") || lowerInput.includes("分类")) {
      skills.push("add-to-collection");
    }

    return skills;
  }

  /**
   * 解析意图类型字符串
   */
  private parseIntentType(typeStr: string): IntentType {
    const upper = typeStr.toUpperCase();
    for (const key of Object.keys(IntentType)) {
      if (key === upper) {
        return IntentType[key as keyof typeof IntentType];
      }
    }
    return IntentType.UNKNOWN;
  }

  /**
   * 合并规则分析和 LLM 分析
   */
  private mergeAnalyses(
    ruleBased: IntentAnalysis,
    llmBased: IntentAnalysis
  ): IntentAnalysis {
    // 如果两者一致，提高置信度
    if (ruleBased.type === llmBased.type) {
      return {
        ...llmBased,
        confidence: Math.min(0.95, ruleBased.confidence + 0.15),
        suggestedSkills: [
          ...new Set([...ruleBased.suggestedSkills, ...llmBased.suggestedSkills])
        ],
        reasoning: `规则和LLM一致: ${llmBased.reasoning}`
      };
    }

    // 如果 LLM 置信度更高，使用 LLM 结果
    if (llmBased.confidence > ruleBased.confidence) {
      return {
        ...llmBased,
        reasoning: `${llmBased.reasoning} (规则: ${ruleBased.type})`
      };
    }

    return ruleBased;
  }
}
```

## 4. 计划生成系统

### 4.1 PlanGenerator 实现

```typescript
// src/core/command/PlanGenerator.ts

import { IntentAnalysis, IntentType, ExecutionPlan, ExecutionStep } from "./types";
import { SkillManager } from "../skill/SkillManager";

export class PlanGenerator {
  private static instance: PlanGenerator;

  private constructor() {}

  static getInstance(): PlanGenerator {
    if (!this.instance) {
      this.instance = new PlanGenerator();
    }
    return this.instance;
  }

  /**
   * 根据意图生成执行计划
   */
  async generatePlan(intent: IntentAnalysis): Promise<ExecutionPlan> {
    switch (intent.type) {
      case IntentType.QUERY:
      case IntentType.INFO:
        return this.simpleQueryPlan(intent);

      case IntentType.SEARCH:
        return this.searchPlan(intent);

      case IntentType.ORGANIZE:
        return this.organizePlan(intent);

      case IntentType.EXPORT:
        return this.exportPlan(intent);

      case IntentType.BATCH:
        return this.batchPlan(intent);

      case IntentType.ANALYZE:
        return this.analyzePlan(intent);

      case IntentType.CREATE:
      case IntentType.UPDATE:
        return this.simpleUpdatePlan(intent);

      default:
        return this.fallbackPlan(intent);
    }
  }

  /**
   * 简单查询计划（直接执行，无需确认）
   */
  private simpleQueryPlan(intent: IntentAnalysis): ExecutionPlan {
    return {
      id: this.generateId(),
      title: "查询信息",
      description: intent.entities.query || "查询操作",
      estimatedSteps: 1,
      estimatedTime: 5000,
      steps: [{
        id: "query",
        description: "执行查询",
        skill: intent.suggestedSkills[0] || "search-items",
        params: intent.entities,
        dependsOn: []
      }],
      requiresConfirmation: false,
      riskLevel: "low"
    };
  }

  /**
   * 搜索计划
   */
  private searchPlan(intent: IntentAnalysis): ExecutionPlan {
    const maxResults = intent.entities.count || 20;

    return {
      id: this.generateId(),
      title: `搜索${intent.entities.query || "文献"}`,
      description: `搜索${maxResults}篇相关文献`,
      estimatedSteps: 1,
      estimatedTime: 3000,
      steps: [{
        id: "search",
        description: `搜索 "${intent.entities.query || ""}"`,
        skill: "search-items",
        params: {
          query: intent.entities.query || "",
          maxResults
        },
        dependsOn: [],
        expectedOutput: `最多 ${maxResults} 篇文献`
      }],
      requiresConfirmation: false,
      riskLevel: "low"
    };
  }

  /**
   * 整理计划 - 多步骤
   */
  private organizePlan(intent: IntentAnalysis): ExecutionPlan {
    const count = intent.entities.count || 30;

    return {
      id: this.generateId(),
      title: "整理文献",
      description: `分析并整理最近${count}篇文献`,
      estimatedSteps: 5,
      estimatedTime: 120000, // 2分钟
      steps: [
        {
          id: "search-recent",
          description: `搜索最近${count}篇文献`,
          skill: "search-items",
          params: {
            query: "",
            maxResults: count,
            sortBy: "dateAdded"
          },
          dependsOn: [],
          expectedOutput: `${count}篇文献列表`
        },
        {
          id: "analyze-topics",
          description: "分析每篇文献的主题",
          skill: "analyze-items-topics",
          params: {
            itemIds: "${search-recent.items.map(i => i.id)}", // 引用上一步结果
            maxTopics: 10
          },
          dependsOn: ["search-recent"],
          expectedOutput: "每篇文献的主题标签",
          timeout: 60000
        },
        {
          id: "add-tags",
          description: "自动添加主题标签",
          skill: "batch-add-tags",
          params: {
            items: "${analyze-topics.results}",
            tags: "${analyze-topics.topics}"
          },
          dependsOn: ["analyze-topics"],
          expectedOutput: "已添加标签"
        },
        {
          id: "create-collections",
          description: "创建主题收藏夹",
          skill: "create-collections",
          params: {
            topics: "${analyze-topics.uniqueTopics}"
          },
          dependsOn: ["analyze-topics"],
          expectedOutput: "新建的收藏夹列表"
        },
        {
          id: "organize-items",
          description: "将文献分类到对应收藏夹",
          skill: "organize-to-collections",
          params: {
            items: "${analyze-topics.results}",
            collections: "${create-collections.collections}"
          },
          dependsOn: ["analyze-topics", "create-collections"],
          expectedOutput: "分类完成的文献"
        }
      ],
      requiresConfirmation: true,
      riskLevel: "low"
    };
  }

  /**
   * 导出计划
   */
  private exportPlan(intent: IntentAnalysis): ExecutionPlan {
    const format = intent.entities.format || "markdown";

    return {
      id: this.generateId(),
      title: "导出数据",
      description: `导出笔记为${format}格式`,
      estimatedSteps: 3,
      estimatedTime: 15000,
      steps: [
        {
          id: "collect-notes",
          description: "收集笔记",
          skill: "get-notes",
          params: {
            itemId: intent.entities.itemId
          },
          dependsOn: [],
          expectedOutput: "所有笔记"
        },
        {
          id: "format-notes",
          description: `格式化为${format}`,
          skill: "format-content",
          params: {
            notes: "${collect-notes}",
            format
          },
          dependsOn: ["collect-notes"],
          expectedOutput: "格式化后的内容"
        },
        {
          id: "save-file",
          description: "保存文件",
          skill: "save-to-disk",
          params: {
            content: "${format-notes.result}",
            filename: `notes_export.${format === "markdown" ? "md" : "txt"}`
          },
          dependsOn: ["format-notes"],
          expectedOutput: "文件路径"
        }
      ],
      requiresConfirmation: true,
      riskLevel: "low"
    };
  }

  /**
   * 批量操作计划
   */
  private batchPlan(intent: IntentAnalysis): ExecutionPlan {
    const isTagOperation = intent.entities.tags && intent.entities.tags.length > 0;
    const action = this.determineBatchAction(intent);

    return {
      id: this.generateId(),
      title: "批量操作",
      description: `对${intent.entities.count || "所有"}项执行${action}操作`,
      estimatedSteps: 2,
      estimatedTime: 10000,
      steps: [
        {
          id: "get-items",
          description: "获取目标条目",
          skill: "get-selected-items",
          params: {},
          dependsOn: [],
          expectedOutput: "条目列表"
        },
        {
          id: "batch-action",
          description: `执行${action}操作`,
          skill: isTagOperation ? "batch-update-tags" : "batch-custom",
          params: {
            itemIds: "${get-items.ids}",
            action,
            ...intent.entities
          },
          dependsOn: ["get-items"],
          expectedOutput: "操作结果统计"
        }
      ],
      requiresConfirmation: true,
      riskLevel: "medium"
    };
  }

  /**
   * 分析计划
   */
  private analyzePlan(intent: IntentAnalysis): ExecutionPlan {
    return {
      id: this.generateId(),
      title: "分析研究内容",
      description: "深度分析文献并生成报告",
      estimatedSteps: 6,
      estimatedTime: 180000, // 3分钟
      steps: [
        {
          id: "collect-items",
          description: "收集目标文献",
          skill: "search-items",
          params: intent.entities,
          dependsOn: []
        },
        {
          id: "extract-abstracts",
          description: "提取摘要内容",
          skill: "get-items-abstracts",
          params: {
            itemIds: "${collect-items.ids}"
          },
          dependsOn: ["collect-items"]
        },
        {
          id: "analyze-topics",
          description: "分析研究主题",
          skill: "analyze-research-topics",
          params: {
            abstracts: "${extract-abstracts}"
          },
          dependsOn: ["extract-abstracts"],
          timeout: 60000
        },
        {
          id: "extract-key-points",
          description: "提取核心观点",
          skill: "extract-key-points",
          params: {
            abstracts: "${extract-abstracts}"
          },
          dependsOn: ["extract-abstracts"],
          timeout: 60000
        },
        {
          id: "generate-summary",
          description: "生成综合摘要",
          skill: "generate-summary",
          params: {
            topics: "${analyze-topics.results}",
            keyPoints: "${extract-key-points.results}"
          },
          dependsOn: ["analyze-topics", "extract-key-points"]
        },
        {
          id: "create-report",
          description: "创建分析报告",
          skill: "create-note",
          params: {
            content: "${generate-summary.result}",
            title: "研究分析报告"
          },
          dependsOn: ["generate-summary"]
        }
      ],
      requiresConfirmation: true,
      riskLevel: "low"
    };
  }

  /**
   * 简单更新计划
   */
  private simpleUpdatePlan(intent: IntentAnalysis): ExecutionPlan {
    return {
      id: this.generateId(),
      title: "更新内容",
      description: intent.suggestedSkills[0] || "更新操作",
      estimatedSteps: 1,
      estimatedTime: 3000,
      steps: [{
        id: "update",
        description: "执行更新",
        skill: intent.suggestedSkills[0] || "update-item-field",
        params: intent.entities,
        dependsOn: []
      }],
      requiresConfirmation: true,
      riskLevel: "low"
    };
  }

  /**
   * 降级计划
   */
  private fallbackPlan(intent: IntentAnalysis): ExecutionPlan {
    return {
      id: this.generateId(),
      title: "执行操作",
      description: intent.reasoning || "自定义操作",
      estimatedSteps: 1,
      estimatedTime: 5000,
      steps: [{
        id: "default",
        description: "执行默认操作",
        skill: intent.suggestedSkills[0] || "search-items",
        params: intent.entities,
        dependsOn: []
      }],
      requiresConfirmation: true,
      riskLevel: "low"
    };
  }

  /**
   * 确定批量操作类型
   */
  private determineBatchAction(intent: IntentAnalysis): string {
    if (intent.entities.tags) return "update-tags";
    if (intent.entities.collectionId) return "move-to-collection";
    return "custom";
  }

  /**
   * 生成唯一 ID
   */
  private generateId(): string {
    return `plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
}
```

## 5. 执行协调器

### 5.1 ExecutionCoordinator 实现

```typescript
// src/core/command/ExecutionCoordinator.ts

import { ExecutionPlan, ExecutionStep, ExecutionProgress, ExecutionStatus } from "./types";
import { SkillManager } from "../skill/SkillManager";
import { EventEmitter } from "events";

export class ExecutionCoordinator extends EventEmitter {
  private static instance: ExecutionCoordinator;
  private activePlans: Map<string, ExecutionProgress> = new Map();
  private config = {
    maxConcurrentSteps: 3,
    defaultTimeout: 30000,
    retryOnFailure: true,
    maxRetries: 2
  };

  private constructor() {
    super();
    this.setMaxListeners(50);
  }

  static getInstance(): ExecutionCoordinator {
    if (!this.instance) {
      this.instance = new ExecutionCoordinator();
    }
    return this.instance;
  }

  /**
   * 执行计划
   */
  async executePlan(
    plan: ExecutionPlan,
    options?: {
      onProgress?: (progress: ExecutionProgress) => void;
      onError?: (error: Error, stepId: string) => boolean; // 返回 true 继续，false 终止
    }
  ): Promise<ExecutionProgress> {
    const progress: ExecutionProgress = {
      planId: plan.id,
      currentStep: 0,
      totalSteps: plan.steps.length,
      currentStepId: "",
      status: ExecutionStatus.PENDING,
      startTime: Date.now(),
      elapsed: 0,
      results: new Map(),
      errors: []
    };

    this.activePlans.set(plan.id, progress);

    try {
      progress.status = ExecutionStatus.RUNNING;
      this.emit("plan:started", { planId: plan.id, plan });

      // 构建步骤依赖图
      const DAG = this.buildDependencyGraph(plan.steps);
      const executed = new Set<string>();

      // 执行直到所有步骤完成
      while (executed.size < plan.steps.length) {
        // 找出可以执行的步骤（依赖已满足）
        const readySteps = this.getReadySteps(plan.steps, executed, DAG);

        if (readySteps.length === 0 && executed.size < plan.steps.length) {
          throw new Error("Circular dependency detected in plan");
        }

        // 并发执行（受 maxConcurrentSteps 限制）
        const executionPromises = readySteps
          .slice(0, this.config.maxConcurrentSteps)
          .map(step => this.executeStep(step, progress, plan));

        await Promise.all(executionPromises);

        // 报告进度
        if (options?.onProgress) {
          options.onProgress(progress);
        }
        this.emit("progress", progress);
      }

      // 检查是否有错误
      if (progress.errors.length > 0) {
        progress.status = ExecutionStatus.FAILED;
        this.emit("plan:failed", { planId: plan.id, progress });
      } else {
        progress.status = ExecutionStatus.COMPLETED;
        this.emit("plan:completed", { planId: plan.id, progress, results: progress.results });
      }

    } catch (error: any) {
      progress.status = ExecutionStatus.FAILED;
      progress.errors.push({
        stepId: progress.currentStepId,
        error: error.message,
        recoverable: false
      });

      this.emit("plan:failed", { planId: plan.id, progress, error });

      // 询问是否继续
      if (options?.onError) {
        const shouldContinue = options.onError(error, progress.currentStepId);
        if (!shouldContinue) {
          progress.status = ExecutionStatus.CANCELLED;
        }
      }
    } finally {
      progress.elapsed = Date.now() - progress.startTime;
      this.activePlans.delete(plan.id);
    }

    return progress;
  }

  /**
   * 执行单个步骤
   */
  private async executeStep(
    step: ExecutionStep,
    progress: ExecutionProgress,
    plan: ExecutionPlan
  ): Promise<void> {
    progress.currentStep++;
    progress.currentStepId = step.id;

    this.emit("step:started", { step, planId: plan.id });

    const startTime = Date.now();
    let attempt = 0;
    let lastError: Error | null = null;

    // 重试逻辑
    while (attempt <= this.config.maxRetries) {
      try {
        // 解析参数（处理变量引用）
        const params = this.resolveParams(step, progress.results);

        // 设置超时
        const timeout = step.timeout || this.config.defaultTimeout;

        const result = await this.withTimeout(
          SkillManager.executeStep(step.skill, params),
          timeout,
          `Step ${step.id} timeout after ${timeout}ms`
        );

        // 保存结果
        progress.results.set(step.id, result);

        this.emit("step:completed", {
          step,
          planId: plan.id,
          result,
          duration: Date.now() - startTime
        });

        return;

      } catch (error: any) {
        lastError = error;
        attempt++;

        if (attempt <= this.config.maxRetries && this.config.retryOnFailure) {
          this.emit("step:retrying", {
            step,
            planId: plan.id,
            attempt,
            error: error.message
          });

          // 指数退避
          await this.sleep(Math.pow(2, attempt) * 1000);
          continue;
        }

        // 重试失败
        progress.errors.push({
          stepId: step.id,
          error: error.message,
          recoverable: true // 标记为可恢复，让上层决定是否继续
        });

        this.emit("step:failed", {
          step,
          planId: plan.id,
          error,
          attempts: attempt
        });

        throw error;
      }
    }
  }

  /**
   * 构建依赖图
   */
  private buildDependencyGraph(steps: ExecutionStep[]): Map<string, Set<string>> {
    const graph = new Map<string, Set<string>>();

    for (const step of steps) {
      graph.set(step.id, new Set(step.dependsOn));
    }

    return graph;
  }

  /**
   * 获取可以执行的步骤
   */
  private getReadySteps(
    steps: ExecutionStep[],
    executed: Set<string>,
    DAG: Map<string, Set<string>>
  ): ExecutionStep[] {
    return steps.filter(step => {
      if (executed.has(step.id)) return false;

      const dependencies = DAG.get(step.id) || new Set();
      return Array.from(dependencies).every(dep => executed.has(dep));
    });
  }

  /**
   * 解析参数（处理变量引用如 ${stepId.field}）
   */
  private resolveParams(
    step: ExecutionStep,
    results: Map<string, any>
  ): Record<string, any> {
    const params = { ...step.params };

    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string" && value.includes("${")) {
        params[key] = this.evaluateExpression(value, results);
      } else if (typeof value === "object" && value !== null) {
        params[key] = this.resolveParams({ skill: "", params: value, dependsOn: [] }, results);
      }
    }

    return params;
  }

  /**
   * 求值表达式
   */
  private evaluateExpression(
    expression: string,
    results: Map<string, any>
  ): any {
    // 匹配 ${stepId.field} 或 ${stepId}
    const pattern = /\$\{([^}]+)\}/g;
    let match;
    let result = expression;

    while ((match = pattern.exec(expression)) !== null) {
      const [fullMatch, path] = match;
      const parts = path.split(".");
      const stepId = parts[0];
      const field = parts.slice(1).join(".");

      const stepResult = results.get(stepId);
      if (!stepResult) {
        throw new Error(`Step ${stepId} result not found for expression: ${expression}`);
      }

      let value = stepResult;
      if (field) {
        value = this.getNestedValue(stepResult, field);
      }

      // 替换表达式
      result = result.replace(fullMatch, JSON.stringify(value));
    }

    // 尝试解析为 JSON
    try {
      return JSON.parse(result);
    } catch {
      return result;
    }
  }

  /**
   * 获取嵌套值
   */
  private getNestedValue(obj: any, path: string): any {
    const parts = path.split(/[\.\[\]]+/).filter(Boolean);
    let value = obj;

    for (const part of parts) {
      if (value == null) return undefined;
      value = value[part];
    }

    return value;
  }

  /**
   * 超时包装
   */
  private async withTimeout<T>(
    promise: Promise<T>,
    timeout: number,
    message: string
  ): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error(message)), timeout)
      )
    ]);
  }

  /**
   * 延迟函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 取消执行
   */
  cancelPlan(planId: string): void {
    const progress = this.activePlans.get(planId);
    if (progress && progress.status === ExecutionStatus.RUNNING) {
      progress.status = ExecutionStatus.CANCELLED;
      this.emit("plan:cancelled", { planId, progress });
    }
  }

  /**
   * 暂停执行
   */
  pausePlan(planId: string): void {
    const progress = this.activePlans.get(planId);
    if (progress && progress.status === ExecutionStatus.RUNNING) {
      progress.status = ExecutionStatus.PAUSED;
      this.emit("plan:paused", { planId, progress });
    }
  }

  /**
   * 恢复执行
   */
  resumePlan(planId: string): void {
    const progress = this.activePlans.get(planId);
    if (progress && progress.status === ExecutionStatus.PAUSED) {
      progress.status = ExecutionStatus.RUNNING;
      this.emit("plan:resumed", { planId, progress });
    }
  }

  /**
   * 获取执行进度
   */
  getProgress(planId: string): ExecutionProgress | undefined {
    return this.activePlans.get(planId);
  }

  /**
   * 获取所有活动计划
   */
  getActivePlans(): Map<string, ExecutionProgress> {
    return new Map(this.activePlans);
  }
}
```

## 6. UI 组件设计

### 6.1 计划展示组件

```typescript
// src/ui/components/CommandPlanView.ts

export class CommandPlanView {
  private container: HTMLElement;
  private plan: ExecutionPlan;
  private onConfirm: () => void;
  private onModify: () => void;
  private onCancel: () => void;

  constructor(
    container: HTMLElement,
    plan: ExecutionPlan,
    callbacks: {
      onConfirm: () => void;
      onModify: () => void;
      onCancel: () => void;
    }
  ) {
    this.container = container;
    this.plan = plan;
    this.onConfirm = callbacks.onConfirm;
    this.onModify = callbacks.onModify;
    this.onCancel = callbacks.onCancel;
  }

  render(): void {
    this.container.innerHTML = `
      <div class="leadero-command-plan">
        <div class="plan-header">
          <h3>📋 执行计划</h3>
          <span class="plan-meta">
            预计 ${this.formatTime(this.plan.estimatedTime)} ·
            ${this.plan.steps.length} 个步骤 ·
            <span class="risk-${this.plan.riskLevel}">
              ${this.getRiskLabel(this.plan.riskLevel)}
            </span>
          </span>
        </div>

        <div class="plan-title">${this.plan.title}</div>
        <div class="plan-description">${this.plan.description}</div>

        <div class="plan-steps">
          ${this.plan.steps.map((step, index) => this.renderStep(step, index)).join("")}
        </div>

        <div class="plan-actions">
          <button class="btn-confirm" data-action="confirm">
            ✓ 开始执行
          </button>
          <button class="btn-modify" data-action="modify">
            ✎ 修改计划
          </button>
          <button class="btn-cancel" data-action="cancel">
            ✕ 取消
          </button>
        </div>

        ${this.renderRiskWarning()}
      </div>
    `;

    this.bindEvents();
  }

  private renderStep(step: ExecutionStep, index: number): string {
    const deps = step.dependsOn.length > 0
      ? `<span class="step-deps">依赖: ${step.dependsOn.join(", ")}</span>`
      : "";

    const expectedOutput = step.expectedOutput
      ? `<span class="step-output">输出: ${step.expectedOutput}</span>`
      : "";

    return `
      <div class="plan-step" data-step-id="${step.id}">
        <span class="step-number">${index + 1}</span>
        <div class="step-content">
          <div class="step-desc">${step.description}</div>
          <div class="step-meta">
            <span class="step-skill">${step.skill}</span>
            ${deps}
            ${expectedOutput}
          </div>
        </div>
      </div>
    `;
  }

  private renderRiskWarning(): string {
    if (this.plan.riskLevel === "low") return "";

    const messages = {
      medium: "⚠️ 此操作会修改您的数据，请确认步骤无误后继续",
      high: "🔴 此操作具有较高风险，可能会大量修改数据，建议先备份"
    };

    return `
      <div class="plan-warning risk-${this.plan.riskLevel}">
        ${messages[this.plan.riskLevel]}
      </div>
    `;
  }

  private formatTime(ms: number): string {
    if (ms < 60000) return `${Math.round(ms / 1000)}秒`;
    if (ms < 3600000) return `${Math.round(ms / 60000)}分钟`;
    return `${Math.round(ms / 3600000)}小时`;
  }

  private getRiskLabel(level: string): string {
    const labels = {
      low: "低风险",
      medium: "中风险",
      high: "高风险"
    };
    return labels[level as keyof typeof labels] || level;
  }

  private bindEvents(): void {
    this.container.querySelectorAll("[data-action]").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        switch (action) {
          case "confirm":
            this.onConfirm();
            break;
          case "modify":
            this.onModify();
            break;
          case "cancel":
            this.onCancel();
            break;
        }
      });
    });
  }
}
```

### 6.2 进度展示组件

```typescript
// src/ui/components/ProgressBar.ts

export class ProgressBar {
  private container: HTMLElement;
  private progressElement: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  render(progress: ExecutionProgress): void {
    const percentage = (progress.currentStep / progress.totalSteps) * 100;
    const elapsed = this.formatTime(progress.elapsed);

    this.container.innerHTML = `
      <div class="leadero-progress-bar">
        <div class="progress-header">
          <span>执行中... ${progress.currentStep}/${progress.totalSteps}</span>
          <span>${elapsed}</span>
        </div>

        <div class="progress-track">
          <div class="progress-fill" style="width: ${percentage}%"></div>
        </div>

        ${progress.errors.length > 0 ? this.renderErrors(progress) : ""}

        ${this.renderCurrentStep(progress)}
      </div>
    `;
  }

  private renderCurrentStep(progress: ExecutionProgress): string {
    if (!progress.currentStepId) return "";

    return `
      <div class="current-step">
        <span class="step-status ${progress.status}">
          ${this.getStatusIcon(progress.status)}
        </span>
        <span class="step-text">
          ${this.getStepText(progress.currentStepId)}
        </span>
      </div>
    `;
  }

  private renderErrors(progress: ExecutionProgress): string {
    return `
      <div class="progress-errors">
        <span class="error-count">⚠️ ${progress.errors.length} 个错误</span>
        <button class="btn-show-errors">查看详情</button>
      </div>
    `;
  }

  private formatTime(ms: number): string {
    if (ms < 60000) return `${Math.round(ms / 1000)}s`;
    return `${Math.round(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
  }

  private getStatusIcon(status: ExecutionStatus): string {
    const icons = {
      [ExecutionStatus.PENDING]: "○",
      [ExecutionStatus.RUNNING]: "●",
      [ExecutionStatus.COMPLETED]: "✓",
      [ExecutionStatus.FAILED]: "✗",
      [ExecutionStatus.CANCELLED]: "⊘",
      [ExecutionStatus.PAUSED]: "⏸"
    };
    return icons[status] || "○";
  }

  private getStepText(stepId: string): string {
    // 根据步骤 ID 获取友好的文本描述
    const texts: Record<string, string> = {
      "search-recent": "搜索文献中...",
      "analyze-topics": "分析主题中...",
      "add-tags": "添加标签中...",
      "create-collections": "创建收藏夹中...",
      "organize-items": "整理文献中..."
    };
    return texts[stepId] || `执行 ${stepId}...`;
  }
}
```

### 6.3 完成结果组件

```typescript
// src/ui/components/ExecutionResult.ts

export class ExecutionResult {
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  render(progress: ExecutionProgress): void {
    const isSuccess = progress.status === ExecutionStatus.COMPLETED;
    const hasErrors = progress.errors.length > 0;

    this.container.innerHTML = `
      <div class="leadero-execution-result ${isSuccess ? "success" : "failed"}">
        <div class="result-header">
          <span class="result-icon">${isSuccess ? "✅" : "❌"}</span>
          <h3>${isSuccess ? "执行完成！" : "执行失败"}</h3>
        </div>

        ${this.renderSummary(progress)}

        ${hasErrors ? this.renderErrorSummary(progress) : ""}

        <div class="result-actions">
          <button class="btn-view-details" data-action="view-details">
            查看详情
          </button>
          ${isSuccess ? `
            <button class="btn-save-template" data-action="save-template">
              保存为模板
            </button>
          ` : ""}
          ${hasErrors ? `
            <button class="btn-retry-failed" data-action="retry">
              重试失败步骤
            </button>
          ` : ""}
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private renderSummary(progress: ExecutionProgress): string {
    const summaryItems: string[] = [];

    // 基本统计
    summaryItems.push(`• 完成 ${progress.currentStep} / ${progress.totalSteps} 个步骤`);
    summaryItems.push(`• 耗时 ${this.formatDuration(progress.elapsed)}`);

    // 从结果中提取更有意义的统计
    progress.results.forEach((result, stepId) => {
      if (result.itemsAdded) {
        summaryItems.push(`• 新增 ${result.itemsAdded} 项`);
      }
      if (result.tagsAdded) {
        summaryItems.push(`• 添加 ${result.tagsAdded} 个标签`);
      }
      if (result.collectionsCreated) {
        summaryItems.push(`• 创建 ${result.collectionsCreated} 个收藏夹`);
      }
    });

    return `
      <div class="result-summary">
        ${summaryItems.map(item => `<div>${item}</div>`).join("")}
      </div>
    `;
  }

  private renderErrorSummary(progress: ExecutionProgress): string {
    const recoverableCount = progress.errors.filter(e => e.recoverable).length;

    return `
      <div class="error-summary">
        <h4>错误摘要</h4>
        <div>
          ${progress.errors.length} 个错误
          (${recoverableCount} 个可恢复)
        </div>
        <details>
          <summary>查看详情</summary>
          <ul>
            ${progress.errors.map(error => `
              <li>
                <strong>${error.stepId}</strong>: ${error.error}
                ${error.recoverable ? "<span class='recoverable'>可恢复</span>" : ""}
              </li>
            `).join("")}
          </ul>
        </details>
      </div>
    `;
  }

  private formatDuration(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes > 0) {
      return `${minutes}分${remainingSeconds}秒`;
    }
    return `${seconds}秒`;
  }

  private bindEvents(): void {
    this.container.querySelectorAll("[data-action]").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        this.emit("action", action);
      });
    });
  }

  private emit(event: string, data: any): void {
    // 使用 EventEmitter 发送事件
  }
}
```

### 6.4 CSS 样式

```css
/* addon/content/css/command-mode.css */

.leadero-command-plan {
  background: var(--background-color-box);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 16px;
  margin: 8px 0;
}

.plan-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.plan-header h3 {
  margin: 0;
  font-size: 16px;
}

.plan-meta {
  font-size: 12px;
  color: var(--text-color-dim);
}

.risk-low { color: var(--color-success); }
.risk-medium { color: var(--color-warning); }
.risk-high { color: var(--color-error); }

.plan-title {
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 8px;
}

.plan-description {
  color: var(--text-color-dim);
  margin-bottom: 16px;
}

.plan-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}

.plan-step {
  display: flex;
  gap: 12px;
  padding: 10px;
  background: var(--background-color-secondary);
  border-radius: 6px;
  border-left: 3px solid var(--border-color);
}

.step-number {
  font-weight: bold;
  color: var(--accent-color);
  min-width: 24px;
}

.step-content {
  flex: 1;
}

.step-desc {
  font-weight: 500;
  margin-bottom: 4px;
}

.step-meta {
  display: flex;
  gap: 12px;
  font-size: 12px;
  color: var(--text-color-dim);
  flex-wrap: wrap;
}

.step-skill {
  font-family: monospace;
  background: var(--background-color-tertiary);
  padding: 2px 6px;
  border-radius: 3px;
}

.plan-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.plan-actions button {
  padding: 8px 16px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.2s;
}

.btn-confirm {
  background: var(--accent-color);
  color: white;
}

.btn-confirm:hover {
  background: var(--accent-color-hover);
}

.btn-modify {
  background: var(--background-color-tertiary);
  color: var(--text-color);
}

.btn-cancel {
  background: transparent;
  color: var(--text-color-dim);
  border: 1px solid var(--border-color);
}

.plan-warning {
  margin-top: 12px;
  padding: 10px;
  border-radius: 6px;
  font-size: 14px;
}

.plan-warning.risk-medium {
  background: rgba(255, 193, 7, 0.1);
  color: var(--color-warning);
  border: 1px solid var(--color-warning);
}

.plan-warning.risk-high {
  background: rgba(220, 53, 69, 0.1);
  color: var(--color-error);
  border: 1px solid var(--color-error);
}

/* Progress Bar */
.leadero-progress-bar {
  background: var(--background-color-box);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 16px;
  margin: 8px 0;
}

.progress-header {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 14px;
}

.progress-track {
  height: 8px;
  background: var(--background-color-secondary);
  border-radius: 4px;
  overflow: hidden;
  margin-bottom: 12px;
}

.progress-fill {
  height: 100%;
  background: var(--accent-color);
  transition: width 0.3s ease;
  border-radius: 4px;
}

.current-step {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  background: var(--background-color-secondary);
  border-radius: 6px;
  font-size: 14px;
}

.step-status {
  animation: pulse 1.5s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

/* Execution Result */
.leadero-execution-result {
  background: var(--background-color-box);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 16px;
  margin: 8px 0;
}

.leadero-execution-result.success {
  border-left: 4px solid var(--color-success);
}

.leadero-execution-result.failed {
  border-left: 4px solid var(--color-error);
}

.result-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.result-icon {
  font-size: 24px;
}

.result-summary {
  background: var(--background-color-secondary);
  padding: 12px;
  border-radius: 6px;
  margin-bottom: 16px;
}

.result-summary > div {
  padding: 4px 0;
}

.error-summary {
  background: rgba(220, 53, 69, 0.1);
  border: 1px solid var(--color-error);
  border-radius: 6px;
  padding: 12px;
  margin-bottom: 16px;
}

.error-summary details {
  margin-top: 8px;
}

.error-summary ul {
  margin: 8px 0 0 20px;
}

.result-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.recoverable {
  font-size: 11px;
  background: var(--color-success);
  color: white;
  padding: 2px 6px;
  border-radius: 3px;
  margin-left: 8px;
}
```

## 7. 与现有系统集成

### 7.1 ChatPanel 集成

```typescript
// 修改 src/ui/ChatPanel.ts

export class ChatPanel {
  private commandMode: boolean = false;
  private commandModeEngine: CommandModeEngine;

  initialize(body: HTMLElement, item: Zotero.Item | null): void {
    // ... 现有代码 ...

    // 添加命令模式切换按钮
    this.addCommandModeToggle();
  }

  private addCommandModeToggle(): void {
    const toggleHTML = `
      <div class="mode-toggle">
        <button class="mode-btn ${!this.commandMode ? 'active' : ''}" data-mode="chat">
          💬 聊天模式
        </button>
        <button class="mode-btn ${this.commandMode ? 'active' : ''}" data-mode="command">
          ⚡ 命令模式
        </button>
      </div>
    `;

    const header = this.bodyElement.querySelector(".chat-header") as HTMLElement;
    if (header) {
      header.insertAdjacentHTML("beforeend", toggleHTML);

      header.querySelectorAll("[data-mode]").forEach(btn => {
        btn.addEventListener("click", (e) => {
          const mode = (e.currentTarget as HTMLElement).dataset.mode;
          this.switchMode(mode === "command");
        });
      });
    }
  }

  private switchMode(toCommand: boolean): void {
    this.commandMode = toCommand;

    // 更新按钮状态
    const buttons = this.bodyElement.querySelectorAll(".mode-btn");
    buttons.forEach(btn => {
      const isActive = btn.dataset.mode === (toCommand ? "command" : "chat");
      btn.classList.toggle("active", isActive);
    });

    // 更新输入提示
    const input = this.bodyElement.querySelector(".chat-input") as HTMLInputElement;
    if (input) {
      input.placeholder = toCommand
        ? "输入命令，如：'整理最近30篇论文'"
        : "输入消息开始对话...";
    }

    // 添加系统消息
    const modeName = toCommand ? "命令模式" : "聊天模式";
    const hint = toCommand
      ? "命令模式会自动分析您的意图，生成执行计划。适合完成复杂任务。"
      : "聊天模式提供自然对话体验。";

    this.addSystemMessage(`已切换到${modeName}。${hint}`);
  }

  private async handleSend(): Promise<void> {
    const input = this.inputElement as HTMLInputElement;
    const message = input.value.trim();

    if (!message) return;

    input.value = "";
    this.addMessage("user", message);

    if (this.commandMode) {
      await this.handleCommand(message);
    } else {
      await this.handleChat(message);
    }
  }

  private async handleCommand(message: string): Promise<void> {
    this.updateStatus("thinking");

    try {
      const engine = CommandModeEngine.getInstance();
      const result = await engine.processCommand(message, {
        selectedItems: this.getSelectedItemIds(),
        currentCollection: this.getCurrentCollectionId(),
        soulId: this.currentSoulId
      });

      // 根据结果类型展示不同的 UI
      switch (result.type) {
        case "query":
          // 直接查询结果
          this.addMessage("assistant", result.content);
          break;

        case "plan":
          // 显示计划确认界面
          this.showPlanConfirmation(result.plan);
          break;

        case "executing":
          // 显示执行进度
          this.showExecutionProgress(result.progress);
          break;

        case "completed":
          // 显示完成结果
          this.showExecutionResult(result.progress);
          break;
      }
    } catch (error: any) {
      this.addMessage("system", `命令执行出错: ${error.message}`);
    } finally {
      this.updateStatus("idle");
    }
  }

  private showPlanConfirmation(plan: ExecutionPlan): void {
    const container = this.bodyElement.querySelector(".chat-messages") as HTMLElement;
    const planView = new CommandPlanView(
      container.appendChild(document.createElement("div")),
      plan,
      {
        onConfirm: () => this.confirmPlan(plan.id),
        onModify: () => this.modifyPlan(plan),
        onCancel: () => this.cancelPlan(plan.id)
      }
    );

    planView.render();
  }

  private async confirmPlan(planId: string): Promise<void> {
    this.addSystemMessage("正在执行计划...");

    const engine = CommandModeEngine.getInstance();
    const progress = await engine.executeCurrentPlan({
      onProgress: (p) => this.updateExecutionProgress(p),
      onError: (error, stepId) => {
        return this.handleExecutionError(error, stepId);
      }
    });

    this.showExecutionResult(progress);
  }

  private showExecutionProgress(progress: ExecutionProgress): void {
    const container = this.bodyElement.querySelector(".chat-messages") as HTMLElement;

    // 移除旧的进度条
    const oldProgress = container.querySelector(".leadero-progress-bar");
    if (oldProgress) oldProgress.remove();

    const progressBar = new ProgressBar(
      container.appendChild(document.createElement("div"))
    );

    progressBar.render(progress);
  }

  private showExecutionResult(progress: ExecutionProgress): void {
    const container = this.bodyElement.querySelector(".chat-messages") as HTMLElement;

    // 移除进度条
    const oldProgress = container.querySelector(".leadero-progress-bar");
    if (oldProgress) oldProgress.remove();

    const resultView = new ExecutionResult(
      container.appendChild(document.createElement("div"))
    );

    resultView.render(progress);

    // 添加总结消息
    if (progress.status === ExecutionStatus.COMPLETED) {
      this.addMessage("assistant", this.generateCompletionSummary(progress));
    }
  }

  private generateCompletionSummary(progress: ExecutionProgress): string {
    const summaries = [
      `✅ 完成 ${progress.currentStep}/${progress.totalSteps} 个步骤`,
      `⏱️ 耗时 ${this.formatDuration(progress.elapsed)}`
    ];

    // 从结果中提取有意义的信息
    progress.results.forEach((result, stepId) => {
      if (result.items) summaries.push(`📄 处理了 ${result.items.length} 篇文献`);
      if (result.collections) summaries.push(`📁 创建了 ${result.collections.length} 个收藏夹`);
      if (result.tags) summaries.push(`🏷️ 添加了 ${result.tags.length} 个标签`);
    });

    return summaries.join("\n");
  }

  private formatDuration(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes > 0) {
      return `${minutes}分${remainingSeconds}秒`;
    }
    return `${seconds}秒`;
  }

  private getSelectedItemIds(): number[] {
    // 获取当前选中的文献 ID
    return ZoteroPane.getSelectedItems(false).map(item => item.id);
  }

  private getCurrentCollectionId(): number | undefined {
    // 获取当前收藏夹 ID
    return ZoteroPane.getCollectionID();
  }
}
```

### 7.2 CommandModeEngine 核心引擎

```typescript
// src/core/command/CommandModeEngine.ts

import { IntentAnalyzer } from "./IntentAnalyzer";
import { PlanGenerator } from "./PlanGenerator";
import { ExecutionCoordinator } from "./ExecutionCoordinator";
import { ExecutionPlan, ExecutionProgress } from "./types";

export class CommandModeEngine {
  private static instance: CommandModeEngine;
  private intentAnalyzer: IntentAnalyzer;
  private planGenerator: PlanGenerator;
  private executionCoordinator: ExecutionCoordinator;
  private currentPlan: ExecutionPlan | null = null;

  private constructor() {
    this.intentAnalyzer = IntentAnalyzer.getInstance();
    this.planGenerator = PlanGenerator.getInstance();
    this.executionCoordinator = ExecutionCoordinator.getInstance();
  }

  static getInstance(): CommandModeEngine {
    if (!this.instance) {
      this.instance = new CommandModeEngine();
    }
    return this.instance;
  }

  /**
   * 处理用户命令
   */
  async processCommand(
    userInput: string,
    context: {
      selectedItems?: number[];
      currentCollection?: number;
      soulId: string;
    }
  ): Promise<{
    type: "query" | "plan" | "executing" | "completed";
    content?: string;
    plan?: ExecutionPlan;
    progress?: ExecutionProgress;
  }> {
    // 1. 分析意图
    const intent = await this.intentAnalyzer.analyzeIntent(userInput, context);

    // 2. 如果是简单查询，直接返回
    if (intent.type === IntentType.QUERY && intent.confidence > 0.8) {
      return {
        type: "query",
        content: `查询: ${JSON.stringify(intent.entities, null, 2)}`
      };
    }

    // 3. 生成执行计划
    const plan = await this.planGenerator.generatePlan(intent);
    this.currentPlan = plan;

    // 4. 如果不需要确认，直接执行
    if (!plan.requiresConfirmation) {
      const progress = await this.executePlanInternal(plan);
      return { type: "completed", progress };
    }

    // 5. 需要确认，返回计划
    return { type: "plan", plan };
  }

  /**
   * 执行当前计划
   */
  async executeCurrentPlan(options?: {
    onProgress?: (progress: ExecutionProgress) => void;
    onError?: (error: Error, stepId: string) => boolean;
  }): Promise<ExecutionProgress> {
    if (!this.currentPlan) {
      throw new Error("No plan to execute");
    }

    return this.executePlanInternal(this.currentPlan, options);
  }

  /**
   * 内部执行方法
   */
  private async executePlanInternal(
    plan: ExecutionPlan,
    options?: {
      onProgress?: (progress: ExecutionProgress) => void;
      onError?: (error: Error, stepId: string) => boolean;
    }
  ): Promise<ExecutionProgress> {
    return this.executionCoordinator.executePlan(plan, options);
  }

  /**
   * 取消当前执行
   */
  cancelExecution(): void {
    if (this.currentPlan) {
      this.executionCoordinator.cancelPlan(this.currentPlan.id);
    }
  }

  /**
   * 获取当前执行进度
   */
  getCurrentProgress(): ExecutionProgress | undefined {
    if (this.currentPlan) {
      return this.executionCoordinator.getProgress(this.currentPlan.id);
    }
    return undefined;
  }
}
```

## 8. 技能定义更新

### 8.1 新增复合技能定义

```markdown
---
id: organize-library
name: 整理文献库
category: organization
description: 智能整理文献库，自动分类和标签
parameters:
  - name: count
    type: number
    required: false
    default: 30
    description: 要整理的文献数量
  - name: strategy
    type: string
    required: false
    default: auto
    description: 整理策略
---

# 整理文献库

这个技能会自动分析最近添加的文献，根据主题进行分类和整理。

## 功能

1. 搜索最近添加的文献
2. 使用 AI 分析每篇文献的主题
3. 自动添加主题标签
4. 创建主题收藏夹
5. 将文献分类到对应收藏夹

## 示例

- "帮我整理最近50篇论文"
- "自动分类我的文献库"
- "把未读文献按主题分组"
```

```markdown
---
id: batch-add-tags
name: 批量添加标签
category: batch
description: 批量为文献添加标签
parameters:
  - name: itemIds
    type: number[]
    required: true
    description: 文献 ID 列表
  - name: tags
    type: string[]
    required: true
    description: 要添加的标签列表
---

# 批量添加标签

为多篇文献同时添加标签。

## 功能

- 支持多篇文献
- 支持多个标签
- 自动去重

## 示例

- "为这20篇论文添加标签：机器学习、深度学习"
- "给选中的文献打上'已读'标签"
```

```markdown
---
id: analyze-research
name: 分析研究内容
category: analysis
description: 深度分析文献并生成报告
parameters:
  - name: itemId
    type: number
    required: true
    description: 要分析的文献 ID
  - name: depth
    type: string
    required: false
    default: standard
    description: 分析深度

---

# 分析研究内容

深度分析文献内容，提取核心观点和关键发现。

## 功能

1. 提取文献摘要和核心观点
2. 分析研究方法
3. 识别关键发现
4. 生成分析报告

## 示例

- "分析这篇论文的核心观点"
- "生成文献综述报告"
```

## 9. 迁移路径

### 9.1 增量开发计划

**阶段 1：基础命令模式 (1-2周)**
- [ ] 实现 IntentAnalyzer
- [ ] 实现 PlanGenerator
- [ ] 添加命令模式切换按钮
- [ ] 实现基础计划展示 UI
- [ ] 支持 3 种基本命令类型：QUERY, SEARCH, ORGANIZE

**阶段 2：执行系统 (2-3周)**
- [ ] 实现 ExecutionCoordinator
- [ ] 实现步骤依赖解析
- [ ] 添加进度反馈 UI
- [ ] 实现错误处理和重试
- [ ] 添加执行结果展示

**阶段 3：增强功能 (2-3周)**
- [ ] 支持计划修改
- [ ] 添加计划模板保存/加载
- [ ] 实现暂停/恢复功能
- [ ] 支持撤销操作
- [ ] 添加命令历史

**阶段 4：优化体验 (1-2周)**
- [ ] 智能意图识别优化
- [ ] 命令快捷方式
- [ ] 使用统计和建议
- [ ] 性能优化

### 9.2 向后兼容

命令模式是**可选的**增强功能，不影响现有聊天模式：

1. 默认保持聊天模式
2. 用户主动切换到命令模式
3. 模式设置独立保存
4. 两种模式共享相同的 AI Provider 和 Soul

### 9.3 配置选项

在偏好设置中添加命令模式配置：

```typescript
// addon/prefs.js
pref("extensions.zotero.leadero.command.enabled", true);
pref("extensions.zotero.leadero.command.autoConfirm", false);
pref("extensions.zotero.leadero.command.showThinking", true);
pref("extensions.zotero.leadero.command.maxConcurrentSteps", 3);
pref("extensions.zotero.leadero.command.timeout", 30000);
```

## 10. 测试计划

### 10.1 单元测试

```typescript
// tests/command/intent-analyzer.test.ts

describe("IntentAnalyzer", () => {
  it("should classify search queries", async () => {
    const analyzer = IntentAnalyzer.getInstance();
    const result = await analyzer.analyzeIntent("搜索机器学习论文", {
      soulId: "default"
    });

    expect(result.type).toBe(IntentType.SEARCH);
    expect(result.confidence).toBeGreaterThan(0.7);
  });

  it("should classify organize commands", async () => {
    const analyzer = IntentAnalyzer.getInstance();
    const result = await analyzer.analyzeIntent("帮我整理最近30篇论文", {
      soulId: "default"
    });

    expect(result.type).toBe(IntentType.ORGANIZE);
    expect(result.entities.count).toBe(30);
  });
});
```

### 10.2 集成测试

```typescript
// tests/command/execution.test.ts

describe("CommandModeEngine", () => {
  it("should execute simple query", async () => {
    const engine = CommandModeEngine.getInstance();
    const result = await engine.processCommand("我有多少篇论文？", {
      soulId: "default"
    });

    expect(result.type).toBe("query");
  });

  it("should generate plan for organize command", async () => {
    const engine = CommandModeEngine.getInstance();
    const result = await engine.processCommand("整理最近10篇论文", {
      soulId: "default"
    });

    expect(result.type).toBe("plan");
    expect(result.plan).toBeDefined();
    expect(result.plan!.steps.length).toBeGreaterThan(0);
  });
});
```

## 11. 总结

### 关键特性

1. **智能意图分析**：结合规则和 LLM，准确理解用户意图
2. **可视化执行计划**：清晰展示操作步骤，用户可确认
3. **渐进式执行反馈**：实时进度显示，执行状态透明
4. **错误恢复机制**：支持重试、暂停、恢复、取消
5. **向后兼容**：不影响现有聊天模式

### 用户价值

| 用户群体 | 价值 |
|---------|------|
| **科研人员** | 快速整理大量文献，自动分类 |
| **学生** | 一键生成文献综述，节省时间 |
| **知识工作者** | 高效管理笔记和收藏夹 |
| **高级用户** | 灵活的自动化工作流 |

### 技术亮点

- ReAct 循环扩展：支持多步骤复杂任务
- 依赖图执行：智能调度并行步骤
- 变量引用系统：步骤间数据传递
- 事件驱动架构：实时状态更新
- 类型安全：完整的 TypeScript 类型定义

<p align="center">
  <img src="addon/content/icons/icon.svg" width="96" alt="Leadero" />
  &nbsp;+&nbsp;
  <img src="addon/content/icons/zotero-z.svg" width="64" alt="Zotero" />
</p>

<h1 align="center">Leadero</h1>

<p align="center">
  <strong>10B Tokens 铸就 Leadero。<br />
  10B Tokens 成就专家。<br />
  10B Tokens 突破极限。</strong>
</p>

<p align="center">
  <a href="https://www.zotero.org/"><img src="https://img.shields.io/badge/Zotero-7.0%20--%209.*-CC2936" alt="Zotero" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3DA639" alt="License" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.8-blue" alt="TypeScript" /></a>
</p>

<p align="center">
  <a href="README.md">English</a>
</p>

---

## 核心特性

- **学术知识图谱** —— 每添加一篇论文、每标注一段文字，自动提取概念、方法、理论，构建可导航的知识图谱。文献库不再是一堆 PDF，而是一张思想地图。
- **深度研究** —— 给出研究问题，自动检索文献库、识别关键维度、逐节撰写并附引用、三层验证每条声明，交付完整报告。数周的工作缩短为数小时。
- **领域发现** —— 挖掘文献库中隐藏的方法、数据集、理论、研究者、机构，映射它们之间的关联，呈现你可能错过的新兴趋势和研究空白。
- **12 个专用 Agent** —— 同行评审、魔鬼代言人、反驳策略师、写作教练、方法论顾问、整理大师、中英翻译桥……每个 Agent 有独立人格和隔离记忆，对话中随时切换。
- **三层自我验证** —— 引用有效性、声明与源文本一致性、元数据交叉校验。输出不靠谱的结论前，Leadero 自己会先拦住。
- **180 个内置技能** —— 搜索、阅读、写作、标注、导出、批量操作、自动化……覆盖文献管理全流程。
- **中英双向翻译桥** —— 术语一致的学术级翻译，学科感知，支持论文、摘要、笔记的中英互译。
- **国产模型兼容** —— 支持 DeepSeek、智谱 GLM、Moonshot、Qwen 等国产模型，以及任意 OpenAI 兼容 API。

---

<!-- TODO: add screenshots at docs/screenshots/chat-panel.png and docs/screenshots/brain-graph.png -->
<!--
<p align="center">
  <img src="docs/screenshots/chat-panel.png" width="800" alt="Leadero 聊天面板" />
</p>
-->

---

## 核心能力

### 学术脑 —— 你负责读，它负责建图谱

**痛点：** 这学期读了 50 篇论文。其中某处藏着一个对方法论至关重要的洞见——但在哪篇？具体怎么说的？和其他论文有什么关联？你的 Zotero 文献库塞满了你无法调取的知识。

**做什么：** 每次添加论文、标注段落或写笔记，学术脑自动提取概念、方法、理论、范式——按五个抽象层级组织——构建可导航的知识图谱。日久天长，文献库不再是 PDF 堆，而是一张思想地图。

[运作原理 →](docs/design-academic-brain.md)

### 深度研究 —— 从问题到完整报告

**痛点：** 写文献综述要花数周。搜论文、读、做笔记、找关联、列大纲、写、引——把这一切组织在一起的认知负荷令人精疲力尽。

**做什么：** 告诉 Leadero 你的研究问题。它检索文献库、识别关键研究维度、逐维度深入调查、构建结构化大纲、逐节撰写并附引用、验证每条声明是否与源文本一致、交付完整报告。证据全程持久化——不受上下文窗口限制。

[运作原理 →](docs/deep-research.md)

### 领域发现 —— 看清文献库里到底有什么

**痛点：** 多年导入后，文献库有几百条条目横跨多个子领域——但你脑中没地图。哪种方法占主导？哪些数据集用得最多？真正的研究空白在哪？

**做什么：** 沿方法、数据集、理论、关键研究者、机构等维度挖掘你的文献库，映射它们之间的关联，呈现新兴趋势和研究空白。设置每周定时运行，文献库随时间自我组织。

[运作原理 →](docs/domain-discovery.md)

### 专用 Agent —— 每个任务都有对口专家

通用 AI 助手给通用回答。但研究不是通用的——写综述需要综合能力，审稿需要严谨，反驳审稿人需要外交辞令。Leadero 内置 12 个专用 Agent，每个有独立专长和隔离长期记忆。对话中随时切换。

| Agent | 解决什么 |
|---|---|
| **同行评审** | 投稿前获得期刊级反馈——对清晰度/可靠性/原创性打分，给修改建议 |
| **魔鬼代言人** | 质疑你的假设——找到逻辑漏洞，提出反例 |
| **反驳策略师** | 将审稿批评转化为录用——逐条分类意见，撰写外交级回复 |
| **方法论顾问** | 避免统计陷阱——检查假设前提，警告 p-hacking 和 HARKing |
| **写作教练** | 收紧学术写作——改进结构和论证流畅度，不抹去个人风格 |
| **整理大师** | 修复文献库乱象——先诊断后修复，智能合并重复，规范化元数据 |
| **中英翻译桥** | 中英双向学术翻译——术语一致性，学科感知，支持论文/摘要/笔记互译 |

还有 Leadero Assistant、Lab Senior、Digest Agent、Synthesis Agent、Reader Copilot。可通过 Markdown + YAML 定义自定义 Soul。

[全部 Soul →](docs/souls.md) · [整理大师设计 →](docs/design-organization-master.md)

### 为什么可以信任它

**它会自我事实核查。** 每次输出通过三层验证：引用有效性（这些论文真的在你的文献库里吗？）、声明验证（这句话真的与源文本一致吗？）、元数据交叉校验（AI 是否捏造了标题或年份？）。有问题，你会知道。

**它从错误中学习。** 失败模式被自动检测和呈现——同一个工具反复出错时，Leadero 会注意到并适应。

**它会征求许可。** 破坏性操作（删除、合并、清空）需要明确批准。代码执行在沙盒中运行，可配置白名单。只读操作自动放行。

### 更多能力

**阅读时有 AI。** 在 PDF 阅读器中选中文本即可获取解释、翻译或摘要。右键标注可触发 AI 操作。提取并分析表格、图表，解析论文结构到章节级别。

**边写边引用。** 写作时 Leadero 实时从你的文献库中推荐引用并解释为何相关。导出 DOCX（学术排版格式）、BibTeX 或纯文本。

**自动化一切。** Auto-actions 在后台静默运行（无需 LLM 调用）：新论文撤稿检查、标注标签同步、新条目重复检测。Cron 定时调度——文献监控、领域更新、文献库健康报告。Hook 系统支持自定义事件驱动自动化。

[安全 →](docs/security.md) · [自动化 →](docs/automation.md) · [验证 →](docs/verification.md)

---

## 快速开始

### 安装

从 [Releases](https://github.com/Liozhang/leadero/releases) 下载最新的 `.xpi` 文件，拖入 Zotero 窗口即可。然后打开 **Zotero → 首选项 → Leadero** 添加 API Key。

<details>
<summary>从源码构建（开发者）</summary>

**前置要求：** Node.js 18+、npm、Zotero 7.0+

```bash
git clone https://github.com/Liozhang/leadero.git
cd leadero
npm install
npm run build:prod
```

构建产物在 `build/leadero.xpi`，拖入 Zotero 安装。开发模式（自动重载）用 `npm run dev`。详见 [开发指南](docs/development.md)。

</details>

### 配置模型

Leadero 支持 Anthropic、OpenAI、Google 及任意 OpenAI 兼容 API。国产模型配置示例：

| 模型 | Base URL | 说明 |
|---|---|---|
| DeepSeek | `https://api.deepseek.com/v1` | 直接使用 OpenAI 兼容格式 |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | ChatGLM 系列 |
| Moonshot | `https://api.moonshot.cn/v1` | Kimi 系列 |
| Qwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | 通义千问系列 |

在 **首选项 → Leadero → AI Configuration** 中添加 Provider，填入 Base URL 和 API Key 即可。可为不同功能（Chat、Agent、Translation、Embedding）分配不同模型。

[配置指南 →](docs/configuration.md)

---

## 为什么选 Leadero？

|  | Leadero | 其他工具 |
|---|---|---|
| **研究能力** | 从文献库撰写完整综述，引用经过三层验证 | 对单篇论文问答 |
| **记忆** | 从阅读行为构建知识图谱，跨对话持久化 | 每次对话重置 |
| **可信度** | 展示结果前自我核查，三层验证 | 看到什么信什么 |
| **安全** | 权限系统、沙盒执行、只读自动放行 | 无安全模型 |
| **自动化** | Auto-actions、cron、hooks、定时领域发现 | 仅手动交互 |
| **人格** | 12 个专用 Agent，独立隔离记忆 | 一个通用助手 |
| **智能** | 学术脑、深度研究、领域发现 | 基础文档问答 |
| **本地化** | 中英双向翻译桥、国产模型兼容 | 以英文为中心 |

---

## 常见问题

**支持哪些 Zotero 版本？** Zotero 7.0 至 9.x。

**需要联网吗？** 需要。Leadero 调用 AI 模型的 API，但你可以使用本地部署的模型（如 Ollama），实现完全离线使用。

**我的数据安全吗？** API Key 和所有数据存储在本地 Zotero Profile 中，不发送到任何第三方服务器。AI 对话仅在模型提供商与你的 Zotero 之间进行。

**支持哪些 AI 模型？** Anthropic Claude、OpenAI GPT、Google Gemini，以及所有 OpenAI 兼容 API——包括 DeepSeek、智谱 GLM、Moonshot、Qwen、Ollama 等。

**翻译功能怎么用？** 切换到 Translation Bridge Soul 即可获得中英双向学术翻译。也可在 PDF 阅读器中选中文本，右键翻译。还可在偏好设置中指定专用翻译模型。

**Token 消耗大吗？** 学术脑和深度研究消耗较多 Token。建议为 Agent 功能使用能力较强的模型，为日常 Chat 使用性价比更高的模型。Leadero 支持按功能分配不同模型来控制成本。

---

## 文档

[深度研究](docs/deep-research.md) · [领域发现](docs/domain-discovery.md) · [全部 Soul](docs/souls.md) · [技能目录](docs/skills.md) · [验证系统](docs/verification.md) · [安全](docs/security.md) · [自动化](docs/automation.md) · [配置](docs/configuration.md) · [架构](docs/architecture.md)

*开发者：[开发指南](docs/development.md) · [贡献指南](docs/contributing.md)*

---

## 致谢

Leadero 的构建离不开以下 AI 与工具的支持：

<p align="center">
  <a href="https://github.com/zai-org"><img src="https://img.shields.io/badge/-zai--org-181717?style=flat&logo=github" alt="zai-org" /></a>
  <a href="https://github.com/stepfun-ai"><img src="https://img.shields.io/badge/-stepfun--ai-181717?style=flat&logo=github" alt="stepfun-ai" /></a>
  <a href="https://github.com/deepseek-ai"><img src="https://img.shields.io/badge/-deepseek--ai-181717?style=flat&logo=github" alt="deepseek-ai" /></a>
  <a href="https://github.com/anthropics/claude-code"><img src="https://img.shields.io/badge/-anthropics%2Fclaude--code-181717?style=flat&logo=github" alt="claude-code" /></a>
  <a href="https://github.com/XiaomiMiMo"><img src="https://img.shields.io/badge/-XiaomiMiMo-181717?style=flat&logo=github" alt="XiaomiMiMo" /></a>
  <a href="https://github.com/MoonshotAI"><img src="https://img.shields.io/badge/-MoonshotAI-181717?style=flat&logo=github" alt="MoonshotAI" /></a>
</p>

---

<div align="center">

[MIT](LICENSE) · [Issues](https://github.com/Liozhang/leadero/issues) · [Discussions](https://github.com/Liozhang/leadero/discussions)

**由研究者构建，为研究者服务。**

</div>

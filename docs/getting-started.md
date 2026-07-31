# Leadero 上手教程

本教程帮助你在五分钟内完成 Leadero 的安装、配置，并开始第一次对话。

---

## 1. 前提条件

在开始之前，请确保：

- **Zotero 7.0 及以上**已安装并正常运行。可在 Zotero 菜单栏 `Help → About Zotero` 查看版本号。
- **至少一个 AI Provider 的 API Key**。Leadero 支持以下 Provider：

| 分类 | Provider | 说明 |
|---|---|---|
| 国际 | Anthropic (Claude) | 高质量推理 |
| 国际 | OpenAI (GPT) | 通用能力强 |
| 国际 | Google (Gemini) | 长上下文窗口 |
| 国内 | DeepSeek | 性价比高，OpenAI 兼容格式 |
| 国内 | 智谱 GLM | ChatGLM 系列 |
| 国内 | Moonshot | Kimi 系列 |
| 国内 | Qwen (通义千问) | 阿里云模型 |
| 其他 | Ollama / LM Studio | 本地部署，完全离线 |
| 其他 | 任意 OpenAI 兼容 API | Groq、Together、SiliconFlow 等 |

> 如果还没有 API Key，建议从 DeepSeek 开始——注册即送额度，成本低。

---

## 2. 安装步骤

### 2.1 获取 .xpi 文件

目前有两种方式获取 Leadero 安装包：

- **构建安装**（推荐开发者）：克隆仓库后本地构建
  ```bash
  git clone https://github.com/Liozhang/leadero.git
  cd leadero && npm install && npm run build
  ```
  构建产物在 `build/leadero.xpi`。

- **下载安装**：从 GitHub Releases 页面下载最新的 `.xpi` 文件。

<!-- screenshot: GitHub Releases 页面下载 .xpi 文件 -->

### 2.2 安装到 Zotero

1. 打开 Zotero。
2. 将 `.xpi` 文件直接拖入 Zotero 主窗口。
3. 在弹出的确认对话框中点击 **Install Now**（立即安装）。

<!-- screenshot: 拖入 xpi 文件后的安装确认对话框 -->

### 2.3 验证安装成功

安装成功后，你可以通过以下方式确认：

- Zotero 工具栏右侧出现 Leadero 图标按钮。
- 菜单栏 `Edit → Preferences`（macOS 为 `Zotero → Settings`）中出现 **Leadero** 选项卡。

如果没看到图标，尝试重启 Zotero。

---

## 3. 首次配置

打开 **Zotero → Edit → Preferences → Leadero**。

<!-- screenshot: Leadero 偏好设置面板全景 -->

### 3.1 添加 AI 供应商

1. 进入 **AI 设置** 分区，点击 **AI 模型配置**。
2. 点击 **+ 添加模型**，或从"快速添加预设供应商"下拉菜单选择你的 Provider。
3. 填写以下信息：
   - **名称**：自定义名称，如 "DeepSeek" 或 "Claude"。
   - **Base URL**：Provider 的 API 地址。常见地址：

     | Provider | Base URL |
     |---|---|
     | Anthropic | （内置，无需填写） |
     | OpenAI | `https://api.openai.com/v1` |
     | DeepSeek | `https://api.deepseek.com/v1` |
     | 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` |
     | Moonshot | `https://api.moonshot.cn/v1` |
     | Qwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
     | Ollama 本地 | `http://localhost:11434/v1` |

   - **API 密钥**：填入你的 API Key。
4. 点击 **保存**。

<!-- screenshot: 添加供应商对话框 -->

### 3.2 添加模型

1. 在模型列表中点击 **+ 添加**。
2. 选择刚创建的供应商，填入 **模型 ID**，例如：
   - Anthropic：`claude-sonnet-4-20250514`
   - OpenAI：`gpt-4o`
   - DeepSeek：`deepseek-chat`
3. 可选调整温度（默认 0.7）和上下文窗口大小。
4. 点击 **保存**。

### 3.3 分配功能

在 **AI 功能分配** 区域，为每个功能选择一个模型：

| 功能 | 用途 | 建议配置 |
|---|---|---|
| **聊天 (Chat)** | 日常对话、文献问答 | 使用性价比高的模型 |
| **智能体 (Agent)** | 复杂工作流、工具调用 | 使用推理能力强的模型 |
| **翻译 (Translation)** | 选中文本快速翻译 | 可与 Chat 共用 |
| **视觉 (Vision)** | 图片分析、OCR | 需支持视觉输入的模型 |
| **论文分析 (Metadata)** | 元数据提取与结构化分析 | 可与 Chat 共用 |
| **嵌入 (Embedding)** | 语义搜索 | 专用嵌入模型 |

> 刚上手时，为 Chat 和 Agent 配同一个模型即可正常使用。

### 3.4 测试连接

在供应商设置中点击 **测试连接**。如果显示"连接成功"，说明配置正确，可以开始使用了。

<!-- screenshot: 测试连接成功提示 -->

### 3.5 建议配置项（可选）

完成基础配置后，以下设置可以提升使用体验：

- **Soul 人格**：在 `Leadero → 聊天与交互 → Soul 人格` 中可查看和编辑预设 Soul 的配置。新手无需修改。
- **翻译功能**：在 `翻译与剪贴板` 中启用翻译，可在阅读 PDF 时快速翻译选中文本。
- **自动操作**：在 `自动化与高级 → 自动操作` 中可启用撤稿检查、标签同步、重复检测（不消耗 AI Token）。

---

## 4. 五分钟上手

### 4.1 打开聊天面板

有两种方式打开 Leadero 聊天：

- **单击**工具栏右侧的 Leadero 图标：在 Zotero 侧边栏打开聊天面板。
- **双击** Leadero 图标：打开独立的聊天窗口（可拖动和调整大小）。

<!-- screenshot: Leadero 聊天面板在 Zotero 侧边栏中打开 -->

### 4.2 第一个对话：总结一篇论文

1. 在 Zotero 文献库中选中一篇论文（有 PDF 附件效果最佳）。
2. 打开 Leadero 聊天面板。
3. 在输入框中输入：
   ```
   请总结这篇论文的核心贡献和方法
   ```
4. 按 Enter 发送。Leadero 会读取选中的论文，生成结构化摘要。

<!-- screenshot: 第一条对话——论文总结结果 -->

你也可以使用 Slash 命令快速触发：

- 输入 `/summarize` 并发送——直接对当前选中条目生成摘要。

### 4.3 选择不同的 Soul（智能体人格）

Leadero 内置 15 个 Soul（14 个可见 + 1 个系统 Soul），每个有独立人格和隔离记忆。在聊天面板的工具栏中可以切换：

| Soul | 适用场景 |
|---|---|
| **Leadero 助手** | 通用问答，日常使用 |
| **同行评审员** | 模拟期刊审稿，给出修改建议 |
| **阅读副驾驶** | PDF 阅读时提供解释和翻译 |
| **写作教练** | 改进学术写作的结构和流畅度 |
| **跨论文分析师** | 发现多篇论文间的联系和矛盾 |
| **魔鬼代言人** | 挑战你的假设，寻找逻辑漏洞 |
| **答辩策略师** | 撰写审稿回复信 |
| **方法论顾问** | 检查统计和方法论问题 |
| **文献管理大师** | 整理文献库、合并重复、规范化 |
| **中英翻译桥** | 中英双向学术翻译 |
| **资深实验导师** | 实验室管理和知识分享 |
| **批注合成器** | 批量消化论文，产出结构化摘要 |
| **设计顾问** | 研究设计审计与 estimand-first 方法选择 |
| **数据源管理专家** | JCR/CASS/Bealls/Warning 安全写入与审计 |
| **质询专家** | 结构化压力测试，单轮一问暴露风险 |

<!-- screenshot: Soul 选择器 -->

切换 Soul 不需要新建对话——当前对话历史保留，但 AI 的人格和专业知识立即切换。

### 4.4 使用 Slash 命令

在输入框中输入 `/` 即可呼出 Slash 命令菜单。常用命令：

| 命令 | 功能 |
|---|---|
| `/help` | 显示所有可用命令 |
| `/clear` | 清空当前对话 |
| `/compact` | 压缩上下文，节省 Token |
| `/undo` | 撤销上一次写入操作 |
| `/new` | 开始新会话 |
| `/export` | 导出当前对话 |
| `/context` | 管理上下文附件 |
| `/research` | 开始深度研究 |
| `/grill` | 启动质询会话 |
| `/grill-agent` | 启动质询 Agent |
| `/grill-end` | 结束质询会话 |

<!-- screenshot: Slash 命令菜单 -->

输入 `/` 后继续输入关键字可过滤命令列表。

### 4.5 快捷操作

除了聊天面板，Leadero 还提供以下快捷入口：

- **右键菜单**：在文献条目上右键，可看到 Leadero 提供的选项——总结条目、生成笔记、查找相关条目、推荐标签等。
- **PDF 阅读器**：在 Zotero 阅读器中选中文本，可发送到 Leadero 对话、获取解释或翻译。
- **工具栏按钮**：单击切换侧边栏聊天，双击打开独立窗口。

<!-- screenshot: 右键菜单中的 Leadero 选项 -->

---

## 5. 下一步

恭喜你完成 Leadero 的基础配置！接下来可以探索更多功能：

- **基础功能详解**：阅读 [基础功能文档](basic-features.md)，了解聊天、文献分析、笔记、标注等日常功能。
- **高级功能**：阅读 [高级功能文档](advanced-features.md)，了解学术脑、深度研究、领域发现、MCP 集成等。
- **配置参考**：完整的配置项说明见 [configuration.md](configuration.md)。
- **Soul 系统**：了解全部内置 Soul 和自定义方法见 [souls.md](souls.md)。
- **技能目录**：180 个内置技能的完整列表见 [skills.md](skills.md)。

遇到问题？

- 在 Zotero 中按 `Ctrl+Shift+J`（macOS 为 `Cmd+Shift+J`）打开浏览器控制台查看错误信息。
- 前往 [GitHub Issues](https://github.com/Liozhang/leadero/issues) 提交反馈。

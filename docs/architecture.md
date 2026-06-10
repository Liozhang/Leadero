# Architecture

## 项目目录结构

```
leadero/
├── addon/                    # 插件资源
│   ├── manifest.json         # 插件清单
│   ├── bootstrap.js          # 生命周期脚本
│   ├── prefs.js              # 默认偏好设置
│   ├── content/
│   │   ├── icons/            # 图标资源
│   │   ├── css/              # 样式文件
│   │   ├── skills/           # 技能文档 (10)
│   │   ├── souls/            # Soul 定义 (13)
│   │   ├── prompts/          # 提示词模板 (27)
│   │   └── format-templates/ # 引用格式模板 (5)
│   └── locale/               # 本地化 (zh-CN/zh-TW/en-US)
├── src/                      # TypeScript 源码
│   ├── react/                # React UI (iframe 模式)
│   ├── types/                # 类型定义
│   ├── bridge/               # PostMessage 桥接 (iframe ↔ XUL)
│   ├── core/                 # 核心系统
│   │   ├── agent/            # Agent 引擎 (ReAct 循环)
│   │   ├── ai/               # AI Provider 注册
│   │   ├── brain/            # 知识提取与图谱
│   │   ├── context/          # 上下文管理
│   │   ├── soul/             # Soul 人格系统
│   │   ├── skill/            # Skill 系统 (180 builtin)
│   │   ├── memory/           # 双层记忆系统
│   │   ├── mcp/              # MCP 客户端
│   │   └── ...               # 其他 35 个功能模块
│   ├── ui/                   # XUL UI 组件
│   │   ├── chat/             # 聊天天窗口
│   │   ├── brain/            # 知识面板
│   │   ├── graph/            # 图谱仪表板
│   │   ├── notification/     # 通知组件
│   │   └── ...               # 其他 UI 模块
│   ├── modules/              # Zotero 集成模块
│   ├── utils/                # 工具函数
│   ├── hooks.ts              # 应用钩子
│   └── addon.ts              # 插件入口类
└── tests/                    # 测试文件
```

## 核心架构决策

### 双模式运行：iframe + XUL

- **iframe 模式**：React UI 在 HTML iframe 中运行，通过 `PostMessageBridge` 与 Zotero XUL 主进程通信
- **Legacy 模式**：侧边栏等旧 UI 可直接嵌入 XUL 窗口
- 所有新 hook/组件必须通过 `runningInIframe()` 兼容双模式

### Bridge 通信

- 5 个独立 Bridge（Chat/Discovery/Usage/Research/Brain）
- `postMessage` 必须节流/批量处理
- 每个 Bridge 的 `handleIframeMessage` 使用 `setTimeout(() => {}, 0)` 包裹异步请求，防止 Promise 拒绝被 Gecko 消息事件处理器静默吞掉
- 组件销毁时必须清理所有 listener 和定时器

### Provider 路由

- 使用 feature-specific 查找，禁止 fallback 降级
- 用户选择 → 命令关键词 → 通道 → 上下文 → 默认

### 记忆系统

- **双层架构**：Facts（长期记忆）+ History（短期记忆）
- Per-Soul 隔离：不同 Soul 记忆完全隔离
- 基于 Zotero.DB 持久化存储

### Mermaid 渲染

- Mermaid 独立打包为 `mermaid-standalone.js`（`scripts/build-mermaid.cjs`）
- 原因：Mermaid 初始化时闭包捕获 `document`，XUL document 不兼容

---

> 更详细的技术决策和修复历史见 `memory/` 目录下的记忆文件。
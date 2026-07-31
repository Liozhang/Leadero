# Leadero Hub UI 全面分析解读

> 本文档基于 `src/react/components/Hub/`、`src/ui/hub/`、`addon/content/hub/` 及相关桥接层源码，
> 对 Leadero Hub 的 UI 架构进行系统性梳理与解读。

---

## 1. 架构总览

### 1.1 技术栈

| 层级 | 技术/模式 |
|------|-----------|
| 宿主窗口 | Zotero XUL `windowtype="leadero:hub"`，`hubWindow.xhtml` |
| 渲染容器 | `<html:iframe>` 嵌入 XUL，内嵌 `hub.html` |
| 前端框架 | React 18 + TypeScript |
| 状态管理 | Jotai（全局 store）+ 组件本地 state |
| 样式系统 | 原生 CSS 文件，Webpack `asset/source` 打包为字符串后 `<style>` 注入 |
| 通信协议 | `PostMessageBridge` + `BaseWindowBridge`，自定义 RPC over `postMessage` |
| 图谱渲染 | D3-force 模拟 + SVG 交互层 |

### 1.2 分层职责

```
XUL Window (hubWindow.xhtml)
└── hubWindow.js (生命周期 + iframe 创建 + 主题变量注入)
    └── <iframe src="hub.html">
        └── React 18 应用 (index.tsx 挂载)
            ├── PostMessageBridge (iframe 侧通信)
            ├── HubRoot (路由容器)
            │   ├── HubSideNav (全局左导航)
            │   ├── HubTopBar (面包屑 + 搜索占位)
            │   └── HubMainArea (keep-alive 面板槽位)
            │       ├── HomePane
            │       ├── GraphPane
            │       ├── BrainPane
            │       ├── SearchPane
            │       ├── ResearchPane
            │       ├── FollowingPane
            │       ├── UsageDashboard (stats)
            │       └── SettingsPane
            └── 共享 UI 原语 (Button, Chip, Toggle, Badge, Toast, ...)
```

### 1.3 窗口生命周期

1. **打开**：`HubWindowManager.openHub()` 通过 `nsIWindowMediator` 检查单例，不存在则 `mainWindow.openDialog(...)`。
2. **桥接创建**：`HubWindowBridge` 在 `openDialog` 前构造，`initialize(hubWin)` 绑定宿主窗口。
3. **iframe 初始化**：`hubWindow.js` → `createHubIframe()` → 向 iframe 发送 `leadero-hub-init`。
4. **React 挂载**：`index.tsx` 监听 `message`，收到 `leadero-hub-init` 后 `mountDashboard()` 渲染 `<HubRoot />`。
5. **主题同步**：`hubWindow.js` 通过 `MutationObserver` 监听 XUL 文档属性变化，实时将 Zotero CSS 变量注入 iframe `<style>`。
6. **关闭清理**：`unload` 事件销毁 bridge、清除 timer、断开 observer。

---

## 2. 通信机制与数据流

### 2.1 RPC 通道

React 端不直接操作 `PostMessageBridge`，而是通过统一工具层：

```typescript
// src/react/utils/bridge.ts
export function hubRequest<T>(method: string, payload?: any, timeoutMs?: number): Promise<T | null>
```

调用链：
```
hubRequest() 
  → getBridge() (优先 window.__hubBridge, 其次 __bridge, 最后 BridgeTransport)
  → bridge.request(method, payload, timeout)
  → postMessage({ type: 'leadero-req', method, payload, id })
  → HubWindowBridge.handleRequest(method, payload, id, source)
  → bridge.sendResponse(id, result, error, source)
```

### 2.2 HubWindowBridge 方法清单

`src/ui/hub/HubWindowBridge.ts` 共 **~1514 行**，聚合了 **50+** 个 RPC 方法，按域可分为：

| 域 | 方法数 | 示例 |
|----|--------|------|
| Hub 聚合 | 3 | `hub.getHomeStats`, `brain.getNetwork`, `citation.buildGraph`, `discovery.getEntityGraph` |
| 研究流程 | 5 | `research.start`, `research.cancel`, `research.resume`, `research.deleteSession`, `research.getCollections` |
| 语义检索 | 7 | `semantic.search`, `semantic.findSimilar`, `semantic.scanDuplicates`, `semantic.buildIndex`, `semantic.rebuildIndex`, `semantic.getModelInfo`, `semantic.getIndexStatus` |
| 文献搜索 | 3 | `literature.search`, `literature.import`, `literature.translate` |
| 期刊搜索 | 1 | `journal.search` |
| 追踪 | 6 | `tracking.getTargets`, `tracking.removeTarget`, `tracking.toggleTarget`, `tracking.getEvents`, `tracking.getAllEvents`, `tracking.markEventRead`, `tracking.checkNow` |
| 配置/偏好 | 30+ | `prefs.get`, `config.getAllProviders`, `settings.setApiKey`, `chat.clearAllHistory`, `soul.list`, `shortcuts.list`, `backup.now` 等 |

### 2.3 进度事件流

长时间运行的操作（研究、索引构建、备份）采用 **request-response + notify** 双通道：

```typescript
// 前端发起
const result = await hubRequest('research.start', config);
// 后端异步推送
this.sendNotifyToIframe('research.progress', adaptProgressEvent(event));
// React 端监听
const unsub = br.on('research.progress', (payload) => { ... });
```

`HubWindowBridge.sendNotifyToIframe()` 对 `research.progress`（非 phase）、`semantic.buildProgress`、`semantic.scanProgress` 做了 **200ms 节流**，避免高频事件撑爆 React 渲染。

---

## 3. 组件树与页面路由

### 3.1 HubRoot 路由

`HubRoot` 维护 `func: HubFunc` 状态，映射到 8 个功能区：

```typescript
type HubFunc = 'home' | 'graph' | 'search' | 'research' | 'following' | 'stats' | 'brain' | 'settings';
```

切换时携带可选 `seed` 参数（用于跨面板传递预填数据，如图谱节点 → 研究表单）。

### 3.2 HubMainArea keep-alive 策略

```typescript
const [mounted, setMounted] = useState<Set<HubFunc>>(() => new Set([func]));
useEffect(() => {
  setMounted(prev => (prev.has(func) ? prev : new Set(prev).add(func)));
}, [func]);
```

- **首次访问**：lazy mount，避免 8 个面板同时初始化。
- **再次访问**：仅切换 `display: flex / none`，保留内部状态（搜索关键词、分页、展开项等）。
- **焦点管理**：切换 func 时，若焦点不在主区内，自动移入 `activeSlotRef`（`tabIndex={-1}`）。

### 3.3 核心面板一览

| 面板 | 路径 | 职责 |
|------|------|------|
| **HomePane** | `Hub/HomePane.tsx` | 统计卡（论文/概念/运行/领域）+ Today's Focus + 快捷操作 |
| **GraphPane** | `Hub/GraphPane.tsx` | 三图层知识图谱（concept/paper/cross）+ 节点详情 + 过滤漏斗 |
| **BrainPane** | `Hub/BrainPane.tsx` | 知识大脑（Overview / Concepts / Lens 子标签） |
| **SearchPane** | `Hub/SearchPane.tsx` | 语义检索 / 文献搜索 / 期刊搜索 三个子标签 |
| **ResearchPane** | `Hub/research/ResearchPane.tsx` | 研究工作流（empty → MethodSelector → Active/Completed 视图） |
| **FollowingPane** | `Hub/FollowingPane.tsx` | 领域关注卡片 + TrackingDashboard 嵌入式视图 |
| **Stats** | `Usage/UsageDashboard.tsx` | Token 用量 / 阅读时长 / 画像分析（全量渲染，无 embeddedView 裁剪） |
| **SettingsPane** | `Hub/SettingsPane.tsx` | 25+ 设置分组，左导航 + 顶部搜索 + lazy mount |

### 3.4 HubSideNav 导航结构

```
Workspace
  └── Home

Discover
  ├── Graph
  ├── Brain
  └── Search

Work
  ├── Research
  └── Following

Library
  └── Stats

Settings
  └── Settings
```

- 每个导航项：`<button>` + Fluent icon + 文本 + 可选 Badge。
- 激活态：左侧品牌色竖条（`::before` pseudo-element）+ 背景提升。
- 响应式：`<768px` 折叠为 56px 图标条（CSS 驱动，无 JS 干预）。

---

## 4. 核心功能面板详解

### 4.1 GraphPane（图谱视图）

**布局**：`.hub-graph-body` 三栏结构

```
┌─────────────┬──────────────────────────────┬──────────────┐
│  SidebarPane │      UnifiedGraphCanvas       │ DetailPanel  │
│  (左 220px)  │      (D3-force SVG)          │  (右抽屉)    │
│             │                              │              │
│ 未选中：最近节点                              │ 节点 label   │
│ 选中：关联节点  │                              │ layer/置信度  │
│             │                              │ 复制/展开/更多 │
└─────────────┴──────────────────────────────┴──────────────┘
```

**图层系统**：

```typescript
const LAYERS: LayerConfig[] = [
  { key: "concept", labelKey: "hub-graph-layer-concept", dotVar: "var(--type-theory)" },
  { key: "paper",   labelKey: "hub-graph-layer-paper",   dotVar: "var(--graph-node-default)" },
  { key: "cross",   labelKey: "hub-graph-layer-cross",   dotVar: "var(--discovery-researcher)" },
];
```

- 至少保留 1 层（toggle 禁用逻辑）。
- 切换图层重置过滤条件。
- 三层数据并发拉取，单层失败不影响其他层。

**节点渲染**：
- concept → 圆形，paper → 矩形，cross → 菱形。
- 颜色/大小/碰撞半径由 `nodeRender.ts` 根据 layer + knowledgeType + confidence 计算。
- 边的颜色/虚线由 `getEdgeColorVar` / `isEdgeDashed` 决定，图例与画布完全同步。

**交互细节**：
- `useForceGraphInteraction` hook 封装 pan/zoom/drag/hover/tooltip。
- drag-vs-click 消歧：250ms 延迟判断。
- 选中节点后左栏上下文替换（最近节点 → 关联邻居）。
- 右键菜单（ContextMenu）：展开相关论文、加入追踪、开始聊天、复制标签。

### 4.2 BrainPane（知识大脑）

复用已有 BrainDashboard 的 4 个 tab 组件（`BrainOverview`, `BrainConceptsTab`, `BrainLensTab`），但导航改为 Hub 风格的水平 `TabBar`。

- **状态提升**：提取进度（extractionStatus/progress/result）到 pane 级别， survives tab 切换。
- **keep-alive**：concepts/lens 子标签 lazy mount + display 切换；overview 每次切回重新拉取 stats。

### 4.3 SearchPane（搜索）

三个子标签：

| 标签 | 组件 | 说明 |
|------|------|------|
| semantic | `UnifiedSearchPanel` | 语义检索 / 相似文献 / 重复扫描 |
| literature | `LiteratureSearchDashboard` | 多源学术搜索（OpenAlex/Semantic Scholar/Crossref 等 8 源） |
| journal | `JournalSearchDashboard` | 期刊指标 / 发现 / 图书馆匹配 |

- 仅 semantic 标签显示 onboarding card（索引为空时引导构建）。
- literature/journal 标签自管理滚动（`selfScroll=true`），避免与 pane 级 overflow 冲突。

### 4.4 ResearchPane（研究流程）

视图路由：

```
view === 'empty'    → EmptyResearchState
view === 'new'      → MethodSelector (预填 initialQuestion=seed)
view === 'active'   → ActiveResearchView (实时进度 + 阶段卡片)
view === 'completed'→ CompletedResearchView (报告复制/导出/删除/重试)
```

- `ResearchHubContext` 在 `HubRoot` 层提供，survives 面板切换。
- 跨 func 跳转：图谱节点点击 "在研究中打开" → `handleSwitchFunc('research', node.label)`。

### 4.5 FollowingPane（关注）

两个子视图通过 TabBar 切换：

| 标签 | 内容 |
|------|------|
| Domain | 领域关注卡片网格（toggle 关注 + cron 健康指示） |
| Targets | `TrackingDashboard` 嵌入式列表视图 |
| Changes | `TrackingDashboard` 嵌入式 changelog 视图 |

**Domain 卡片状态机**：
- `cronEnabled=false` → Badge neutral "Inactive" + Toggle 开启。
- `cronEnabled=true` → 计算 `daysSince` vs `freqDays`，健康 Badge（success/warning）。

### 4.6 SettingsPane（设置）

**布局**：VS Code 风格左导航 + 右内容。

```typescript
type SettingsCategoryId =
  | 'apikeys' | 'ai-models'
  | 'chat' | 'translation' | 'agent'
  | 'advanced-pdf' | 'advanced' | 'item-columns'
  | 'custom-pdf-sources' | 'scihub' | 'pdf-download' | 'discovery'
  | 'opendataloader-pdf' | 'auto-analysis' | 'auto-scan' | 'auto-actions'
  | 'brain' | 'cron' | 'hooks' | 'prompt-templates' | 'tools'
  | 'shortcuts' | 'security' | 'backup'
  | 'mcp' | 'about';
```

共 **25 个 section**，分为 6 个导航组：
1. Config (apikeys, ai-models)
2. Chat (chat, translation, agent, prompt-templates, tools)
3. Automation (auto-analysis, auto-scan, auto-actions, discovery, brain, cron, hooks)
4. Security & Shortcuts (security, shortcuts, backup)
5. PDF (opendataloader-pdf, advanced-pdf, pdf-download, custom-pdf-sources, scihub)
6. System (item-columns, advanced, mcp, about)

**搜索**：实时过滤字段文本 + `<mark>` 高亮 + Esc 清空。

---

## 5. 样式系统与设计令牌

### 5.1 CSS 架构

- **无 CSS Modules / Tailwind / CSS-in-JS**：纯 `.css` 文件，Webpack `asset/source` 打包为字符串，运行时 `injectStyles()` 注入 `<style>` 标签。
- **作用域规则**：所有选择器以 `.leadero-root` 起始，`check-css-scope.cjs` 构建时校验。
- **文件组织**：`addon/content/chat/react/leadero-{module}.css`，Hub 相关文件：
  - `leadero-hub.css`（主布局 + Graph/Research 样式）
  - `leadero-hub-sidenav.css`（左导航 + 顶栏）
  - `leadero-hub-home.css`（Home 仪表盘）

### 5.2 设计令牌体系

令牌分三层：

| 层级 | 示例 | 来源 |
|------|------|------|
| Leadero 品牌 | `--leadero-brand`, `--leadero-brand-bg`, `--gradient-brand`, `--gradient-hub-shell` | `leadero-tokens.css` |
| Hub 专用 | `--hub-nav-width`, `--hub-bg-elev`, `--hub-backdrop-frost`, `--hub-page-bg`, `--hub-bg-hover` | `leadero-hub*.css` |
| Zotero 原生 | `--fill-primary` ~ `--fill-senary`, `--material-sidepane`, `--accent-*` | 父级 XUL 注入 |

**注入机制**：
```javascript
// hubWindow.js
function injectThemeVars(iframeDoc) {
  var cs = window.getComputedStyle(document.documentElement);
  var vars = ['--fill-primary', '--fill-secondary', ...];
  // ... 写入 iframe :root
}
```

配合 `MutationObserver` 监听 Zotero 主题切换，实时更新 iframe 变量。

### 5.3 关键布局变量

```css
.leadero-root .hub-window--sidenav {
  display: grid;
  grid-template-columns: var(--hub-nav-width) 1fr; /* 默认 240px 左导航 */
}

@media (max-width: 768px) {
  .leadero-root .hub-sidebar { display: none; } /* 窄屏隐藏侧栏 */
}
```

### 5.4 交互反馈样式

| 模式 | 组件/类 | 说明 |
|------|---------|------|
| 加载中 | `.leadero-spinner`, `GlobeSpinner` | 全屏 globe（初始化）+ 内联 spinner |
| 骨架屏 | `StatCardSkeleton` | 统计卡加载态 |
| 错误 | `ErrorBanner` + `ErrorBoundary` | 可 dismiss 的横幅 + 组件级兜底 |
| 通知 | `Toast` + `useToast()` | 成功/错误/信息 toast，自动消失 |
| 确认 | `ConfirmDialog` + `ConfirmProvider` | 危险操作二次确认 |
| 空状态 | `EmptyState` | icon + title + desc + CTA 按钮 |
| 按压反馈 | `:active` 背景加深 | HubSideNav 等按钮有明确按下态 |

---

## 6. 交互模式与状态管理

### 6.1 Keep-Alive 模式（复用抽象）

在 **6 处** 独立实现了相同的 lazy mount + display 切换逻辑：

```typescript
// 模式
const [mounted, setMounted] = useState<Set<T>>(() => new Set([initial]));
useEffect(() => {
  setMounted(prev => (prev.has(id) ? prev : new Set(prev).add(id)));
}, [id]);

// 渲染
{mounted.has(id) && (
  <div className={`slot${active ? '' : ' hidden'}`}>
    <Component />
  </div>
)}
```

涉及组件：
- `HubMainArea`（8 个主面板）
- `SearchPane`（3 个子标签）
- `BrainPane`（concepts/lens）
- `FollowingPane`（domain/targets/changes）
- `SettingsPane`（25 个设置分组）
- `ResearchPane`（通过 context + view 路由实现类似效果）

### 6.2 跨面板导航（Seed 传递）

```typescript
// GraphPane → ResearchPane
const handleMenuOpen = () => {
  onSwitchFunc?.('research', selectedNode.label); // seed = 节点标签
};

// HubRoot
const handleSwitchFunc = (next, seed?) => {
  if (seed !== undefined) setResearchSeed(next === 'research' ? seed : null);
  setFunc(next);
};
```

`ResearchPane` 消费 seed：
```typescript
useEffect(() => {
  if (seed && view === 'new' && onConsumeSeed) onConsumeSeed();
}, [seed, view, onConsumeSeed]);
```

### 6.3 焦点管理

```typescript
// HubMainArea
const activeSlotRef = useRef<HTMLDivElement>(null);
useEffect(() => {
  const slot = activeSlotRef.current;
  if (slot && !slot.contains(document.activeElement)) {
    slot.focus({ preventScroll: true });
  }
}, [func]);
```

配合 `tabIndex={-1}` 使面板 div 可聚焦但不进入 tab 序列。

### 6.4 错误恢复

- **Request ID guard**（GraphPane）：快速切换图层时，旧请求返回不覆盖新数据。
- **同步守卫**（`_researchInProgress`）：堵住 `research.start/resume` 的 TOCTOU 竞态窗口。
- **AbortController**：`profile.extract` 支持中途取消。

---

## 7. 无障碍与国际化

### 7.1 ARIA

| 位置 | 属性 | 说明 |
|------|------|------|
| `HubSideNav` | `role="navigation"`, `aria-label` | 导航区域标识 |
| 导航项 | `aria-current="page"` | 当前页指示 |
| 搜索占位 | `aria-label` | 屏幕阅读器友好 |
| 过滤按钮 | `aria-pressed` | 开关状态 |
| 图谱缩放按钮 | `aria-label` | 操作说明 |
| 面板槽位 | `tabIndex={-1}` | 可聚焦但不出现在 tab 序 |

### 7.2 国际化

- **框架**：Fluent (`getString(FluentMessageId)`)。
- **初始化**：`initLocaleCache()` 预加载翻译表，5s 超时强制渲染兜底。
- **批量操作**：`localeBatch.ts` 支持一次性获取大量 key，减少 round-trip。

---

## 8. 观察与优化建议

### 8.1 架构优势

1. **职责清晰**：XUL 生命周期 ↔ 桥接层 ↔ React UI 分层明确，互不侵入。
2. **统一通信**：所有数据通过 `hubRequest` / `hubNotify`，避免散落的各种全局事件。
3. **状态保留**：keep-alive 模式在复杂仪表盘场景下体验流畅，避免重复拉取与状态丢失。
4. **主题自适应**：MutationObserver 注入 Zotero 主题变量，真正跟随系统切换。

### 8.2 技术债务与风险

| 问题 | 影响 | 建议 |
|------|------|------|
| **HubWindowBridge 单文件 ~1514 行** | 难以维护，新人 onboarding 成本高 | 按域拆分为 `research.ts`, `semantic.ts`, `tracking.ts`, `settings.ts` 等小模块，通过 `handleRequest` 分发 |
| **keep-alive 逻辑重复 6+ 处** | 复制粘贴式代码，易出现边界不一致 | 提取 `useKeepAlive<T>(initial: T): [Set<T>, (id: T) => void]` custom hook |
| **DomainSidebar 仅声明未实现** | `.d.ts` 死代码，占用心智 | 删除声明或补齐实现；若规划中，加 TODO 注释 |
| **UsageDashboard 全量渲染** | stats 面板同时显示 token/reading/profile 三个复杂视图，信息密度过高 | 增加 `embeddedView?: 'tokens' | 'reading' | 'profile'` prop，Hub 默认传 `'tokens'` |
| **CSS 无模块化** | 全局选择器依赖 `.leadero-root` 约定，构建时校验但运行时无隔离 | 长期考虑迁移至 CSS Modules 或 Tailwind；短期可增加运行时 scope 断言 |
| **图谱性能** | D3-force simulation + SVG 在节点 >100 时可能掉帧 | 评估 WebGL 渲染（PixiJS / regl）或虚拟化 |
| **缺少 UI 单测** | 复杂交互（keep-alive, 图谱选择, 设置搜索) 无回归保护 | 引入 React Testing Library，覆盖 HubSideNav 路由、SettingsPane 搜索高亮、GraphPane 图层切换 |

### 8.3 体验优化机会

1. **命令面板（⌘K）**：HubTopBar 搜索占位点击跳 search，P0 未实现真正命令面板。后续可支持全局命令（切换标签、打开设置、启动研究）。
2. **图谱节点详情增强**：当前仅显示 label/layer/confidence/year，可增加摘要、引用数、相关笔记入口。
3. **ResearchPane 进度可视化**：ActiveResearchView 的 phase 卡片已较完善，可增加时间线甘特图。
4. **Settings 分组折叠**：25 个 section 在低分辨率下左导航较长，支持分组折叠可节省空间。
5. **深色模式细节**：图谱节点 hover ring、dimmed 状态在不同主题下对比度需系统性验证。

### 8.4 可访问性待完善

- `HubSideNav` 导航项点击后不主动 steal focus（已注释说明原因），但切换后 `activeSlotRef.focus()` 是自动的——两者策略需文档化统一。
- `GraphPane` 的 `UnifiedGraphCanvas` 主要依赖鼠标交互，键盘操作路径不完整（无 tab 顺序节点、无箭头键导航）。
- `SettingsPane` 搜索框 Escape 清空已实现，但未实现 `Ctrl+A` 全选 / 搜索历史。

---

## 9. 文件清单

### 9.1 Hub 核心组件

| 文件 | 行数 | 职责 |
|------|------|------|
| `src/react/components/Hub/HubRoot.tsx` | ~60 | 路由容器 + ResearchHubProvider |
| `src/react/components/Hub/HubSideNav.tsx` | ~130 | 全局左导航（4 组 8 项） |
| `src/react/components/Hub/HubTopBar.tsx` | ~60 | 面包屑 + 搜索占位 |
| `src/react/components/Hub/HubMainArea.tsx` | ~70 | keep-alive 面板槽位 |
| `src/react/components/Hub/HubSidebar.tsx` | ~15 | 条件侧栏（当前仅 task） |
| `src/react/components/Hub/HomePane.tsx` | ~215 | 仪表盘（统计 + Focus + 快捷操作） |
| `src/react/components/Hub/GraphPane.tsx` | ~725 | 三图层图谱 + 详情面板 + 过滤漏斗 |
| `src/react/components/Hub/BrainPane.tsx` | ~175 | 知识大脑子标签容器 |
| `src/react/components/Hub/SearchPane.tsx` | ~100 | 搜索三标签容器 |
| `src/react/components/Hub/ResearchPane.tsx` | ~110 | 研究视图路由 |
| `src/react/components/Hub/FollowingPane.tsx` | ~230 | 领域关注 + Tracking 嵌入 |
| `src/react/components/Hub/SettingsPane.tsx` | ~320 | 25 section 设置容器 |
| `src/react/components/Hub/hubTypes.ts` | ~40 | HubFunc / SidebarPane / HUB_FUNCS |

### 9.2 桥接与窗口管理

| 文件 | 行数 | 职责 |
|------|------|------|
| `src/ui/hub/HubWindowManager.ts` | ~60 | 单例窗口管理 |
| `src/ui/hub/HubWindowBridge.ts` | ~1514 | Hub RPC 总入口（50+ 方法） |
| `addon/content/hub/hubWindow.xhtml` | ~30 | XUL 窗口壳 |
| `addon/content/hub/hubWindow.js` | ~242 | iframe 创建 + 主题注入 + 消息转发 |
| `src/bridge/BaseWindowBridge.ts` | - | request/response/throttle 基础设施 |
| `src/react/utils/bridge.ts` | ~110 | React 端 `hubRequest` / `hubNotify` |

### 9.3 样式文件

| 文件 | 职责 |
|------|------|
| `addon/content/chat/react/leadero-hub.css` | Hub 主布局 + Graph/Research 样式 |
| `addon/content/chat/react/leadero-hub-sidenav.css` | 左导航 + 顶栏 |
| `addon/content/chat/react/leadero-hub-home.css` | Home 仪表盘 |
| `addon/content/chat/react/leadero-tokens.css` | 全局设计令牌 |
| `addon/content/chat/react/leadero-shared.css` | 共享组件（TabBar, Chip, Button 等） |
| `addon/content/chat/react/leadero-theme-fallback.css` | 主题 fallback |

---

## 10. 总结

Leadero Hub 是一个 **运行在 Zotero XUL 窗口内 iframe 中的 React 单页应用**，通过自定义 PostMessage RPC 与宿主通信。

**核心特征**：
- **8 功能区 + 25 设置分组**构成的功能密度极高的学术工作台。
- **keep-alive + lazy mount** 是应对复杂度的核心 UI 模式。
- **D3-force 图谱 + 25 设置项**代表了该项目在可视化与配置复杂度上的最高水位。
- **CSS 变量 + XUL 主题注入**实现了与 Zotero 原生外观的深度集成。

**最大风险**：`HubWindowBridge` 单文件 1500+ 行、50+ 方法，是当前最集中的技术债务；
**最大机会**：提取 `useKeepAlive` hook 与拆分 bridge 域模块，可立即提升可维护性与可测试性。

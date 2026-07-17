# LeaDero Hub 统一工作台 — P1 骨架 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 注册 `leadero:hub` 独立窗口，渲染 `HubRoot`（顶部 6 功能区 tab + 自适应左栏容器 + 主窗占位），打通入口路由（菜单/快捷键），为 P2-P7 各功能接入提供可测试骨架。

**Architecture:** 沿用现有 iframe 窗口模式（XHTML 包 iframe → reactBundle → init 消息路由）。HubRoot 用 React state 管理当前功能区，左栏内容随功能区切换（VS Code 模式 4 pane + 2 无左栏），主窗渲染占位组件（各 Dashboard 接入留 P2-P5）。HubWindowBridge 继承 BaseWindowBridge，P1 仅 handle `locale.getAll`。

**Tech Stack:** TypeScript + React + XUL/Gecko + Zotero 7 iframe + leadero design tokens（`leadero-tokens.css`）。

**Spec:** `docs/superpowers/specs/2026-07-07-leadero-hub-design.md`
**Mockup:** `tmp/hub-mockup.html`（v7，布局/交互参考）

---

## 范围说明（spec §17 P1 的实施细化）

spec P1 写"各 Dashboard 原样挂入主窗"，但各 Dashboard 现各自走独立 Bridge（如 TrackingDashboard → TrackingWindowBridge）。Hub 是单 iframe 单 Bridge，真正接入需 Bridge handler 聚合。故：
- **P1 只做骨架 + 占位主窗**（能开 Hub、切 tab、左栏自适应、入口路由打通、可实测）
- **各 Dashboard 接入留 P2-P5**（图谱/研究/搜索/追踪/统计/设置/对话各自接入时，扩展 HubWindowBridge handler 聚合对应方法）

这是 spec 在实施层的合理细化，不偏离 spec 目标。

---

## File Structure

### 新增文件
| 文件 | 职责 |
|---|---|
| `src/ui/hub/HubWindowManager.ts` | Hub 窗口单例（openHub/focus 保护/beforeunload 清理） |
| `src/ui/hub/HubWindowBridge.ts` | Hub Bridge（继承 BaseWindowBridge，P1 minimal handler） |
| `addon/content/hub/hubWindow.xhtml` | XUL 窗口模板（windowtype=leadero:hub + iframe 容器） |
| `addon/content/hub/hub.html` | iframe 入口 HTML（加载 reactBundle + 发 ready） |
| `addon/content/hub/hubWindow.js` | iframe 创建 + postMessage 路由到 Bridge |
| `src/react/components/Hub/hubTypes.ts` | HubFunc / SidebarPane 类型 + FUNCS 配置 |
| `src/react/components/Hub/HubRoot.tsx` | React 根（状态 + TopTabs + Sidebar + MainArea 组装） |
| `src/react/components/Hub/HubTopTabs.tsx` | 顶部功能区 tab |
| `src/react/components/Hub/HubSidebar.tsx` | 左栏自适应容器（4 pane 切换） |
| `src/react/components/Hub/HubMainArea.tsx` | 主窗（面包屑 + 工具条占位 + 内容区占位） |
| `src/react/components/Hub/HubPlaceholder.tsx` | 功能区占位组件 |
| `src/react/utils/hubBridge.ts` | React 端 Bridge 工具（PostMessageBridge 封装） |
| `addon/content/chat/react/leadero-hub.css` | Hub 布局样式（从 mockup 提取，用真实 token） |

### 修改文件
| 文件 | 改动 |
|---|---|
| `src/react/index.tsx` (line ~323 后) | 加 `leadero-hub-init` 路由分支 |
| `src/modules/menuManager.ts` (line ~154) | 加 `open-hub` Tools 菜单项 |
| `src/shortcuts/window.ts` (line ~66) | 加 `openHub` 快捷键 handler |
| `src/shortcuts/index.ts` | 导入 + 暴露 hubWindowManager |
| `typings/i10n.d.ts` | FluentMessageId 加 Hub key |
| `addon/locale/en-US/addon.ftl` | Hub 英文字符串 |
| `addon/locale/zh-CN/addon.ftl` | Hub 中文字符串 |
| `addon/locale/zh-TW/addon.ftl` | Hub 繁体中文字符串 |

---

## Task 1: i18n 三层同步

**Files:**
- Modify: `typings/i10n.d.ts`
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`

- [ ] **Step 1: 在 `typings/i10n.d.ts` 的 FluentMessageId 联合类型中添加 Hub key**

找到 `export type FluentMessageId =` 定义（约 line 5），在合适位置（其他 window key 附近，如 `'leadero-chat-window'` 后）追加：

```typescript
  | 'leadero-hub-window'
  | 'hub-title'
  | 'hub-tab-graph'
  | 'hub-tab-search'
  | 'hub-tab-research'
  | 'hub-tab-tracking'
  | 'hub-tab-chat'
  | 'hub-tab-stats'
  | 'hub-tab-settings'
  | 'hub-placeholder-pending'
  | 'hub-sidebar-topic'
  | 'hub-sidebar-task'
  | 'hub-sidebar-chat'
  | 'hub-sidebar-settings'
  | 'hub-new-topic'
  | 'hub-new-task'
  | 'hub-new-session'
  | 'hub-ctx-pill'
  | 'error-hub-render'
  | 'tools-open-hub'
```

- [ ] **Step 2: 在 `addon/locale/en-US/addon.ftl` 末尾添加 Hub 字符串**

```ftl
leadero-hub-window =
    .title = Leadero Hub
hub-title = Hub
hub-tab-graph = Graph
hub-tab-search = Search
hub-tab-research = Research
hub-tab-tracking = Tracking
hub-tab-chat = Chat
hub-tab-stats = Stats
hub-tab-settings = Settings
hub-placeholder-pending = { $name } — to be integrated in later phases
hub-sidebar-topic = Topics
hub-sidebar-task = Research Tasks
hub-sidebar-chat = Conversations
hub-sidebar-settings = Settings
hub-new-topic = New Research Topic
hub-new-task = New Research Task
hub-new-session = New Conversation
hub-ctx-pill = Current object:
error-hub-render = Failed to render Hub
tools-open-hub = Open Hub
```

- [ ] **Step 3: 在 `addon/locale/zh-CN/addon.ftl` 末尾添加对应中文**

```ftl
leadero-hub-window =
    .title = Leadero 工作台
hub-title = 工作台
hub-tab-graph = 图谱
hub-tab-search = 搜索
hub-tab-research = 研究
hub-tab-tracking = 追踪
hub-tab-chat = 对话
hub-tab-stats = 统计
hub-tab-settings = 设置
hub-placeholder-pending = { $name } — 待后续阶段接入
hub-sidebar-topic = 研究主题
hub-sidebar-task = 研究任务
hub-sidebar-chat = 会话
hub-sidebar-settings = 设置
hub-new-topic = 新建研究主题
hub-new-task = 新建研究任务
hub-new-session = 新建会话
hub-ctx-pill = 当前对象：
error-hub-render = Hub 渲染失败
tools-open-hub = 打开 Hub
```

- [ ] **Step 4: 在 `addon/locale/zh-TW/addon.ftl` 末尾添加繁体中文**

```ftl
leadero-hub-window =
    .title = Leadero 工作台
hub-title = 工作台
hub-tab-graph = 圖譜
hub-tab-search = 搜尋
hub-tab-research = 研究
hub-tab-tracking = 追蹤
hub-tab-chat = 對話
hub-tab-stats = 統計
hub-tab-settings = 設定
hub-placeholder-pending = { $name } — 待後續階段接入
hub-sidebar-topic = 研究主題
hub-sidebar-task = 研究任務
hub-sidebar-chat = 會話
hub-sidebar-settings = 設定
hub-new-topic = 新建研究主題
hub-new-task = 新建研究任務
hub-new-session = 新建會話
hub-ctx-pill = 當前對象：
error-hub-render = Hub 渲染失敗
tools-open-hub = 開啟 Hub
```

- [ ] **Step 5: 验证 tsc**

Run: `npx tsc --noEmit`
Expected: PASS（无 i10n 类型错误）

- [ ] **Step 6: Commit**

```bash
git add typings/i10n.d.ts addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl
git commit -m "✨ feat(hub): P1 Task 1 — Hub i18n 三层同步（FTL + i10n.d.ts）"
```

---

## Task 2: Hub 类型 + Bridge 工具

**Files:**
- Create: `src/react/components/Hub/hubTypes.ts`
- Create: `src/react/utils/hubBridge.ts`

- [ ] **Step 1: 创建 `src/react/components/Hub/hubTypes.ts`**

```typescript
/**
 * Hub 类型 + 各功能区配置（左栏自适应 + 当前对象 pill 显隐）。
 * 参照 mockup v7（tmp/hub-mockup.html）的 FUNCS 表。
 */

export type HubFunc =
  | 'graph' | 'search' | 'research' | 'tracking'
  | 'chat' | 'stats' | 'settings';

/** 左栏 pane 类型；null = 该功能区无左栏（搜索/统计），主窗全宽 */
export type SidebarPane = 'topic' | 'task' | 'chat' | 'track' | 'settings' | null;

export interface FuncConfig {
  /** 面包屑「当前视角」文案 key */
  crumbKey: string;
  /** 左栏 pane；null = 无左栏 */
  sidebar: SidebarPane;
  /** 是否显示面包屑「当前对象」pill（图谱/研究/对话显示，其余隐藏） */
  ctxPill: boolean;
}

export const HUB_FUNCS: Record<HubFunc, FuncConfig> = {
  graph:    { crumbKey: 'hub-tab-graph',    sidebar: 'topic',   ctxPill: true  },
  research: { crumbKey: 'hub-tab-research', sidebar: 'task',    ctxPill: true  },
  chat:     { crumbKey: 'hub-tab-chat',     sidebar: 'chat',    ctxPill: true  },
  tracking: { crumbKey: 'hub-tab-tracking', sidebar: 'track',   ctxPill: false },
  search:   { crumbKey: 'hub-tab-search',   sidebar: null,      ctxPill: false },
  stats:    { crumbKey: 'hub-tab-stats',    sidebar: null,      ctxPill: false },
  settings: { crumbKey: 'hub-tab-settings', sidebar: 'settings',ctxPill: false },
};

/** 顶部 tab 顺序（设置图标按钮单独放末尾） */
export const HUB_TAB_ORDER: HubFunc[] = ['graph', 'search', 'research', 'tracking', 'chat', 'stats'];
```

- [ ] **Step 2: 创建 `src/react/utils/hubBridge.ts`**

```typescript
/**
 * Hub React 端 Bridge 工具。复用 PostMessageBridge 模式（参考 trackingBridge.ts）。
 * P1 仅用于 locale.getAll；后续 P2-P5 各功能接入时扩展调用方法。
 */
import { PostMessageBridge } from '../bridge/PostMessageBridge';

let bridge: PostMessageBridge | null = null;

export function hubRequest<T>(method: string, payload?: unknown, timeout?: number): Promise<T> {
  if (!bridge) {
    bridge = new PostMessageBridge();
  }
  return bridge.request<T>(method, payload, timeout);
}
```

> 注：若 `PostMessageBridge` 路径不同，参考 `src/react/utils/trackingBridge.ts` 的实际 import 路径调整。Step 4 验证会暴露路径错误。

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit`
Expected: PASS。若报 `Cannot find module '../bridge/PostMessageBridge'`，查 `src/react/utils/trackingBridge.ts` 的实际 import 路径并修正。

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Hub/hubTypes.ts src/react/utils/hubBridge.ts
git commit -m "✨ feat(hub): P1 Task 2 — Hub 类型 + Bridge 工具"
```

---

## Task 3: HubWindowBridge（minimal handler）

**Files:**
- Create: `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 创建 `src/ui/hub/HubWindowBridge.ts`**

```typescript
/**
 * HubWindowBridge — Hub 窗口的 Bridge。
 * P1 仅 handle locale.getAll（i18n 必需）。
 * P2-P5 各功能接入时，在此 switch 内追加对应方法 handler（聚合各现有 Bridge 的方法）。
 *
 * 模式参考：src/ui/tracking/TrackingWindowBridge.ts
 */
import { BaseWindowBridge } from '../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class HubWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'hubBridge');  // 暴露 win.__hubBridge
  }

  protected async handleRequest(
    method: string,
    _payload: unknown,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: unknown = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }
        default:
          error = `Unknown hub method: ${method}`;
      }
    } catch (e) {
      error = (e as Error)?.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
```

> 注：`resolveAllLocaleKeys` 与 `BaseWindowBridge` 的实际路径参考 `TrackingWindowBridge.ts` 的 import。Step 3 验证暴露路径错误。

- [ ] **Step 2: 确认 import 路径**

打开 `src/ui/tracking/TrackingWindowBridge.ts`，核对 `BaseWindowBridge` 与 `resolveAllLocaleKeys` 的实际 import 路径，与上面代码一致。若不同，修正 `HubWindowBridge.ts`。

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): P1 Task 3 — HubWindowBridge（minimal，locale.getAll）"
```

---

## Task 4: HubWindowManager

**Files:**
- Create: `src/ui/hub/HubWindowManager.ts`

- [ ] **Step 1: 创建 `src/ui/hub/HubWindowManager.ts`**

```typescript
/**
 * HubWindowManager — Hub 窗口单例。
 * 模式参考：src/ui/tracking/TrackingWindowManager.ts（单窗口 + focus 保护 + beforeunload 清理）。
 *
 * windowtype: leadero:hub
 * 唯一 name: leadero-hub-window-${Date.now()}（避免 Gecko 复用）
 */
import { HubWindowBridge } from './HubWindowBridge';

class HubWindowManager {
  private hubWin: Window | null = null;
  private bridge: HubWindowBridge | null = null;

  async openHub(): Promise<void> {
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);

    // Focus 保护：已开则前置
    const existing = wm.getMostRecentWindow('leadero:hub');
    if (existing && !existing.closed) {
      existing.focus();
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // 创建 Bridge + 同步 initialize（openDialog 前构造，避免竞态）
    this.bridge = new HubWindowBridge();

    const hubWin = mainWindow.openDialog(
      'chrome://leadero/content/hub/hubWindow.xhtml',
      `leadero-hub-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1280,height=860',
    );

    this.bridge.initialize(hubWin);
    this.hubWin = hubWin;

    // unload 清理 Manager 状态（bridge.destroy 由 hubWindow.js 处理）
    hubWin.addEventListener('unload', () => {
      if (this.hubWin === hubWin) {
        this.hubWin = null;
        this.bridge = null;
      }
    }, { once: true });
  }

  /** 供 hubWindow.js 取 bridge（转发 iframe message） */
  getBridge(): HubWindowBridge | null {
    return this.bridge;
  }
}

export const hubWindowManager = new HubWindowManager();
```

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/ui/hub/HubWindowManager.ts
git commit -m "✨ feat(hub): P1 Task 4 — HubWindowManager（openHub + focus 保护）"
```

---

## Task 5: 窗口模板（xhtml + html + js）

**Files:**
- Create: `addon/content/hub/hubWindow.xhtml`
- Create: `addon/content/hub/hub.html`
- Create: `addon/content/hub/hubWindow.js`

- [ ] **Step 1: 创建 `addon/content/hub/hubWindow.xhtml`**

参考 `addon/content/tracking/trackingWindow.xhtml` 的结构，创建：

```xml
<?xml version="1.0"?>
<?xml-stylesheet href="chrome://global/skin/" type="text/css"?>
<!DOCTYPE window>
<window
  id="leadero-hub-window"
  orient="vertical"
  width="1280"
  height="860"
  data-l10n-id="leadero-hub-window"
  persist="screenX screenY width height"
  windowtype="leadero:hub"
  xmlns="http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul"
  xmlns:html="http://www.w3.org/1999/xhtml">

  <linkset><html:link rel="localization" href="leadero-addon.ftl"/></linkset>
  <script type="application/javascript" src="chrome://leadero/content/hub/hubWindow.js"/>

  <html:div id="leadero-hub-iframe-container" class="leadero-root"
    style="position:absolute;top:0;left:0;right:0;bottom:0;"/>
</window>
```

- [ ] **Step 2: 创建 `addon/content/hub/hub.html`**

参考 `addon/content/tracking/tracking.html`，创建：

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Leadero Hub</title>
  <style>html,body{margin:0;padding:0;overflow:hidden;}</style>
</head>
<body style="background:var(--material-sidepane);">
  <div id="root" style="position:fixed;top:0;left:0;right:0;bottom:0;"/>
  <script src="chrome://leadero/content/reactBundle.js"></script>
  <script>
    if (window.parent !== window.self) {
      window.parent.postMessage({ type: 'leadero-hub-ready' }, '*');
    }
  </script>
</body>
</html>
```

- [ ] **Step 3: 创建 `addon/content/hub/hubWindow.js`**

参考 `addon/content/tracking/trackingWindow.js`（或 chatWindow.js）的模式：创建 iframe、监听 ready、设置 bridge.setIframeWindow、转发 message。打开现有 `trackingWindow.js` 核对实际 API 后填写：

```javascript
// hubWindow.js — iframe 创建 + postMessage 路由到 HubWindowBridge
(function () {
  const container = document.getElementById('leadero-hub-iframe-container');
  if (!container) return;

  // 创建 iframe（参考 trackingWindow.js 的实际 iframe 创建代码，路径 chrome://leadero/content/hub/hub.html）
  const iframe = document.createElementNS('http://www.w3.org/1999/xhtml', 'html:iframe');
  iframe.setAttribute('src', 'chrome://leadero/content/hub/hub.html');
  iframe.setAttribute('flex', '1');
  iframe.setAttribute('type', 'content');
  iframe.setAttribute('style', 'border:none;width:100%;height:100%;');
  container.appendChild(iframe);

  const hubWin = window;
  // bridge 由 HubWindowManager.initialize 时挂在 hubWin.__hubBridge
  function getBridge() {
    return hubWin.__hubBridge || null;
  }

  // iframe ready 后注册 message 监听 + 设置 iframeWindow
  window.addEventListener('message', function (e) {
    const bridge = getBridge();
    if (!bridge) return;
    if (e.source === iframe.contentWindow) {
      if (e.data && e.data.type === 'leadero-hub-ready') {
        bridge.setIframeWindow(iframe.contentWindow);
        // 发 init 消息触发 React 渲染
        iframe.contentWindow.postMessage({ type: 'leadero-hub-init' }, '*');
        return;
      }
      // 转发请求/通知到 bridge
      if (e.data && (e.data.type === 'leadero-req' || e.data.type === 'leadero-notify')) {
        bridge.handleIframeMessage(e.data, e.source);
      }
    }
  });

  // unload 销毁 bridge
  hubWin.addEventListener('unload', function () {
    const bridge = getBridge();
    if (bridge && bridge.destroy) bridge.destroy();
  });
})();
```

> **重要**：open `addon/content/tracking/trackingWindow.js`（或 `chat/chatWindow.js`）核对：iframe 创建方式（`createXULElement` vs `createElementNS`）、message 监听结构、init 消息名、unload 销毁。**以现有窗口的 js 为准调整本文件**，保持模式一致。

- [ ] **Step 4: 验证文件结构**

Run: `ls addon/content/hub/`
Expected: `hub.html  hubWindow.js  hubWindow.xhtml`

- [ ] **Step 5: Commit**

```bash
git add addon/content/hub/
git commit -m "✨ feat(hub): P1 Task 5 — Hub 窗口模板（xhtml + html + iframe js）"
```

---

## Task 6: index.tsx 路由分支

**Files:**
- Modify: `src/react/index.tsx` (line ~323 后，紧邻 `leadero-init` Chat 分支前)

- [ ] **Step 1: 在 `src/react/index.tsx` 顶部添加 HubRoot import**

找到现有 Dashboard import 区（约 line 1-30，如 `import { BrainDashboard } from ...`），追加：

```typescript
import { HubRoot } from './components/Hub/HubRoot';
```

- [ ] **Step 2: 在 onInit 路由（line ~323，`leadero-init` Chat 分支前）添加 Hub 分支**

在 `if (e.data?.type === 'leadero-init')` 之前插入：

```typescript
  // Hub 统一工作台
  if (e.data?.type === 'leadero-hub-init') {
    mountDashboard(root, store, cleanup, e, 'leadero-hub-init',
      <HubRoot />,
      getString('error-hub-render'));
    return;
  }
```

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit`
Expected: PASS（HubRoot 尚未创建会报错 → 先做 Task 7 创建 HubRoot 再验证，或本步暂跳过 tsc，Task 7 后统一验证）

> 注：HubRoot 在 Task 7 创建。本任务改路由后 tsc 会报 `Cannot find module './components/Hub/HubRoot'`，这是预期的（Task 7 补齐）。两个任务一起验证。

- [ ] **Step 4: Commit（与 Task 7 合并提交，或单独提交路由占位）**

本任务暂不单独 commit（依赖 HubRoot），与 Task 7 一起提交。

---

## Task 7: HubRoot + 子组件（TopTabs / Sidebar / MainArea / Placeholder）

**Files:**
- Create: `src/react/components/Hub/HubRoot.tsx`
- Create: `src/react/components/Hub/HubTopTabs.tsx`
- Create: `src/react/components/Hub/HubSidebar.tsx`
- Create: `src/react/components/Hub/HubMainArea.tsx`
- Create: `src/react/components/Hub/HubPlaceholder.tsx`

- [ ] **Step 1: 创建 `src/react/components/Hub/HubPlaceholder.tsx`**

```tsx
import { getString } from '../../locale';
import type { HubFunc } from './hubTypes';

const FUNC_NAMES: Record<HubFunc, string> = {
  graph: 'hub-tab-graph', search: 'hub-tab-search', research: 'hub-tab-research',
  tracking: 'hub-tab-tracking', chat: 'hub-tab-chat', stats: 'hub-tab-stats',
  settings: 'hub-tab-settings',
};

export function HubPlaceholder({ func }: { func: HubFunc }): React.ReactElement {
  const name = getString(FUNC_NAMES[func]);
  return (
    <div className="hub-placeholder">
      <h2 className="hub-placeholder-title">{name}</h2>
      <p className="hub-placeholder-desc">
        {getString('hub-placeholder-pending', { args: { name } })}
      </p>
    </div>
  );
}
```

> 注：`getString` 的 import 路径参考现有 Dashboard（如 `TrackingDashboard.tsx` 的 `getString` import）。若路径不同，调整。

- [ ] **Step 2: 创建 `src/react/components/Hub/HubTopTabs.tsx`**

```tsx
import { getString } from '../../locale';
import { HUB_TAB_ORDER } from './hubTypes';
import type { HubFunc } from './hubTypes';

const TAB_LABELS: Record<HubFunc, string> = {
  graph: 'hub-tab-graph', search: 'hub-tab-search', research: 'hub-tab-research',
  tracking: 'hub-tab-tracking', chat: 'hub-tab-chat', stats: 'hub-tab-stats',
  settings: 'hub-tab-settings',
};

export function HubTopTabs({
  active,
  onChange,
}: {
  active: HubFunc;
  onChange: (f: HubFunc) => void;
}): React.ReactElement {
  return (
    <div className="hub-functabs" role="tablist">
      {HUB_TAB_ORDER.map((f) => (
        <button
          key={f}
          className={`hub-functab${active === f ? ' active' : ''}`}
          role="tab"
          aria-selected={active === f}
          onClick={() => onChange(f)}
        >
          {getString(TAB_LABELS[f])}
        </button>
      ))}
      <div className="hub-functab-sep" />
      <button
        className={`hub-functab settings${active === 'settings' ? ' active' : ''}`}
        role="tab"
        aria-selected={active === 'settings'}
        onClick={() => onChange('settings')}
        aria-label={getString('hub-tab-settings')}
      >
        {getString('hub-tab-settings')}
      </button>
    </div>
  );
}
```

- [ ] **Step 3: 创建 `src/react/components/Hub/HubSidebar.tsx`**

```tsx
import { getString } from '../../locale';
import type { SidebarPane } from './hubTypes';

/**
 * 左栏自适应容器。P1：按 pane 渲染占位标题（topic/task/chat/track/settings）。
 * P2-P5 各 pane 接入真实内容（主题树/任务列表/会话列表/追踪项/设置分类）。
 * sidebar=null 时返回 null（主窗全宽）。
 */
export function HubSidebar({ pane }: { pane: SidebarPane }): React.ReactElement | null {
  if (pane === null) return null;

  const titleKey: Record<Exclude<SidebarPane, null>, string> = {
    topic: 'hub-sidebar-topic',
    task: 'hub-sidebar-task',
    chat: 'hub-sidebar-chat',
    track: 'hub-tab-tracking',
    settings: 'hub-sidebar-settings',
  };

  return (
    <aside className={`hub-sidebar hub-sidebar-pane-${pane}`}>
      <div className="sb-head"><h3>{getString(titleKey[pane])}</h3></div>
      <div className="sb-list hub-sidebar-placeholder">
        {/* P2-P5 接入真实列表内容 */}
        <p className="hub-sidebar-todo">{getString('hub-placeholder-pending', { args: { name: getString(titleKey[pane]) } })}</p>
      </div>
    </aside>
  );
}
```

- [ ] **Step 4: 创建 `src/react/components/Hub/HubMainArea.tsx`**

```tsx
import { getString } from '../../locale';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubPlaceholder } from './HubPlaceholder';

/**
 * 主窗：面包屑 + 工具条占位 + 内容区（P1 占位组件）。
 * P2-P5 内容区按 func 渲染对应 Dashboard。
 */
export function HubMainArea({ func }: { func: HubFunc }): React.ReactElement {
  const cfg = HUB_FUNCS[func];
  return (
    <main className="hub-main">
      <div className="hub-breadcrumb">
        <span className="crumb current">{getString(cfg.crumbKey)}</span>
        <span className="crumb-spacer" />
        {cfg.ctxPill && (
          <span className="hub-ctx-pill">{getString('hub-ctx-pill')}</span>
        )}
      </div>
      <div className="hub-toolbar hub-toolbar-placeholder" />
      <div className="hub-content">
        <HubPlaceholder func={func} />
      </div>
    </main>
  );
}
```

- [ ] **Step 5: 创建 `src/react/components/Hub/HubRoot.tsx`**

```tsx
import { useState } from 'react';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubTopTabs } from './HubTopTabs';
import { HubSidebar } from './HubSidebar';
import { HubMainArea } from './HubMainArea';

/**
 * Hub 根组件：顶部功能区 tab + 左栏自适应 + 主窗。
 * 状态：当前功能区 func。左栏 pane 与 ctxPill 由 HUB_FUNCS[func] 派生。
 */
export function HubRoot(): React.ReactElement {
  const [func, setFunc] = useState<HubFunc>('graph');
  const cfg = HUB_FUNCS[func];

  return (
    <div className="hub-window leadero-root">
      <div className="hub-titlebar">
        <span className="hub-brand">LeaDero<span className="hub-brand-sub">{getString('hub-title')}</span></span>
      </div>
      <HubTopTabs active={func} onChange={setFunc} />
      <div className={`hub-body${cfg.sidebar === null ? ' no-sidebar' : ''}`}>
        <HubSidebar pane={cfg.sidebar} />
        <HubMainArea func={func} />
      </div>
    </div>
  );
}

// getString 需在文件顶部 import（与子组件一致）
import { getString } from '../../locale';
```

> 注：`getString` import 放文件顶部（与其他组件一致），上面代码块末尾的 import 仅示意，实际写在文件顶部 import 区。

- [ ] **Step 6: 验证 tsc（含 Task 6 的路由）**

Run: `npx tsc --noEmit`
Expected: PASS（HubRoot + 路由都齐了）。若 `getString` 路径错，参考 `TrackingDashboard.tsx` 调整。

- [ ] **Step 7: Commit（Task 6 + 7 一起）**

```bash
git add src/react/index.tsx src/react/components/Hub/
git commit -m "✨ feat(hub): P1 Task 6-7 — index.tsx 路由 + HubRoot/TopTabs/Sidebar/MainArea/Placeholder"
```

---

## Task 8: Hub CSS（从 mockup 提取布局样式）

**Files:**
- Create: `addon/content/chat/react/leadero-hub.css`

- [ ] **Step 1: 从 `tmp/hub-mockup.html` 提取 Hub 布局 CSS**

打开 `tmp/hub-mockup.html`，提取 `<style>` 中 Hub 骨架相关的布局类到 `addon/content/chat/react/leadero-hub.css`。重点是骨架样式（各功能内容样式 P2-P5 再加）：

提取范围（mockup 中）：
- `.hub-window` `.hub-titlebar` `.hub-brand` `.hub-brand-sub`
- `.hub-functabs` `.hub-functab` `.hub-functab.active` `.hub-functab-sep` `.hub-functab.settings`
- `.hub-body` `.hub-body.no-sidebar`
- `.hub-sidebar` `.hub-sidebar.hidden` `.sb-head` `.sb-list`
- `.hub-main` `.hub-breadcrumb` `.crumb` `.hub-ctx-pill`
- `.hub-toolbar`（占位）
- `.hub-content`
- `.hub-placeholder` `.hub-placeholder-title` `.hub-placeholder-desc`
- `.hub-sidebar-placeholder` `.hub-sidebar-todo`

**全部颜色/间距/字号用 leadero token**（mockup 已用 `var(--xxx)`），不得硬编码 hex。token 来自 `leadero-tokens.css`（已存在）。

- [ ] **Step 2: 注册 CSS 到 reactBundle 加载链**

确认 `leadero-hub.css` 被 reactBundle 加载。打开现有 reactBundle 的 CSS 入口（如 `addon/content/chat/react/` 下的入口 css 或 `zotero-plugin` 配置），按现有模式（如 `leadero-tracking.css` 的加载方式）追加 `@import` 或打包入口。

> 参考：查 `leadero-tracking.css` 是如何被打包进 reactBundle 的（可能 `package.json` 的 zotero-plugin 配置 或 入口 css `@import`），照搬加 `leadero-hub.css`。

- [ ] **Step 3: 验证构建**

Run: `npm run build`（或 `npx zotero-plugin build`）
Expected: 构建成功，`build/addon/content/` 下含 `hub/hubWindow.xhtml` `hub/hub.html` `hub/hubWindow.js`，reactBundle 含 hub css。

- [ ] **Step 4: Commit**

```bash
git add addon/content/chat/react/leadero-hub.css <CSS 入口文件>
git commit -m "🎨 style(hub): P1 Task 8 — Hub 布局 CSS（从 mockup 提取，真实 token）"
```

---

## Task 9: 入口改造（菜单 + 快捷键）

**Files:**
- Modify: `src/modules/menuManager.ts` (line ~132-154 菜单项数组)
- Modify: `src/shortcuts/window.ts` (line ~13-66 handlers)
- Modify: `src/shortcuts/index.ts`（暴露 hubWindowManager）

- [ ] **Step 1: 在 `src/modules/menuManager.ts` 菜单项数组添加 open-hub**

找到 `const items: ToolsMenuItemDef[] = [`（约 line 132），在数组**最前**（open-chat 前或后）加：

```typescript
  { id: "open-hub", l10n: "tools-open-hub", action: "openHub" },
```

> 这样 Tools 菜单出现 "Open Hub" 项，点击触发 `hooks.onShortcuts("openHub")`。

- [ ] **Step 2: 在 `src/shortcuts/window.ts` 添加 openHub handler**

在 `windowShortcuts` 对象（line ~13）内，import `hubWindowManager` 后加：

```typescript
import { hubWindowManager } from '../ui/hub/HubWindowManager';

// 在 windowShortcuts 对象内：
  openHub: async (_ctx: ShortcutContext) => {
    await hubWindowManager.openHub();
  },
```

> 注：确认 `ShortcutContext` 是否需要把 hubWindowManager 放进 ctx。现有窗口（如 pipeline）是直接 import 单例（`pipelineWindowManager.openPipeline()`），照搬此模式。若 shortcuts 用 ctx 注入，则把 hubWindowManager 加到 ctx 构造。

- [ ] **Step 3: 在 `src/shortcuts/index.ts` 暴露 hubWindowManager（若需）**

打开 `src/shortcuts/index.ts`，参考其他 WindowManager（如 pipelineWindowManager）的导出/注入方式，加 hubWindowManager。若 shortcuts 直接 import（Step 2 已 import），则本步跳过。

- [ ] **Step 4: 验证 tsc + 构建**

Run: `npx tsc --noEmit && npm run build`
Expected: PASS + 构建成功

- [ ] **Step 5: Commit**

```bash
git add src/modules/menuManager.ts src/shortcuts/window.ts src/shortcuts/index.ts
git commit -m "✨ feat(hub): P1 Task 9 — 入口路由（Tools 菜单 + 快捷键 openHub）"
```

---

## Task 10: Zotero 实测验证

**Files:** 无（验证任务）

- [ ] **Step 1: 构建并安装到 Zotero**

Run: `npm run build` 然后 `zotero-plugin test`（或现有部署流程，参考 `memory/zotero-details.md` 构建部署章节）

- [ ] **Step 2: 在 Zotero 实测以下场景**

逐项验证（预期结果）：
1. Tools 菜单出现「Open Hub / 打开 Hub」项 → 点击 → **Hub 窗口打开**（1280×860）
2. Hub 窗口标题显示「Leadero Hub / Leadero 工作台」（i18n 生效）
3. 顶部 6 个功能区 tab + 设置图标按钮 → 点击切换 → **左栏随之切换**（图谱/追踪=topic、研究=task、对话=chat、设置=settings；搜索/统计=无左栏主窗全宽）
4. 主窗显示占位「{功能名} — 待后续阶段接入」
5. 面包屑「当前对象」pill：图谱/研究/对话显示，其他功能区隐藏
6. 暗色模式（系统切暗色）→ Hub 整体暗色，无白底/对比度问题
7. 再次点 Tools→Open Hub（已开）→ **前置已有窗口**（focus 保护）
8. 关 Hub 窗口 → 无报错、无 listener 泄漏（计数 `Uncaught (in promise)` 不递增）
9. 快捷键 openHub（若已绑定）→ 开 Hub

- [ ] **Step 3: 若有问题，修复后回到对应 Task 改**

- [ ] **Step 4: 最终 commit（如有修复）**

```bash
git add -A
git commit -m "🐛 fix(hub): P1 实测修复"
```

---

## Self-Review

**1. Spec 覆盖（spec §17 P1 vs 本 plan 任务）**
- 注册 leadero:hub + iframe + HubRoot → Task 3/4/5/6/7 ✓
- TopTabs + 自适应 Sidebar + MainArea 路由壳 → Task 7（HubRoot+TopTabs+Sidebar+MainArea）✓
- 左栏 4 pane 框架 → Task 7（HubSidebar，P1 占位，真实列表 P2-P5）✓
- 入口路由改造 → Task 9 ✓
- 各 Dashboard 原样挂入 → **范围细化**：P1 占位，Dashboard 接入留 P2-P5（Bridge 聚合复杂，单列）✓
- i18n → Task 1 ✓
- 暗色 → Task 8 CSS 用 token + Task 10 实测 ✓
- 响应式 → Task 8 CSS 含断点（mockup 提取）✓

**2. Placeholder 扫描**
- 无 TBD/TODO（HubSidebar/HubMainArea 的"P2-P5 接入"是显式范围说明，非 placeholder）
- Task 5 hubWindow.js / Task 8 CSS 入口 / Task 9 shortcuts ctx 注入：标了"参考现有文件调整"——这是因 leadero 现有模式需执行者核对实际 API，非 plan placeholder，但执行者必须先读参考文件

**3. 类型一致性**
- `HubFunc` / `SidebarPane` / `FuncConfig` / `HUB_FUNCS` 在 hubTypes 定义，Task 7 各组件 import 使用一致 ✓
- `hubRequest` / `HubWindowBridge` / `hubWindowManager` 命名一致 ✓
- init 消息 `leadero-hub-init` / ready `leadero-hub-ready` / windowtype `leadero:hub` 全程一致 ✓

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-07-leadero-hub-p1-skeleton.md`. Two execution options:

**1. Subagent-Driven (recommended)** — 每个 Task 派新子 agent 实施 + 两阶段审核（implementer → reviewer），任务间 checkpoint

**2. Inline Execution** — 本会话内按 executing-plans 批量执行 + checkpoint

**Which approach?**

> 注：Task 5（hubWindow.js）/ Task 8（CSS 入口）/ Task 9（shortcuts ctx）需执行者读 leadero 现有对应文件（trackingWindow.js / reactBundle CSS 入口 / shortcuts index）核对实际 API 后填写——这些是"按现有模式套"的步骤，执行者必须有读现有代码的意识。

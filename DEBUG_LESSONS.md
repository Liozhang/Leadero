# Zotero Claw 调试经验总结

## 2026-03-31 关键问题与解决方案

### 1. `console is not defined` 错误

**问题**: Zotero 的 SpiderMonkey 引擎中 `console` 对象不存在

**根本原因**:
- `zotero-plugin-toolkit` 库代码包含 `console.error(e)` 和 `window.console.log(e)` 调用
- 构建工具会将这些调用打包到最终输出中

**解决方案**:
1. 创建构建后脚本 `scripts/fix-console.js`，使用字符串替换：
   - `window$1.console.log(e)` → `Zotero.debug(String(e))`
   - `console.error(e)` → `Zotero.logError(e)`
2. 在 `package.json` 的 build 脚本中添加执行该脚本
3. 添加 console polyfill 作为 banner（防止第三方库问题）

**关键文件**:
- `scripts/fix-console.js`
- `zotero-plugin.config.ts` (banner 配置)
- `package.json` (build 脚本)

### 2. 插件变量引用错误

**问题**: 插件无法初始化，没有任何日志输出

**根本原因**:
- `src/index.ts:14` 使用了不存在的 `addon` 变量
- `src/hooks.ts` 多处直接使用 `addon.` 而非 `_globalThis.addon.`

**解决方案**:
```typescript
// 错误 (src/index.ts:14)
Zotero[config.addonInstance] = addon;

// 正确
Zotero[config.addonInstance] = _globalThis.addon;
```

```bash
# 全局替换 hooks.ts 中的 addon.
sed -i 's/\baddon\./_globalThis.addon./g' src/hooks.ts
```

**教训**: 在 Zotero 插件中，所有全局访问必须通过 `_globalThis`

### 3. HTML 元素被 XUL 安全机制移除

**问题**: Console 显示 "Removing unsafe node" 和 "Flattening unsafe node"
- 按钮、输入框、下拉菜单被移除
- SVG 的 xmlns 属性被移除

**根本原因**:
- 使用 `openDialog` 打开的窗口被当作 XUL 文档
- 动态注入的 HTML 元素在 XUL 文档中会被安全检查

**解决方案**:
1. 改用 `window.open` 替代 `openDialog`
2. 使用 DOMParser + importNode 注入 HTML，保留命名空间：
```typescript
const parser = new DOMParser();
const parsedDoc = parser.parseFromString(htmlString, "text/html");
const wrapper = parsedDoc.getElementById("wrapper");
for (const child of wrapper.children) {
  const imported = document.importNode(child, true);
  container.appendChild(imported);
}
```

### 4. 工具栏图标路径错误

**问题**: `Missing chrome or resource URL: chrome://zotero/skin/16/universal/sparkle.svg`

**解决方案**: 使用插件内图标而非 Zotero chrome 资源
```typescript
btn.setAttribute("style", "list-style-image: url('chrome://zoteroclaw/content/icons/icon.svg')");
```

### 5. MCP 支持暂时移除

**原因**: 简化插件，专注核心功能

**修改**:
- 注释掉 `src/hooks.ts` 中 MCP 相关导入和初始化
- 注释掉 `src/modules/preferenceScript.ts` 中 MCP UI 更新
- 注释掉 `addon/prefs.js` 中 MCP 设置

## 构建和部署流程

### 标准重建流程
```bash
# 1. 修改代码后重建
npm run build

# 2. 复制到插件目录
cp -r .scaffold/build/addon/* "$ZOTERO_PROFILE/extensions/zoteroclaw@claw.dev/"

# 3. 重启 Zotero
taskkill //F //IM zotero.exe
start "" "D:/zotero8/zotero.exe"
```

### 调试技巧
1. **带控制台启动**: `zotero.exe -jsconsole`
2. **检查插件状态**: `extensions.json` 中的 `"active": true`
3. **查看构建输出**: `.scaffold/build/addon/content/scripts/zoteroclaw.js`

## 常见错误模式

| 错误 | 原因 | 解决 |
|------|------|------|
| `console is not defined` | 库代码使用 console | 构建后脚本替换 |
| 插件无任何日志 | 变量未定义 | 使用 `_globalThis.xxx` |
| HTML 元素被移除 | XUL 文档安全检查 | DOMParser + importNode |
| 图标不显示 | Zotero 资源不存在 | 使用插件内资源 |

## 关键文件依赖关系

```
index.ts (设置 Zotero.ZoteroClaw = _globalThis.addon)
  ↓
hooks.ts (使用 _globalThis.addon)
  ↓
ChatWindowManager.ts → ChatWindow.ts
  ↓
chatWindow.html (加载容器)
  ↓
buildHTML() → DOMParser → importNode (注入内容)
```

### 6. 内联样式破坏主题系统

**问题**: Chat 窗口样式硬编码，暗色模式失效

**根本原因**:
- `buildHTML()` 中的元素使用了大量内联样式（如 `style="background:#fff"`）
- 内联样式优先级最高，覆盖了 CSS 类和 CSS 变量
- 硬编码颜色值绕过了主题系统（如 `var(--chat-primary)`）

**解决方案**:
1. 移除所有装饰性内联样式，保留功能性样式（如 `display:none`）
2. 依赖 `chatWindow.css` 中已定义的 CSS 类
3. 让 CSS 变量控制颜色，支持明/暗主题切换

**修改示例**:
```html
<!-- 错误: 内联样式覆盖 CSS -->
<button style="background:#fff;border:1px solid #ccc;color:#0066cc;">Send</button>

<!-- 正确: 依赖 CSS 类和变量 -->
<button class="send-btn">Send</button>
```

**关键修改**:
- `src/ui/chat/ChatWindow.ts` `buildHTML()` - 移除所有装饰性内联样式
- `updateState()` - 修复状态类应用逻辑

## 待解决的样式问题

- [x] ~~Chat 窗口按钮样式优化~~ (已修复 - 移除内联样式)
- [x] ~~主题色彩一致性~~ (已修复 - 使用 CSS 变量)
- [ ] 侧边栏布局调整
- [ ] 响应式布局

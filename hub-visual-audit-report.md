# Hub 窗口视觉审计报告

**审计时间**: 2026-08-04  
**范围**: 44+ 源文件全覆盖  
**方法**: 直接逐文件审查（subagent 方案在 earlier iteration 及本次重试均被拒绝，以直接审查替代）  

---

## 审计覆盖

### Layer 1 — Token 系统
- `addon/content/chat/react/leadero-tokens.css` (711 lines)
- `addon/content/chat/react/leadero-theme-fallback.css` (99 lines)
- 覆盖：L1 Primitives、L2 Semantic、L3 Component、Dark Mode、Fallback

### Layer 2 — 窗口 Shell 与布局
- `addon/content/chat/react/leadero-hub.css` (3291 lines)
- `addon/content/chat/react/leadero-layout.css` (180 lines)
- `src/react/components/Hub/HubRoot.tsx`
- 覆盖：全屏、grid 侧边栏、响应式、XUL 重置、滚动条

### Layer 3 — 侧边导航与顶栏
- `addon/content/chat/react/leadero-hub-sidenav.css` (296 lines)
- `src/react/components/Hub/HubSideNav.tsx`
- `src/react/components/Hub/HubTopBar.tsx`

### Layer 4 — Home 与 Command Palette
- `addon/content/chat/react/leadero-hub-home.css` (508 lines)
- `src/react/components/Hub/HomePane.tsx`
- `src/react/components/Hub/CommandPalette.tsx`

### Layer 5 — 8 个功能 Pane
- GraphPane, SearchPane, ResearchPane, BrainPane, FollowingPane, StatsPane, ChatDashboard, CronManagerPanel

### Layer 6 — Settings 系统
- `src/react/components/Hub/SettingsPane.tsx`
- 25 个 Settings Section TSX
- `src/react/components/Hub/settings/PrefFields.tsx`
- `leadero-hub.css` settings 段

### Layer 7 — 共享组件与辅助样式
- `addon/content/chat/react/leadero-shared.css` (1341 lines)
- `addon/content/chat/react/leadero-sidebar.css` (895 lines)
- `addon/content/chat/react/leadero-markdown.css` (317 lines)

---

## 发现项

### P1 — 高优先级

**P1-1: OpenDataLoaderPdfSection 按钮无 CSS 定义**  
- 文件: `src/react/components/Hub/settings/OpenDataLoaderPdfSection.tsx`
- 问题: 使用 `hub-settings-form-button`、`hub-settings-form-button--ghost`、`.hub-settings-java-runtime-actions`，`leadero-hub.css` 中无对应定义
- 影响: `all: revert` 后呈浏览器默认样式，视觉不一致
- 建议: 在 `leadero-hub.css` 补充 button 变体样式，或复用现有 `.hub-settings-action-btn`

**P1-2: 硬编码白色**  
- 文件: `addon/content/chat/react/leadero-hub.css:229`
- 问题: `#fff` 用于 graph scope preset active state
- 影响: 暗色模式下可能不一致
- 建议: 改为 `var(--fill-primary-bg)`

### P2 — 中优先级

**P2-1: Graph pane 三列布局缺少 overflow 策略文档化注释**  
- 文件: `addon/content/chat/react/leadero-hub.css` Graph pane 段
- 问题: 三列布局未明确 overflow 策略，后续维护者可能误加 `overflow:auto` 破坏布局
- 建议: 补充注释文档化预期行为

**P2-2: Pagination disabled 态缺少显式 cursor**  
- 文件: `addon/content/chat/react/leadero-shared.css` Pagination 段
- 问题: disabled 态依赖浏览器默认 `cursor`，未显式声明 `cursor: not-allowed`
- 建议: 补充 `cursor: not-allowed`

---

## 审计结论

Hub 窗口整体视觉呈现健康，CSS 架构完整，Token 系统覆盖充分，7 层结构清晰。发现 4 项具体问题（2 P1 + 2 P2），均有明确修复路径。无 P0 级问题。

# Hub 重设计 · 全量组件需求清单（redesign-component-inventory）

> **定位**：重设计（docs/redesign-prototype.html）的组件覆盖契约——**2026-08-22 快照**。来源 = 对
> `src/react/components/ui/`（原语层）与 Hub 全部 13 个功能区（页面层）的双路全量挖掘
> （2026-08-22，用户裁决「必须更加细致挖掘出所有需要的组件」）。
>
> **时效注记（2026-08-25）**：本表写作后原型已大幅演进（六真机页回写、画廊 11 节、
> token 同步链与圆角/字号/间距三步立法），且真机约 46 组件不在原型 kit 页（四家族 +
> 孤立原语；缺口清单与「选择性回填 8~10 代表形态」建议见记忆 hub-component-gap-audit，
> 用户尚未裁决）。本表仍可作「原型应覆盖什么」的基线契约，但**逐行现状以原型与真机画廊
> 本体为准**，与本表冲突时勿以本表为准。
>
> **用法**：原型「组件库」页逐节对照本表；实施阶段以本表为验收清单——任何原型未覆盖
> 的行不得进入真代码。挖掘方法：目录全读 + 消费面 grep 复核。
>
> 墓碑（确认已死，不进重设计）：TintedIcon、SettingsSearch、RadioGroup、Chip、
> Breadcrumb、Donut、accordion、alert-dialog、popover（独立组件）、label。

## 一、触发类

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| Button 变体 | default 黑实心（全页唯一）/ outline / ghost / danger-ghost / destructive 红 / link / secondary(=ghost 兼容槽) | 36 文件，最广泛 | 组件库 §1 |
| Button 尺寸 | 30 默认 / 26 紧凑（行内动作）/ icon 28 / icon 24 | 全站 | 组件库 §1 |
| Button 状态 | loading（spinner 内嵌）/ disabled / aria-invalid | ModelDialog、导入、备份 | 组件库 §1 |
| ConfirmButton | 两步确认（现走 ConfirmDialog）；danger tone | TaskCard/CompletedResearch/lit/Cron 删除 ×5 | §1 + 浮层 2 |
| 图标按钮 | ghost / 选中态（黑底白图标）/ tooltip 属性 | 图谱工具行、结果卡动作 | §1 |

## 二、输入类

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| Input | 32px 边框透明 + focus 黑边 | 15 文件 | §2 |
| Textarea | 自增高 + focus-within 编排器壳 | 6 文件（研究表单、讨论输入） | §2 + §7 |
| NumberField | 28px 紧凑数字 + min/max + blur 提交 | 5 文件 | §2 |
| SearchInput | 前置图标 × 三档 26/32/40 | 5 文件（筛选关键词/作者/锚点） | §2 |
| Slider + 读数 | 原生 range 单色化 + 右轨 tabular 值 | 图谱筛选 ×4（节点/深度/置信度/共现） | §2 + 筛选弹窗 |
| TagInput | 边框 chip + 行内输入 + 回车加 | 研究关键词 | §2 |
| ApiKeyInput | 掩码 ••••尾4 / 眼睛 / 复制 ✓ / saving-saved | ApiKeys、ModelDialog、QuickStart | §2 |
| mono 输入 | cron 表达式 | CronManager | §2 + §6 行 |
| 校验红字 / SaveMark | 行内 err-hint / 绿勾已保存 1.2s | 表单族 | §2 |
| 年份区间 | 数字 — 数字 + 预设 | 图谱筛选 | §2 + 筛选弹窗 |
| kbd 键帽 | mono 边框小chip | 命令面板脚、快捷键行 | §5 + §6 |

## 三、选择类

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| 二选一/多段单选 | ToggleGroup filter = 无边 chip 组互斥（法定形态，RadioGroup 墓碑） | 8 文件 | §3 |
| 多选 chip 组 | 同形态多值并开 | 图谱筛选条目/类型/层级 | §3 + 筛选弹窗 |
| Checkbox | 15px 方形 4px 圆角 · 三态（开/半选/关） | Backup 分组、讨论参与者、批量导入、提取集合 | §3 |
| 勾选列表行 | checkbox + 头像/两行文字行 | DiscussionSetup、ExtractionPanel、结果批选 | §3 |
| Select 下拉 | 边框触发器 + chevron + 菜单 ✓ 选中 | 9 文件 | §3 |
| 色点 chip | 数据色只在点（知识类型 6 色 / 层级 L1-L5 灰→蓝） | 图谱、Brain 概念 | §3 + 筛选弹窗 |
| Switch 开关 | 圆轨黑滑块（即时生效，≠Checkbox 语义） | 14 文件 | 关注页 + §3 |
| 分段器（有底） | pill 容器 = 页级视图切换（Stats/Profile、年/月） | Usage、ExtractionPanel | §3 |

## 四、反馈类

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| Banner | 语义 tint 横幅 + 重试 + 关闭（error/warn/info） | 10+ 文件 | §4 |
| Toast | 右下浮层卡 + 4px 色左边线 × 4 tones + 动作钮 | 27 文件 | §4 |
| EmptyState | 去盒：图标+标题+描述+动作 | 24 文件 | §4 |
| LoadingState | 行内（spinner+文字）/ 区域居中 | 9 文件 | §4 |
| ErrorState | 虚线红框（唯一 dashed 例外） | Readiness、图谱 | §4 |
| Progress bar | 4px 轨道黑填充 | 提取、写作阶段 | §4 |
| 百分比行 | spinner + 文字 + tabular % | 备份、提取、重复扫描 | §4 |
| Spinner | 环形，尺寸 11/14/16 | 14 文件 | 全页 |
| OrbitRings/Globe | 装饰加载（讨论 convening / chat hero） | Discussion、chat | 原型未演示（chat 专属，随讨论页原型补） |

## 五、浮层类（阴影唯一合法层）

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| Dialog 解剖 | 遮罩 50% + 头（题+✕）+ 滚动体 + 脚（左取消/右主） | 7 文件 | 浮层 1/2 |
| **筛选弹窗** | 双区制（数据范围重取数 / 显示过滤客户端）+ 分隔线 + 滑杆 + 多选 chip + 年份区间 + 开关行 + 底部实时计数「N / M 节点」 | GraphFilterDialog 1005 行全解剖 | **浮层 1（可交互）** |
| 确认对话框 | 小尺寸 + ghost 取消 + 红/黑确认 | 12 文件 | 浮层 2 |
| 命令面板 | 顶部输入 + 分组 overline + 36px 行 + 2px 红左条聚焦 + kbd 脚 | ⌘K 全局 | 浮层 3（⌘K 可开） |
| Tooltip | 深底白字 hover | 38 处（Button tooltip 属性） | §5 |
| 下拉菜单 | ⋯ 菜单 + danger 项 + 分隔线 | GraphPane、图谱行 | §5 |
| 表单弹窗 | ModelDialog/AddTracker/DiscussionSetup（字段栈 + footer） | 三处 | 浮层 1 结构同构 |
| 快捷键捕获弹窗 | 大号实时键组合 + 保存禁用态 | ShortcutsSection | 未演示（ niche，实施时按 Dialog 解剖） |

## 六、数据展示类

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| 表格 | overline 表头 + 行分割线 + 数字右对齐 tabular + hover | 模型维度、覆盖矩阵、anatomy | §6 |
| 数据大字 | 28px/600 tabular + 周增量 | Home/Brain/Usage | 首页（原有） |
| 堆叠条行 | 纯 CSS 分段条 + 图例点 | 用量分解 ×4 维度 | §6 |
| 热图 | 4 档强度 + 双系列 135° 对切 + 选色圆点（roving） | Usage 年/月 | §6 |
| 雷达图 | 手写 SVG 多边形 | Profile 画像 | 未演示（实施时照 radar 常量） |
| 子任务行 | ✓/spinner/○ + 时长右轨 | SubtaskList、阶段卡 | §6 |
| 阶段流程链 | 36px 圆 + 连接线 + 完成实心/激活聚焦 | ActiveResearch FlowCard | §6 |
| 任务卡 | 状态点/spinner + 方法标签 + 阶段文字 + 时间 | ResearchTaskList | §6 |
| 审批卡 | 边框卡 + 倒计时 tabular + mono 参数 + 三按钮 | DiscussionPanel | §6 |
| 引擎状态条 | spinner=忙/色点=态 + 名称 + 计数耗时 | 文献搜索 | §6 |
| 状态点+文字 | hub-status 单源类（ok/warn/danger/info/brand） | 全站 | 全页 |
| 等级/类型 chip | 色点 + 11px 文字 | Brain 概念 | §3 |
| 方法标签 | 2 字母（DR/LS/CT/GA）+ tooltip 全名 | TaskCard | §6 |
| 分页条 | outline 前后 + n/m tabular | Brain 概念 | §6 |
| cron 行 | 开关 + 名称 + mono 表达式 + ghost 编辑/删除 | CronManager | §6 |
| 快捷键行 | 标签 | kbd | Edit | ShortcutsSection | §6 |
| 结果行 | 标题（查询高亮）+ tag 行 + 衬线摘要 + ghost 动作 | 文献搜索 | 搜索页（原有） |
| Quartile 徽标 | Q1-Q4 蓝透明阶梯 | 外部结果卡 | 未演示（随搜索页细化） |
| 图谱画布/图例/缩放簇 | SVG 画布 + 线型图例 + 悬停缩放钮 | GraphPane | 未演示（数据可视化，随图谱页原型补） |

## 六点五、内容渲染 · 工具输出 · Markdown 富块（2026-08-26 画廊回写）

对应原型 kit 第十节（2026-08-25 内容渲染批）。全部挂真实组件入画
（gallery/GalleryContentRendering.tsx）：

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| Diff 视图 | replace 双列红绿 / update 行级 del+add + 行号 | AgentRun 工具调用 | §10 .diff |
| 代码块 | 语言标签 + 复制 + 20 行折叠 | Markdown CodeBlock | §10 .codebox |
| 代码输出 | stdout mono 块 | CodeResultDisplay | §10 .codebox |
| PDF 节选 | 标题 + 页数 + mono 文本 + 截断展开 | PdfExcerptDisplay | §10 .pdfx |
| 论文图网格 | 缩略卡 + Fig 标签 + 页码 + 放大 | PaperImagesDisplay | §10 .imggrid |
| 图像结果 | SVG data-url 渲染 + Open/Save | ImageResultDisplay | §10 .imgcard |
| 附件 chip | 图缩略 / Zotero 条目 / 文件 chip + 移除钮 | AttachmentPreview | §10 .atch |
| 拖放层 | 虚线框 + 类型图标 + 计数 | DragDropOverlay | §10 .dropzone |
| 地球 spinner | 双层渐变大陆 + 轨道环 | GlobeSpinner | §10 .globe |
| 活图容器 | mermaid/svg 渲染位 + 灰底画布 | MermaidBlock | §10 .dgm（画廊不挂：mermaid 运行时按需注入，静态陈列无法承载异步渲染，形态锚点以原型为准） |

## 七、结构 · 导航 · 讨论室

| 组件/形态 | 具体形式 | Hub 消费面 | 原型演示 |
|---|---|---|---|
| Tab underline | 底 2px 指示条 + 图标 + 计数（文档 tab 唯一制式） | CompletedResearch、Usage | §7 |
| 分节框架 | overline + 计数右轨 + 右动作 + 规则线 | 全站 | 全页（原有） |
| 行制 | flush 44px + 行分割线 + 2px 红选中条 | 全站 | 全页（原有） |
| 可折叠分节 | provider 盒头点击折叠 + chevron 旋转 | AiModels、图谱分组 | §7 + 设置页 |
| 右栏面板 | 2px 左缘 + 标签开关行 + 发言指示条（2px 全高色条） | DiscussionPanel、DetailPanel | §7 |
| 输入编排器 | focus-within 边框 + 无边 textarea + 锚点 chip + 发送 | QuickStartHero、Interject | §7 |
| 锚点 chip | 衬线截断标题 + ghost 清除 | 讨论锚点 ×3 处 | §7 |
| 消息形态 | 参与者=头像+名+轮次+衬线正文；用户=右对齐灰气泡；系统=居中斜体 | DiscussionMessageList | §7 |
| 回底 FAB | 圆形例外（画布浮层词汇）+ shadow | 消息流 | §7 |
| 头像 | 透明方角首字母 28/20 | 关注、讨论 | 全页 |
| 侧栏 lean 导航 | overline 分组 + 品牌红激活 | HubShell | 侧栏（原有） |
| 图标视图切换 | 卡片/列表 icon 单选 | Brain 概念 | §1 |
| 右侧详情浮板 | 画布上 absolute DetailPanel + ⋯ 菜单 | GraphPane | 未演示（随图谱页原型补） |

## 覆盖缺口（2026-08-24 对齐批后状态）

原型组件库已九类全陈列。**真机画廊（HubGalleryPane）口径修正**：此前本节结论
「仍未演示的仅剩 2 条」是**原型侧**口径——画廊侧当时实际缺 §6 十六件中的 13 件、
§7/§8/§9 三节整体缺席（约 30 形态）。2026-08-24 对齐批已全量补齐：

- §6 数据展示：热图/堆叠条/子任务行/流程链/任务卡/审批卡（ApprovalCard 自
  DiscussionPanel 抽出为独立组件）/引擎条/分页/cron 行/快捷键行/Quartile/图例/
  缩放簇/雷达 SVG/头像组/**骨架行** 全部入画；
- §7 结构·讨论室：Tab 图标+计数、右栏面板发言指示条、composer 锚点 chip、fab、
  消息双形态（形态原语 demo，不改真机讨论室页面）；
- §8 侧边栏：outline 变体/激活指示条/nav-badge/icon-rail 等形复刻；
- §9 设置表单族：PrefFields 六件套行制式解剖 + RestartHint。
  ⚠ 六件套本体是 pref 绑定真件，画廊用同款 `.hub-settings-form-row` 制式 +
  真实 ui 原语复刻（零副作用），见 gallery/GalleryPrefForms.tsx 头注。
- **设置域组合件收官（v1.60/61 后）**：Provider 卡全形态解剖（真实 hub-provider-*
  立法类 + 受控 ApiKeyInput，删除钮悬停显影由 CSS 法条自动生效）；QuickStartWizard
  向导等形复刻（真实组件发 RPC 不可挂载）；ModelDialog 表单弹窗解剖（含 v1.61 去盒后
  caps 区：通栏透明底 + 行线分隔 + overline 制式标题 + 4 能力可编辑 Toggle）。
  两组合件均零副作用（本地受控 state，无 pref 写入/RPC）。

仍未演示的仅剩：

1. **图谱画布本体**（SVG 力导渲染）——数据可视化渲染件非控件，图例/缩放簇/详情浮板形态已陈列，画布随图谱页原型补。
2. **GlobeSpinner**（chat 域 hero 加载）——chat 专属，随 chat 域重设计批。

另：SearchInput 尺寸阶梯文档值勘误 26/32/40 → 实码 **28**(h-7)**/32/40**。

---
*2026-08-22 · 双路挖掘（ui/ 原语层 + 13 功能区页面层）· 主 agent 复核合并。
2026-08-24 · 对齐批修订画廊覆盖口径并补齐 §6–§9。*

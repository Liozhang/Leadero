# Leadero §22 布局契约合规审计（2026-08-21）

> 审计对象：spec v1.35 新 §22 布局契约四节（钳制常量 / 页面解剖 / 滚动所有权 / 层叠阶梯）。
> 基线：HEAD = 4317310f；工作树含并行会话 WIP（讨论室功能 + CSS 令牌化清扫），涉 WIP 处单独标注。
> 法定执行点：`check-spacing-conventions.cjs` RULE 3（§22.1）。

## 结论总表

| 节 | 判定 | 要点 |
|----|------|------|
| §22.1 钳制常量 | ✅ HEAD 合规 | RULE 3 在 HEAD 0 违规；tokens.css Layer 3 登记表与 spec 一致（6 常量）；存量 ~30 处 >32px 字面值 = 待登记候选（触点迁移，合法） |
| §22.2 页面解剖 | ⚠️ 一缺一漏 | Brain 6 tab 家族一致 ✅；7/8 页有页头 ✅；**Graph 页无页头**（§17-B13 待裁决）；**ui/SectionHeader 漏登记附录 A**（本审计已补） |
| §22.3 滚动所有权 | ✅ 全合规 | 8 pane 滚动属主均可指认（或 canvas 页无滚动）；min-height:0 高度链 45 CSS + 14 TSX 已制度化；嵌套滚动均属豁免类 |
| §22.4 层叠阶梯 | ✅ 登记准确 | B11 两处 CSS 裸值、B12 五处 TSX Tailwind z 类与实测完全吻合；var(--z-*) 消费面健康 |

## §22.1 钳制常量

- **守卫**：RULE 3（钳制属性消费 step>8 的 `--space-*` 即红）。HEAD 严格验证 0 违规；工作树 24 行红全部来自并行 WIP（`--space-9/10/11/12` 入 min/max 属性），与 check-tokens 的未定义报错互证。
- **登记表一致性**：tokens.css Layer 3 实值（--row-height-md/sm、--detail-aside-width、--discussion-panel-width、--stage-circle-md/sm）与 spec §22.1 登记表逐一相符。
- **触控小钳制存量**：≤32px 的 `--space-4/6/7` 钳制（28px 点击目标等）合法，无需动作。

### 钳制候选清单（HEAD >32px 字面值，按触点迁移，禁再造 --space-* 别名）

| 位置 | 值 | 语境 | 建议归宿 |
|------|----|------|----------|
| hub.css 744/844/1007/3169 | min-height: 48px | tracking-event/entity/cron 行高 | **--row-height-md（已登记，数值重复，最优先）** |
| hub.css 2869 | min-height: 64px | （WIP 曾以 --space-16 错收） | 语义常量（api-key 避让类） |
| hub.css 2101 | min-height: 32px | — | ≤32px 可改 --space-8 |
| hub.css 2122 / 3195 | max-width: 420px | 提示卡 / wizard 字段 | 语义常量 |
| hub.css 2774 | min-width: 140px | — | 语义常量 |
| hub.css 2843/2844 | min/max: 360/480px | — | 语义常量 |
| hub.css 2914 / 3045 | max-height 360px / min-height 300px | — | 语义常量 |
| hub.css 2958/2959 | min/max: 320/560px | — | 语义常量（320 与 --discussion-panel-width 同值不同义，勿共用） |
| layout.css 240 / 350 | max-height: 200px | 下拉/面板 | 语义常量或 --empty-state-min |
| layout.css 681/690/948 | min-height: 200px | 空态/占位 | **建议新登记 --empty-state-min: 200px（三处同值）** |
| components.css 189/273 | min-width: 200px; max-width: 280px | — | 语义常量 |
| components.css 246/263/671 | max-width: 120/160/180px | 名称截断类 | 语义常量（--name-max 族） |
| components.css 334/335/421/558/559 | 88/200/100/220/280px | — | 语义常量 |
| research-dash 356 | max-width: 800px | 报告阅读列 | 语义常量（--report-max-width） |

（断点 `@media (max-width: 1024/768px)` 属 §13.6/§20.1 辖域，不入本清单。）

- **WIP 注意项**：`--space-1-25: 5px` 在 tokens.css 被放进 line-height 区块（应归 spacing 区块）；`--space-9/12` 与 --row-height-sm/md 数值重复（§22.1 反面判例）。

## §22.2 页面解剖

| 页/家族 | 页头 | 判定 |
|---------|------|------|
| Home / Search / Following / Stats / Discuss(WIP) | PageHeader h1+副标题 | ✅ |
| Brain 6 tab（Overview/Concepts/Anatomy/Insights/Gaps/Lens） | PageHeader titleAs=h2 家族一致 | ✅（V5 裁决已成法） |
| Settings 26 区块 | SettingsSectionHeader（§15，§13.2 容器形态） | ✅ 合法平行体系 |
| **Graph** | **无（仅 hub-graph-layers 工具行）** | ❌ §17-B13 待裁决：A. 补 PageHeader 与七页一致 / B. 登记例外保画布垂直空间 |

- **本审计已补**：ui/SectionHeader 登记附录 A ui 行（V 批新建时漏登记，违反附录 A「新增必须登记」条款）。
- **本审计已补**：§22.2 增设「SectionHeader 两版分工」注——ui/SectionHeader（通用分区）vs settings/SettingsSectionHeader（settings 视图头），合并属零收益翻新（A13）不做。
- 占位与 body 同层：未发现违规包裹。

## §22.3 滚动所有权

| pane | 滚动属主 | 判定 |
|------|----------|------|
| Search | .hub-search-slot | ✅（§18 契约条目） |
| Following | .hub-following-body | ✅ 唯一 |
| Settings | .hub-settings-content | ✅ 唯一 |
| Brain | .leadero-brain-content | ✅ |
| Stats | .usage-dashboard（usage.css:23） | ✅ 唯一（136 行 overflow-x 属热图豁免） |
| Home | HomePane tsx 行内（HomePane.tsx:406） | ✅（§18.1 已注明脱离 CSS 守卫） |
| Discuss(WIP) | 左 .discussion-message-list / 右栏各自一 | ✅ min-h-0 链完整，模范实现 |
| Graph | 无滚动（canvas fit） | ✅ 合法 |

高度链：`min-height: 0` CSS 45 处 + Hub TSX `min-h-0` 14 处；hub.css:636 注释「模式同 hub-graph-pane / hub-research-pane」表明该修复模式已制度化。嵌套滚动均属三豁免类（下拉、translate 源文本 15vh、代码块）。

## §22.4 层叠阶梯

- B11（CSS 裸值 2 处）实测吻合：research-dash.css:1208 `z-index: 50`（与 --z-setup: 50 撞档，应迁 --z-layout/--z-dropdown）、hub.css:1097 `z-index: 1`（≡ --z-base）。
- B12（TSX Tailwind z 类 5 处）实测吻合：DiscussionMessageList.tsx:147 `z-10`（WIP 新增，落地时顺带迁移最佳）、avatar.tsx:68 `z-10`、SearchInput.tsx:55 `z-10`、sidebar.tsx:266 `z-10`、sidebar.tsx:331 `z-20`。
- var(--z-*) 消费：brain/components/hub 等多文件广泛使用，阶梯语义与 §22.4 表一致。

## 处置与回写记录（本审计落盘）

1. spec 附录 A：ui 行补登记 SectionHeader（漏登记修复）。
2. spec §22.2：增设 SectionHeader 两版分工注。
3. spec §17-B13：登记 Graph 页头缺失（待裁决）。
4. 计划文档 §10.3：注记补指向本审计文档（完整候选清单）。
5. 未做（待裁决/触点）：B13 二选一、候选清单逐项迁移、B11/B12 迁移。

## 后记（同日补充）

**B13 已裁决并执行**：用户裁决「**所有页都不需要 pageheader**」——超出 A/B 二选一，直接升为通例：Hub 页一律不设页头，PageHeader 组件与 12 处消费全数退役（spec v1.36 页头退役批，§22.2 改三段式）。上表 §22.2 节的「Graph 无页头」从偏差变为通例基准；「7/8 页有页头 ✅」行作废。

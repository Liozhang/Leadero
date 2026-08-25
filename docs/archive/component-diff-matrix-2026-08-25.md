# 组件差异矩阵：原型组件库 vs 真实 Hub（2026-08-25 晚间复核 + 裁决版）

**阅读方式：** 每一行 = 一个存在样式差异的组件。本版为**当日二次复核**——早版矩阵的
P0（Dialog/Banner/Toast 2px vs 10px 等）已被压平红线（`--radius-sm/md/lg/xl` 全档=2px、
`--radius-btn`=8px）、filter chip 立法批、单色制（`--primary`=近黑=`--ink`）消解，故全部重核。

**裁决记录（用户逐项拍板，①—⑭ 一律「以原型为准」；⑮ 为 08-25 深夜追加裁决）：**

## 已对齐（无需再裁）

| 组件 | 依据 |
|---|---|
| Dialog / Banner / Toast 圆角 | 压平后三处均 2px = 原型 |
| ToggleGroup filter chip | 无盒容器 + 24px chip + 12px 字 + 8px 圆角 + 描边 + 黑底白字选中 = 原型 `.chip`（default 盒装变体仅画廊演示用） |
| Switch | 32×18.4 轨 / 16 滑块 / 平移 14 / 选中近黑 |
| Checkbox | 16px 盒 + 4px 圆角 + 近黑选中底 |
| Tabs (underline) | 14px 字 + 2px 底线（原型已更新为 14px） |
| Input / Textarea / Button 默认 / Avatar 默认 / Badge / kbd | 尺寸圆角字号一致 |
| CommandPalette | 12vh 顶部 + 36px 行 + 品牌红左条聚焦 + kbd 页脚 |
| Select 触发器高度 / NumberField 32 | 已有分界立法（对话框/表单=32、行内=28），不重复裁 |

## 差异 → 裁决（全部「以原型为准」，待实施）

| # | 组件 | 原型（标准） | Hub 现状 | 裁决 |
|---|---|---|---|---|
| ① | 菜单/分段器容器圆角族（Select 菜单、DropdownMenu、pill TabBar、TagInput 外壳） | 8px 圆角 + `shadow-pop` + min-w 180 | 2px + `shadow-md` + min-w 128 | 原型 |
| ② | 4px item 中间档（菜单项/tooltip/骨架条） | `--radius-sm`=4px | 无此档全 2px（勾选框硬编码 4px） | 原型（恢复 4px 档） |
| ③ | Table | 正文 12.5px + 表头 10.5px uppercase 600 + 单元格 8px | 14px + 40px 表头非 uppercase | 原型 |
| ④ | Progress | 4px 高 / 2px 方角 / 灰轨黑条 | 8px / rounded-full / primary/20 轨 | 原型 |
| ⑤ | Dialog 基线 | 440px + head/body/foot 三区分割线（12/18、2/18/12、10/18）+ 16px 标题 + shadow-pop | max-w 512 + p-6 无线 + 18px 标题 + shadow-md（四大表单弹窗已自带 440 覆盖） | 原型 |
| ⑥ | Banner | 9/12 padding + 12.5px + 6% tint | 16/12 + 14px + 10% tint | 原型 |
| ⑦ | EmptyState | 26px 留白 + gap 6 + 13/12px + 28px 图标 | 32px + gap 12 + 14/14px + 40px 图标 | 原型 |
| ⑧ | Avatar sm | 20px（无 lg 档） | 24px（lg 40px Hub 自有保留） | 原型 |
| ⑨ | Slider | 原生 `<input range>` + accent 近黑 | Base UI 自定义轨道 6px + 滑块 16px 描边 | 原型（换原生形态） |
| ⑩ | TagInput | min-h 32 + 8px 圆角 + 11.5px 无色描边 chip + 焦点黑边 | min-h 36 + 2px + data-blue chip/蓝焦点边（撞单色制） | 原型（蓝 chip 退役） |
| ⑪ | Tooltip | 4/8 padding + 11px + 4px 圆角 + 无箭头 | 12/6 + 12px + 2px + 带箭头 | 原型（去箭头） |
| ⑫ | Discussion 用户气泡 | max-w 75% + 灰灯罩底 + 8/12 padding + 13px | max-w 85% + surface-tint 底 + 12px | 原型 |
| ⑬ | Toast 阴影（低影响） | `shadow-pop` | `shadow-md`（A/B 类已迁 Zotero 原生） | 原型 |
| ⑭ | Button 档位（低影响） | xl 40/15px · 默认 32 · sm 28/**12px** · xs 24/**11px**（复核更正 08-25 深夜：原记「紧凑档 26px」系旧迭代值，原型不存在该档；高度两侧已一致，实际差距仅 sm/xs 字号） | sm 28px/14px + xs 24px/12px | 原型 |
| ⑮ | 卡片/面板圆角 | `--r-card`=6px（9 组件已应用） | `--card-radius`=`--radius-lg`=2px | 原型（2026-08-25 深夜裁决：跟随 6px，形成 8/6/4/2 四级与原型对齐） |

## 实施前复核（2026-08-25 深夜，六页回写 + 图层多选叠加会话）

对当时工作区逐项重验（其后并行会话已落交互审计四批 / token 执行批 / 限宽反转等），
结论：**①—⑬ + ⑮ 的「Hub 现状」列全部仍准确，未被并行批次改动**；仅 ⑭ 过时（如上更正）。

| # | 当前锚点（实施时按内容定位，行号会漂移） |
|---|---|
| ① | `select.tsx` Positioner `min-w-[8rem]`+`radius-lg`+`shadow-md`；`dropdown-menu.tsx` 同串；`tabs.tsx` pill `rounded-lg`+`bg-muted`；`leadero-theme.css` `.leadero-tag-input`（radius-md / min-h 36） |
| ② | `leadero-tokens.css` `--radius-xs~xl` 全为 `var(--radius)`=2px 别名 |
| ③ | `table.tsx` `text-sm` + 表头 `h-10 px-2` |
| ④ | `progress.tsx` `h-2 rounded-full` 轨 `bg-primary/20` |
| ⑤ | `dialog.tsx` `sm:max-w-lg`(512)+`p-6`+`shadow-md`+`gap-4` |
| ⑥ | `alert.tsx`（Banner 实体）`px-4 py-3`+`text-sm`+tone 底 `/10` |
| ⑦ | `EmptyState.tsx` `p-8`+`gap-3` |
| ⑧ | `avatar.tsx` `data-[size=sm]:size-6`（24）/`data-[size=lg]:size-10`（40） |
| ⑨ | `slider.tsx` 仍 `@base-ui/react/slider` 自定义轨道 |
| ⑩ | `leadero-theme.css` `--taginput-chip-bg: var(--data-blue-bg)` / `:focus-within` 边 `--data-blue` / min-h 36 / chip `--text-xs` |
| ⑪ | `tooltip.tsx` `px-3 py-1.5`+`text-xs`+`rounded-md`+`Arrow` 存在 |
| ⑫ | `DiscussionMessageList.tsx` 用户气泡 `max-w-[85%]`+`--user-bubble-bg`（v1.48 已中性化，仍 surface-tint 非灯罩）+`p-3` |
| ⑬ | `Toast.tsx` `shadow-[var(--shadow-md)]` |
| ⑭ | `button.tsx` default `h-8` / sm `h-7`（无字号覆盖=14px）/ xs `h-6 text-xs` |
| ⑮ | `leadero-tokens.css` `--card-radius: var(--radius-lg)`（2px） |

**连带销案一条**：原型合规审计 V7「过渡时长 100ms vs 真机 80ms」——原型核心交互
（btn/input/border/menu）已全部 `0.08s`=80ms，仅 opacity 显影 .12s / transform .15s（运动类），
两侧一致，销案。

**调度（2026-08-25 深夜用户裁决）**：先落地页级小包（Home/Stats/Graph），本矩阵（含 ⑮）
作为独立大批随后实施。

**三次复核（2026-08-25，v1.64 token 执行批落地后）**：原型侧 15 项标准值全部逐条重验
仍在（.sel-menu/.menu 180+r-btn 8+shadow-pop、--radius-sm 4、.tbl 12.5/10.5、.pbar 4/2、
.dlg 440、.banner 9/12+12.5、.empty 26+6+13/12、.avatar.sm 20、.slider 原生 accent、
.tagin 32+8+11.5、.has-tip 11+4/8+4、.msg-u 75%+8/12+13、.toast shadow-pop、.btn 阶梯
32/40/28/24、--r-card 6）。真机侧锚点经 v1.64 批洗礼后同样全部存活：taginput 契约变量
下放 theme.css 本地块（数值不变，锚点位置恰好仍指 theme.css）、Toast max-w 改字面量
340px（shadow-md 不动）、checkbox 删 shadow-xs（已对齐项更合规）、button link 变体换色
（尺寸阶梯不动）。唯一顺带变化：⑦ EmptyState desc 限宽 `max-w-sm`→`36ch` 已与原型
`.e-desc` 对齐（子项悄然消差，⑦ 其余差距 p-8/gap-3/14px/40px 图标不变）。**结论：矩阵
零行需改，可直接开工。**

## 实施提示（后续批次）

- ①② 落点：`select.tsx`/`dropdown-menu.tsx` 弹层与 item 类串、`tabs.tsx` pill 容器、
  `leadero-theme.css` 的 `--taginput-radius`、`leadero-tokens.css` 的 `--radius-sm`（2px→4px
  需排查存量引用——压平批曾把它设为 var(--radius) 别名）。
- ⑨ Slider 换原生 range 会失去 Base UI 无障碍/拖拽细节，实施前建议确认消费点（设置页滑杆）。
- ⑤ Dialog 基线改动只影响未覆盖 className 的通用弹窗（ConfirmDialog 等），四大表单弹窗不动。
- ⑩ 顺带修复「蓝=数据可视化专属」单色制违规（TagInput 蓝 chip + 蓝焦点边）。
- 改 Tailwind 任意值类后须重编 tw.css（build gotcha）。

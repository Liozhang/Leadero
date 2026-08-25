# Archive

历史文档存档：已完成使命的过程产物（审计报告、一次性分析、实施计划、旧版设计稿）。

- 这些文档反映**写作当时**的状态，不随代码演进更新。
- 文件内部的相对链接可能已失效（文件移动所致），需要时用文件名在 git 历史中检索。
- **现行权威（2026-08-25 起）**：设计金标准 = `docs/redesign-prototype.html`；组件立法单源 = `docs/component-spec.md`；产品目的层规格 = `purposes-spec.md` / `chat-entry-purpose-spec.md`。归档文档与现行文档冲突时，一律以上述现行文档为准。

## 归档记录

| 文件 | 类型 | 归档原因 |
|---|---|---|
| chat-entry-design-spec.md | 设计稿 | 被 `chat-entry-purpose-spec.md` 取代 |
| chat-improvement-plan.md | 实施计划 | 已实施完成 |
| chat-visual-audit.md | 审计报告 | 视觉问题已修复 |
| graph-performance-optimization-plan.md | 实施计划 | 已实施完成 |
| plugin-dev-remediation-plan.md | 实施计划 | v0.9.0 评估整改，已完成 |
| research-lifecycle-audit.md | 审计报告 | 事实核验，结论已落入 spec |
| research-lifecycle-critique.md | 批判分析 | 2026-08-01，修复项已跟踪于 IMPROVEMENT_POINTS |
| research-lifecycle-implementation-guide.md | 实施指南 | V1 蓝图，被 `purposes-spec.md` 取代 |
| research-personas-and-needs.md | 需求调研 | 结论已并入 `hub-design-spec.md` |
| unified-tracking-implementation-plan.md | 实施计划 | 已实现（见 `unified-tracking-design.md`） |
| hub-visual-audit-report.md | 审计报告 | Hub 视觉审计（第一轮，2026-08-04） |
| hub-frontend-cleanliness-audit.md | 审计报告 | Hub 前端审计（第二轮，2026-08-12） |
| hub-settings-audit-report.md | 审计报告 | Hub 设置页审计（第三轮，2026-08-13），41 项问题已跟踪处理 |
| IMPROVEMENT_POINTS.md | 改进跟踪 | 主体已修复（标 ✅），剩余项转入 ROADMAP |
| cleanup-analysis.md | 一次性分析 | 2026-08-12 代码库清理分析，已执行 |
| little_analysis.md | 一次性分析 | 引用/证据流断裂点分析，结论已落入 spec 与代码注释 |
| d5-background-tasks-api.md | API 设计稿 | 已实现（`src/bridge/handlers/*Rpc.ts`） |
| audit-findings-2026-08-14.md | 审计报告 | 2026-08-14 全面审计（103 项），后续批次已全部修复 |
| component-audit-2026-08-14.md | 组件审计 | 2026-08-14 组件级审计快照，问题已逐批修复 |
| ux-audit-findings-2026-08-14.md | UX 审计 | 2026-08-14 UX/UI 审计快照，HIGH/MEDIUM 已修复 |
| css-audit-findings-2026-08-15.md | 审计报告 | 死 CSS 清理审计，同日已清理 ~586 行 / 17 文件 |
| zotero-api-audit-2026-08-15.md | 审计报告 | Zotero API 审计，同日已修复 14 BUG + 8 RISK |
| design-evaluation-2026-08-18.md | 设计评估 | 综合评估，P0 已解决，后续工作已迁入 `visual-overhaul-plan-2026-08-20.md` |
| design-flatness-audit-2026-08-18.md | 审计报告 | Flat 三层框架基底审计，对应三批 P0/P1/P2 实施已完成 |
| design-system-update-plan-2026-08-19.md | 实施计划 | 立法批次 A-D 已完成；可见改造部分被 `visual-overhaul-plan-2026-08-20.md` 取代 |
| design-systems-research-2026-08-15.md | 研究 | 视觉/组件规范研究输入，结论已纳入 `component-spec.md` v0.11 |
| visual-css-research-2026-08-15.md | 研究 | UI 视觉研究输入，结论已纳入 `component-spec.md` 与 `design-evaluation-2026-08-18.md` |
| interaction-design-research-2026-08-15.md | 研究 | 交互设计研究输入，结论已纳入 `component-spec.md` |
| editorial-academic-ui-research-2026-08-15.md | 研究 | 学术内容排版研究输入（Distill/Tailwind Typography），结论已纳入设计系统 |
| hub-redesign.html | HTML 模型 | 2026-08-16 Hub 重设计模型，已被 `hub-design-spec.md` / `component-spec.md` 取代 |
| hub-redesign-preview.html | HTML 预览 | 2026-08-15 Hub 预览模型，已被当前规范文档取代 |
| design-preview-all.html | HTML 预览 | 2026-08-10 wave1 全页面设计预览，已被 `redesign-prototype.html`（金标准）取代；内含 Swiss 重做前旧 token（#b5343a 等），勿作现行参考 |
| leadero-architecture-map.html | HTML 架构图 | 架构总览快照，代码演进后不再维护 |
| visual-overhaul-plan-2026-08-20.md | 实施计划 | 换装批 V0-V9 已全部提交，后续被 v1.43 瑞士化重做取代 |
| hub-design-compliance-audit-2026-08-21.md | 审计报告 | Hub 合规静态审计（第一轮），结论落入 component-spec v1.42 |
| hub-design-deep-sweep-2026-08-21.md | 审计报告 | Hub 深度排查（第二轮），落地批已完成 |
| hub-three-layer-audit-2026-08-21.md | 审计报告 | 三层框架合规审计，修复项由 v1.43 重做批覆盖 |
| layout-contract-audit-2026-08-21.md | 审计报告 | 布局契约审计，§22 已立法 |
| swiss-redo-audit-2026-08-21.md | 审计报告 | 瑞士化重做代码层审计，v1.43 立法依据 |
| swiss-redo-legislation-audit-2026-08-21.md | 审计报告 | 立法/文档层审计，v1.43 立法依据 |
| swiss-redo-impact-map-2026-08-21.md | 影响映射 | v1.43 修复批次依赖推导，批次已执行 |
| swiss-redo-atom-page-sweep-2026-08-22.md | 审计报告 | 原子/页面批 sweep 记录，§23 融合总纲实施完成 |
| discussion-workspace-fusion-research-2026-08-21.md | 研究 | 融合方案 D 研究，Stage 1+2 已提交、Stage 3 等触发 |
| discussion-workspace-fusion-plan-2026-08-21.md | 实施计划 | 融合 Stage 1+2 已实施 |
| deep_research_whitebox_feasibility.md | 调研 | 白盒可行性评估，结论已实施（Layers 1-4） |
| deep_research_whitebox_report.md | 调研 | 白盒实施报告，架构已落地 |
| opendataloader-vs-split-translation.md | 对照分析 | ODL 与分屏翻译对照，结论并入架构记忆 |
| performance-scalability.md | 分析 | 性能/扩展性分析快照 |
| hub-visual-audit-2026-08-22.md | 审计报告 | Hub 视觉/布局审计（v1.52 修复批，13 P0 + 18 系统性病灶） |
| hub-visual-audit-2026-08-23.md | 审计报告 | Hub 架构/复杂度审计（v1.52 验证 + 新 P1/P2 + 优秀实践） |
| component-spec-changelog.md | 修订记录 | component-spec 全量修订史外档（v1.0→v1.49 首批外档，其后持续追加至 v1.64+；正文附录 B 指针） |
| hub-design-spec.md | 设计宪法快照 | 2026-08-22 版瑞士化重做前宪法：第一/二篇（18 目的/IA）仍被 purposes-spec 与 chat-entry-purpose-spec 引用作背景；视觉/动效章节已被瑞士化重做取代，金标准=redesign-prototype.html |
| prototype-style-compliance-audit-2026-08-25.md | 审计报告 | V1–V8 违规同日全部修复/豁免完毕（§7.1）；其「6 页未绘制」表述已被当晚六真机页回写推翻 |
| fix-css-tokens.cjs | 一次性脚本 | 2026-08-21 CSS token 批量替换（首轮），已被 `scripts/` 守卫链取代 |
| fix-css-tokens-batch1.cjs | 一次性脚本 | 2026-08-21 CSS token 第二批，含硬编码绝对路径 |
| fix-css-tokens-batch2.cjs | 一次性脚本 | 2026-08-21 CSS token 第三批；⚠️ 曾致 `@font-face` 嵌入 bug（layout 16 个 token 误入字体块），**严禁重跑** |
| fix-css-tokens-final.cjs | 一次性脚本 | 2026-08-21 CSS token 终轮，含对不存在 token 的替换映射（产出已部分回退） |
| fix-css-tokens-missed.cjs | 一次性脚本 | 2026-08-21 CSS token 漏网清理，含绝对路径 |
| scan-all-css.cjs | 一次性脚本 | 2026-08-21 CSS 硬编码扫描，功能已被 `scripts/check-*.cjs` 取代 |
| scan-css-summary.cjs | 一次性脚本 | 2026-08-21 CSS 扫描汇总，同上 |

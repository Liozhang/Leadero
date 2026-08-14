# Leadero 改进点全集

> **生成日期**：2026-08-14
> **来源**：12 位虚拟评论员（架构压力师 / 价值仲裁者 / 游戏设计师 / 社会学家 / 阴谋论者 / 投资人 / 哲学家 / 复古程序员 / 赛博朋克考古学家 / 星辰领航员 / 野生评论员）的 36 条评论中提炼。
> **可信度标记**：🔴 基于实际代码审查（有文件/行号锚点），可信度高；🟡 基于合理推演，需进一步验证。
> **使用方式**：按优先级逐步实施。每完成一项，在对应条目标记 ✅ 并注明 PR / commit。

---

## 一、稳定性与数据安全（P0 — 会崩、会丢数据）

### 1. 🔴 PDF 后端无并发上限 → JVM 进程风暴

- **问题**：`OpenDataLoaderPdfClient.execJava`（L246）每次调用通过 `nsIProcess.runwAsync` 启动独立 JVM。`ContextBudgetManager.buildBudgetedContext`（L125）循环为每个 item 触发，`PipelineSubTaskRunner.runSubTasksParallel`（L373）并发调度子任务。整个链路无进程池、无信号量、无并发上限。
- **原因**：代码中根本没有"PDF backend concurrency"的概念。`getSubAgentMaxConcurrent()` 只管 Agent 子任务，不传导到 PDF 层。
- **方向**：引入 PDF 解析信号量（如 `p-limit` 模式或自建 Semaphore），设置全局并发上限（建议 2-3）；实现 JVM 进程复用（常驻 daemon 模式）而非每次冷启动。
- **状态**：⬜ 待实施

### 2. 🔴 JVM 被杀后 Promise 永久挂起

- **问题**：ODL 进程被 OS 因内存不足杀死时，`nsIProcess` 观察者（L441-444）可能永远收不到 `process-finished` 回调，`execJava` 的 Promise 永久挂起，上游 `ContextBudgetManager` 永远等，整个 agent 循环卡死。
- **原因**：`runProcess` 无超时机制。
- **方向**：为每次 `execJava` 增加 watchdog 超时（如 120s），超时后 reject 并触发 fallback 到 MinerU。
- **状态**：⬜ 待实施

### 3. 🔴 AICache 持久化竞态 → 缓存损坏或全丢

- **问题**：`startPeriodicSave`（L418-422）创建 `setInterval` 每 5 分钟调 `saveToStorage()`，无 mutex/lock、无 await。50MB 缓存 `JSON.stringify` + `IOUtils.writeUTF8` 耗时数百毫秒，下一次定时器触发并发写入同一文件，后写覆盖先写。`flushNow()`（L436）与 `clear()`（L233）几乎同时触发时，`IOUtils.remove`（L245，无 await）与 `saveToStorage` 交错导致文件截断。
- **原因**：全量 JSON 序列化写入，无事务边界，无写入锁。
- **方向**：引入写入互斥锁（`isFlushing` flag + Promise 队列）；改全量写入为增量/分片持久化；shutdown hook 强制 await `flushNow`；原子写入（写临时文件再 rename）。
- **状态**：⬜ 待实施

### 4. 🔴 AgentEngine.executionLock 死锁

- **问题**：`execute()`（L244-250）实现 async mutex，`finally`（L444-445）释放锁。但 `forceReset()`（L464-467）只重置 cancelToken 和 stateMachine，**不释放 executionLock**。当 MCP 工具挂起（`toolExecutor.ts` L242-258 的 `Promise.race` 无超时），`executeInternal` 永不退出，`finally` 永不执行，用户下一条消息在 `while (this.executionLock)` 上无限挂起。
- **原因**：锁粒度过粗；`forceReset` 作为安全网却遗漏了锁释放。`PipelineSubTaskRunner.ts` L357 注释"bypassing the shared engine's executionLock"证明团队已知问题但选择绕开。
- **方向**：`forceReset()` 必须释放 executionLock；为 MCP 工具调用增加超时（如 60s）；重新设计锁粒度——主会话与 Pipeline 子任务不应共享同一把锁。
- **状态**：⬜ 待实施

### 5. 🔴 跨 session UI 被后台任务覆盖

- **问题**：`isCritical` 绕过 sessionId 过滤，后台任务会覆盖其他 session 的 UI 状态。
- **原因**：sessionId 过滤逻辑不严格。
- **方向**：严格隔离——非当前 session 的任务只能发通知，不能直接操作 UI。
- **状态**：⬜ 待实施

### 6. 🔴 already_running 无 TTL + deleteSession 销毁用户集合

- **问题**：关闭 Hub 窗口后 `already_running` 注册残留直到 Zotero 重启；`deleteSession` 会意外销毁用户集合。
- **原因**：运行注册无过期清理；session 销毁与集合销毁逻辑耦合过紧。
- **方向**：`already_running` 加 TTL 或窗口关闭 hook 清理；`deleteSession` 只删 session 数据，不动用户集合（需加保护性检查）。
- **状态**：⬜ 待实施

---

## 二、验证体系与 AI 质量（P1 — 核心信任受损）

### 7. 🔴 三层验证静默崩溃

- **问题**：Layer 2（embedding cosine）依赖 `LocalEmbeddingProvider`，但该 provider "Not installed by default"。默认安装下 embedding 失败 → catch → 返回 0 → 全部标记未验证。整个验证退化为 Layer 1 的 Jaccard 死阈值。
- **原因**：`LocalEmbeddingProvider.ts` 编写完整（WASM 多线程、E5 前缀、mean-pooling、L2 归一化）却默认不安装；`research-lifecycle-critique.md` L63 已文档化此崩溃但未修复。
- **方向**：三选一——(a) 默认安装本地嵌入包；(b) embedding 失败时 fallback 到 LLM NLI 蕴含验证；(c) 至少在 UI 明确标注"验证层降级"，不让用户误以为绿色勾代表已验证。
- **状态**：⬜ 待实施

### 8. 🔴 语义反转检测盲区

- **问题**："二甲双胍显著增加总生存率" 与 "显著降低总生存率" 的 cosine 通常 >0.9。768 维向量对学术文本最危险的错误（语义反转、量化错误、选择性引用）几乎 blind。
- **原因**：余弦相似度本质上测的是词汇重叠，不是语义关系。
- **方向**：引入 NLI（自然语言推理/蕴含）模型做验证——判断 hypothesis 是否被 premise 蕴含，而非算距离。可用轻量 NLI 模型（如 DeBERTa-v3-base-MNLI）或直接用 LLM 做 zero-shot 蕴含判断。
- **状态**：⬜ 待实施

### 9. 🔴 BeliefRevisor 永不触发

- **问题**：`BeliefRevisor` 会在高严重度矛盾时降级概念模态，但 `ClaimEvidenceLinkParser` 只接受 LLM 输出的 `"supports"` 关系。LLM 在系统提示引导下永远只输出 supports，矛盾不可能产生，矛盾检测器永不触发。
- **原因**：数据源被设计成不可能产生矛盾。
- **方向**：扩展关系类型为 `supports | contradicts | refutes | partial`；调整系统提示鼓励 LLM 输出矛盾关系；或在 BeliefRevisor 内部独立做 NLI 矛盾检测，不依赖 LLM 自报。
- **状态**：⬜ 待实施

### 10. 🔴 verification UI 的诚实性缺口

- **问题**：文档承认"绿色勾不等于已验证正确"，但 UI 中绿色勾的视觉暗示强烈，用户容易当作"可引用通行证"。
- **方向**：绿色勾改为更中性的标识（如"已检查"而非"已验证"）；hover 显示具体验证了什么、没验证什么；增加"未验证项"的显式标注。
- **状态**：⬜ 待实施

---

## 三、产品定位与功能健康（P2 — 做了但没人用 / 该做没做）

### 11. 🟡 Agent 自动研究流程是高风险伪需求

- **问题**：研究生不会让 Agent 自动跑完研究流程——导师、审稿人、学术伦理不允许把决策权交给黑盒。做得越自动，用户越不敢用。
- **方向**：大幅砍自动研究功能，只保留最安全的"单论文深度解读"；把"自动化"降级为"辅助建议"——Agent 提供分析，用户做决策。
- **状态**：⬜ 待实施

### 12. 🔴 15 个 Soul Agent 零机械差异 + 欺诈性 UI

- **问题**：15 个灵魂全部共享同一个 `AgentEngine`、同一个 `executeTool` 注册表、同一个 `ContextBudgetManager`，差异仅是 `buildSystemPrompt(soulId)` 的文字。9 个除手动选择外不可达。角色选择界面呈现 15 个"职业"造成"需要选本命"的错觉。
- **方向**：要么给灵魂真正的差异化能力（不同的工具集、不同的模型路由、不同的记忆策略），要么诚实标注"这只是 prompt 预设"，砍掉不可达的死灵魂。
- **状态**：⬜ 待实施

### 13. 🔴 大量死代码

- **问题**：`HypothesisTree.fork()` 全库零调用方（完整实现了分叉/快照/回滚/序列化却没人用）；`AgentRouter` 没有 `resolve()` 方法，只是静态列表；`BrainNetworkStore`、`BrainQueryStore` 在核心管道几乎未被调用。
- **方向**：逐一评估——要么接入核心循环让它真正运行，要么删除。保留死代码是持续维护负担（每次重构要绕过、每次序列化要带上）。如果确实计划未来做，加 `@planned` 注释和 issue 链接。
- **状态**：⬜ 待实施

### 14. 🔴 五层知识图谱被三重门禁挡住

- **问题**：`brain.enabled` + `brain.tokenWarningAccepted` + `!brain.manualOnly` 三重门禁，90% 用户永远触达不到五层知识图谱。宣发很重，执行很弱。
- **方向**：降低触达门槛（如默认开启轻量级 brain，只在重度操作时提示 token 消耗）；或明确将其定位为"高级功能"，不在主流路径宣发。
- **状态**：⬜ 待实施

### 15. 🔴 PDF 后端无内容质量路由

- **问题**：代码里只有 `opendataloader | mineru`（EdgeParse 不存在）。只要装了 Java，ODL 就是 strictly dominant，代码无机制根据 PDF 类型（扫描版/文字版/含表格/含公式）切换后端。
- **方向**：实现 PDF 特征检测 → 后端路由策略（扫描版走 MinerU VLM；文字版走 ODL；含复杂公式走 MinerU LaTeX 提取）。
- **状态**：⬜ 待实施

### 16. 🔴 feat/batch-translation 分支未 merge

- **问题**：功能已完成（token-budgeted chunking + cooperative cancel + split-view wiring），2577 次提交，无 CI 失败，但未上线。
- **方向**：评估合并。批量翻译是已验证的真痛点（非英语母语研究生的生存刚需），不应无限期搁置。如果是稳定性顾虑，先以 feature flag 灰度上线。
- **状态**：⬜ 待实施

---

## 四、用户体验与交互（P2 — 能用但不够好）

### 17. 🟡 React Hub 迁移导致核心交互体验退化

- **问题**：从 native pane 迁到 React Hub 增加"打开 Hub → 加载 React 组件 → 等 JS 执行 → 才能交互"的断链路。Zotero 用户要的是右键菜单 200ms 内出翻译结果。
- **方向**：核心交互（选中文本翻译、右键菜单、注释同步）保留在原生层快速路径；Hub 只承载设置面板和重型工作台。不要把所有操作都塞进 React。
- **状态**：⬜ 待实施

### 18. 🟡 翻译响应时间从 2 秒退化到 20 秒

- **问题**：多后端、WASM 推理、Agent 编排增加了延迟。
- **方向**：热路径优化——简单文本翻译走轻量直连（不经 Agent 引擎）；PDF 冷启动预热；翻译结果缓存复用。
- **状态**：⬜ 待实施

### 19. 🔴 BibTeX 导出 bug

- **问题**：作者名反转两次，occasion 字段跑到 note 里。
- **方向**：这是 Zotero 用户的底线需求，优先修复。写 BibTeX 导出的单元测试覆盖所有字段。
- **状态**：⬜ 待实施

### 20. 🟡 缺少学科适配

- **问题**：人文社科重翻译/摘要，理工科重公式/图表/引用网络，Leadero 想通吃所有学科。
- **方向**：做"学科 profile"——不同学科预设不同的默认行为（翻译精度 vs 公式保留 vs 引用网络深度）。
- **状态**：⬜ 待实施

### 21. 🟡 缺少翻译质量反馈机制

- **方向**：让用户修正译文，既是数据飞轮（收集优质译法训练/微调），也是信任建立（用户感到被倾听）。
- **状态**：⬜ 待实施

---

## 五、架构健康与开发者体验（P3 — 长期可维护性）

### 22. 🔴 XUL Legacy 双模维护负担

- **问题**：`runningInIframe()` 兼容分支散布各处，每个 Bridge handler 考虑两种上下文。
- **方向**：2026 年 Zotero 8/9 稳定，砍掉 XUL Legacy，iframe 成为唯一 UI 通道。Bridge 层工作量减半，代码量减少约 30%。
- **状态**：⬜ 待实施

### 23. 🔴 build 脚本链过于复杂

- **问题**：`npm run build` 约 14 步脚本（tailwind → css-scope → css-orphans → tokens → ui-adoption → continents → zotero-build → locale-keys → tsc × 2 → katex → react → fix-console → mermaid），新人 clone 后直接劝退。
- **方向**：合并为更少的阶段（如 `build:assets` / `build:compile` / `build:bundle`）；提供 `npm run build:quick` 跳过审计检查用于开发；文档化每步用途。
- **状态**：⬜ 待实施

### 24. 🔴 类型安全向 Zotero 全局环境让步

- **问题**：`Zotero.Items.getAsync` 无类型，`dialog.window` 是 `any`，`@ts-expect-error` 散落入口文件。
- **方向**：完善 Zotero 类型定义（`@types/zotero` 或自维护 `.d.ts`）；逐步消灭 `@ts-expect-error`。
- **状态**：⬜ 待实施

### 25. 🔴 测试后门模式污染公共 API

- **问题**：`tracking`、`cleanup`、`attachmentDedupe` 等 namespace 挂在 `Addon` 类上作为 public 可选属性，只为测试能直接捅内部模块。
- **方向**：用依赖注入或测试专用入口（如 `Addon.__test__` namespace 明确标记）替代；生产构建剔除测试后门。
- **状态**：⬜ 待实施

### 26. 🟡 缺乏统一事件内核

- **问题**：`core/` 下 brain/agent/ai/pdf/citation/tracking/cron/crossdomain 等十几个模块靠直接 import 互相通信，耦合度高。
- **方向**：引入统一事件总线（`Kernel.emit('paper:parsed') / Kernel.on(...)`），模块间通过事件解耦。这是让 180 个 skills 变成热插拔插件的前提。
- **状态**：⬜ 待实施

### 27. 🟡 skills 硬编码，无热插拔

- **问题**：180 个 built-in skills 写在代码里，外部开发者无法不改核心代码就扩展。
- **方向**：skill manifest 动态注册机制——声明监听的事件和提供的工具，即可注入新能力。从"我有 180 个功能"变成"任何人能写第 181 个"。
- **状态**：⬜ 待实施

---

## 六、战略与生态（P3 — 决定项目命运）

### 28. 🟡 Zotero 生态太窄，知识图谱被困在 SQLite

- **问题**：学术工作流跨 Zotero/Obsidian/Overleaf/浏览器，但 Leadero 的知识图谱只活在 Zotero SQLite 里。
- **方向**：开放知识图谱导出（JSON-LD、Markdown backlinks）；提供 API/MCP 让外部工具读写 Leadero 记忆；考虑成为"学术记忆的 Git"而非 Zotero 附件。
- **状态**：⬜ 待实施

### 29. 🟡 缺乏网络效应

- **问题**：当前是单用户工具，无实验室级协作。用户迁移成本是唯一"护城河"但不够深。
- **方向**：实验室共享模式——成员共享嵌入、标注、知识结构可叠加。这是 llm-for-zotero 没做到的差异化。
- **状态**：⬜ 待实施

### 30. 🟡 商业化悖论 + 合规风险

- **问题**：Zotero 用户对价格敏感；API 成本与用户增长成正比但收入未必；学术文献版权的批量抓取和嵌入存储在各国灰色地带。
- **方向**：明确商业模式（本地优先降低 API 成本转嫁；高级功能订阅而非按量计费）；合规策略（用户自有文献的本地处理优先；云端只存用户生成内容）；数据主权声明。
- **状态**：⬜ 待实施

### 31. 🟡 用户画像模糊

- **问题**：想同时讨好轻量用户（只要翻译）和专业用户（要 Agent + 知识图谱），结果两边都不满足。资深教授觉得是噪音，入门研究生觉得太复杂。
- **方向**：明确目标用户为"学术移民"——国内读研、频繁啃英文文献、尚未形成个人工作流的学生。产品决策以此为锚，砍掉面向"全场景学术 AI 平台"的幻觉。
- **状态**：⬜ 待实施

---

## 优先级矩阵

| 优先级 | 编号 | 改进点 | 核心理由 |
|--------|------|--------|----------|
| **P0 立即** | #1 | JVM 并发上限 | 10 篇论文并发 → OOM |
| **P0 立即** | #2 | 进程超时 watchdog | 进程被杀 → agent 永久卡死 |
| **P0 立即** | #3 | AICache 写入锁 | 缓存损坏/丢失，积累的分析全毁 |
| **P0 立即** | #4 | executionLock 死锁修复 | MCP 挂起 → UI 永远转圈 |
| **P0 立即** | #5 | session UI 隔离 | 后台任务覆盖其他会话 |
| **P0 立即** | #6 | already_running TTL + deleteSession 保护 | 注册残留 / 误删集合 |
| **P1 本周** | #7 | 验证层降级修复 | 核心信任功能静默失效 |
| **P1 本周** | #8 | NLI 验证替代余弦相似度 | 语义反转检测盲区 |
| **P1 本周** | #9 | BeliefRevisor 触发修复 | 矛盾检测器永不工作 |
| **P1 本周** | #10 | verification UI 诚实标注 | 误导用户信任 |
| **P1 本周** | #16 | batch-translation 合并评估 | 已验证真需求，搁置浪费 |
| **P1 本周** | #19 | BibTeX 导出修复 | 用户底线需求 |
| **P2 本月** | #11 | 砍 Agent 自动研究 | 伪需求，用户不敢用 |
| **P2 本月** | #12 | 灵魂差异化/清理 | 欺诈性 UI |
| **P2 本月** | #13 | 删死代码 | 维护负担 |
| **P2 本月** | #14 | 知识图谱门槛降低 | 宣发重执行弱 |
| **P2 本月** | #15 | PDF 后端路由 | 装备系统无策略 |
| **P2 本月** | #17 | 交互分层 | 体验退化 |
| **P2 本月** | #18 | 翻译延迟优化 | 2 秒 → 20 秒 |
| **P2 本月** | #20 | 学科适配 | 通吃幻想 |
| **P2 本月** | #21 | 翻译质量反馈 | 数据飞轮 |
| **P3 季度** | #22 | 砍 XUL Legacy | 维护减半 |
| **P3 季度** | #23 | build 简化 | 贡献者劝退 |
| **P3 季度** | #24 | 类型安全完善 | 工程质量 |
| **P3 季度** | #25 | 测试后门重构 | API 污染 |
| **P3 季度** | #26 | 统一事件内核 | 解耦前提 |
| **P3 季度** | #27 | 热插拔 skills | 生态化 |
| **P3 季度** | #28 | 跨工具开放 | 生态突围 |
| **P3 季度** | #29 | 网络效应 | 真护城河 |
| **P3 季度** | #30 | 商业化 + 合规 | 项目存活 |
| **P3 季度** | #31 | 用户画像锚定 | 产品聚焦 |

---

## 实施记录

> 每完成一项，在此追加一行：`YYYY-MM-DD | #编号 | PR/commit | 备注`

<!-- 示例：2026-08-15 | #3 | PR #123 | AICache 加写入锁 + 原子写入 -->

---

## 附录：数据来源备注

本文档中 🔴 标记的改进点来自对以下文件的代码审查：
- `src/core/pdf/OpenDataLoaderPdfClient.ts`（#1, #2）
- `src/core/cache/AICache.ts`（#3）
- `src/core/agent/AgentEngine.ts`（#4）
- `src/core/agent/toolExecutor.ts`（#4）
- `src/core/pipeline/PipelineSubTaskRunner.ts`（#1, #4）
- `src/core/embedding/LocalEmbeddingProvider.ts`（#7）
- `docs/research-lifecycle-critique.md`（#7, #8）
- `src/core/brain/BeliefRevisor.ts` + `ClaimEvidenceLinkParser`（#9）
- `src/core/pdf/backendSelector.ts`（#15）
- `src/core/soul/SoulManager.ts`（#12）
- `src/addon.ts`（#25）

🟡 标记的改进点基于产品逻辑与用户场景推演，实施前需验证当前代码状态。

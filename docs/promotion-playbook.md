# LeadeRo 宣发 Playbook

> 版本 2026-08-25 · 适用产品版本 v0.9.0 · 维护：见文末更新记录
>
> 结论先行：**技术信任型渠道（Zotero 论坛 / 插件市场 / GitHub）立人设，生活化渠道（小红书 / 知乎）抓痛点引流，所有流量的落点统一为 GitHub Releases 页。** 当前唯一硬前置：v0.9.0 的 GitHub Release 尚未发布（releases 与 tags 均为空），没有 xpi 下载链接之前，任何渠道的宣发都会把流量引到一个死胡同。

---

## 1. 发布时序（T0 = GitHub Release 发布日）

| 时间 | 动作 | 说明 |
|---|---|---|
| T-7 ~ T-1 | 备料 | 按 §4 截图清单完成真机截图；确认双语对照翻译流程端到端可用（见 §5 红线 #3） |
| T-3 ~ T-1 | 收录 PR | 向 `syt2/zotero-addons-scraper` 提 `Liozhang@Leadero` 条目 PR，tags `["ai","reader"]` |
| **T0** | 发 Release | `npm run release`；Release Notes 用 §3.1 模板；README 顶部挂 hero banner |
| T0+1 | 论坛公告 | Zotero Forums 发英文公告长帖（§3.3 文案），当天守回复 |
| T0+1 | QQ 群知会 | 「Zotero 中文插件」群 913637964 发短文案（§3.4），附一张截图 |
| T0+2 起 | 小红书系列 | 三篇间隔 2~3 天发出（§3.5）；首篇发后 48h 内盯评论区 |
| T0+7 | 复盘第一批数据 | 对照 §6 KPI 决定第二波节奏（知乎长文 / B 站） |

市场收录（scraper 合并 + 爬虫跑批）通常有 1~3 天延迟，所以 PR 要在 T0 前提，让 Release 一出市场就抓得到。

## 2. 渠道矩阵

| 渠道 | 定位 | 人群 | 核心动作 | 优先级 |
|---|---|---|---|---|
| GitHub Releases + README | 全部流量的落点 | 所有 | Release、hero 图、description/topics 优化 | P0 |
| syt2 市场 + zotero-chinese 商店 | 被动获客（一次提交全球上架，含英文版商店页） | 主动找插件的人 | scraper PR（§3.2） | P0 |
| Zotero Forums | 技术信任锚点，官方插件页明说插件发布讨论在此 | 英文深度用户、其他插件作者 | 公告长帖 + 长期维护（§3.3） | P0 |
| QQ 群 913637964 | 中文核心圈首发 | 中文重度用户、插件作者圈 | 短文案知会（§3.4） | P1 |
| 小红书 | 流量放大器 | 研究生/科研新人（中文） | 三篇系列（§3.5） | P1 |
| 知乎 / B站 / 公众号 | 第二波储备 | 深度内容消费者 | 视第一波数据再启动（§3.6） | P2 |

渠道间关系：论坛帖和市场收录给 GitHub 背书 → README 转化下载 → 小红书把「Zotero + AI」的泛需求搜索流量导到 GitHub → 论坛/市场的自然长尾持续供给。

## 3. 各渠道打法与文案

### 3.1 GitHub（落地页）

**仓库 description 是插件市场直接抓取展示的字段**，当前值 `An AI assistant for zotero7` 信息量不足，改为：

```
Open-source AI research assistant for Zotero 9+: knowledge graph of your library, deep research with verified citations, specialist agents on call, batch PDF translation.
```

Topics 建议补：`zotero` `zotero-plugin` `ai-agent` `knowledge-graph` `deep-research` `translation` `academic-writing`。

**Release Notes 模板**（T0 使用）：

```markdown
## LeadeRo v0.9.0 — first public release

An open-source AI research assistant that treats your whole Zotero library —
not a single PDF — as the unit of work.

Highlights:
- Academic Brain: every paper, highlight and note feeds a searchable
  knowledge map — your library becomes a map of ideas, not a pile of PDFs
- Deep Research: ask a question, get a structured report where every
  citation is verified against source text — reviews in hours, not weeks
- Domain Discovery: see which methods dominate your field, who leads
  them, and where the gaps are
- Knowledge you can see: concept graphs, method comparisons and
  contradiction points in the graph view
- Field watch: RSS feeds and scheduled domain scans surface what changed
- Specialist agents on call — peer reviewer, devil's advocate, writing
  coach — each with isolated long-term memory; custom souls via Markdown + YAML
- Three-layer verification (citation / claim-source / metadata) on by default
- Works with Anthropic, OpenAI, Gemini, DeepSeek or any OpenAI-compatible
  API including local Ollama models
- UI: English / 简体中文 / 繁體中文

Install: download the .xpi below and drag it into your Zotero window.
Feedback welcome — Issues or Discussions.
```

### 3.2 插件市场收录

- fork `syt2/zotero-addons-scraper` → `addons/` 目录新建文件 `Liozhang@Leadero`，内容：`{"tags":["ai","reader"]}`（标签清单固定 8 个最多选 2 个；翻译能力按官方定义归 ai 类，reader 覆盖 PDF 阅读场景）
- 无 CI 审核，人工合并；合并等爬虫抓取约 1~3 天
- 合并后验收两处展示：`zotero-chinese.com/plugins/`（含 `/en/plugins/` 英文版）与 syt2 市场，确认描述、图标、下载链接正确

### 3.3 Zotero 官方论坛（英文公告长帖）

发帖纪律：论坛文化反感营销腔——**不放竞品对比表、不堆感叹号、认真回复每一条 bug 反馈**。开一个以插件名命名的长帖持续维护，后续版本更新编辑首帖追加 changelog，不要另开新帖。

标题：

```
LeadeRo — open-source AI research assistant for Zotero 9+
(knowledge graph, verified deep research, specialist agents)
```

正文：

> Hi all, I've been building LeadeRo, an open-source (MIT) AI assistant that runs inside Zotero 9+. Sharing it here and happy to hear feedback.
>
> Repo: https://github.com/Liozhang/Leadero
>
> Where it differs from chat-with-a-PDF plugins: it treats your library as the unit of work.
>
> - **Academic Brain** — every paper, annotation and note feeds a navigable knowledge graph; searchable and persistent across sessions, so insights you've already read stop getting lost.
> - **Deep Research** — give it a research question and it works through your own library stage by stage: dimension discovery → evidence dive → outline → section drafting with citations → verification against source text.
> - **Domain Discovery** — reads your library like a domain analyst: people, organizations, methods, datasets, venues..., and it proposes new angles as it explores. Can be scheduled to run periodically.
> - **Knowledge, visualized** — the graph view shows concept networks, method contrasts and contradiction points; you *see* your field instead of just reading it.
> - **Field watch** — RSS monitoring plus scheduled domain scans keep tracking your field and surface what changed.
> - **Specialist agents ("Souls")** with isolated long-term memory — peer reviewer, devil's advocate, design advisor, translation bridge. Custom souls are Markdown + YAML files.
> - **Verification by default** — every citation is checked to actually exist in your library, claims are traced back to source text, metadata fabrication is flagged. Deep Research adds a cross-soul peer review pass.
> - **Multi-provider** — Anthropic, OpenAI, Gemini, DeepSeek, Moonshot, Qwen, or any OpenAI-compatible endpoint including local Ollama / LM Studio. Different models can be assigned to different tasks (chat / vision / translation / embedding).
> - **Automation** — auto-actions, cron jobs, hooks, RSS monitoring.
> - UI in English, Simplified and Traditional Chinese.
>
> Install: grab the .xpi from Releases and drag it into your Zotero window, then Tools → LeadeRo → Open Hub to add a provider. MIT licensed, no bundled AI service — you bring your own keys, or run fully local models.
>
> Questions and bug reports very welcome, either here or on GitHub.

（发帖时在正文首图位置插入截图 S1，见 §4 清单。）

### 3.4 QQ 群「Zotero 中文插件」（913637964）

> 大家好，分享一个我开发的开源 Zotero AI 插件 LeadeRo。
> 和单篇问答型插件思路不同，它把整个文献库当工作对象：整个库自动织成可检索的知识图谱、综述每条引文都能点回 PDF 原文验证、库里的方法和学者版图直接挖出来给你看，还能用 RSS 和定时扫描替你盯住领域动向；同行评审、写作教练这样的专职 Agent 随叫随到，各有独立记忆。
> 支持 Claude / GPT / Gemini / DeepSeek 或本地 Ollama，中英繁三语界面，MIT 开源。
> 📦 https://github.com/Liozhang/Leadero （Releases 下载 xpi 拖进 Zotero 即装）
> 欢迎试用拍砖，bug 群里说或提 issue 都行🙏
> （附截图 S1）

### 3.5 小红书（三篇系列）

依据 2026-08-14 的赛道调研（53 篇笔记样本）：高赞形态排序 = 亲历转变故事 > 批量效率震撼 > 恐慌新闻 > 工具清单 > 独立开发叙事。三篇分别押注前两名形态加 token 焦虑痛点，**全部不点名竞品**。发布必须人工操作（平台反自动化，勿用脚本）。封面配图用 §4 生成的三张 3:4 封面卡，正文内嵌真机截图。

#### 篇一 · 亲历转变故事（主推）

封面：`xhs-cover-1.png`

标题 A：「用了三年 Zotero，第一次感觉 AI 真的读完了我整个文献库📝」
标题 B（备选）：「别再一篇篇喂给 AI 了」

正文：

> 读研三年，我的 Zotero 里躺了 800 多篇文献。
> 最崩溃的不是读，是「我明明读过但想不起来在哪」😩
> 组会上导师随口问一句"这个样本量的处理你看过类似的不"，我翻半天翻不出来。
>
> 后来试了个开源插件（LeadeRo），思路不太一样：
> 它不是等你去问某一篇 PDF，而是先把整个库自动建成一张知识图谱📖
> 方法、学者、机构、数据集……全都自动串起来，还能随探索发现新角度，跨五年跨几十个文件夹地关联。
>
> 真实体验两个瞬间：
> 🔹 搜"样本量计算"，直接跳出我三年前划过的一道批注，还带着原文定位
> 🔹 让它写个小综述，输出的每一句话后面都跟着引文，点一下就跳回 PDF 原文那一段——它说读过的，真的能验证
>
> 开源免费，模型用自己的 API key（DeepSeek 几块钱能用很久），也支持本地模型。
> 安装就是拖个 xpi 进 Zotero，五分钟搞定。
>
> 有同样"文献库吃灰"的兄弟姐妹吗，评论区聊聊👇

标签：`#zotero` `#文献管理` `#科研工具` `#研究生日常` `#论文阅读` `#学术科研` `#读研日常` `#ai工具`
配图顺序：封面卡 → S2 学术脑图谱 → S3 引文验证悬停 → S1 Hub 全景

#### 篇二 · 批量效率震撼

封面：`xhs-cover-2.png`

标题：「30 篇 PDF 一键生成双语对照，组会汇报前一晚我睡了个好觉⚡」

正文：

> 导师周五下午甩来 30 篇英文文献："周一组会讲讲。"
> 以前的我会：复制一段→粘到翻译软件→丢排版→回去对图对公式→循环 30 次🫠
>
> 现在的做法：全选 → 扔进 Zotero 里的 LeadeRo → 批量翻译。
> 它是保留原版排版的，PDF 左边原文右边译文，滚动同步，公式表格都在原来的位置上📊
> 更好用的是读到有疑问的地方，直接问"这段的实验设计和上一篇有什么区别"，它能引用两篇原文回答。
>
> 一晚上的活变成了半小时，剩下的时间我真的睡觉了😴
> 插件开源，翻译走你自己配的模型 key，成本自己可控。

标签：`#文献翻译` `#zotero` `#研究生论文` `#科研狗的日常` `#效率工具` `#论文阅读`
配图顺序：封面卡 → S4 双语对照滚动同步（本篇灵魂图）→ S6 讨论/问答截图
⚠️ 本篇发布前置条件：S4 截图确认翻译功能端到端可用（红线 #3）

#### 篇三 · 本地免费白嫖（token 焦虑）

封面：`xhs-cover-3.png`

标题：「这个 Zotero AI 插件的摘要功能可以不要钱：本地模型就能跑🆓」

正文：

> 用 AI 读文献最烦什么？不是不好用，是不知道这个月 token 又烧了多少💸
> 每次让它总结文献都在心里计价，越用越焦虑。
>
> 最近在用一个开源的 Zotero 插件 LeadeRo，对我这种穷人最友好的一点：
> 它不捆绑任何 AI 服务，模型完全自己配——
> ✅ 云端：DeepSeek / 通义 / Kimi，几块钱用很久
> ✅ 本地：Ollama 跑本地模型，摘要和语义搜索零成本，文献内容不出本机🔐
> 不同任务还能分配不同模型：重活给 Claude，杂活给便宜的。
>
> 另外它的输出默认过三层校验：引文是否真实存在、说法能否追溯原文、元数据有没有被编造。
> 对被"AI 幻觉参考文献"坑过的人（比如我），这个太重要了🙏
>
> MIT 开源，安装拖个 xpi 就行。配置教程看评论区～

标签：`#zotero` `#ollama` `#本地部署大模型` `#科研工具` `#白嫖党` `#ai工具测评` `#研究生`
配图顺序：封面卡 → S5 设置页多 Provider → S1 Hub 全景
注意：正文承诺「配置教程看评论区」，发布后需自评一条简版配置步骤

### 3.6 第二波储备（P2，数据触发）

- **知乎**：长文评测《我用三个月把 Zotero 改造成 AI 研究工作站》，技术向，可放对比表（知乎容忍度高），尾部挂 GitHub
- **B站**：8~12 分钟实操录屏（安装→配置→深度研究全流程），小红书评论区高频问题可作为选题来源
- **公众号投稿**：科研类垂直号（如青柠学术等形态）投放软文，视小红书哪篇跑得好定向改写

## 4. 配图资产

### 已生成（`docs/assets/promo/`，源文件 `cards.html` 可重新渲染）

| 文件 | 规格 | 用途 |
|---|---|---|
| `hero-banner.png` | 1280×640 | README 顶部、Release Notes 头图 |
| `xhs-cover-1.png` | 1242×1656 (3:4) | 小红书篇一封面 |
| `xhs-cover-2.png` | 1242×1656 (3:4) | 小红书篇二封面 |
| `xhs-cover-3.png` | 1242×1656 (3:4) | 小红书篇三封面 |
| `qq-group-card.png` | 1200×500 | QQ 群知会配图 |

### 待补真机截图清单（shot list）

规格统一：浅色主题、2× 缩放导出、测试库名称与个人信息打码或换演示库。

| 编号 | 内容要求 | 消费渠道 |
|---|---|---|
| S1 | Hub Home 全景，库里有真实感的条目（20+ 篇），左侧导航完整 | 论坛帖首图 / QQ 群 / 小红书各篇 |
| S2 | 学术脑图谱视图，节点带可读的概念名，选中一个节点 | 小红书篇一图二 |
| S3 | 聊天输出含引文，鼠标悬停引文出现验证态（存在性 ✓ + 原文定位） | 小红书篇一图三 / 论坛帖 |
| S4 | 双语对照 split view，左原文右译文可见同一图表位置，侧边有批量任务列表 | 小红书篇二灵魂图 ⚠️ 先验证功能 |
| S5 | 设置页 AI Providers 下拉展开，露出 Anthropic/OpenAI/DeepSeek/Ollama 多选项 | 小红书篇三 |
| S6 | 讨论室或 Agent 切换器，体现多专职角色 | 小红书备用 |

## 5. 风险与红线

1. **论坛文化反营销**：不放对比表、不买赞、bug 反馈当天回。README 里的 Why Leadero 对比表只留在仓库内，论坛帖和小红书都不搬运。
2. **不点名拉踩竞品**：pdf-translate 等社区口碑好、用户基数大，任何「吊打/替代」措辞都会反噬。差异化只描述自己做到什么。
3. **翻译功能先验证后宣传**：批量翻译+双语对照是小红书篇二的主钩子，发布前必须在真机完成端到端验证并截到 S4；若流程不稳，篇二推迟，先用篇一、篇三。
4. **成本预期管理**：token 焦虑既是钩子也是雷区。所有文案统一口径：自带 key、可选本地 Ollama 零成本路径、不同任务分档配模型。避免出现「无限免费」类表述。
5. **小红书人工发布**：平台对自动化敏感（调研时已实测反自动化拦截），一律手动操作；新号先养一周权重再发首篇。
6. **商标规范**：对外描述统一「for Zotero」，不使用暗示官方关系的表述；图标与 Zotero 官方视觉保持距离。

## 6. KPI

| 渠道 | 指标 | T0+14 过线值 |
|---|---|---|
| 北极星 | Release xpi 周下载量 | ≥ 100 |
| Zotero Forums | 帖子回复数 / 其中 bug 反馈占比 | ≥ 15 条 / ≥ 30% |
| 插件市场 | addon_infos.json 出现条目 + 两站点展示正确 | 完成 |
| GitHub | Star 增量 | ≥ 50 |
| 小红书 | 单篇赞藏合计 | ≥ 100（篇一为主考核） |

---

### 更新记录

- 2026-08-25 初版：渠道矩阵、T0 时序、六渠道文案、五张生成图、六张待补截图清单、六条红线、KPI。

# 数据 / 图表 / 实验流 深度对照

## 证据来源

### nature-skills（A）
- `nature-data/SKILL.md`（63 行）+ `manifest.yaml`（35 行）+ `static/core/{stance,workflow,chinese-mode}.md` + `references/{policy-principles,repository-and-identifiers,fair-metadata-checklist,statement-patterns,source-basis,chinese-author-alignment}.md`
- `nature-figure/SKILL.md`（79 行）+ `manifest.yaml`（84 行）+ `static/core/{contract,stance}.md` + `static/fragments/backend/{python,r}.md` + `references/{figure-contract,design-theory,common-patterns,chart-types,qa-contract,api,r-workflow,backend-selection,nature-2026-observations,figure-legend-conventions,tutorials,demos,r-template-index,openrouter-image-generation}.md`（13 个 reference）+ `scripts/{nature_figure_backend.py,generate_openrouter_schematic.py}` + `assets/figures4papers/**`（24 个 Python 脚本）
- `nature-experiment-log/SKILL.md`（155 行）+ `references/{example-log,example-electrochemical,example-thermal-stability}.md` + `templates/{experiment-index,anomaly-log,equipment-tracking}.md`

### Leadero（B，全部 grep 验证 + 打开文件核对）
- `src/core/vision/ImageAnalyzer.ts`（141 行）— 视觉理解（**读**图）
- `src/core/tool/builtin/handlers/deep-analysis.ts`（含 `analyzePaperFigures`，行 101-210）— PDF 图像抽取+视觉分析
- `src/core/tool/builtin/atomic/figure-caption-extractor.ts`（143 行）— 图注正则提取
- `src/core/pdf/layout/ChartDetector.ts`（171 行）— PDF 内图表区域检测与类型分类
- `src/core/pdf/PdfStructAnalyzer.ts`（`detectDrawingClusters`，行 174）— PDF 算子聚类
- `src/core/pdf/PdfIR.ts`（`ChartType` / `PdfChartArea`，行 105-113）— 类型定义
- `src/core/utils/DiagramRenderer.ts`（267 行）— Mermaid 图渲染（聊天 Markdown 内）
- `src/core/metrics/ItemMetricsTracker.ts`（JCR 影响因子追踪，**非**数据分析）
- `src/core/tool/builtin/definitions/analysis.ts`（`analyze-image-deep` / `analyze-paper-figures` 工具定义）

### 交叉验证 grep（≥2 源确认无对应）
- `savefig|matplotlib.pyplot|ggplot|plotly` → 0 命中（确认无绘图生成）
- `experiment.?log|raw.?data|sample.?batch|obsidian|FAIR|datacite|accession` → 仅 `SectionTreeBuilder.ts:212`（PDF 章节名正则）、`ZoteroMetadataSchema.ts:64`（`archive` 元数据字段），无功能实现
- `lab.?note|data.?availability` → 仅作为 PDF 检测到的章节标签，非功能

---

## 逐项对照

### 能力 1：图表制作 / 科研绘图（figure creation）对照

#### nature-skills 有什么（密度计数）

`nature-figure` 是密度最高的 skill（3300 行）。方法论密度：

- **路由协议**：5 步阻塞式门控（SKILL.md:20-71），含 backend 选择优先级（显式选择 > 语言特征文件 > 保存偏好 > 询问一次）
- **backend 独占规则**：contract.md:15-21，禁止 Python 给 R 图画预览、禁止跨语言 fallback
- **五点契约**（contract.md:24-31）：core conclusion / evidence chain / archetype / backend / journal-export contract
- **4 种图原型分类**（stance.md:11, contract.md:27）：`quantitative grid` / `schematic-led composite` / `image plate + quant` / `asymmetric mixed-modality figure`
- **设计理论数值阈值**（design-theory.md）：
  - 字号表 7 行（7-9pt 期刊 / 24pt 大柱 / 32-54pt 轴标签）
  - figsize 表 7 行（(7.0-7.4, 5.5-7.8) 期刊页 / (28-45, 6-12) 多指标柱）
  - 2 套调色板（PALETTE + PALETTE_NMI_PASTEL，共 26 色值，design-theory.md:53-115）
  - 调色板 5 条规则（family consistency / green-red reserved / 不重映射 / 降饱和）
  - 4 种 Nature 2026 页面原型（design-theory.md:174-184，schematic-led / dark plate / clinical triptych / asymmetric hero）
  - 导出 DPI 规则（300 标准 / 600 密集柱 / svg.fonttype='none' 强制）
- **16 个布局模式**（common-patterns.md）：ultra-wide bar / legend panel / x-tick 抑制 / 动态 y 轴 / alpha 渐变 ablation / hatch 灰度安全 / 语义色映射 / luminance 文字色 / fill-between / event 标注 / grouped-within-grouped / schematic hero / dark image plate / clinical triptych / asymmetric hero / direct labels
- **8 种专类图表代码**（chart-types.md）：radar/polar（含 `_normalize` 独立标定）、3D sphere（Lambertian 着色）、3D scatter+arrows、scatter clusters、fill-between、log-scale bar、GridSpec 多面板、科学计数轴、自定义 spine
- **QA 契约**（qa-contract.md）：15 项预提交检查表（final size 89mm/183mm、text 5-7pt、panel labels 8pt、editable text、no rainbow、statistics、source data、raster resolution、microscopy scale、image integrity、export bundle）+ 统计图例 9 字段模板 + ML 图 5 字段 + 图像完整性 8 字段 + Python/R 导出代码块
- **AI schematic 路由**（openrouter-image-generation.md）：OpenRouter Images API、prompt 契约 7 要素、6 条科学完整性禁令、dry-run/参考图/reproducible 脚本
- **24 个 figures4papers 生产脚本**（assets/，含 brainteaser/CellSpliceNet/Cflows/Dispersion/FPGM/ImmunoStruct/ophthal_review/RNAGenScape/VIGIL）
- **3 个图层引用核验**（7 条官方 Nature/JCB/Elsevier URL，qa-contract.md:10-16）
- **密度总计**：~5 路由步骤 + 4 原型 + 16 布局模式 + 8 图表类型 + 15 QA 项 + 26 色值 + 7 字号阈值 + 7 figsize + 5 调色板规则 + 4 页面原型 + 9 统计字段 + 5 ML 字段 + 8 完整性字段 + 7 AI-prompt 要素 + 6 AI 禁令 = **~120 条可计数规则/阈值/模板**

#### Leadero 有什么（实现深度，或 ❌无对应 + 定位归因）

Leadero **无图表制作能力（❌无证据，产品定位差异）**。证据链：

- `savefig|matplotlib|ggplot|plotly|generate.*figure|create.*plot` grep → **0 命中**
- `DiagramRenderer.ts` 仅渲染 Mermaid（聊天内流程图），**非**科研图表：行 130-131 仅加载 `mermaid.min.js`，行 194 调 `mermaid.render`，无数据绑定、无坐标轴、无导出
- 环境硬约束：`pdf-image-extractor.ts:22-26` 明确「Zotero SpiderMonkey 无 Canvas API」，`MarkdownToDocConverter.ts:7`/`AcademicDocConverter.ts:11` 重申「no Blob, no canvas, no FileReader」——**运行时无法渲染位图科研图**
- `vision/ImageAnalyzer.ts:36-39` 的 "canvas" 仅指 prompt 内的「画布分区」语义，非渲染画布

Leadero 图表相关能力**全部是读路径（PDF → 解析）**，非写路径（数据 → 图）：

| Leadero 能力 | 文件:行号 | 性质 | 与 nature-figure 关系 |
|---|---|---|---|
| 图注正则提取 | `figure-caption-extractor.ts:25-32` | 读：从 PDF 文本抽 "Figure 1"/"图 1" | nature-figure 是**产**图注/legend，方向相反 |
| PDF 图表区域检测 | `ChartDetector.ts:124-170` | 读：bar/line/pie/scatter 分类 | nature-figure 是**画**这些图，方向相反 |
| 算子聚类 | `PdfStructAnalyzer.ts:174` | 读：PDF 绘图算子分组 | 无对应 |
| 图像+视觉分析 | `deep-analysis.ts:101-210` | 读：抽图→AI 描述 | nature-figure 无此读能力，但这是 Leadero 的文献管理本职 |
| 深度视觉认知 | `ImageAnalyzer.ts:19-77` | 读：六维图像理解 prompt | nature-figure 的 AI 路由是**生成**（openrouter-image-generation.md），方向相反 |

#### 差距矩阵

| 维度 | nature-figure | Leadero | 差距比 | 差距类型 |
|---|---|---|---|---|
| 绘图生成（数据→图） | ✅ Python+R 双后端 + 24 脚本 | ❌ 无（环境无 Canvas） | ∞ | 产品定位不同（非缺陷） |
| 图表 QA 检查项 | ✅ 15 项 + 9 统计字段 + 8 完整性字段 | ❌ 无 | ∞ | 方法论缺失（定位决定） |
| 设计规则密度（字号/色/尺寸） | ✅ ~50 阈值 | ❌ 无 | ∞ | 方法论缺失（定位决定） |
| AI schematic 生成 | ✅ OpenRouter GPT Image 2 路由 | ❌ 无 | ∞ | 产品定位不同 |
| PDF 内图表**检测/分类** | ❌ 无（只产不读） | ✅ ChartDetector 5 类 | Leadero 优 | Leadero 代码层更优（读路径） |
| 图像**视觉理解** | ❌ 无（只产不解） | ✅ 六维 prompt 141 行 | Leadero 优 | Leadero 代码层更优（读路径） |
| Mermaid 流程图渲染 | ❌ 无 | ✅ DiagramRenderer 267 行 | Leadero 优（但不同域） | 平齐（不同子能力） |

#### 排除的替代解释

- **非"Leadero 规则条数少"**：Leadero 在读路径（检测/分类/视觉理解）有工程深度，与 nature-figure 的写路径是**正交能力**，非同维度差距。
- **非"Leadero 缺失"**：Zotero 插件定位是**文献管理**（读、批注、检索 PDF），非**数据可视化工具**。绘图需 Canvas/Python 运行时，Zotero SpiderMonkey 沙箱从底层不支持。
- **环境证据佐证**：`pdf-image-extractor.ts:22-26`、`MarkdownToDocConverter.ts:7` 两处独立注释确认无 Canvas，是架构约束非实现疏漏。

#### 结论

**差距性质**：产品定位完全不同（非缺陷）。nature-figure 是"数据→投稿图"的创作工具；Leadero 是"PDF→结构化理解"的阅读工具。两者在图表域**正交**：nature 只写不读，Leadero 只读不写。在同向子能力（PDF 图表检测、视觉理解）上 Leadero 代码层更优。**置信度：高**（✅已确认，3 类 grep 0 命中 + 2 处环境注释 + 文件逐一打开核对）。

---

### 能力 2：数据可用性声明 / FAIR 元数据 / 数据仓库对照

#### nature-skills 有什么（密度计数）

`nature-data`（787 行）密度：

- **8 步工作流**（workflow.md:3-12）：identify journal → inventory datasets → classify access route → choose repository → draft statement → add citations → FAIR audit → return text
- **7 条访问路径分类**（policy-principles.md:43-53）：public repository / controlled / supplementary / reused public / third-party restricted / request-based / not applicable —— 每条含"Use when"+"Statement must include"双列
- **源层级**（stance.md:20-26）：4 级（journal > Nature policy > repository > FAIR）
- **8 条默认立场**（stance.md:9-17）：含"flag 'available upon request' as weak"、禁止编造 DOI/accession
- **FAIR 4 原则实践检查**（fair-metadata-checklist.md:8-13）：Findable/Accessible/Interoperable/Reusable 各 1 行实操
- **DataCite 字段**（fair-metadata-checklist.md:16-35）：6 必填 + 10 推荐
- **README 模板**（fair-metadata-checklist.md:40-63）：7 段（Summary/Files/Variables/Methods/Software/Access/Citation）
- **文件组织 7 条**（fair-metadata-checklist.md:65-73）
- **溯源 6 问**（fair-metadata-checklist.md:77-84）
- **许可 5 条**（fair-metadata-checklist.md:88-94）
- **最终审计 7 阻断项**（fair-metadata-checklist.md:98-106）
- **仓库决策树 5 步**（repository-and-identifiers.md:8-15）
- **仓库记录应含 8 项**（repository-and-identifiers.md:18-26）
- **11 类数据→仓库映射表**（repository-and-identifiers.md:32-44）：sequencing→GEO/SRA、structure→wwPDB、proteomics→PRIDE、neuroimaging→OpenNeuro、clinical→dbGaP/EGA 等
- **标识符 6 规则**（repository-and-identifiers.md:48-56）
- **数据集引用 2 模板**（repository-and-identifiers.md:60-70）
- **仓库就绪 9 项清单**（repository-and-identifiers.md:78-87）
- **红旗 6 项**（repository-and-identifiers.md:91-97）
- **政策 8 治理规则**（policy-principles.md:7-19）
- **敏感数据 6 披露项 + 3 避免**（policy-principles.md:70-83）
- **提交阶段 6 检查**（policy-principles.md:87-94）
- **输出格式 4 段模板**（workflow.md:18-30）：statement / repository actions / risk flags / 中文核对
- **密度总计**：~8 步 + 7 访问路径 + 4 源层级 + 8 立场 + 4 FAIR + 16 DataCite + 7 README + 7 文件组织 + 6 溯源 + 5 许可 + 7 阻断 + 5 决策树 + 8 仓库记录 + 11 仓库映射 + 6 标识符 + 2 引用模板 + 9 就绪 + 6 红旗 + 8 治理 + 6 敏感披露 + 3 避免 + 6 提交检查 + 4 输出段 = **~150 条可计数规则/模板/枚举**

#### Leadero 有什么（❌无对应 + 定位归因）

Leadero **无数据可用性声明/FAIR/DataCite 功能（❌无证据，产品定位差异）**。证据链：

- `FAIR|datacite|accession|DOI.?deposit|data.?availability` grep → 仅 `SectionTreeBuilder.ts:212`（PDF 章节名正则匹配 "data.availability"，用于**识别章节**，非生成声明）+ `ZoteroMetadataSchema.ts:64`（`archive: z.string().optional()` 元数据字段，存储用户已有的仓库**名**，非选择/审计）
- `repository` grep → 仅元数据字段 `archive`/`archiveID`/`repository`（Zotero 原生 item 字段），无仓库选择逻辑
- 无 FAIR 评估、无 DataCite 字段生成、无访问路径分类、无声明模板

Leadero 数据相关能力**集中在文献元数据管理**（非论文数据共享）：

| Leadero 能力 | 文件:行号 | 性质 | 与 nature-data 关系 |
|---|---|---|---|
| 元数据 schema（archive/repository 字段） | `ZoteroMetadataSchema.ts:64` | 存储：Zotero 原生字段 | nature-data 是**生成**声明，方向相反 |
| PDF "Data Availability" 章节识别 | `SectionTreeBuilder.ts:212` | 读：正则识别章节名 | nature-data 是**撰写**该章节，方向相反 |
| JCR 指标追踪 | `ItemMetricsTracker.ts` | 期刊影响因子缓存 | 完全不同域（期刊评价 vs 数据共享） |

#### 差距矩阵

| 维度 | nature-data | Leadero | 差距比 | 差距类型 |
|---|---|---|---|---|
| 数据可用性声明生成 | ✅ 8 步 + 4 段输出模板 | ❌ 无 | ∞ | 产品定位不同 |
| FAIR 审计 | ✅ 4 原则 + 7 阻断项 | ❌ 无 | ∞ | 产品定位不同 |
| 仓库选择 | ✅ 5 步决策树 + 11 类映射 | ❌ 无（仅存储字段） | ∞ | 产品定位不同 |
| DataCite 引用生成 | ✅ 2 模板 + 6 标识符规则 | ❌ 无 | ∞ | 产品定位不同 |
| 元数据**存储**（archive 字段） | ❌ 无 | ✅ Zotero 原生 | Leadero 优（不同子能力） | 平齐（正交） |

#### 排除的替代解释

- **非"Leadero 缺失"**：Zotero 本身是**文献管理器**，管理的是**已发表的别人数据**（元数据、PDF、附件），非**作者自己论文的数据共享**。nature-data 面向**作者投稿前**生成声明，是写作工具链的一环。
- **Zotero 原生已有 `archive`/`archiveID` 字段**：Leadero 继承 Zotero 元数据 schema，存储的是已知的仓库标识，但**不审计、不选择、不生成声明**——这是合理的定位边界。
- **非"方法论密度低"**：即便 Leadero 想做，也需重新定位为"投稿助手"，超出 Zotero 插件职能。

#### 结论

**差距性质**：产品定位完全不同（非缺陷）。nature-data 是"论文数据→投稿声明"的写作工具；Leadero 是"已发表文献→元数据管理"的整理工具。两者在数据域**正交**：nature 面向作者生产侧，Leadero 面向读者消费侧。**置信度：高**（✅已确认，grep 0 功能命中 + 2 处仅字段/章节识别 + schema 文件核对）。

---

### 能力 3：实验日志标准化对照

#### nature-skills 有什么（密度计数）

`nature-experiment-log`（525 行）密度：

- **8 步处理流程**（SKILL.md:31-39）：接收材料→vision 读图→生成 ID→写日志→归档原始材料→加引用→检查异常→追加索引
- **实验 ID 规则**（SKILL.md:67-73）：`{体系}-{设备}-YYMMDD-{序号}`，6 设备代码枚举（M/T/E/G/F/B）
- **样品批次 ID 规则**（SKILL.md:76-82）：`{体系}-{候选}-B{批次}`
- **6 设备代码表**（SKILL.md:88-97）：马弗炉/管式炉/电化学/手套箱/可控气氛炉/通用
- **目录结构**（SKILL.md:44-63）：raw 归档层 + wiki 标准层（体系/类型/公共），3 层
- **3 个模板文件**：`experiment-index.md`（Dataview 查询）、`anomaly-log.md`、`equipment-tracking.md`
- **3 个完整示例**（references/）：材料腐蚀浸泡 / 电化学 CV / 热稳定性，每个含完整 YAML frontmatter（15-25 字段）+ 目的/步骤/观察/结果/异常/下一步 6 段
- **模糊信息规则**（SKILL.md:41）：「温度记不清、样品编号不明主动询问，不猜测写入」（反幻觉）
- **飞书 CLI 集成**（SKILL.md:131-138）：拉消息 + 下载图片命令
- **Obsidian Dataview 集成**（SKILL.md:99-116）：YAML frontmatter → 动态查询仪表盘
- **YAML frontmatter 字段**（example-log.md:8-32）：exp_id/date/salt_system/salt_batch/salt_composition/exp_type/furnace/crucible/total_salt_mass_g/temperature_profile/atmosphere/material/material_category/sample_id/sample_dimensions_mm/sample_surface/pre_mass_g/post_mass_g/mass_loss_g/corrosion_rate/anomaly/tags（22 字段，材料域）
- **电化学专用字段**（example-electrochemical.md:8-26）：working/counter/reference_electrode、potential_window_V、scan_rate_mV_s、evaluation_target（5 额外字段）
- **密度总计**：~8 步 + 2 ID 规则 + 6 设备代码 + 3 层目录 + 3 模板 + 3 示例 + 22+5 YAML 字段 + 1 反幻觉规则 + 2 集成（飞书/Obsidian）= **~55 条可计数规则/字段/模板**

#### Leadero 有什么（❌无对应 + 定位归因）

Leadero **无实验日志功能（❌无证据，产品定位差异）**。证据链：

- `experiment.?log|raw.?data|sample.?batch|obsidian` grep → **0 功能命中**
- 无实验 ID 生成、无 YAML frontmatter 模板、无设备代码体系、无 Dataview 集成
- Leadero 的 "memory" 系统（`src/core/memory/`）是**对话记忆/用户画像**，非实验记录

Leadero 最接近的能力是 **notes 模块**（笔记管理），但性质完全不同：

| Leadero 能力 | 性质 | 与 nature-experiment-log 关系 |
|---|---|---|
| `src/core/notes/` | Zotero 笔记管理（阅读笔记） | nature-exp-log 是**实验原始记录**（材料/电化学域），非阅读笔记 |
| `src/core/memory/` | Agent 对话记忆/画像 | 完全不同域 |

#### 差距矩阵

| 维度 | nature-experiment-log | Leadero | 差距比 | 差距类型 |
|---|---|---|---|---|
| 实验 ID 规则 | ✅ 2 套（实验+批次）+ 6 设备码 | ❌ 无 | ∞ | 产品定位不同 |
| YAML frontmatter 模板 | ✅ 22+5 字段（材料/电化学域） | ❌ 无 | ∞ | 产品定位不同 |
| 原始材料归档结构 | ✅ 3 层目录 + raw/wiki 分层 | ❌ 无 | ∞ | 产品定位不同 |
| Obsidian/Dataview 集成 | ✅ 动态查询仪表盘 | ❌ 无 | ∞ | 产品定位不同 |
| 反幻觉规则 | ✅ "模糊信息不猜测" | ❌ 无（不同域） | ∞ | 产品定位不同 |
| 飞书 CLI 集成 | ✅ 拉消息+下载图片 | ❌ 无 | ∞ | 产品定位不同 |

#### 排除的替代解释

- **非"Leadero 缺失"**：nature-experiment-log 是**实验室工作流工具**（面向材料/化学研究者，配合 Obsidian vault + 飞书群），与 Zotero 文献管理是**不同的工作域**。Leadero 管理的是已发表文献，不管用户的实验过程。
- **领域专属性强**：该 skill 的设备代码（马弗炉/管式炉）、字段（salt_system/corrosion_rate/potential_window_V）是材料科学专用，Zotero 通用文献管理器不应承载此类领域逻辑。
- **Obsidian 依赖**：该 skill 强依赖 Obsidian vault 结构，而 Leadero 运行在 Zotero 内，两者是不同的笔记载体。

#### 结论

**差距性质**：产品定位完全不同（非缺陷）。nature-experiment-log 是"实验台→Obsidian"的实验室记录工具；Leadero 是"文献库→Zotero"的文献管理工具。两者服务不同的研究阶段（实验生产 vs 文献消费）。**置信度：高**（✅已确认，grep 0 命中 + notes/memory 模块核对确认是不同域）。

---

## 该组总差距矩阵

| 能力 | nature 规则密度 | Leadero 对应 | 差距性质 | 产品定位归因 | 置信度 |
|---|---|---|---|---|---|
| 图表制作（数据→投稿图） | ~120 规则/阈值/模板 | ❌ 无（环境无 Canvas） | 产品定位不同（非缺陷） | Zotero 是文献管理器非绘图工具；SpiderMonkey 无 Canvas | ✅高（3 grep + 2 环境注释） |
| 图表检测/视觉理解（PDF→解析） | ❌ 无（nature 只产不读） | ✅ 工程实现（ChartDetector + ImageAnalyzer 6 维 prompt） | Leadero 代码层更优（读路径） | — | ✅高（文件逐一核对） |
| 数据可用性声明/FAIR | ~150 规则/模板/枚举 | ❌ 无（仅元数据字段存储） | 产品定位不同（非缺陷） | nature 面向作者投稿侧；Leadero 面向读者管理侧 | ✅高（grep + schema 核对） |
| 实验日志标准化 | ~55 规则/字段/模板 | ❌ 无（notes/memory 是不同域） | 产品定位不同（非缺陷） | nature 是实验室工作流；Leadero 是文献工作流；领域专属性强 | ✅高（grep + 模块核对） |

---

## 归因（三问 + 产品定位说明）

### 三问

1. **是方法论缺失吗？**
   - 图表制作 / 数据声明 / 实验日志三个能力，Leadero **完全无对应方法论**（grep 0 功能命中）。但这是**产品定位决定的方法论空白**，非"有但密度低"。Zotero 插件的职能是文献生命周期管理（采集→阅读→批注→检索→引用），不覆盖投稿创作侧（绘图/数据声明）和实验生产侧（实验日志）。

2. **是规则密度低吗？**
   - 不适用。密度对比前提是**同能力存在**。本组三项 Leadero 无同向能力，不存在"密度低"的二元判断。Leadero 在**反向能力**（PDF 图表检测、视觉理解）上有工程深度，但其规则形态是代码（TypeScript 类/函数/prompt），非 nature 的 Markdown 规则条目，不可直接比条数。

3. **是检查层面不同吗？**
   - **部分是**。nature-figure 的 QA 契约（15 项检查）是"投稿前自检"层面；Leadero 的 ChartDetector（置信度评分）是"PDF 解析时分类"层面——**检查对象相反**（nature 检查自己产的图，Leadero 检查别人产的图）。nature-data 的 FAIR 审计是"投稿前数据共享自检"；Leadero 无对应层面。

### 产品定位说明（核心归因）

**nature-skills 三项能力全部属于"科研创作/生产侧"，Leadero 属于"科研消费/管理侧"，两者正交**：

| 维度 | nature-skills（创作侧） | Leadero（消费侧） |
|---|---|---|
| 服务对象 | 作者（写论文/做实验） | 读者/研究者（读文献/管文献） |
| 数据流向 | 数据 → 图/声明/日志（产出） | PDF → 结构化理解（解析） |
| 运行环境 | 通用 OS（Python/R/Canvas 可用） | Zotero SpiderMonkey 沙箱（无 Canvas） |
| 领域专属性 | 强（材料/电化学/生物投稿规范） | 通用（跨学科文献管理） |
| 图表方向 | 写（generate） | 读（detect/analyze） |

**结论**：本组三项差距**全部是产品定位差异，非缺陷**。Leadero 在其定位内（文献管理的读路径）实现了 nature-skills 不具备的能力（PDF 图表检测分类、六维视觉理解），两者互补而非竞争。审计中**禁止**将"Leadero 无图表制作规则 = 缺陷"，应标注为"产品定位不同"。

---

## 置信度声明

| 能力 | 证据强度 | 四层标记 | 主要不确定性 |
|---|---|---|---|
| 图表制作对照 | 3 类 grep 0 命中 + 2 处环境注释（pdf-image-extractor:22-26, MarkdownToDocConverter:7）+ DiagramRenderer 确认仅 Mermaid + ChartDetector/ImageAnalyzer 确认是读路径 | ✅已确认（定位差异） | 无重大不确定性；Mermaid 是否算"图表"有争议，但 Mermaid 是流程图非科研数据图 |
| 图表检测/视觉理解（Leadero 优） | 文件逐一打开核对代码逻辑 + ImageAnalyzer prompt 全文 141 行 + ChartDetector 5 类分类逻辑 | ✅已确认（Leadero 读路径优） | nature-figure 是否在某 reference 里有读图能力——已查 13 个 reference 均为产图，确认无 |
| 数据可用性声明对照 | grep 0 功能命中 + ZoteroMetadataSchema 确认仅字段存储 + SectionTreeBuilder 确认仅章节识别 | ✅已确认（定位差异） | Leadero 是否在 prompt 层（如 `research/prompts.ts`）隐含数据声明逻辑——已 grep 确认无 |
| 实验日志对照 | grep 0 命中 + notes/memory 模块核对 + 领域字段（salt_system 等）确认材料科学专用 | ✅已确认（定位差异） | 无重大不确定性 |

**整体置信度：高**。本组审计的挑战在于 resisting "Leadero 全部缺失 = 全面落后" 的二元判断——证据链清晰显示这是**正交能力**，Leadero 在读路径有独立工程价值。所有 grep 命中行号均已打开文件核对，未依赖单一证据。

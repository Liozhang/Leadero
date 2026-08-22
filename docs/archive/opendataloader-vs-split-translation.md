# Leadero 分屏翻译架构

> 更新日期：2026-07-31
> 范围：Leadero 插件"翻译并分屏"功能的完整实现路径、技术栈、数据流与已知局限。
> 注意：当前 PDF 解析后端已从单一 OpenDataLoader 演变为 SDT-first + ODL/MinerU fallback 多后端架构（2026-08 起）。本文档主要描述 ODL 路径细节， MinerU/EdgeParse 等替代后端的对比见记忆文档 `sdt-vs-odl-pdf-markdown.md`。

---

## 0. TL;DR

Leadero 分屏翻译当前只有 **一条活跃路径**：OpenDataLoader（ODL）路径。

| 维度 | 内容 |
|------|------|
| 入口 | Zotero Reader 右键菜单 → "翻译并分屏" |
| PDF 解析 | OpenDataLoader Java JAR（`opendataloader-pdf-cli.jar`，需 JVM 11+） |
| 版面数据 | ODL 输出 per-paragraph `bbox + fontSize + text`（JSON） |
| 公式处理 | VLM 截图 → LaTeX 提取 → `{vn}` 占位保护（无 VLM 则保留文本） |
| 翻译引擎 | `ModelRouter.resolve("translate.reader")` + formula-preserving prompt |
| PDF 渲染 | `pdf-lib` + `@pdf-lib/fontkit`（优先 overlay 模式保留原图矢量内容，fallback 白底模式） |
| 分屏打开 | `splitViewFactory.openSplitView` — 左右 reader 同步滚动 |
| 已移除 | 内置 ORT/DocLayout-YOLO 路径（`splitTranslateOrchestrator.ts` 等，2026-07-31 清理） |

---

## 1. 完整流程图

```
用户右键 PDF → "翻译并分屏"
        │
        ▼
   splitViewFactory.ts
   (先查已有译文 → 有则复用，无则翻译)
        │
        ▼
   translateAndSplitWithOpenDataLoader()
   (opendataloaderSplitAdapter.ts)
        │
        ├── 0. checkHealth()          — 检查 JVM 11+
        ├── 1. parsePdfToJson()       — ODL JAR 解析 PDF → PdfDocumentAnalysis
        ├── 2. adaptOpenDataLoaderJson() + odlAnalysisToAssembly()
        │        → AssemblyResult（每页段落 + bbox + fontSize）
        ├── 3. extractFormulasForTranslation()  （如有 VLM）
        │       crop 公式区域 → VLM 提取 LaTeX → {vn} 占位保护
        ├── 4. captureFormulaScreenshots()      （无论有无 VLM）
        │       公式区域截图 → placedFormulas → 渲染时贴回
        ├── 5. translateParagraphs()  逐段翻译
        ├── 6. LayoutPreservingRenderer / renderOverlayTranslated
        │       pdf-lib 绘制译文（优先 overlay 保留原图矢量）
        ├── 7. mergePageBytes()       合并多页
        ├── 8. importTranslatedBytes() 保存为 Zotero attachment
        └── 9. openSplitView()        左右分屏
```

---

## 2. 各阶段详解

### 2.1 PDF 解析（OpenDataLoader）

**模块**：`OpenDataLoaderPdfClient.ts` → `OpenDataLoaderJsonAdapter.ts`

- 通过 `nsIProcess.runwAsync` 调起 `java -jar opendataloader-pdf-cli.jar`
- 强制 `imageOutput: "embedded"`，使内嵌 raster 图以 base64 data URI 形式返回
- 输出 `PdfDocumentAnalysis`：每页含 paragraph / table / image / formula 等元素，每个元素带 `boundingBox + fontSize + text + pageNumber + 阅读顺序`

### 2.2 版面适配（odlAnalysisToAssembly）

**模块**：`odlToAssembly.ts`

- 将 ODL 的 JSON 输出转为 Leadero 内部的 `AssemblyResult` IR
- ODL 已经按段落切分好了文本块，因此 **跳过 ParagraphAssembler**（内置路径才需要）
- 输出 per-page `AssemblyResult`，每个段落自带坐标和字号

### 2.3 公式处理（formulaExtractor）

**模块**：`formulaExtractor.ts` + `ZoteroPdfRasterizer.ts`（`rasterizeRegionToDataURL`）

两步独立运行：

| 步骤 | 条件 | 动作 |
|------|------|------|
| VLM LaTeX 提取 | 配置了 vision model | crop 公式 bbox → VLM 识别 LaTeX → splice 回段落文本（`$...$` 保护） |
| 公式截图保底 | 所有情况 | crop 公式 bbox → 存 PNG → 渲染时贴回原坐标（VLM 失败时的 fallback） |

### 2.4 翻译（translateParagraphs）

**模块**：`translateParagraphs.ts`

- 调用 `createTranslator("translate.reader")`（即用户在 Leadero 设置中配置的翻译模型）
- 使用 `formulaPreservingPrompt`：`{vn}` 占位符不被翻译引擎改写
- 逐页串行翻译（避免 API rate limit）

### 2.5 渲染（LayoutPreservingRenderer）

**模块**：`LayoutPreservingRenderer.ts`

两种模式，优先 overlay：

| 模式 | 条件 | 行为 |
|------|------|------|
| **Overlay** | 能读到原 PDF bytes | 加载原 PDF → 在每页原文上叠加译文文字层 → 保留所有矢量图、表格线、原图 |
| **白底** | 读不到原 PDF bytes | 在 fresh white page 上绘制译文 → composite placedFormulas / placedImages → 尺寸匹配原文 |

行高按语言映射：中文 1.4、日文 1.1、俄文 0.8 等。

### 2.6 合并与存储（pdfMerge + translatedAttachment）

**模块**：`pdfMerge.ts` + `translatedAttachment.ts`

- `mergePageBytes`：将每页 `Uint8Array` 合并为多页 PDF
- `importTranslatedBytes`：保存为 Zotero attachment，挂到原文献 parent 下（标题 `译文 (zh-CN)`），便于 split-view sibling 查找

### 2.7 分屏打开（splitViewFactory）

**模块**：`splitViewFactory.ts`

- 创建新 tab，左右两个 `<browser>` 各加载一个 reader
- 5px 可拖拽 resizer
- 双向滚动同步（fraction-based mirror，content-realm scroll listener + 400ms backstop poll）
- 左侧 = 原文，右侧 = 译文 attachment

---

## 3. 右键菜单

| 菜单标签 | 流程 | 技术栈 |
|---------|------|--------|
| **分屏对照（不翻译）** | 找同文献下另一个 PDF → 直接左右并排 | 无翻译 |
| **翻译并分屏** | ODL 解析 → 翻译 → 渲染 → 分屏 | ODL JAR + LLM + pdf-lib |

缺 Java 或未配翻译模型时，进度窗口和错误提示会明确说明，不需要在菜单名里标注前置条件。

---

## 4. 已移除的内置路径

以下模块和入口属于 **已删除的内置 ORT/DocLayout-YOLO 路径**，于 2026-07-31 清理：

| 文件 | 移除原因 |
|------|---------|
| `splitTranslateOrchestrator.ts` | 依赖 `onnxruntime-web`，无法在 Zotero SpiderMonkey 加载 |
| `translatePdfLayout.ts` | 仅被内置路径引用 |
| `DocLayoutOnnxDetector.ts` | 仅被内置路径引用 |
| `LayoutArrayBuilder.ts` | 仅被内置路径引用 |
| `ParagraphAssembler.ts` | 仅被内置路径引用 |

相关测试 `test/split-translate-orchestration.spec.js`、`test/pdf2zh-integration.spec.js`、`test/pdf2zh-download.spec.js`、`test/pdf2zh-e2e-split.spec.js` 一并删除。

`ZoteroPdfRasterizer.ts` 中的全页栅格化函数 `zoteroPdfRasterizer` / `disposeRasterizer` 也随该路径移除，仅保留区域栅格化 `rasterizeRegionToDataURL`（被 ODL 公式提取器使用）。

---

## 5. 已知局限

| 局限 | 说明 |
|------|------|
| 矢量图（matplotlib 等） | ODL 不输出 draw instructions，译文中丢失 |
| 表格 / 网格线 | 不恢复（white-page / overlay 均不处理） |
| 旋转页面 | `/Rotate 90/270` 的坐标已处理（`applyRotation`），但复杂旋转下的字体基线对齐可能有偏差 |
| 大文件 | 逐页串行翻译，100+ 页 PDF 耗时较长 |
| JVM 依赖 | ODL 路径需要 Java 11+（缺失时引导下载 bundled JRE） |

---

## 6. 附录：关键文件索引

| 文件 | 职责 |
|------|------|
| `opendataloaderSplitAdapter.ts` | ODL 路径总编排 |
| `OpenDataLoaderPdfClient.ts` | ODL JAR 子进程通信 |
| `OpenDataLoaderJsonAdapter.ts` | ODL JSON → PdfDocumentAnalysis |
| `odlToAssembly.ts` | PdfDocumentAnalysis → AssemblyResult |
| `formulaExtractor.ts` | VLM 公式 LaTeX 提取 |
| `ZoteroPdfRasterizer.ts` | 区域截图（公式 crop） |
| `translateParagraphs.ts` | 共享翻译函数 |
| `LayoutPreservingRenderer.ts` | 共享渲染器（白底模式） |
| `renderOverlayTranslated`（同文件） | Overlay 模式渲染 |
| `pdfMerge.ts` | 多页合并 |
| `translatedAttachment.ts` | 保存为 Zotero attachment |
| `splitViewFactory.ts` | 分屏 reader + 菜单注册 + 滚动同步 |
| `JavaRuntimeManager.ts` | 下载 bundled JRE |

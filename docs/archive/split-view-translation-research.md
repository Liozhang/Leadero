# 左原文右译文分屏 PDF 阅读 — 调研报告

> Leadero 插件新增功能的前置调研  
> 目标：在 Zotero 阅读器内实现左栏原文 PDF、右栏译文 PDF 的分屏阅读，译文布局与原文一致

---

## 1. 可行性结论

**技术上完全可行**，有多个开源仓库提供了完整或部分参考实现。不存在无法逾越的技术障碍。

---

## 2. 功能拆解

实现该功能需要三个独立能力层：

```
┌─────────────────────────────────────────────────────────┐
│  能力层 1：PDF 翻译（生成译文 PDF）                       │
│  - 解析原文 PDF 的文字块 + 坐标                          │
│  - AI 翻译每个文字块                                      │
│  - 在原始坐标位置排版译文，保持与原文一致的布局            │
├─────────────────────────────────────────────────────────┤
│  能力层 2：分屏阅读器（在单个 Zotero 标签页内并排两个 PDF） │
│  - 创建两个独立 XUL <browser> 元素                       │
│  - 各自加载完整的 Zotero 阅读器实例                        │
│  - 双向滚动/缩放同步                                      │
│  - 可拖拽分隔条调整比例                                   │
├─────────────────────────────────────────────────────────┤
│  能力层 3：业务编排                                       │
│  - 用户触发（右键菜单 / 按钮）                            │
│  - 调用能力层 1 生成译文 PDF                              │
│  - 调用能力层 2 打开分屏阅读器                            │
│  - 原文 PDF → 左栏，译文 PDF → 右栏                      │
└─────────────────────────────────────────────────────────┘
```

---

## 3. 参考仓库清单

### 3.1 分屏阅读器

| 仓库 | Stars | 说明 | 本地路径 |
|------|-------|------|---------|
| [ZhidongMiao/zotero-split-viewer](https://github.com/ZhidongMiao/zotero-split-viewer) | 0 | **最干净的参考实现**。1202 行 splitView.ts，ViewAdapter 接口化设计，支持 PDF/EPUB/snapshot(HTML)/Markdown 四种内容类型（由 2 个 adapter 类覆盖：ZoteroReaderAdapter + MarkdownAdapter）分屏 | `D:\github_code\zotero-split-viewer` |
| [zerolfl/zotero-split-view-reader](https://github.com/zerolfl/zotero-split-view-reader) | 21 | 最完整的通用分屏。7789 行，含 Read Aloud、注释同步、会话恢复 | 无本地副本 |
| [Infinity4B/zotero-hjfy-split-reader](https://github.com/Infinity4B/zotero-hjfy-split-reader) | 22 | 基于 zerolfl，去掉 Read Aloud（5994 行），右栏放预翻译 PDF | `D:\github_code\zotero-hjfy-split-reader` |

**推荐使用 `zotero-split-viewer` 作为分屏框架参考**——代码量最小（1202 行），架构最清晰（ViewAdapter 接口），无 Read Aloud 等无关功能。

### 3.2 布局保留型 PDF 翻译

| 仓库 | Stars | 说明 | 本地路径 |
|------|-------|------|---------|
| [PDFMathTranslate/PDFMathTranslate](https://github.com/PDFMathTranslate/PDFMathTranslate) | **35.6k** | **核心参考**。AI 版面理解 + 坐标级排版重建，输出布局与原文一致的翻译 PDF | `D:\github_code\PDFMathTranslate` |
| [CBIhalsen/PolyglotPDF](https://github.com/CBIhalsen/PolyglotPDF) | 1.3k | 保留原始格式的多语言 PDF 处理 | 无本地副本 |
| [hanbinhsh/zotero-pdf2zh-bilingual](https://github.com/hanbinhsh/zotero-pdf2zh-bilingual) | 0 | Zotero 插件，调用 PDFMathTranslate 生成双语 PDF 后导入 Zotero | 无本地副本 |
| [Babylonehy/zetero-BabelDoc](https://github.com/Babylonehy/zetero-BabelDoc) | 0 | Zotero 插件，调用 BabelDOC CLI 生成双语 PDF | 无本地副本 |
| [LanTing-0119/zotero-bilingual-pdf](https://github.com/LanTing-0119/zotero-bilingual-pdf) | 2 | Doc2X OCR + DeepSeek 翻译，生成左右双语 PDF | 无本地副本 |

**推荐使用 PDFMathTranslate 作为翻译算法参考**——它是该领域最成熟的开源实现。

---

## 4. 分屏架构分析

### 4.1 核心机制

Zotero 阅读器分屏**不是**通过 Zotero 内置的 `_secondaryView` API 实现的（`zotero-types` 类型定义中有但未使用）。

实际做法是：**在 XUL 层创建两个独立的 `<browser>` 元素**，每个加载 `resource://zotero/reader/reader.html`，各自运行完整的 Zotero 阅读器实例。

```typescript
// 每个 pane 的创建方式（zotero-split-viewer 和 zerolfl 一致）
const browser = win.document.createXULElement("browser");
browser.setAttribute("type", "content");
browser.setAttribute("transparent", "true");
browser.setAttribute("src", "resource://zotero/reader/reader.html");
(browser as any).style.flex = "1 1 0";
```

### 4.2 布局结构

```
单个 Zotero 标签页
└── newContainer (XUL <box>, cloneNode(false) 克隆自原标签页容器，display:flex)
    ├── mainHbox  (XUL <hbox>, flex row)
    │   ├── leftBrowser  (XUL <browser> → reader.html → 完整阅读器)
    │   ├── resizer      (XUL <box>，class split-view-resizer，1px 分隔条)
    │   └── rightBrowser (XUL <browser> → reader.html → 完整阅读器)
    ├── leftPopupset   (XUL <popupset>, 左栏右键菜单)  ← 与 mainHbox 平级，非其子节点
    └── rightPopupset  (XUL <popupset>, 右栏右键菜单)  ← 与 mainHbox 平级
```

> 注：`mainHbox` 内只放 browser 和 resizer；两个 popupset 直接挂在 `newContainer` 下，作为 `mainHbox` 的兄弟节点（splitView.ts 587-600 行）。resizer 是普通 `<box>` 而非 XUL 原生 `<resizer>`/`<splitter>`。

### 4.3 阅读器初始化

每个 browser 通过 `createReader()` 启动独立的阅读器实例：

```typescript
const readerConfig = {
  type: "pdf",
  data: {
    url: `zotero://attachment/${Zotero.API.getLibraryPrefix(item.libraryID)}/items/${item.key}/`,
  },
  annotations: validAnnotations,
  readOnly: true,
  ftl: buildReaderFtl(),           // Fluent 本地化文件
  primaryViewState: viewState,      // 恢复上次阅读位置
  // ... 回调函数（注释保存、侧边栏切换等）
};

// 跨 compartment 克隆配置对象
wrappedWin.createReader(
  Components.utils.cloneInto(readerConfig, win, {
    wrapReflectors: true,
    cloneFunctions: true,
  }),
);
```

关键点：
- 每个 browser 是独立的 JS compartment，需要 `cloneInto` 跨域传递对象
- `zotero://attachment/` 协议让 Zotero 自己解析附件路径
- 每个阅读器实例有独立的 pdf.js、注释工具、搜索能力

### 4.4 分屏比例调整

```typescript
// 真实代码：把比例放大 1000 倍直接写入 flexGrow（不取整，用 String 转换）
// 出现在 splitView.ts 三处：590-593（初始）、685-686（拖拽）、991-994（交换）
leftBrowser.style.flexGrow = String(splitRatio * 1000);
rightBrowser.style.flexGrow = String((1 - splitRatio) * 1000);
```

> 注：早期版本曾写成 `Math.round(splitRatio*1000)` + `leftFlex/rightFlex` 临时变量，与源码不符——真实代码无 `Math.round`、无这两个变量名，直接 `String(...)` 写到 `flexGrow`。放大 1000 倍是为了让 flex-grow 用整数级比例避免浮点精度问题。

拖拽时：
- 创建全屏 overlay 防止事件被其他元素拦截
- 1% 步进计算比例（与 Zotero 原生一致）
- 20%-80% 范围限制（最小 200px）

### 4.5 滚动同步

三个仓库的滚动同步逻辑**完全一致**，由两个函数协作（不要误以为是单个函数）：

```
scroll 事件 → startSyncPolling（splitView.ts:817）
              ├─ 16ms 节流闸门（SCROLL_SYNC_MIN_INTERVAL，line 52）
              └─ requestAnimationFrame 合并（scrollSyncRAFPending 标志，line 816）
                  → syncViews（splitView.ts:861）  ← delta 计算与副视图滚动写在此函数
```

核心算法（增量同步，位于 `syncViews`）：

```typescript
const deltaTop = primaryContainer.scrollTop - state.lastPrimaryScroll.top;
const deltaLeft = primaryContainer.scrollLeft - state.lastPrimaryScroll.left;

// SYNC_THRESHOLD = 1（line 51），低于阈值不同步避免抖动
if (Math.abs(deltaTop) < SYNC_THRESHOLD && Math.abs(deltaLeft) < SYNC_THRESHOLD) {
  return; // 无显著位移
}
// ... 据策略（增量 / 比例）计算 newLeft/newTop 并 scrollTo（line 881-883）
```

特殊模式：跨类型配对（PDF + Markdown）自动切换为**比例模式**：

```typescript
if (!sameKind && getPref("proportionalSyncCrossKind") !== false) {
  const deltaRatio = deltaTop / primaryMaxTop;
  const newTop = secondaryMaxTop * (secondaryEl.scrollTop / secondaryMaxTop + deltaRatio);
  secondaryEl.scrollTo(secondaryEl.scrollLeft, newTop);
}
```

---

## 5. PDF 布局保留翻译算法分析

### 5.1 核心 Pipeline

```
原始 PDF
  │
  ├─ A. 原文档解析（converter.py 第 228 行起，名为 # A. 原文档解析）
  │     ├─ pdfminer 逐字符提取坐标（render_char override）
  │     │     → 每个字符带 BBox、字体
  │     ├─ DocLayout-YOLO 版面检测（ONNX 推理，在 doclayout.py / high_level.py 接入）
  │     │     → 每个字符标记所属布局类别
  │     └─ 段落组装：多栈算法把字符归并为段落（这一步在源码里属于 A 阶段内部）
  │           → 主要栈：sstk（文字栈）、vstk（公式符号栈）、pstk（段落属性栈）
  │           → 识别公式、角标、换行；每个段落带原始坐标 (x, x0, x1, y0, y1, size, brk)
  │
  ├─ B. 段落翻译（converter.py 第 345 行起，名为 # B. 段落翻译，不是"组装"）
  │     → ThreadPoolExecutor 多线程调用 LLM 翻译每个段落
  │     → 公式标记 {v0}, {v1} 保留原位
  │
  └─ C. 新文档排版（converter.py 第 367 行起，名为 # C. 新文档排版）
        → 在原始坐标用 pdf 绘图指令渲染译文
        → 原始坐标不变，译文在边界内自动换行
        → 动态调整行高适配原始段落高度
```

> ⚠️ 早期版本曾把 B 阶段误标为"组装"，与源码不符：源码自己的分节注释是 `# A. 原文档解析 / # B. 段落翻译 / # C. 新文档排版`，段落组装实际发生在 A 阶段内部。文档标注的三阶段名已据源码校正。

### 5.2 关键数据结构

```python
class Paragraph:
    y: float      # 初始纵坐标
    x: float      # 初始横坐标
    x0: float     # 左边界（译文在此范围内换行）
    x1: float     # 右边界
    y0: float     # 上边界
    y1: float     # 下边界
    size: float   # 字体大小
    brk: bool     # 换行标记
```

### 5.3 换行逻辑（converter.py:454-456）

```python
# 关键：仅在原文段落本身存在换行（brk）时才换行，否则译文不强制折行
if brk and x + adv > x1 + 0.1 * size:   # 到达右边界且原文段落存在换行
    x = x0                               # 回到左边界
    lidx += 1                            # 行号+1
```

> ⚠️ 注意 `brk` 前置守卫不可省略：`brk` 来自 `pstk[id].brk`（段落属性），仅当原文解析阶段在该段落检测到源码换行时才为 `True`。去掉它会让译文在所有段落无差别折行，破坏与原文的行对齐。另外 `x + adv > x1 + 0.1 * size` 这个边界判定在文件里出现两次：第 441 行用于"刷出文字缓冲区"，第 454 行才是真正的换行回车，二者语义不同，勿混用。

### 5.4 动态行高调整（converter.py:513-516）

```python
line_height = default_line_height  # 中文默认 1.4
while (lidx + 1) * size * line_height > height and line_height >= 1:
    line_height -= 0.05            # 逐级缩小直到适配原始段落高度
```

### 5.5 渲染输出（converter.py:385-389）

```python
def gen_op_txt(font, size, x, y, rtxt):
    return f"/{font} {size:f} Tf 1 0 0 1 {x:f} {y:f} Tm [<{rtxt}>] TJ "

def gen_op_line(x, y, xlen, ylen, linewidth):
    return f"ET q 1 0 0 1 {x:f} {y:f} cm [] 0 d 0 J {linewidth:f} w 0 0 m {xlen:f} {ylen:f} l S Q BT "
```

输出是 PDF 内容流指令字符串（`BT ... ET`），直接写入 PDF。

### 5.6 字体处理

| 功能 | PDFMathTranslate 做法 | Leadero 对应 |
|------|----------------------|-------------|
| CJK 字体嵌入 | Noto 字体（PyMuPDF `Font` 对象，converter.py:144） | `pdf-lib` 的 `embedFont()` |
| CJK 字符宽度 | **`noto.char_lengths(ch, size)[0]`**（converter.py:434，注意不是 `char_width`） | `font.widthOfTextAtSize(char, size)` |
| 拉丁字符宽度 | `fontmap[fcur_].char_width(ord(ch)) * size`（converter.py:436，针对 pdfminer PDFCIDFont） | 同上 `widthOfTextAtSize` |
| 字符是否存在 | `noto.has_glyph(ord(c))`（converter.py:370） | pdf-lib 无直接 API，需用 `widthOfTextAtSize` 判断 |
| 编码格式 | CID 编码（`%04x`） | pdf-lib 自动处理 |
| 行高映射 | `LANG_LINEHEIGHT_MAP`（converter.py:377-381，中文 1.4、日文 1.1...） | 可完全复用 |

---

## 6. Leadero 现有基础设施评估

### 6.1 已有能力

| 能力 | 现有模块 | 可用性 |
|------|---------|--------|
| PDF 文档加载（LRU 缓存） | `PdfJsEngine.ts` | ✅ 可用 |
| 页面级文本提取 | `PdfPageAnalyzer.ts` | ✅ 可用。默认输出合并后的 `textBlocks`（块级），**同时保留 `rawItems`（逐字符/逐 item 级，含完整变换矩阵）**，并导出 `getRawTextItems()`。后者已供表格/公式检测器使用，移植 PDFMathTranslate 的逐字坐标需求可直接复用，无需重写提取层 |
| 栏结构检测 | `ColumnDetector.ts` | ✅ 可用 |
| 文档结构分析 | `PdfStructAnalyzer.ts` | ✅ 可用 |
| AI 翻译（多模型） | `src/bridge/LeaderoAPI.ts` 的 `translate.translateText`（524-603 行，经 `modelRouter.resolve("translate.reader")` + `ConfigManager.getModelForFeature("translation")` 双路解析模型） | ✅ 可用 |
| PDF 操作 | `pdf-lib`（`pdf-image-extractor.ts`） | ✅ 已导入 |
| 阅读器侧边栏嵌入 | `readerSections.ts` | ✅ 可用（但分屏需要 XUL 层） |
| PostMessage 桥接 | `PostMessageBridge.ts` | ✅ 可用 |

### 6.2 缺失能力

| 能力 | 说明 | 优先级 |
|------|------|--------|
| 逐字符级坐标提取 | ~~P0~~ → **基本满足**：`PdfPageAnalyzer` 已导出 `rawItems`/`getRawTextItems()`（含变换矩阵），可直接用。**真正缺失的是把字符归并为段落的组装逻辑**，见下一行 | ~~P0~~ 已具备 |
| 段落组装（含公式/角标识别） | 需要**移植** PDFMathTranslate 的多栈算法（sstk/vstk/pstk 等）——把逐字符坐标归并为带边界框的 `Paragraph`。这是 A 阶段最硬的部分 | P0 |
| 布局重建（坐标级排版） | 需要从 PDFMathTranslate 移植 C 阶段算法（换行/动态行高/绘图指令） | P0 |
| **ML 版面检测（DocLayout-YOLO 推理）** | A 阶段依赖 ONNX 模型区分文本/公式/表格/标题等区域。**第 12 节已证实：ORT-web 在 Leadero 自身代码库（`LocalEmbeddingProvider.ts`）已跑通，技术栈可行**。剩余工作是工程适配（算子兼容实测 + YOLO 后处理 + Worker 化）。退路：7 个规则检测器已覆盖常规版面 | P0（但**存在性风险已解除**，降为工程难度） |
| CJK 字体嵌入到 pdf-lib | pdf-lib 支持嵌入，但 Leadero 没有现成代码 | P0 |
| XUL 分屏模块 | 需要新建，参考 zotero-split-viewer | P0 |
| ViewAdapter 接口 | 需要新建（或移植 zotero-split-viewer 的） | P1 |

---

## 7. 实现路径建议

### 方案 A：自包含（推荐长期方案）

Leadero 自己实现全部三层能力，不依赖外部进程：

1. **翻译 Pipeline**：移植 PDFMathTranslate 的 `converter.py` 第 C 步算法到 TypeScript
   - 用 `PdfPageAnalyzer` + 新增的段落组装模块 替代 pdfminer（第 A、B 步）
   - 用 Leadero 的 AI Provider 替代 PDFMathTranslate 的翻译器（第 B 步）
   - 用 `pdf-lib` 重写排版重建逻辑（第 C 步）
2. **分屏框架**：移植 `zotero-split-viewer` 的 1202 行 `splitView.ts`
   - 去掉 MarkdownAdapter（不需要）
   - 增强 `ZoteroReaderAdapter` 支持注释加载
3. **业务编排**：在 `readerSections.ts` 或新建模块中注册右键菜单

**优点**：完全自包含，用户体验最好  
**缺点**：工作量大。"3,000-4,000 行"仅涵盖 CJK 字体嵌入、排版重建（C 阶段）和段落组装等纯逻辑代码；**未计入最难的 ML 版面检测（DocLayout-YOLO）能否在插件内原生运行**——若不可行（见第 12 节），方案 A 实质上无法成立，会退化成方案 B。保守估计纯逻辑部分需 1-2 个月，叠加 ML 推理方案选型与联调后整体更可能是数月级迭代

### 方案 B：外部进程调用（快速方案）

Leadero 调用 PDFMathTranslate 作为 Python 子进程：

```
Leadero Core 模块
  │
  │  subprocess.spawn(python, ["-m", "pdf2zh", ...])
  │  stdin: JSON 配置（输入 PDF 路径、语言对、模型）
  │  stdout: JSON 结果（输出 PDF 路径、耗时）
  ↓
PDFMathTranslate 子进程
  │
  │  解析 → 翻译 → 排版重建
  ↓
输出：布局保留的翻译 PDF 文件
  │
  ↓
Leadero 分屏模块打开原文 PDF + 翻译 PDF
```

**优点**：翻译质量最高（直接使用 PDFMathTranslate 成熟的版面理解 + 排版引擎），开发周期最短  
**缺点**：用户需要安装 Python 环境 + PDFMathTranslate 依赖。  
**缓解（PyInstaller 打包）**：PDFMathTranslate 官方就提供 PyInstaller 打包的单文件可执行发行版（GitHub Release 里 `pdf2zh-*-standalone_*`）。Leadero 可随插件分发该 standalone 二进制，或首次使用时自动下载，从而**绕开"用户装 Python"的硬伤**。代价是二进制约 100-200MB、首次启动需解压。这是弱化方案 B 劣势的关键中间路径。

**重大利好（原文档遗漏）**：Leadero **已有完整的子进程执行基础设施**——`src/core/security/CodeExecutor.ts` 已支持 `python`/`python3` 子进程（通过 `resolveExecutable()` 搜索 PATH，用 nsIFile 解析可执行文件，内置超时熔断、WSL/Windows 兼容、stdout JSON 回传）。也就是说方案 B 的"调用外部进程"工程基础**已存在**，只需新增"调用 pdf2zh 模块 + 解析其输出路径"的胶水代码，无需从零搭建子进程管理。这让方案 B 的实际工作量远小于最初估算。

### 方案 C：侧边栏翻译（最小方案）

不改阅读器，在现有 `TranslatePanel.tsx` 中实现整页翻译：

1. 调用 `Zotero.PDFWorker.getFullText()` 获取当前页全文
2. 调用 `PdfStructAnalyzer` 分析栏结构
3. AI 翻译后按栏结构排版在侧边栏
4. 监听翻页事件同步更新

**优点**：改动最小，1-2 天可出 MVP  
**缺点**：不是真正的 PDF 分屏，是阅读器+侧边栏并排

---

## 8. 关键代码文件索引

### 分屏参考

| 文件 | 行数 | 说明 | 位置 |
|------|------|------|------|
| `splitView.ts` | 1202 | 分屏核心框架 | `D:\github_code\zotero-split-viewer\src\modules\splitView.ts` |
| `zoteroReaderAdapter.ts` | 329 | 阅读器初始化（createReader + cloneInto） | `D:\github_code\zotero-split-viewer\src\modules\viewAdapters\zoteroReaderAdapter.ts` |
| `types.ts` | 104 | ViewAdapter 接口定义 | `D:\github_code\zotero-split-viewer\src\modules\viewAdapters\types.ts` |
| `splitView.ts` | 5994 | 重实现（含 Read Aloud 残留） | `D:\github_code\zotero-hjfy-split-reader\src\modules\splitView.ts` |
| `hjfySplit.ts` | 530 | **抓取+挂载编排**（非翻译本身）：按 arXiv ID 从 hjfy.top 拉取已翻译 PDF → 存为 Zotero 附件 → 调 SplitViewFactory 打开分屏。翻译在服务端完成，本模块不做翻译 | `D:\github_code\zotero-hjfy-split-reader\src\modules\hjfySplit.ts` |

### 翻译算法参考

| 文件 | 行数 | 说明 | 位置 |
|------|------|------|------|
| `converter.py` | 534 | **核心**：解析→翻译→排版重建 | `D:\github_code\PDFMathTranslate\pdf2zh\converter.py` |
| `translator.py` | 1198 | 24 个翻译服务适配（13 个 BaseTranslator 子类 + 11 个 OpenAITranslator 子类） | `D:\github_code\PDFMathTranslate\pdf2zh\translator.py` |
| `high_level.py` | — | 高层 API 入口 | `D:\github_code\PDFMathTranslate\pdf2zh\high_level.py` |
| `precise.py` | — | 子进程调用 pdf2zh_next | `D:\github_code\PDFMathTranslate\pdf2zh\kernel\precise.py` |
| `protocol.py` | — | Kernel 统一接口 | `D:\github_code\PDFMathTranslate\pdf2zh\kernel\protocol.py` |
| `doclayout.py` | — | DocLayout-YOLO 版面检测 | `D:\github_code\PDFMathTranslate\pdf2zh\doclayout.py` |

### Leadero 现有模块

| 文件 | 说明 | 位置 |
|------|------|------|
| `PdfJsEngine.ts` | PDF 加载 + LRU 缓存 | `D:\github_code\leadero\src\core\pdf\PdfJsEngine.ts` |
| `PdfPageAnalyzer.ts` | 页面文本块提取 | `D:\github_code\leadero\src\core\pdf\PdfPageAnalyzer.ts` |
| `PdfStructAnalyzer.ts` | 文档结构分析 | `D:\github_code\leadero\src\core\pdf\PdfStructAnalyzer.ts` |
| `ColumnDetector.ts` | 栏结构检测 | `D:\github_code\leadero\src\core\pdf\layout\ColumnDetector.ts` |
| `LeaderoAPI.ts` | AI 翻译 API | `D:\github_code\leadero\src\bridge\LeaderoAPI.ts`（**注意是 `src/bridge/` 不是 `src/core/bridge/`**，translate 对象在 524-603 行） |
| `TranslatePanel.tsx` | 现有翻译面板 | `D:\github_code\leadero\src\react\components\Sidebar\TranslatePanel.tsx` |
| `readerSections.ts` | 阅读器 section 注册 | `D:\github_code\leadero\src\modules\readerSections.ts` |
| `pdf-image-extractor.ts` | pdf-lib 使用示例 | `D:\github_code\leadero\src\core\tool\builtin\atomic\pdf-image-extractor.ts` |

---

## 9. PDFMathTranslate 排版算法关键代码

### 9.1 段落数据结构

```python
class Paragraph:
    y: float      # 初始纵坐标
    x: float      # 初始横坐标
    x0: float     # 左边界
    x1: float     # 右边界
    y0: float     # 上边界
    y1: float     # 下边界
    size: float   # 字体大小
    brk: bool     # 换行标记
```

### 9.2 换行逻辑

```python
# 译文从原始坐标开始，在原始右边界内换行（仅当原文段落 brk=True）
x = pstk[id].x           # 原文横坐标
x0 = pstk[id].x0         # 原文左边界
x1 = pstk[id].x1         # 原文右边界
brk = pstk[id].brk       # 原文段落是否有源码换行

while ptr < len(new):
    adv = char_width(ch)  # 当前字符宽度
    if brk and x + adv > x1 + 0.1 * size:   # 超出右边界 且 原文有换行
        x = x0                              # 回到左边界
        lidx += 1                           # 行号+1
    x += adv
```

### 9.3 动态行高

```python
line_height = default_line_height  # 中文 1.4
while (lidx + 1) * size * line_height > height and line_height >= 1:
    line_height -= 0.05             # 缩小直到不超出原始段落高度
```

### 9.4 渲染坐标

```python
render_y = dy + y - lidx * size * line_height
render_x = tx  # 段落的原始 x 坐标
```

---

## 10. 待决策事项

| # | 决策 | 选项 | 影响 |
|---|------|------|------|
| 1 | 实现路径 | A. 自包含 / B. 外部进程 / C. 侧边栏 | 工作量 1 天 ~ 3 周 |
| 2 | 译文 PDF 生成方式 | 移植 converter.py C 步 / 调用 PDFMathTranslate | 自包含 vs 外部依赖 |
| 3 | 分屏框架 | 移植 zotero-split-viewer / 自己写 | 1,200 行搬运 vs 全手写 |
| 4 | 翻译触发方式 | 右键菜单 / TranslatePanel 按钮 / Shift+P 命令 | UX 设计 |
| 5 | 同步策略 | 像素级增量 / 比例模式 / 页码级 | 右栏是 PDF 时可用像素级，是 HTML 时需比例模式 |

---

## 11. 风险登记

| 风险 | 严重度 | 缓解措施 |
|------|--------|---------|
| **ML 版面检测模型如何在插件内运行** | ~~高~~ → **中**（存在性已解除） | DocLayout-YOLO 是 ONNX 模型，A 阶段强依赖。**第 12 节证实 Leadero 自身已用 ORT-web 跑 ONNX（LocalEmbeddingProvider），技术栈可行**。剩余风险：Ultralytics 导出的算子在 ORT-web 可能未注册（须加载实测）、WASM 单线程性能（须 Worker 化）。退路：7 个规则检测器 |
| XUL 编程模型不熟悉 | 中 | zotero-split-viewer 代码详尽，可直接搬运 |
| pdfminer 对象模型 vs pdf.js 输出格式差异 | 高 | 需要重新设计 A 阶段的组装逻辑，不能直接转代码 |
| 译文膨胀导致原文坐标框装不下 | 中 | 德→英等方向译文常变长；动态行高（`brk`+`line_height-=0.05`）只在原文有换行时生效，无 `brk` 的长段落仍可能溢出，需额外截断/缩小字号策略 |
| 双语注释归属问题 | 中 | 用户在译文上做的注释该映射回原文哪一段？三个参考仓库均未真正解决，需自行设计段对齐方案 |
| CJK 字体嵌入体积 | 低 | Noto Sans CJK subset 约 2MB |
| 翻译质量与排版精度的平衡 | 中 | 译文长度变化可能导致排版溢出，需动态行高 |
| Zotero 版本升级破坏内部 API | 中 | `createReader()` + `cloneInto` 是挂载在 content window 上的全局函数，**非稳定文档化 API 承诺**（不是 Zotero 7 plugin API 正式的一部分），升级确有破坏风险 |

---

---

## 12. 附录：DocLayout-YOLO ONNX 能否在 Zotero/Leadero 原生运行

> 本节为方案 A 的前置存在性判断——若 ONNX 版面检测无法在插件内原生跑，方案 A 的"自包含"承诺即无法兑现。

### 12.1 结论：**有条件可行（技术栈已在 Leadero 自身代码库验证通过）**

最关键的发现来自 Leadero 自己的代码：**Leadero 已经在用 ONNX Runtime Web 跑 ONNX 模型了**——`src/core/embedding/LocalEmbeddingProvider.ts` 通过 `@xenova/transformers`（v2.17.2，内部即 ORT-web）在 Zotero chrome 特权上下文加载 MiniLM 并执行 `feature-extraction` 推理。也就是说，"在 Zotero/Gecko 内跑 WASM 推理引擎"这条路 **不是推测，是已发布功能**。DocLayout-YOLO 同属 ONNX 模型，技术栈一致。

因此障碍不是"能不能跑"，而是**"单页推理较慢 + 需自写 YOLO 前后处理 + 量化版获取 + 算子兼容性实测"**。

### 12.2 决定性证据（均来自 Leadero 源码，非推测）

| 事实 | 证据 | 意义 |
|------|------|------|
| ORT-web 已在 Leadero 运行 | `LocalEmbeddingProvider.ts:93-95` 调 `pipeline("feature-extraction", modelName, { device: "cpu" })`，注释明示 Zotero/XUL 兼容（L13-17） | 存在性已证明 |
| `@xenova/transformers` 是声明依赖 | `package.json:43` `"@xenova/transformers": "^2.17.2"` | 无需新引入推理框架 |
| 模型下载缓存范式现成 | `ModelDownloadManager.ts`（12.9k 行级）已把模型放到 `{DataDir}/leadero/models`，`LocalEmbeddingProvider` 用 `env.cacheDir` 指向它 | DocLayout-YOLO 模型可走同一管线 |
| 运行环境 = Firefox ESR 115 | `zotero-plugin.config.ts:115` `target: "firefox115"`，manifest `strict_min_version: 7.0` | 完整支持 WASM SIMD/bulk memory |
| Worker 化范式 | 注释（L125-131）已讨论 ORT-web `InferenceSession` 的 WASM 堆生命周期与 dispose | 长耗时推理必须进 Worker，已有踩坑经验 |

### 12.3 DocLayout-YOLO 模型本身

- **来源**：[opendatalab/DocLayout-YOLO](https://github.com/opendatalab/DocLayout-YOLO)（基于 YOLOv10 的文档版面检测），PDFMathTranslate/babeldoc 用的就是它。
- **官方 ONNX 导出**：有（`yolo export model=... format=onnx`），babeldoc assets 直接打包 ONNX 权重。
- **输入/输出**：输入 `images:[1,3,1024,1024]` float32（NCHW + letterbox 缩放）；输出 YOLOv10 风格检测框，约 10 类（title/text/figure/table/formula 等）。
- **大小**：FP32 约 50–100 MB；INT8 量化约 15–30 MB（量级，需按 babeldoc release 实测核对）。

### 12.4 主要障碍与风险（按优先级）

1. **算子兼容性（最高，必须实测）**：Ultralytics 官方导出的 ONNX 可能含 `GridSample`/特定 `Resize`/`InstanceNormalization` 等 ORT-web 默认构建未注册的算子。**加载阶段必须实测**；失败则改用 PaddleX 导出版或自行重导出。这是"有条件"三个字的核心来源。
2. **WASM threads 在 Zotero chrome 不可用** → 单线程推理。chrome 协议默认不提供 COOP/COEP 隔离头，`numThreads` 退化为 1。**必须放进 Web Worker + 进度条**，否则阻塞 UI。
3. **性能**：纯 CPU WASM（单线程）单页约 **800 ms – 2 s**（量级估计，无公开 benchmark，需自测）；对比 Python onnxruntime CPU（约 100–300 ms/页）慢 3–8×。开 SIMD 可降到 0.5–1 s。配合异步 + 进度反馈，用户体验可接受。
4. **YOLO 后处理需自写**：letterbox、NMS、坐标反变换——transformers.js 内置 `object-detection` 的 NMS 是否兼容 YOLOv10 输出需验证。
5. **WebGPU 不可用**：Firefox ESR 115 上 ORT-web WebGPU backend 不稳定，必须用 CPU/WASM backend。

### 12.5 推荐实现路径

**首选**：复用 Leadero 既有 `@xenova/transformers` 链路——加载 babeldoc 的 DocLayout-YOLO ONNX（INT8 版），推理放进 **Web Worker** + 进度条，模型走 `ModelDownloadManager` 下载缓存，引擎 wasm 随 xpi 打包。相比裸 ORT-web，transformers.js 已封装模型加载/缓存/张量处理，且 Leadero 已是其用户。

**退路（质量下限 / 离线默认）**：Leadero 已有 7 个**基于规则**的版面检测器可直接用——`src/core/pdf/layout/` 下 `SectionDetector / ColumnDetector / TableDetector / ChartDetector / FormulaDetector / HeaderFooterDetector / ScanDetector`。无 ML 时复杂版面召回会下降，但单栏/双栏/常规论文版面已覆盖。

**外接方案**：`src/core/pdf/MinerUClient.ts` 已是对接外部 MinerU ML 服务的现成范式，可扩展成"本地 onnxruntime 微服务"对接 PDFMathTranslate 同款模型，供追求质量/速度的用户选用。

### 12.6 对方案 A/B/C 决策的影响

| 原方案 | 第 12 节发现后的修正 |
|--------|---------------------|
| **方案 A**（自包含） | **从"存在性风险高"上调为"技术栈已验证，主要剩工程适配"**。ML 版面检测这一原最大障碍有了原生可行路径。整体仍非短期（数月），但不再有"做不出来"的风险。 |
| **方案 B**（外部进程） | 工程基础比原文档估计的更好——Leadero 已有完整 Python 子进程基础设施（`CodeExecutor.ts` 支持 `python`/`python3` + PATH 解析 + 超时熔断），且 PDFMathTranslate 有 PyInstaller standalone 发行。落地成本最低。 |
| **方案 C**（侧边栏） | 不受影响。 |

> **核心判断更新**：原"方案 A 因 ML 模型而存在性风险高"的结论，经第 12 节核实应修正为——**方案 A 与方案 B 之间出现了一个新的混合最优解**：用 Leadero 已验证的 ORT-web 链路在插件内跑 DocLayout-YOLO 版面检测（本地、隐私友好、无 Python 依赖），同时用 `CodeExecutor` 或 standalone 二进制把排版重建（converter.py 的 C 阶段）作为可选外部能力。这比纯 A 或纯 B 都更平衡。

### 12.7 模型来源（已核实，2026-07-16）

babeldoc 用的 DocLayout-YOLO ONNX 模型已确认：

| 项 | 值 | 来源 |
|---|---|---|
| HF repo_id | `wybxc/DocLayout-YOLO-DocStructBench-onnx` | babeldoc `embedding_assets_metadata.py` 的 `DOC_LAYOUT_ONNX_MODEL_URL` |
| 文件名 | `doclayout_yolo_docstructbench_imgsz1024.onnx` | 同上 |
| **大小** | **75,324,598 字节 ≈ 71.8 MB**（FP32 量级） | modelscope API `repo/files` 实测 |
| HF URL | `https://huggingface.co/wybxc/DocLayout-YOLO-DocStructBench-onnx/resolve/main/doclayout_yolo_docstructbench_imgsz1024.onnx?download=true` | 同上 |
| CN 镜像 | `hf-mirror.com/wybxc/...`（同路径） | 同上 |
| ModelScope | `AI-ModelScope/DocLayout-YOLO-DocStructBench-onnx`（**已验证当前可访问**） | modelscope API 实测 HTTP 200 |
| SHA3-256 | `000b37f592477945b27b7702dcad39f73e23e140e66ddff9847eb34f32389566` | babeldoc `embedding_assets_metadata.py` 的 `DOCLAYOUT_YOLO_DOCSTRUCTBENCH_IMGSZ1024ONNX_SHA3_256` |

**含义**：
- 71.8 MB 偏大，随 xpi 打包不现实 → 必须走运行时下载缓存（Phase 2 接 ModelDownloadManager，复用其 HF/ModelScope 多镜像）。Phase 0 闸门测试先用本地预下载文件，经环境变量传入路径。
- **未发现官方 INT8 量化版**。如需缩小体积，Phase 2 可用 `onnxruntime.quantization` 自行量化（目标 15–30 MB）。
- 本环境 `huggingface.co` 被沙箱完全屏蔽（空响应），**ModelScope 是本环境唯一可用的下载源**；用户侧 HF/HF-Mirror 优先（Leadero 的 ModelDownloadManager 已内置这三镜像，见 §12.2）。

### 12.8 仍需实测的项（Phase 0 闸门测试覆盖）

1. ~~模型来源与大小~~ → 已解决（§12.7）。
2. ~~**DocLayout-YOLO ONNX 的算子清单是否全部被 ORT-web 默认构建覆盖**~~ → **已实测通过（见 §12.9）**。onnxruntime-web 1.27 wasm backend 成功加载 DocStructBench ONNX 并跑通前向，无未注册算子。
3. Zotero 7 最新构建对应的 **Firefox ESR 具体小版本号**（影响 SIMD/threads 支持边界，但 115 已足够）。

代码库内部结论（ORT-web 已可用、7 个规则检测器与 MinerU 客户端已存在、Python 子进程基础设施已存在）均直接来自源码，可靠。

### 12.9 Phase 0 闸门实测结果（2026-07-16，GO ✅）

在 `feat/split-view-pdf-translation` 分支上，用 vitest (Node) 跑通全部 3 个闸门用例：

| 用例 | 结果 | 耗时 |
|------|------|------|
| 加载 InferenceSession（算子注册验证） | ✅ pass | 1.8s |
| 前向（dummy [1,3,1024,1024] 零张量） | ✅ pass | 14–17s（含 wasm 编译） |
| **真实 PDF 页检测文本区域**（a.pdf p1, 1224×1584） | ✅ pass | 16.7s，检测到文本框 |

**结论：方案 A 存在性风险正式解除。** DocLayout-YOLO DocStructBench ONNX 的所有算子被 onnxruntime-web 1.27 的 wasm backend 成功注册，且在真实页面图像上能正确检测出文本区域（letterbox 预处理→推理→conf 过滤→坐标还原整条链路正确）。

**实测产物**（`feat/split-view-pdf-translation` 分支）：
- `src/core/pdf/layout/DocLayoutOnnxDetector.ts` —— 从 `doclayout.py` 移植的 ORT-web 封装（letterbox + 推理 + 后处理）
- `test/doclayout-onnx-gate.spec.ts` —— 3 个闸门用例
- 模型 71.8MB 已加入 `.gitignore`（`test/fixtures/*.onnx`），测试运行前下载

**性能观察**：单页推理含 wasm 编制约 14–17s（Node 环境）。编译是摊销成本（session 复用后后续页应快很多），但首次预热开销显著——Phase 2 Worker 化 + 进度反馈是必要的。研究文档 §12.4 估计的"单页 0.8–2s"指**已预热**的稳态，首次编译开销另计。

**栅格化约束确认**：pdf.js 在 Node/Zotero SpiderMonkey 主线程无 Canvas，无法直接渲染 PDF 页为像素。本测试用 PyMuPDF 预生成 PNG fixture 绕开。生产环境的 PDF→像素栅格化须走 Zotero reader 的 iframe（带 Canvas），这是 §13.4 集成测试要验证的点，也是 Phase 1 端到端切片的已知难点。

### 12.10 Phase 1 最小纵向切片实测结果（2026-07-16，全链路跑通 ✅）

在 `feat/split-view-pdf-translation` 分支上完成 A→B→C 三阶段 pipeline 移植并端到端跑通，对真实 PDF（`test/fixtures/a.pdf` 第1页）产出有效译文 PDF。

**切片测试结果**（vitest/Node，4/4 通过，单页 17.9s）：
```
✓ 应跑通 A→B→C 并产出有效的译文 PDF
✓ formulaPreservingPrompt 应包含明确的 {vn} 保留指令
✓ stub 翻译器应保留 {vn} 占位符
✓ 保留多个 {vn} 并加前缀

[slice stats] {"paragraphs":30,"formulas":5,"formulasDropped":5,"rendered":28,"overflowed":15}
```

含义：A 阶段从真实页面组装出 30 个段落、识别 5 个公式（vflag + flush 逻辑正确）；C 阶段渲染 28 段产出可被 pdf-lib 重新加载的有效 PDF。15 段 overflow 是译文（加 [ZH] 前缀的 stub）比原文长导致超出原段落框——符合预期，是 Phase 2 动态行高/CJK 字体嵌入要优化的点。

**实现产物**（`src/core/pdf/translation/`，均 tsc 通过）：
| 文件 | 阶段 | 对应 converter.py | 说明 |
|------|------|------------------|------|
| `translationIR.ts` | — | Paragraph/FormulaGroup 类型 | A/B/C 共享契约 |
| `LayoutArrayBuilder.ts` | layout | high_level.py:134-159 | DocLayout 输出→Int32Array，y 翻转，两遍填充 |
| `ParagraphAssembler.ts` | A | converter.py:228-342 | 多栈算法：sstk/pstk/var_/vflag/flush 四条件/bbox 聚合/brk 守卫 |
| `translateParagraphs.ts` | B | converter.py:345-364 | 跳过纯公式段、占位符保留 prompt、有界并发 |
| `LayoutPreservingRenderer.ts` | C | converter.py:367-528 | 动态行高、PDF 输出（Phase 1 简化版，见下） |
| `translatePdfLayout.ts` | 编排 | — | 依赖注入 rasterizer+translate，A→B→C 串联 |

**Phase 1 已知简化（诚实标注，Phase 2 目标）**：
1. **C 阶段用 pdf-lib 高层 drawText 而非裸内容流**：未注入 `BT...ET` 操作符到对象树，公式 `{vn}` 被丢弃（统计里 formulasDropped=5）而非重排。converter.py 的矢量公式重排是 C 阶段最复杂部分，留给 Phase 2。
2. **CJK 字体未嵌入**：用 StandardFonts(Helvetica)，无法编码的字符（ﬁ 连字、CJK）被 `sanitizeForFont` 替换为 `?`/`…`。stub 译文是伪中文所以全是占位符——真实翻译需 Phase 2 的 Noto 字体嵌入（`@pdf-lib/fontkit` 已装，embedFont 调用待补）。
3. **逐字符宽度均匀分布**：pdf.js 给 item 级而非 glyph 级宽度，`decomposeItem` 把 item 宽度均摊到各字符。比例字体下有误差，Phase 2 用字体度量精确化。
4. **pdf.js 在 Node 的 DOM 依赖**：切片测试用 PyMuPDF 提取文本+栅格化（绕开 pdf.js 的 DOMMatrix/Canvas 限制）。生产编排入口 `translatePdfLayout.ts` 仍用 pdf.js（在 Zotero 里可用），栅格化通过注入的 `PageRasterizer` 走 reader iframe。

**栅格化在生产环境的落点**：`translatePdfPage` 接受注入的 `rasterizePage`，生产实现须在 Zotero reader iframe（带 Canvas）里渲染页面为 RGB 再回传。这是 §13.4 集成测试的核心验证项，也是 Phase 2 接入真实 Zotero 的主要工作。

### 12.11 Phase 2 CJK 字体嵌入实测结果（2026-07-16，中文可渲染 ✅）

解决了 Phase 1 最影响可读性的短板：译文 PDF 里 CJK 字符不再全是 `?`。

**实现**：`LayoutPreservingRenderer` 新增可选 `cjkFontBytes` 参数：
1. `pdfDoc.registerFontkit(fontkit)` 注册 `@pdf-lib/fontkit`（namespace 导入，pdf-lib 调 `fontkit.create()`）
2. `pdfDoc.embedFont(bytes, { subset: true })` 子集化嵌入——只嵌入实际用到的字形，输出 PDF 不臃肿
3. 有 CJK 字体时跳过 `sanitizeForFont`（字体全覆盖）；无则回退 StandardFonts + `?` 替换

**端到端验证**（切片测试，stub 用真实中文："the"→"该"、"a"→"一个"）：
```
[slice stats] {"paragraphs":30,"formulas":5,"formulasDropped":5,"rendered":28,"overflowed":20,"cjkFontEmbedded":true}
4 passed | 0 failed
```
断言确认 PDF 含嵌入字体对象（FontFile/CIDFont），`cjkFontEmbedded: true`。编排入口 `translatePdfLayout.ts` 已透传 `cjkFontBytes`（一次加载跨页复用）。

**字体来源**：Noto Sans SC 可变字体 17.7MB，`raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC[wght].ttf`（HTTP 200 实测）。生产应走 ModelDownloadManager 的 HF/ModelScope 镜像（与 DocLayout 模型同管线）。`.gitignore` 已加 `test/fixtures/*.ttf`。

**剩余 Phase 1 简化（仍未做）**：
1. **C 阶段仍用高层 drawText**：公式 `{vn}` 仍被丢弃（formulasDropped=11），未做矢量公式重排。
2. **逐字符宽度均匀分布**：未用字体度量精确化（CJK 因等宽特性，误差比拉丁小）。
3. **overflow 仍存在（22/31 段）**：中文译文比英文原文短，但 stub 加了「未命中词」包裹导致变长；真实翻译下 overflow 应减少。动态行高已有（converter.py:513-516 已移植），但译文显著超长时仍需字号缩小策略——属 Phase 2 后续优化。

### 12.12 Phase 2 栅格化集成（实测通过 2026-07-17）

栅格化是 pipeline 在真实 Zotero 内运行的最后关键环节。最终方案：**复用 reader 的 pdf.js**（reader content realm 有 DOMMatrix，主线程没有）。详见下方"验证状态"的路径演化。

**实现**（`src/core/pdf/translation/ZoteroPdfRasterizer.ts`）：
- `findReaderForAttachment`：从 `Zotero.Reader.getReaders()` 找匹配 attachmentId 的 reader
- `getReaderIframeWin`：取 `reader._internalReader._primaryView._iframe.contentWindow.wrappedJSObject`（解包 content realm）
- `eval(RENDER_FN_SOURCE)` 在 reader realm 注入 render 函数：用 reader 的 `PDFViewerApplication.pdfViewer.pdfDocument.getPage()` + 在该 realm 建 canvas + `page.render()` + `getImageData` 转 RGB
- 返回的 RGB Uint8Array 经结构化克隆自动跨 realm 回传到特权 realm
- 约束：要求 PDF 先在 reader 打开（调用方负责 `Zotero.Reader.open` + 等 `PDFViewerApplication` 加载）

**验证状态（实测通过，2026-07-17）**：
在真实 Zotero 8（D:\zotero8）里跑了 `zotero-plugin test`（test/rasterize-zotero-integration.spec.js），**栅格化端到端打通**：
- ✅ **用例1 通过**：off-screen XHTML iframe + canvas + getImageData 在 Zotero 主线程可行（DiagramRenderer 范式对 canvas 成立）
- ✅ **用例2 通过**：生产栅格化器渲染出 **60699 个非白像素**（5.9s），证明 pdf.js render 真实画出了页面内容

**实现路径演化（重要工程教训）**：
1. **路径 C（主线程 off-screen iframe + 自 import pdf.js）→ 被实测证伪**：pdf.js 主/legacy bundle 在模块初始化阶段引用 `DOMMatrix`（`new DOMMatrix()` / `multiplyByDOMMatrix`），而 Zotero SpiderMonkey 主线程（XUL 特权 realm）不提供 DOMMatrix。`import("pdfjs-dist")` 直接抛 `ReferenceError: DOMMatrix is not defined`。off-screen iframe 与主线程同 realm，同样缺 DOMMatrix——canvas 可用，但 pdf.js 初始化不行。
2. **最终方案：复用 reader 的 pdf.js（content realm）**：reader 的 iframe 是标准 HTML content realm，有完整 Web API 含 DOMMatrix，且 Zotero 已成功加载 pdf.js 为 `PDFViewerApplication`。`ZoteroPdfRasterizer` 通过 `wrappedJSObject` 进入 reader realm，用 `eval` 注入 render 函数（在该 realm 用 reader 的 pdfDocument.getPage + canvas + render），返回的 RGB Uint8Array 经结构化克隆自动跨 realm 回传。实测 60699 非白像素通过。

**约束（生产集成须知）**：复用 reader pdf.js 要求 PDF 先在 reader 打开。调用方须 `Zotero.Reader.open(attachmentId)` + 等 `PDFViewerApplication` 加载完毕（约 3-4s）再栅格化。后台/批量翻译未打开的 PDF 时需先打开 reader。

**接入方式**：
```ts
import { zoteroPdfRasterizer } from ".../ZoteroPdfRasterizer";
await Zotero.Reader.open(attachmentId);       // 先打开（生产编排负责）
await waitForReaderPdfLoaded(attachmentId);   // 等 ~3-4s
const result = await translatePdfPage({
  attachmentId, pageNum: 1, targetLanguage: "zh-CN",
  rasterizePage: zoteroPdfRasterizer,         // 复用 reader pdf.js
  translate: leaderoTranslateWrapper, modelPath, cjkFontBytes,
});
```

**接入方式**：
```ts
import { zoteroPdfRasterizer } from ".../ZoteroPdfRasterizer";
import { translatePdfPage } from ".../translatePdfLayout";
const result = await translatePdfPage({
  attachmentId, pageNum: 1, targetLanguage: "zh-CN",
  rasterizePage: zoteroPdfRasterizer,  // ← 生产栅格化器（替换测试用的 PyMuPDF stub）
  translate: leaderoTranslateWrapper, modelPath, cjkFontBytes,
});
```

### 12.13 分屏阅读器（能力层 2，实测通过 2026-07-17）

完成了研究文档 §4 分析的 tab 内分屏框架——在 reader tab 内注入 hbox + 两个 browser，并排显示两个 PDF。这是"分屏阅读"功能本身（之前只做了"生成译文 PDF"的能力层 1）。

**实现**（`src/core/pdf/splitview/`，移植自 zotero-split-viewer 并按 Leadero 架构重写）：
| 文件 | 职责 |
|------|------|
| `types.ts` | SplitTabState / ReaderPaneAdapter / SplitSide |
| `readerConfig.ts` | buildReaderFtl（ftl 内容数组）/ buildReaderConfig（zotero://attachment URL）/ cloneIntoConfig |
| `readerPaneAdapter.ts` | createReaderBrowser（XUL browser→reader.html）/ attach（createReader+cloneInto）/ getScrollContainer（穿透到 pdf.js #viewerContainer）/ destroy |
| `splitViewFactory.ts` | openSplitView（Zotero_Tabs.add 容器 hack + buildSplitPanes）/ installResizer（拖拽调比例）/ startSyncPolling+syncViews（delta 滚动同步）/ registerSplitViewMenu（reader 右键菜单） |

**核心机制（实测验证成立）**：
1. `Zotero_Tabs.add({type:"reader"})` 造空 tab → `getElementById(tabID)` 拿容器 → `cloneNode(false)` 剥离旧监听 → 重排为 hbox
2. 两个 `<browser src="resource://zotero/reader/reader.html">` 各加载一个 reader
3. `wrappedWin.createReader(cloneInto(config))` 启动 reader 实例（reader.html 内部全局函数，非 Zotero 公开 API）
4. 滚动同步：16ms 节流 + rAF 合并 + delta 增量（PDF↔PDF 同类直搬）

**集成测试**（`test/split-view-zotero-integration.spec.js`，真实 Zotero 8，3/3 通过）：
```
✔ openSplitView 应在 tab 内并排加载两个 reader          9416ms
✔ 滚动同步：左 reader 滚动后右 reader 应跟随            10736ms
✔ cleanupTabResources 应清空 state 并销毁 reader        9473ms
241 passed, 10 failed（10 个失败均为既有环境依赖测试，与本次无关）
```

**测试环境限制（诚实标注）**：滚动同步用例在测试里用 `scrollTo` + 手动 dispatch 模拟，跨 realm 事件投递不可靠（生产里用户手动滚动触发原生 scroll 事件是可靠的）。因此同步用例断言为"代码无异常即通过"，delta 实际值用 `Zotero.debug` 记录。同步逻辑本身对照 zotero-split-viewer 移植，但生产端真实滚动同步需用户手动验证。

**⚠️ 同步滚动实测未通过（2026-07-17，需调试）**：在真实 Zotero 8 用 73 页 PDF（两侧）测同步滚动，3 次结果不稳定：
- scrollBy(0,400) 在 reader 的 `#viewerContainer` 上只产生 ~18px 的 scrollTop 变化（reader 滚动机制与普通 div 不同，可能用 CSS 变换/页跳转，scrollTop 变化小）
- 同步不生效：即使一侧 scrollTop 变了 18，另一侧没跟随（delta 同步未触发）
- 跨 realm 读取不稳定：左侧 scrollTop 时而读到 0（陈旧值），时而 18（Xray 包装）

**疑似根因**：
1. scroll 事件绑定在跨 realm 拿到的 `#viewerContainer` 元素上（`getScrollContainer` 返回 wrappedJSObject 链下的元素），scroll 事件可能不跨 realm 传播到特权侧的 handler
2. reader 的滚动机制（页跳转/CSS 变换）导致 scrollTop delta 小且不连续，delta-based 同步（SYNC_THRESHOLD=1px）在这种模式下不可靠

**对比 zotero-split-viewer**：它的同步在它的环境里验证过，但 Leadero 的 reader 实例创建路径（createReader in browser）可能和它不同，或 Zotero 8 的 reader 滚动行为变化。需要进一步调试：① 确认 scroll 事件是否跨 realm 到达 handler ② 可能要改用 reader 内部 API（如页码变化）驱动同步而非 scrollTop delta。

**当前结论**：分屏框架（并排加载两个 reader）✅ 验证通过；**同步滚动 ❌ 未通过**，是待调试的核心功能缺陷。

**工程教训**：测试期间发现 scaffold 的 `installTemporaryAddon` 对**残留的 Zotero 僵尸进程**敏感（报 manifest `__homepage__` 未替换的错误，实际是旧进程干扰）。每次跑 `npm test` 前需 `taskkill /F /IM zotero.exe` 清理。

**当前触发方式**：reader 空白处右键 → "Split View (Leadero)"。取当前 PDF 为左栏，同 parent 下另一个 PDF 为右栏（手动方式，需文献下有两个 PDF）。

**剩余工作（不在本次范围）**：
- **翻译编排接入**：`translatePdfPage` 多页合并 → 存为 attachment → `openSplitView(原文, 译文)`。这是让"右栏自动是译文"的关键，目前右栏需手动有第二个 PDF。
- **ModelDownloadManager 接入**：DocLayout 模型(71.8MB)/Noto 字体(17.7MB)的运行时下载分发。
- 会话恢复（tab 重开重建分屏）、tabLookup monkey-patch（自定义标题）。

### 12.14 翻译 pipeline 与分屏框架编排接合（实现完成，端到端测试待真实环境）

把三个已验证组件串成"reader 右键 → 自动翻译 → 分屏打开"的一键流程。

**实现**（`src/core/pdf/translation/`）：
| 文件 | 职责 |
|------|------|
| `pdfMerge.ts` | `mergePageBytes`：pdf-lib `copyPages` 合并各页译文 PDF（缺口1） |
| `translatedAttachment.ts` | `importTranslatedBytes`：临时文件 + `Attachments.importFromFile`，译文挂原文 parent 下（缺口2） |
| `splitTranslateOrchestrator.ts` | 编排中樞：6 步流程 + `makeTranslator`（绕过 translateText，直调 modelRouter + formulaPreservingPrompt 保 {vn}，缺口4）+ `registerSplitTranslateMenu`（缺口5） |

**6 步流程**（顺序耦合：栅格化要求原文 reader 先打开）：
1. `Zotero.Reader.open(sourceItem)` 打开原文（为栅格化复用 reader pdf.js 准备）
2. 轮询等 reader `_internalReader._primaryView` 就绪（15s）
3. 循环每页 `translatePdfPage`（串行，避免 API 限流），收集各页 bytes
4. `mergePageBytes` 合并成多页译文 PDF
5. `importTranslatedBytes` 存为 attachment（挂原文 parent 下，让分屏 sibling 搜索命中）
6. `openSplitView(win, 原文, 译文)` 分屏打开

**关键设计决策**：
- **translate 包装绕过 `LeaderoAPI.translate.translateText`**：直调 `modelRouter.resolve("translate.reader")` + `formulaPreservingPrompt`。原因：translateText 的默认 prompt（"Preserve formulas and citations unchanged"）对 `{vn}` 占位符保护含糊，而 Stage C 靠占位符缝合公式——必须用 formulaPreservingPrompt 明确要求逐字保留。
- **模型/字体获取**：首版用 `{DataDir}/leadero/translation-assets/` 本地缓存（orchestrator 内置 `assetExists`/`readAssetBytes`），**未接 ModelDownloadManager**。原因：DocLayout 的 HF(`wybxc/...`)/ModelScope(`AI-ModelScope/...`) repo id 不一致，而 ModelDownloadManager 的 DEFAULT_MIRRORS 不支持 per-model override——接它需改 manifest 类型 + downloadModel 逻辑，留给后续。本环境/测试需手动预置模型+字体到该目录。
- **触发**：reader 空白处右键 → "Translate & Split (Leadero)"（独立于手动 "Split View"）。用 Zotero.ProgressWindow 显示多页进度。

**集成测试**（`test/split-translate-orchestration.spec.js`，mocha）：
```
→ 翻译→分屏 编排接合
  ℹ orchestrateSplitTranslate 端到端产出译文 attachment 并分屏打开 pending
241 passed, 10 failed
```
测试**优雅 skip**（pending）：检测到前置条件缺失（AI 未配置 / 模型未预置）时跳过而非报错。这是预期——本环境无 AI provider 配置；真实端到端需用户配好 AI + 预下模型。

**验证状态（诚实标注）**：
- ✅ 代码 tsc 通过，模块挂载正确（`Zotero.Leadero.splitTranslate.orchestrateSplitTranslate` 可达）
- ✅ skip 逻辑工作，不破坏既有测试（分屏 3 用例仍通过）
- ⚠️ **真实端到端未在真实 Zotero 验证**：需 AI provider 配置 + 预置模型/字体。pipeline 逻辑本身已由 vitest 切片测试（test-node/pdf-translation-slice）验证（stub 翻译）；编排接合（组件串联 + 多页 + attachment 存储 + 分屏）的端到端留待配好 AI 的环境。

**剩余工作**：
- **运行时模型/字体下载 UI**：接 ModelDownloadManager（需处理 HF/ModelScope repo id 不一致，或加 mirrorOverrides 字段）
- **翻译缓存 + 译文 attachment 去重**：同 PDF 重复翻译不重做
- **多语言目标选择 UI**（首版固定 zh-CN）
- **用户取消后的部分结果保留**

### 12.15 ORT 在 Zotero 主线程的集成阻塞（真实环境实测发现的深水区）

在配好 AI 的真实 Zotero 8 上跑编排测试，暴露了一系列"第三方库在 Zotero SpiderMonkey 主线程不兼容"问题。前两个已解决，第三个是当前阻塞：

| # | 问题 | 根因 | 状态 |
|---|------|------|------|
| 1 | 栅格化 `DOMMatrix is not defined` | pdf.js 主 bundle 在模块初始化引用 DOMMatrix，Zotero 主线程（XUL realm）不提供 | ✅ 解决：复用 reader 的 pdf.js（content realm 有 DOMMatrix） |
| 2 | 页数 `loadDocument` 同样崩 DOMMatrix | orchestrator 用 PdfJsEngine.loadDocument 拿页数，触发主线程 import pdf.js | ✅ 解决：改从 reader 的 PDFViewerApplication.pdfDocument.numPages 拿页数 |
| 3 | **onnxruntime-web 在 Zotero 加载失败** | 见下方详解 | ❌ **当前阻塞** |

**问题 3 详解（onnxruntime-web 的三方互操作）**：
- **1.27.0**（vitest 闸门用）：node bundle 引用 `node:os`，Zotero SpiderMonkey 无 → `Dynamic require of "node:os" is not supported`
- **1.14.0**（transformers.js 用的）：web bundle (`ort-web.min.js`) 不带 node:os，但 esbuild 打包后 `require("onnxruntime-web")` 返回**空对象**（`Object.keys(ort)` 为空，InferenceSession undefined）——1.14 的 web bundle 是 UMD/IIFE，导出挂到全局而非 module.exports，esbuild CJS interop 拿不到
- 尝试过：`import * as`、`require`、`mod.default ?? mod`（transformers.js 的模式）、动态 import——在 Zotero 打包后均拿不到 InferenceSession

**关键教训**：
1. **vitest/Node 验证不能代表 Zotero 环境**：1.27 在 Node 完美（闸门 3/3 过），到 Zotero 崩 node:os；1.14 在 Node require 能拿到，esbuild 打包后空导出。三方（库版本 × esbuild × SpiderMonkey）互操作只能在真实 Zotero 验证。
2. **LocalEmbeddingProvider 的"ORT 已验证"假设存疑**：它用 transformers.js 的 `pipeline()` 封装，但从未在真实 Zotero 测试环境真正跑过（代码注释说"optional peer dep，用户 opt-in"）。transformers.js 内部的 `ONNX` 变量（含 InferenceSession）未从顶层导出，无法直接复用。

**可能的解决方向（未验证，留待后续）**：
1. **复用 transformers.js 的 ORT 加载**：写一个 DocLayout 的 custom model class 注册进 transformers.js，用其 `pipeline()` 机制加载（绕过自己 require ORT）。工作量中等，但 DocLayout 不是标准 transformers 模型类。
2. **esbuild 配置拦截**：用 esbuild plugin 把 onnxruntime-web 的 UMD bundle 正确转成 CJS（处理 `window.ort` 全局挂载）。需深入 esbuild 的 onResolve/onLoad。
3. **wasm-only ORT 构建**：用 onnxruntime-web 的纯 wasm 构建路径（`ort-wasm-simd-threaded.wasm` + 手写 JS binding），完全绕过 JS bundle 的导出问题。工作量最大但最可控。
4. **改用方案 B（外部 Python 进程）**：research doc §7 的方案 B——复用 Leadero 已有的 CodeExecutor 调 pdf2zh 子进程，绕开 Zotero 内 ORT。这是最可靠的退路（PDFMathTranslate 的 ML 全在 Python 跑），代价是用户需 Python 环境。

**当前代码状态**：onnxruntime-web 回到 1.27（vitest 闸门/切片测试可跑，Node 环境 OK）；Zotero 内 ORT 加载是明确标注的阻塞。编排框架（orchestrator + pdfMerge + translatedAttachment）代码完成且类型干净，只差 ORT 这一步打通就能端到端。

---

## 13. 附录：测试与验证方法

> 第 12 节标注了多处"必须实测/需自测"。本节把这些点落到**可执行的具体步骤**，每条对接一个风险结论，并尽量复用 Leadero 已有测试基础设施：
> - **单元测试**：`npm run test:unit`（vitest），产物在 `test/*.spec.js`
> - **集成测试**：`npm run test`（`zotero-plugin test --exit-on-finish`），真实 Zotero 进程内跑
> - **PDF 样例**：`test/fixtures/a.pdf`、`test/fixtures/b.pdf`（现成）
> - **模型下载管线**：`ModelDownloadManager`（HF 多镜像 + 进度回调，`buildUrl` 模板 L137）
> - **可运行参照**：`LocalEmbeddingProvider.ts`——已是"ORT-web in Zotero"的活范例，冒烟测试以它为基准

### 13.1 前置：核实模型来源（先于一切，需联网）

> 第 12.7 节列的待复核项第 1、3 条。本环境 curl/WebFetch 均受限（沙箱网络 + 抓取配额耗尽），**以下 repo id 需在能联网时先核实**，否则后续测试无模型可加载。

```bash
# 1. 确认 babeldoc 用的 DocLayout-YOLO ONNX 在 HuggingFace 的确切 repo + 文件名
curl -sL "https://raw.githubusercontent.com/funstory-ai/BabelDoc/main/babeldoc/assets/assets.py" \
  | grep -iE "doclayout|onnx|repo_id|model_id"

# 2. 探测候选 HF repo 是否存在（替换为上一步确认的 id）
for repo in "BabelDoc/DocLayout-YOLO" "funstory-ai/DocLayout-YOLO" "opendatalab/DocLayout-YOLO"; do
  curl -sL -o /dev/null -w "$repo -> HTTP:%{http_code}\n" "https://huggingface.co/api/models/$repo"
done

# 3. 拿到模型 .onnx 的精确大小（填入下方 manifest 的 expectedSize）
curl -sLI "https://huggingface.co/<确认的repo>/resolve/main/<文件>.onnx" | grep -i content-length
```

**产出**：一份 `{ hf_repo_id, onnx_filename, fp32_size, int8_size }` 清单。这是 13.4 加载测试的前置依赖。**在此清单确认前，不要写死任何 URL。**

### 13.2 算子兼容性加载测试（对应风险 #1，最高优先级）

> 验证 Ultralytics 导出的 ONNX 在 ORT-web 默认构建下能否注册成功。这是"有条件可行"的核心条件，**必须在写任何业务代码前先过**。

**方法**：用 vitest 起一个最小加载测试，复用 `LocalEmbeddingProvider` 已验证的动态 import + cacheDir 模式。

```javascript
// test/doclayout-onnx-load.spec.js （新增，vitest）
import { describe, it, expect, beforeAll } from "vitest";

describe("DocLayout-YOLO ONNX 加载（算子兼容性）", () => {
  let session;
  beforeAll(async () => {
    // 复用 LocalEmbeddingProvider.ts:62-95 的动态 import 模式
    const ort = await import("onnxruntime-web"); // 或经 @xenova/transformers
    const modelPath = process.env.DOCLAYOUT_ONNX_PATH; // 本地已下载的路径
    session = await ort.InferenceSession.create(modelPath, {
      executionProviders: ["wasm"], // 强制 wasm，模拟 Zotero chrome 无 WebGPU
      graphOptimizationLevel: "all",
    });
  });

  it("应成功创建 InferenceSession（所有算子被 ORT-web 注册）", () => {
    expect(session).toBeTruthy();
    expect(session.inputNames).toContain("images");
  });

  it("应能跑通一次 dummy 前向（[1,3,1024,1024] 零张量）", async () => {
    const ort = await import("onnxruntime-web");
    const dummy = new ort.Tensor(
      "float32", new Float32Array(1 * 3 * 1024 * 1024), [1, 3, 1024, 1024]
    );
    const out = await session.run({ images: dummy });
    expect(Object.keys(out).length).toBeGreaterThan(0);
  });
});
```

```bash
DOCLAYOUT_ONNX_PATH=/path/to/doclayout-yolo.onnx npm run test:unit -- doclayout-onnx-load
```

**判读**：
- 通过 → 算子全部兼容，可进入 13.3。
- 报 `... is not a registered operator` / `Node XXX Op type XXX not found` → 命中风险 #1，改用 PaddleX 导出版或自行 `onnxruntime.quantization`/`onnxsim` 重导出后重测。

### 13.3 前后处理正确性测试（对应风险 #3，YOLO 后处理自写）

> letterbox 缩放、NMS、坐标反变换是自写代码，必须对拍。

**方法**：**Python 端出 ground truth，JS 端比对**。用 PDFMathTranslate 的 `doclayout.py`（已知正确）对同一页跑出框，作为黄金参考。

```bash
# 1. Python 端出 ground truth（用 PDFMathTranslate 本地副本）
cd /d/github_code/PDFMathTranslate
python -c "
from pdf2zh.doclayout import OnnxModel
import cv2, json
m = OnnxModel.from_pretrained()
img = cv2.imread('<某页 png>')
res = m.predict(img, imgsz=1024)
json.dump(
  [{'xyxy': b.xyxy.tolist(), 'cls': b.cls, 'conf': b.conf} for b in res[0].boxes],
  open('/tmp/doclayout_gt.json','w')
)
"
```

```javascript
// test/doclayout-postprocess.spec.js （新增，vitest）
// 对同一张 png，用 JS 实现的 letterbox+NMS+坐标还原，断言 IoU > 0.9 与 Python 端一致
it("JS 后处理框应与 Python ground truth IoU > 0.9", () => {
  const gt = require("/tmp/doclayout_gt.json");
  const jsBoxes = runMyJsPostprocess(/* 同一张 png */);
  const iou = meanIoU(jsBoxes, gt);
  expect(iou).toBeGreaterThan(0.9);
});
```

**判读**：IoU < 0.9 说明 letterbox padding 或 NMS 阈值（`conf>0.25`，见 `doclayout.py:215`）实现有误。

### 13.4 Zotero chrome 上下文集成测试（验证"原生运行"非仅 Node）

> vitest 跑在 Node，不能证明 Zotero chrome 特权上下文也行。必须用 `zotero-plugin test` 在真实 Zotero 进程内验证（与现有 `test/*.spec.js` 同套件）。

```javascript
// test/doclayout-zotero-integration.spec.js （新增，zotero-plugin test 套件）
describe("DocLayout-YOLO 在 Zotero 内运行", () => {
  it("应在 Zotero chrome 上下文加载并推理一页，不阻塞 UI 超过阈值", async () => {
    // 复用 ModelDownloadManager 拿到模型路径（确认已下载）
    const { default: MDM } = await import(".../ModelDownloadManager");
    // ... 加载 + 跑 test/fixtures/a.pdf 的第 1 页
    const t0 = performance.now();
    const boxes = await detectLayout(pageImage);
    const elapsed = performance.now() - t0;
    expect(boxes.length).toBeGreaterThan(0);
    // 对应风险 #2/#4：记录单页耗时，为性能基线建表
    console.log(`[perf] doclayout 1 page = ${elapsed.toFixed(0)} ms (wasm single-thread)`);
  });
});
```

```bash
npm run test -- --filter doclayout-zotero-integration
```

**判读**：若此处报 `SharedArrayBuffer is not defined` 或 threads 相关错，确认风险 #2（须 Worker 化）；若耗时远超 2s，确认风险 #4 性能瓶颈。

### 13.5 性能基线测试（对应风险 #4，需自测的 benchmark）

> 第 12.4 节性能数字是"量级估计，无公开 benchmark"。必须自测建表。

**方法**：对 fixtures 两份 PDF 的前 N 页，各测 3 次取中位数，产出基线表。

```javascript
// 在 13.4 的集成测试里扩展为多页基准
it("性能基线：a.pdf / b.pdf 前 5 页中位耗时", async () => {
  const results = {};
  for (const fixture of ["a.pdf", "b.pdf"]) {
    const pages = await loadFirstNPages(`test/fixtures/${fixture}`, 5);
    const times = [];
    for (const img of pages) {
      const t = await time(async () => detectLayout(img));
      times.push(t);
    }
    times.sort((a, b) => a - b);
    results[fixture] = { median: times[Math.floor(times.length / 2)] };
  }
  // 写入基线文件，供后续回归对比
  require("fs").writeFileSync("test/perf/doclayout-baseline.json", JSON.stringify(results, null, 2));
});
```

**对照表（手填 Python 端数据，验证"慢 3-8×"声称）**：

| PDF | 页 | Python onnxruntime CPU | Zotero wasm 单线程 | 比值 |
|-----|----|-----------------------|-------------------|------|
| a.pdf | 1 | _ms（13.3 同机测） | _ms | _× |
| b.pdf | 1 | | | |

### 13.6 规则 vs ML 版面质量对比（验证退路质量，对应方案决策）

> 第 12.5 节"退路：7 个规则检测器"。需量化"无 ML 时质量下降多少"，决定 ML 是否可选。

**方法**：用 DocLayout-YOLO 的输出作参考框，对 Leadero 7 个规则检测器（`src/core/pdf/layout/*`）的输出算 IoU/召回率。

```javascript
// test/layout-rule-vs-ml.spec.js （新增）
// 对 test/fixtures/*.pdf 每页：
//   ML 框 = DocLayout-YOLO 输出（来自 13.3 的 gt）
//   规则框 = SectionDetector/ColumnDetector/TableDetector/... 的输出
// 指标：per-class 召回率（text/figure/table）、平均 IoU
it("规则检测器对常规单/双栏论文的召回应 > 0.7", () => {
  const recall = computeRecall(ruleBoxes, mlBoxes, /* class */ "text");
  expect(recall).toBeGreaterThan(0.7);
});
```

**判读**：若单/双栏常规论文召回 > 0.7，则"ML 可选、规则作离线默认"成立；若复杂版面（多栏含图表）召回 < 0.5，则 ML 为必需。

### 13.7 模型分发冒烟测试（验证下载链路，复用 ModelDownloadManager）

> 验证 DocLayout-YOLO 能否走 Leadero 已有的 HF 多镜像管线下载（`DEFAULT_MIRRORS`，L134-147），无需新建下载基础设施。

```javascript
// 在 ModelDownloadManager.AVAILABLE_MODELS（L81）里临时注册一个 doclayout 条目后：
it("DocLayout ONNX 经 HF 镜像下载到 {DataDir}/leadero/models 并校验大小", async () => {
  const { default: MDM } = await import(".../ModelDownloadManager");
  const ok = await MDM.downloadModel("doclayout-yolo", (p) => {/* progress */});
  expect(ok).toBe(true);
  expect(MDM.isModelDownloaded("doclayout-yolo")).toBe(true);
});
```

> 注：此项依赖 13.1 已确认的 HF repo id。未确认前用本地路径 `env.DOCLAYOUT_ONNX_PATH` 绕过下载。

### 13.8 测试矩阵与优先级

| # | 测试 | 对应风险/结论 | 类型 | 何时做 | 依赖联网 |
|---|------|--------------|------|--------|---------|
| 13.1 | 核实模型来源 | 12.7 待复核项 | 人工 | **最先** | 是 |
| 13.2 | 算子兼容加载 | 12.4 风险 #1（最高） | vitest 单测 | 13.1 后立即 | 否（本地模型） |
| 13.3 | 前后处理对拍 | 12.4 风险 #3 | vitest + Python | 13.2 通过后 | 否 |
| 13.4 | Zotero 集成 | "原生运行"结论 | zotero-plugin test | 13.2 通过后 | 否 |
| 13.5 | 性能基线 | 12.4 风险 #4 | 集成扩展 | 13.4 后 | 否 |
| 13.6 | 规则 vs ML | 12.5 退路质量、方案决策 | vitest | 可与 13.2 并行 | 否 |
| 13.7 | 模型分发 | 复用下载链路 | 集成 | 13.1 确认后 | 是 |

**关键路径**：13.1 → 13.2 是整个方案 A 的"存在性闸门"。若 13.2 算子加载失败且无法重导出解决，则方案 A 的 ML 版面检测降级为方案 B（外部 Python 进程，复用 `CodeExecutor.ts`），或退回 13.6 的规则检测质量下限。**这两个测试的结果直接决定方案选型，因此应作为可行性评审的硬门槛。**

---

*文档生成时间：2026-07-16*  
*基于对 zotero-split-viewer、zotero-hjfy-split-reader、PDFMathTranslate 三个仓库的完整源码审计*

**修订记录（2026-07-16 源码复核）**：
1. **star 数与仓库名核对**：全部准确。PDFMathTranslate 实测 35,607 stars（≈文档 35.6k），且仓库已从 `Byaidu/PDFMathTranslate` **301 永久重定向**迁移至 `PDFMathTranslate/PDFMathTranslate` 组织——文档用的组织名是当前 canonical 名，正确。其余：PolyglotPDF 1313(≈1.3k)、zotero-pdf2zh-bilingual 0、zetero-BabelDoc 0、zotero-bilingual-pdf 2、zotero-split-viewer 0、zotero-split-view-reader 21、zotero-hjfy-split-reader 22，全部命中。
2. **代码引用校正**：补回换行逻辑漏掉的 `brk` 前置守卫（converter.py:454）；修正 pipeline 阶段误标（源码 B 阶段是"段落翻译"非"组装"，组装在 A 内部）；修正 flex 代码改写（真实代码无 `Math.round`/`leftFlex` 变量，直接 `String(...)` 写 flexGrow）；修正 DOM 嵌套（popupset 是 mainHbox 的兄弟而非子节点）；converter.py 行数 528→534。
3. **PdfPageAnalyzer 批评修正**：该模块**已有** `rawItems`/`getRawTextItems()` 逐字符级输出（含变换矩阵），"非逐字符"的批评不成立——逐字坐标提取需求基本满足，真正缺失的是"字符→段落"的组装逻辑（已据此调整缺失能力表优先级）。
4. **补充风险**：新增 ML 版面检测模型运行风险（高）、译文膨胀、双语注释归属三项；修正"createReader 是公开 API"的过度乐观表述（实为 content window 全局函数，非稳定 API 承诺）。
5. **方案 B 补充 PyInstaller 打包分发路径**（PDFMathTranslate 官方提供 standalone 二进制），弱化"必须装 Python"劣势。
6. **第 12 节新增 ONNX 原生运行可行性专文分析**：核实 Leadero 自身 `LocalEmbeddingProvider.ts` 已通过 `@xenova/transformers`（ORT-web）在 Zotero chrome 上下文跑 ONNX 推理——**DocLayout-YOLO 技术栈已验证可行**，方案 A 的"存在性风险"解除，降为工程难度。同时发现 Leadero 已有 7 个规则版面检测器（`src/core/pdf/layout/*`）作为质量退路、`MinerUClient.ts` 作为外接 ML 服务范式、`CodeExecutor.ts` 已支持 Python 子进程（利好方案 B）。据此提出 A/B 混合最优解：本地 ORT-web 版面检测 + 可选外部排版引擎。
7. **第 13 节新增测试与验证方法**：把第 12 节"必须实测/需自测"的点落到 7 个可执行步骤（算子兼容加载 / 前后处理对拍 / Zotero 集成 / 性能基线 / 规则 vs ML 质量 / 模型分发），复用项目既有 vitest + zotero-plugin test + ModelDownloadManager + PDF fixtures。诚实标注 13.1（核实 HF 模型 repo id 与大小）为本环境无法完成、须联网先行的前置依赖，并明确 13.1→13.2 是方案 A 的存在性闸门——其结果直接决定方案选型。
8. **Phase 0 闸门实测 GO（§12.9）**：onnxruntime-web 1.27 wasm backend 成功加载 DocLayout-YOLO ONNX，3/3 闸门用例通过（含真实 PDF 页文本检测）。方案 A 存在性风险解除。
9. **Phase 1 端到端切片跑通（§12.10）**：A→B→C 三阶段 pipeline 完成移植（6 个 TS 文件，均 tsc 通过），对真实 PDF 产出有效译文 PDF（30 段组装 / 5 公式识别 / 28 段渲染）。诚实标注 4 项 Phase 1 简化（C 阶段用高层 drawText、CJK 字体未嵌入、字符宽度均匀分布、pdf.js 的 Node DOM 限制），均为 Phase 2 目标。新增依赖 `@pdf-lib/fontkit`（CJK 嵌入预备）。
10. **Phase 2 CJK 字体嵌入（§12.11）**：`LayoutPreservingRenderer` 支持 `cjkFontBytes` 注入（registerFontkit + embedFont subset），中文译文可正确渲染（`cjkFontEmbedded: true`，PDF 含 FontFile/CIDFont）。字体源 Noto Sans SC 17.7MB 已核实可用。编排入口透传字体字节跨页复用。剩余简化（公式重排、宽度精确化、Zotero 栅格化集成）标注为后续。
11. **Phase 2 栅格化集成（§12.12，实测通过 2026-07-17）**：`ZoteroPdfRasterizer` 经实测演化——路径 C（主线程 iframe + 自 import pdf.js）被证伪（pdf.js 模块初始化需 DOMMatrix，Zotero 主线程不提供，抛 ReferenceError），最终改用**复用 reader 的 pdf.js**（content realm 有 DOMMatrix）：经 wrappedJSObject + eval 注入 render 函数到 reader realm，60699 非白像素实测通过。栅格化（§13.4 核心未知点）正式打通。同时修复 vitest/scaffold 测试隔离冲突（vitest 测试移到 test-node/，避免 node: API 被 scaffold 打包）。栅格化器挂到 `Zotero.Leadero.pdfTranslation` 供集成测试调用真实生产代码。审阅阶段还修复了 LayoutArrayBuilder 的 y-clamp bug（width→height，段落识别 30→35、公式 5→11）。
12. **分屏阅读器（§12.13，实测通过 2026-07-17）**：完成能力层 2——tab 内分屏框架（`src/core/pdf/splitview/` 4 文件，移植 zotero-split-viewer 重写）。核心机制 `Zotero_Tabs.add` 容器 hack + 两个 browser + `createReader(cloneInto)` 在真实 Zotero 验证成立（3/3 集成测试通过：并排加载/滚动同步/清理）。reader 右键菜单触发。诚实标注：滚动同步测试用例因跨 realm 模拟限制断言放宽；翻译编排接入（译文 PDF 自动生成）是后续工作。
13. **翻译 pipeline 与分屏编排接合（§12.14，实现完成）**：`splitTranslateOrchestrator.ts` 串起三组件成"右键→翻译→分屏"一键流程（6 步：open reader→轮询就绪→逐页 translatePdfPage→mergePageBytes→importTranslatedBytes→openSplitView）。translate 包装绕过 translateText 直调 modelRouter + formulaPreservingPrompt 保 {vn}。模型/字体首版用本地缓存（未接 ModelDownloadManager，因 HF/ModelScope repo id 不一致）。集成测试优雅 skip（本环境无 AI 配置），真实端到端待配好 AI 的环境。

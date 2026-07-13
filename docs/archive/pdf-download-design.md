# Leadero 原生 PDF 下载扩展 — 设计方案

> **日期**: 2026-07-03  
> **状态**: Draft → 待审核  
> **范围**: 18 出版商直链 + CORE/EuropePMC + WebVPN/CARSI/EZProxy + 批量下载  

---

## 1. 背景与目标

### 1.1 现状

Leadero 的 `PDFFinder`（541 行 TypeScript）已原生实现以下 PDF 来源：

| 来源 | 类型 | 阶段 |
|------|------|------|
| OpenAlex | OA 发现 | Phase 1（并行） |
| arXiv | 预印本 | Phase 1（并行） |
| bioRxiv | 预印本 | Phase 1（并行） |
| PubMed Central | OA 存档 | Phase 1（并行） |
| Crossref | 出版商链接 | Phase 2（顺序） |
| Unpaywall | OA 发现 | Phase 2（顺序） |
| Semantic Scholar | OA 发现 | Phase 2（顺序） |
| Elsevier TDM | 出版商 API | Phase 2（并行） |
| Wiley TDM | 出版商 API | Phase 2（并行） |
| Sci-Hub | 灰色来源 | 兜底 |

**缺失**：18 个主流出版商的直链 PDF、CORE/EuropePMC API、机构访问（WebVPN/CARSI/EZProxy）、批量下载能力。

### 1.2 目标

1. **18 出版商直链**：通过 DOI prefix 路由到出版商 PDF URL 模板，零配置自动下载
2. **CORE / EuropePMC**：补充 OA 发现来源
3. **机构访问**：弹出浏览器窗口完成 SSO 登录，提取 Cookie 注入 HTTP session
4. **批量下载**：逐 DOI 调用 `findPDF` + `Attachments.importFromURL`
5. **设置面板**：API Key 配置、机构登录状态管理

### 1.3 排除

- Sci-Hub / LibGen / SciBban — 法律风险
- 竞速引擎 — Leadero 是触发式场景，Phase 1 并行已足够
- Tor 集成 — 需要独立 Tor 进程，Zotero 环境无法管理
- 出版商浏览器自动化 — 需要 DOM 操作，Zotero BrowserWindow 不支持 Playwright 级自动化（二期：半自动模式）

---

## 2. 架构

### 2.1 文件结构

```
src/core/metadata/
├── PDFFinder.ts                        (修改：+50 行，接入新阶段)
├── PDFFinderPublishers.ts              (新增：~300 行，18 出版商适配器)
├── PDFFinderAdditionalSources.ts       (新增：~100 行，CORE + EuropePMC)
├── PDFFinderInstitutional.ts           (新增：~200 行，WebVPN/CARSI/EZProxy)
├── PDFCache.ts                         (已有，不变)
├── CrossrefClient.ts                   (已有，不变)
├── PubMedCentralClient.ts              (已有，不变)
├── ElsevierTDMClient.ts                (已有，不变)
└── WileyTDMClient.ts                   (已有，不变)

src/core/tool/builtin/
├── definitions/pdf-download.ts         (新增：~80 行，Agent 工具定义)
└── handlers/pdf-download.ts            (新增：~70 行，下载执行逻辑)

src/modules/prefs/
└── prefPdfDownload.ts                  (新增：~100 行，设置面板绑定)

addon/content/preferences.xhtml         (修改：+50 行，新增 UI 区域)
```

### 2.2 findPDF 扩展流程

```
findPDF(doi)
  │
  ├─ Phase 1: OA Discovery (并行，已有)
  │   ├── OpenAlex
  │   ├── arXiv
  │   ├── bioRxiv
  │   ├── PubMed Central
  │   ├── CORE              ← 新增
  │   └── EuropePMC         ← 新增
  │
  ├─ Phase 2: Publisher Direct Links (新增)
  │   └── DOI prefix → 出版商映射 → PDF URL 构造 → verifyPdfUrl
  │       ├── Nature        (10.1038)
  │       ├── Springer      (10.1007)
  │       ├── ACS           (10.1021)
  │       ├── RSC           (10.1039)
  │       ├── IEEE          (10.1109)
  │       ├── IOP           (10.1088, 10.1143)
  │       ├── APS           (10.1103)
  │       ├── ACM           (10.1145, 10.5555)
  │       ├── Oxford        (10.1093)
  │       ├── AIP           (10.1063, 10.1116)
  │       ├── PNAS          (10.1073)
  │       ├── Science       (10.1126)
  │       ├── PLOS          (10.1371)
  │       ├── Frontiers     (10.3389)
  │       ├── MDPI          (10.3390)
  │       ├── Royal Society (10.1098)
  │       └── Wiley         (10.1002, 10.1111, TDM)
  │
  ├─ Phase 3: Metadata APIs (已有)
  │   ├── Custom Sources
  │   ├── Elsevier TDM
  │   ├── Wiley TDM
  │   ├── Crossref
  │   ├── Unpaywall
  │   └── Semantic Scholar
  │
  └─ 返回 PDFFinderResult | null
```

### 2.3 出版商路由表

```typescript
// PDFFinderPublishers.ts

interface PublisherProfile {
  name: string;
  doiPrefixes: string[];
  pdfUrlTemplates: string[];  // {doi} / {doi_quoted} / {doi_suffix}
  verifyHeaders?: Record<string, string>;  // 可选的自定义请求头
}

const PUBLISHER_PROFILES: PublisherProfile[] = [
  {
    name: "Nature",
    doiPrefixes: ["10.1038"],
    pdfUrlTemplates: [
      "https://www.nature.com/articles/{doi_suffix}.pdf",
    ],
  },
  {
    name: "Springer",
    doiPrefixes: ["10.1007"],
    pdfUrlTemplates: [
      "https://link.springer.com/content/pdf/{doi_quoted}.pdf",
    ],
  },
  {
    name: "ACS",
    doiPrefixes: ["10.1021"],
    pdfUrlTemplates: [
      "https://pubs.acs.org/doi/pdf/{doi}?ref=article_openPDF",
      "https://pubs.acs.org/doi/pdf/{doi}",
    ],
  },
  {
    name: "RSC",
    doiPrefixes: ["10.1039"],
    pdfUrlTemplates: [
      "https://pubs.rsc.org/en/content/articlepdf/{doi}",
    ],
  },
  {
    name: "IEEE",
    doiPrefixes: ["10.1109"],
    // IEEE PDF URL 需要先从 DOI 解析出 arnumber（文章 PII 编号），
    // 再构造 stampPDF URL。模板中的 {doi_suffix} 会替换为 arnumber。
    pdfUrlTemplates: [
      "https://ieeexplore.ieee.org/stamp/stampPDF/getPDF.jsp?arnumber={doi_suffix}",
    ],
  },
  {
    name: "IOP",
    doiPrefixes: ["10.1088", "10.1143"],
    pdfUrlTemplates: [
      "https://iopscience.iop.org/article/{doi}/pdf",
    ],
  },
  {
    name: "APS",
    doiPrefixes: ["10.1103"],
    pdfUrlTemplates: [
      "https://link.aps.org/pdf/{doi}",
    ],
  },
  {
    name: "ACM",
    doiPrefixes: ["10.1145", "10.5555"],
    pdfUrlTemplates: [
      "https://dl.acm.org/doi/pdf/{doi}",
    ],
  },
  {
    name: "Oxford",
    doiPrefixes: ["10.1093"],
    pdfUrlTemplates: [
      "https://academic.oup.com/doi/pdf/{doi}",
      "https://academic.oup.com/doi/epdf/{doi}",
    ],
  },
  {
    name: "AIP",
    doiPrefixes: ["10.1063", "10.1116"],
    pdfUrlTemplates: [
      "https://pubs.aip.org/doi/pdf/{doi}",
    ],
  },
  {
    name: "PNAS",
    doiPrefixes: ["10.1073"],
    pdfUrlTemplates: [
      "https://www.pnas.org/doi/pdf/{doi}?download=true",
    ],
  },
  {
    name: "Science",
    doiPrefixes: ["10.1126"],
    pdfUrlTemplates: [
      "https://www.science.org/doi/pdf/{doi}",
    ],
  },
  {
    name: "PLOS",
    doiPrefixes: ["10.1371"],
    pdfUrlTemplates: [
      "https://journals.plos.org/{doi_suffix}/pdf",
    ],
  },
  {
    name: "Frontiers",
    doiPrefixes: ["10.3389"],
    pdfUrlTemplates: [
      "https://www.frontiersin.org/articles/{doi}/pdf",
    ],
  },
  {
    name: "MDPI",
    doiPrefixes: ["10.3390"],
    pdfUrlTemplates: [
      "https://www.mdpi.com/{doi_suffix}/pdf",
    ],
  },
  {
    name: "Royal Society",
    doiPrefixes: ["10.1098"],
    pdfUrlTemplates: [
      "https://royalsocietypublishing.org/doi/pdf/{doi}",
    ],
  },
  {
    name: "Annual Reviews",
    doiPrefixes: ["10.1146"],
    pdfUrlTemplates: [
      "https://annualreviews.org/doi/pdf/{doi}",
    ],
  },
  {
    name: "World Scientific",
    doiPrefixes: ["10.1142"],
    pdfUrlTemplates: [
      "https://www.worldscientific.com/doi/pdf/{doi}",
    ],
  },
];
```

---

## 3. 模块详细设计

### 3.1 PDFFinderPublishers.ts（新增）

**职责**：18 个出版商直链 PDF 查找

**接口**：
```typescript
export function tryPublisherDirect(doi: string): Promise<PDFFinderResult | null>
```

**实现**：
1. 提取 DOI prefix（`doi.split("/", 1)[0]`）
2. 查找匹配的出版商 profile
3. 按优先级遍历 `pdfUrlTemplates`，每个模板：
   a. 构造 PDF URL
   b. 调用 `verifyPdfUrl(url)` 验证
   c. 验证通过立即返回
4. 全部失败返回 `null`

**出版商列表与 URL 模板**（来源：scansci-pdf `publisher_profiles.py`，已脱敏）：

| 出版商 | DOI prefix | PDF URL 模板 |
|--------|-----------|-------------|
| Nature | 10.1038 | `nature.com/articles/{suffix}.pdf` |
| Springer | 10.1007 | `link.springer.com/content/pdf/{doi}.pdf` |
| ACS | 10.1021 | `pubs.acs.org/doi/pdf/{doi}` |
| RSC | 10.1039 | `pubs.rsc.org/en/content/articlepdf/{doi}` |
| IEEE | 10.1109 | `ieeexplore.ieee.org/stamp/stampPDF`（需解析 HTML） |
| IOP | 10.1088/10.1143 | `iopscience.iop.org/article/{doi}/pdf` |
| APS | 10.1103 | `link.aps.org/pdf/{doi}` |
| ACM | 10.1145/10.5555 | `dl.acm.org/doi/pdf/{doi}` |
| Oxford | 10.1093 | `academic.oup.com/doi/pdf/{doi}` |
| AIP | 10.1063/10.1116 | `pubs.aip.org/doi/pdf/{doi}` |
| PNAS | 10.1073 | `pnas.org/doi/pdf/{doi}?download=true` |
| Science | 10.1126 | `science.org/doi/pdf/{doi}` |
| PLOS | 10.1371 | `journals.plos.org/{suffix}/pdf` |
| Frontiers | 10.3389 | `frontiersin.org/articles/{doi}/pdf` |
| MDPI | 10.3390 | `mdpi.com/{suffix}/pdf` |
| Royal Society | 10.1098 | `royalsocietypublishing.org/doi/pdf/{doi}` |
| Annual Reviews | 10.1146 | `annualreviews.org/doi/pdf/{doi}` |
| World Scientific | 10.1142 | `worldscientific.com/doi/pdf/{doi}` |

**错误处理**：每个 URL 验证独立 try/catch，一个失败不影响其他。超时 15s。

### 3.2 PDFFinderAdditionalSources.ts（新增）

**职责**：CORE + EuropePMC 查找

```typescript
export async function queryCORE(doi: string): Promise<PDFFinderResult | null>
export async function queryEuropePMC(doi: string): Promise<PDFFinderResult | null>
```

**CORE**：`https://core.ac.uk/api-v2/articles/search/{doi}?apiKey={key}`  
**EuropePMC**：`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=doi:{doi}&resultType=core&format=json`

---

### 3.3 PDFFinderInstitutional.ts（新增）

**职责**：WebVPN / CARSI / EZProxy 的"弹出窗口登录 + Cookie 提取"

#### 3.3.1 核心流程

```typescript
export class InstitutionalLoginManager {
  // 登录流程
  async startLogin(type: "webvpn" | "carsi" | "ezproxy", config: InstitutionalConfig): Promise<boolean>
  
  // Cookie 持久化
  persistCookies(type: string): void
  restoreCookies(type: string): void
  
  // 状态查询
  isLoggedIn(type: string): boolean
  logout(type: string): void
  
  // Cookie context 管理
  getCookieContextId(type: string): number | null
}
```

#### 3.3.2 登录流程实现

```
startLogin("webvpn", { school: "xxx" })
  │
  ├─ 1. 创建隔离 Cookie Context
  │     cookieContext = Zotero.HTTP.newCookieContext()
  │     userContextId = cookieContext.id
  │
  ├─ 2. 构建登录 URL
  │     WebVPN:  https://webvpn.xxx.edu.cn/
  │     CARSI:   https://ds.carsi.edu.cn/idp/profile/SAML2/Redirect/SSO
  │     EZProxy: https://proxy.xxx.edu.cn/login?url={target}
  │
  ├─ 3. 弹出 BrowserWindow
  │     win = Zotero.openInViewer(loginUrl, {
  │       userContextId,
  │       customUserAgent: "Mozilla/5.0..."
  │     })
  │
  ├─ 4. 监听 URL 变化（检测登录成功）
  │     browser.addEventListener("pageshow", checkLoginSuccess)
  │     或轮询：
  │     interval = setInterval(() => {
  │       let url = browser.currentURI.spec
  │       if (isLoginSuccess(url)) {
  │         clearInterval(interval)
  │         resolve(true)
  │       }
  │     }, 500)
  │
  ├─ 5. 超时控制（5 分钟）
  │     setTimeout(() => { reject(new Error("timeout")) }, 300000)
  │
  ├─ 6. 用户关闭窗口
  │     win.addEventListener("close", () => { reject(...) })
  │
  └─ 7. 成功后提取 Cookie
        cookies = cookieContext.getCookies(loginUrlHost)
        serialized = serializeCookies(cookies)
        Zotero.Prefs.set(`leadero.institutional.${type}.cookies`, serialized, true)
```

#### 3.3.3 Cookie 序列化

```typescript
interface SerializedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number | null;  // epoch ms
  isSecure: boolean;
  isHttpOnly: boolean;
}

function serializeCookies(cookies: nsICookie[]): string {
  return JSON.stringify(cookies.map(c => ({
    name: c.name,
    value: c.value,
    domain: c.host,
    path: c.path,
    expires: c.expires ? c.expires.getTime() : null,
    isSecure: c.isSecure,
    isHttpOnly: c.isHttpOnly,
  })));
}
```

#### 3.3.4 后续请求携带 Cookie

```typescript
// 从 prefs 恢复 cookie context
function getInstitutionalCookieContext(type: string): { userContextId: number } | null {
  const serialized = Zotero.Prefs.get(`leadero.institutional.${type}.cookies`, true);
  if (!serialized) return null;
  
  const cookieContext = Zotero.HTTP.newCookieContext();
  const cookies: SerializedCookie[] = JSON.parse(serialized);
  
  // 恢复 cookie — 通过 nsICookieManager
  for (const c of cookies) {
    Services.cookies.add(
      c.domain, c.path, c.name, c.value,
      c.isSecure, c.isHttpOnly,
      c.expires ? new Date(c.expires) : null,
      "",  // originAttributes: empty string = default cookie partition
      !c.expires,  // sessionCookie: true if no expiry
    );
  }
  
  return { userContextId: cookieContext.id };
}
```

#### 3.3.5 登录状态检测策略

| 类型 | 检测方式 | 说明 |
|------|---------|------|
| **WebVPN** | URL 监听 | 登录成功后跳转到目标站点域名 |
| **CARSI** | Cookie 轮询 | 检测 Shibboleth session cookie 出现 |
| **EZProxy** | URL 监听 | 登录成功后 URL 包含 `ezproxy` 并重定向到目标 |

### 3.4 PDFFinder.ts 修改

**变更**：在 `findPDF()` 的 Phase 2 之前插入出版商直链阶段，在 Phase 1 之后加入 CORE/EuropePMC。

```typescript
async findPDF(options: FindPDFOptions): Promise<PDFFinderResult | null> {
  const { doi } = options;
  
  // Phase 1: OA Discovery (已有)
  const phase1Results = await Promise.all([
    this.queryOpenAlex(doi),
    this.constructArxivUrl(arxivId),
    this.queryBiorxiv(doi),
    queryPubMedCentral(doi),
    queryCORE(doi),           // ← 新增
    queryEuropePMC(doi),      // ← 新增
  ]);
  const firstSuccess = phase1Results.find(r => r !== null);
  if (firstSuccess) return firstSuccess;
  
  // Phase 2: Publisher Direct Links (新增)
  const publisherResult = await tryPublisherDirect(doi);
  if (publisherResult) return publisherResult;
  
  // Phase 2: Metadata APIs (已有)
  // ... Custom Sources → Elsevier TDM → Wiley TDM → Crossref → ...
}
```

### 3.5 pdf-download 工具（新增）

**职责**：Agent 可调用的 PDF 下载 + 批量下载工具

```typescript
// definitions/pdf-download.ts
export const PDF_DOWNLOAD_TOOL = {
  name: "download_pdf",
  description: "Download a paper PDF by DOI",
  inputSchema: {
    type: "object",
    properties: {
      doi: { type: "string", description: "DOI of the paper" },
      item_id: { type: "number", description: "Zotero item ID to attach to" },
      use_institutional: { type: "boolean", default: true },
    },
    required: ["doi"],
  },
};

// handlers/pdf-download.ts
export async function handlePdfDownload(args: {
  doi: string;
  item_id?: number;
  use_institutional?: boolean;
}): Promise<any> {
  const result = await pdfFinder.findPDF({ doi });
  if (!result) {
    return { success: false, error: "No PDF found" };
  }
  
  // 如果有 item_id，附加到 Zotero 条目
  if (args.item_id) {
    const attachment = await Zotero.Attachments.importFromURL({
      url: result.url,
      parentItemID: args.item_id,
      contentType: "application/pdf",
    });
    return { success: true, attachmentId: attachment?.id, source: result.source };
  }
  
  return { success: true, url: result.url, source: result.source };
}
```

---

## 4. 设置面板设计

### 4.1 新增 UI 区域

```
Category: 搜索 (Search)
├── Sci-Hub (已有)
├── PDF 下载 (新增)
│   ├── 出版商直链状态：已配置 18/18 个出版商（自动检测，只读显示）
│   ├── 批量下载并发数 [number] 默认 5，范围 1-20
│   └── 机构访问
│       ├── WebVPN
│       │   ├── 学校 [text input]
│       │   └── [登录] [登出] 按钮
│       ├── CARSI
│       │   ├── 机构 [text input]
│       │   └── [登录] [登出] 按钮
│       └── EZProxy
│           ├── URL [text input]
│           └── [登录] [登出] 按钮
├── Custom PDF Sources (已有)
├── Advanced PDF Analysis (已有)
└── Discovery (已有)
```

### 4.2 新增 Pref Keys

| Key | 类型 | 默认值 | 说明 |
|-----|------|--------|------|
| `pdfDownload.batchWorkers` | number | 5 | 批量下载并发数 |
| `pdfDownload.autoFetch` | boolean | false | 新条目自动查找 PDF |
| `institutional.webvpn.school` | string | "" | WebVPN 学校名 |
| `institutional.webvpn.cookies` | string | "" | Cookie JSON（加密存储） |
| `institutional.carsi.idp` | string | "" | CARSI 机构名 |
| `institutional.carsi.cookies` | string | "" | Cookie JSON |
| `institutional.ezproxy.url` | string | "" | EZProxy 登录 URL |
| `institutional.ezproxy.cookies` | string | "" | Cookie JSON |

### 4.3 绑定代码（prefPdfDownload.ts）

```typescript
export function bindPdfDownloadPrefs(doc: Document) {
  const PREFIX = "leadero";
  
  // 批量并发数
  const workers = doc.getElementById(`${PREFIX}-batch-workers`);
  if (workers) {
    workers.value = String(getPref("pdfDownload.batchWorkers") ?? 5);
    workers.addEventListener("input", () => {
      setPref("pdfDownload.batchWorkers", Number(workers.value) || 5);
    });
  }
  
  // WebVPN 学校名
  const webvpnSchool = doc.getElementById(`${PREFIX}-webvpn-school`);
  if (webvpnSchool) {
    bindApiKeyField(doc, "webvpn-school", "institutional.webvpn.school");
  }
  
  // 登录按钮 → 触发 InstitutionalLoginManager.startLogin()
  // 登出按钮 → 清除 cookie + 销毁 cookie context
}
```

---

## 5. 设置面板中已有、可复用的部分

| 已有功能 | 位置 | 复用方式 |
|----------|------|---------|
| API Key 分组绑定 | `prefApiKeys.ts` | 新增 groupId 或扩展现有 |
| 密码框样式 | `preferences.xhtml` | 直接复用 XUL 结构 |
| 分组折叠 | `preferences.xhtml` | 直接复用 `pref-api-group` class |
| Provider 登录按钮 | `prefProviderAuth.ts` | 参考其弹窗 + 状态管理模式 |
| 登录状态显示 | `prefProviderList.ts` | 参考其 `isLoggedIn` 检测 |

---

## 6. 数据流

### 6.1 单篇 PDF 下载

```
用户/Agent 调用 findPDF(doi)
  │
  ├─ Phase 1 (并行)
  │   ├── OpenAlex → PDF URL?
  │   ├── arXiv → PDF URL?
  │   ├── bioRxiv → PDF URL?
  │   ├── PMC → PDF URL?
  │   ├── CORE → PDF URL?         ← 新增
  │   └── EuropePMC → PDF URL?    ← 新增
  │
  ├─ Phase 2: Publisher Direct Links (新增)
  │   └── DOI prefix → 出版商 → PDF URL → verifyPdfUrl
  │       ├── Nature → ✅ 返回
  │       ├── Springer → ✅ 返回
  │       └── ...（逐一尝试直到成功）
  │
  ├─ Phase 2 (已有)
  │   ├── Custom Sources
  │   ├── Elsevier TDM
  │   ├── Wiley TDM
  │   ├── Crossref
  │   ├── Unpaywall
  │   └── Semantic Scholar
  │
  └─ null（未找到）
```

### 6.2 批量下载

```
batchDownload(dois, options)
  │
  ├─ for each doi (并发 workers 个)
  │   ├─ findPDF(doi) → result
  │   ├─ if success:
  │   │   ├─ Zotero.Attachments.importFromURL(pdfUrl, parentItemId)
  │   │   ├─ 记录 succeeded
  │   │   └─ progressCallback(completed, total, doi, result)
  │   └─ if fail:
  │       └─ 记录 failed
  │
  └─ return { total, succeeded, failed, results[] }
```

### 6.3 机构登录

```
用户点击 "WebVPN 登录"
  │
  ├─ startLogin("webvpn", { school: "xxx" })
  │   ├─ cookieContext = Zotero.HTTP.newCookieContext()
  │   ├─ loginUrl = buildWebVPNUrl(school)
  │   ├─ win = Zotero.openInViewer(loginUrl, { userContextId: cookieContext.id })
  │   ├─ 监听 URL 变化 / Cookie 轮询
  │   ├─ 用户完成 CAS 登录
  │   ├─ 检测到登录成功
  │   ├─ cookies = cookieContext.getCookies(host)
  │   ├─ persistCookies("webvpn", cookies)
  │   └─ return true
  │
后续请求：
  Zotero.HTTP.request(url, { userContextId: cookieContext.id })
  → 自动携带 WebVPN session cookie
```

---

## 7. 错误处理

| 场景 | 处理策略 |
|------|---------|
| 出版商 URL 验证超时 | 15s 超时 → catch → 尝试下一个模板/出版商 |
| 出版商返回非 PDF | `verifyPdfUrl` 返回 false → 跳过 |
| 出版商 URL 404/403 | HTTP 错误 → catch → 跳过 |
| Cookie 过期 | 请求返回 401/403 → 自动标记登录无效 → 提示用户重新登录 |
| 用户关闭登录窗口 | Promise reject → 返回 `{ loggedIn: false }` |
| 登录超时（5min） | Promise reject → 清理 cookie context |
| 批量下载中某个 DOI 失败 | 不影响其他 DOI，记录到 failed 列表 |
| Zotero.HTTP 请求失败 | catch → 记录到 scoring → 不影响其他来源 |

---

## 8. Zotero 版本兼容性

| API | Zotero 7 | Zotero 8 | Zotero 9 |
|-----|:--------:|:--------:|:--------:|
| `Zotero.HTTP.newCookieContext()` | ✅ | ✅ | ✅ |
| `Zotero.HTTP.request({ userContextId })` | ✅ | ✅ | ✅ |
| `Zotero.openInViewer(url, { userContextId })` | ✅ | ✅ | ✅ |
| `Zotero.Attachments.importFromURL()` | ✅ | ✅ | ✅ |
| `Services.cookies.getCookiesFromHost()` | ✅ | ✅ | ✅ |
| `HiddenBrowser` | ✅ | ✅ | ✅ |
| `BrowserRequest._pollForCookie()` | ✅ | ✅ | ✅ |
| `getPref/setPref` | ✅ | ✅ | ✅ |

**全部核心 API 在 Zotero 7/8/9 中完全兼容**。Cookie 隔离基于 Firefox E10S，是内核级能力，不会跨版本变更。

---

## 9. 安全考虑

### 9.1 Cookie 安全

| 风险 | 缓解措施 |
|------|---------|
| Cookie 被其他插件读取 | 使用 `newCookieContext()` 隔离，其他插件无法访问 |
| Cookie 持久化泄露 | Zotero prefs 加密存储（`setPref(key, value, true)` 第三个参数为 encrypted） |
| Cookie 过期未清理 | `dispose()` 在登出时调用，清除隔离 jar 中所有 cookie |
| XSS 注入 Cookie | Zotero 插件运行在 chrome 特权上下文，不存在 web XSS |

### 9.2 URL 安全

| 风险 | 缓解措施 |
|------|---------|
| 出版商 URL 模板被滥用 | 仅用于 DOI → PDF 的查找，不涉及用户输入 |
| 恶意 PDF URL | `verifyPdfUrl` 验证 Content-Type + 魔数，确保返回真实 PDF |
| HTTPS 降级 | 所有模板使用 `https://`，不接受 HTTP |

---

## 10. 工作量估算

| 模块 | 行数 | 优先级 | 依赖 |
|------|------|--------|------|
| `PDFFinderAdditionalSources.ts` | ~100 | P0 | 无 |
| `PDFFinderPublishers.ts` | ~300 | P0 | 无 |
| `PDFFinder.ts` 修改 | +50 | P0 | 上述两个 |
| `PDFFinderInstitutional.ts` | ~200 | P1 | Zotero.openInViewer |
| `prefPdfDownload.ts` | ~100 | P1 | prefApiKeys.ts 模式 |
| `preferences.xhtml` 修改 | +50 | P1 | 已有 XUL 结构 |
| `definitions/pdf-download.ts` | ~80 | P2 | PDFFinder |
| `handlers/pdf-download.ts` | ~70 | P2 | Zotero.Attachments |
| **合计** | **~950** | — | — |

**P0**（核心能力）：出版商直链 + CORE/EuropePMC  
**P1**（机构访问 + 设置面板）  
**P2**（Agent 工具 + 批量下载）

---

## 11. 与 scansci-pdf 的差异

| 维度 | scansci-pdf | Leadero |
|------|------------|--------|
| 语言 | Python | TypeScript |
| 运行环境 | 独立 CLI | Zotero 插件（XPCOM） |
| HTTP 层 | `requests` | `Zotero.HTTP.request` |
| Cookie 管理 | `requests.Session` + cookie jar | `newCookieContext()` + `userContextId` |
| 浏览器自动化 | CloakBrowser (Playwright) | `openInViewer`（用户手动） |
| 竞速引擎 | 核心特性 | 不采用（触发式场景不需要） |
| 批量下载 | `ThreadPoolExecutor` | `Promise.allSettled` + workers |
| 配置持久化 | JSON 文件 | Zotero prefs（加密） |
| Sci-Hub | 默认启用 | 已有可选支持 |

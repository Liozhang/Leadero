# Leadero 原生 PDF 下载扩展 — 设计方案

> **日期**: 2026-07-03（v2 修订：2026-07-04）
> **状态**: Draft v2 — 已根据 2026-07-04 审核修订（2 Critical + 5 High + 多个 Medium/Low）
> **范围**: 18 出版商直链（区分 OA/订阅）+ CORE/EuropePMC + WebVPN/CARSI/EZProxy + 批量下载

---

## 0. 修订摘要（v2）

本次修订对照审核报告逐条落实。关键变更：

| 编号 | 问题 | 修订位置 |
|------|------|---------|
| C1 | Cookie 明文落盘（`setPref` 第三参非加密） | §3.3.2 凭据存储重设计、§9.1 |
| C2 | 出版商直链与机构登录无集成桥梁 | §3.1 签名加 `opts.userContextId`、§3.4 注入、§6.1/6.3 |
| H1 | 订阅墙文章匿名直链无效；"零配置"夸大 | §1.2、§2.2、§2.3 加 OA/订阅标注、§7 rate limit |
| H2 | findPDF 集成代码 3 个 bug | §3.4 重写 |
| H3 | IEEE arnumber 解析缺失 | §2.3、§3.1 |
| H4 | i18n 三层同步缺失 | 新增 §4.4 |
| H5 | 合规栏缺失 + Sci-Hub 文档矛盾 | §1.3、新增 §9.2 |
| M1–M2 | newCookieContext 边界 + 序列化校验 + expires PRTime | §3.3.4、§9.1 |
| M3–M5 | 反馈缺失、登出无 confirm、缓存失效 | 新增 §9.3、§3.3.1、§2.1 |
| M6 | importFromURL 缺 libraryID | §3.5 |
| M7–M8 | bindApiKeyField 非 export、pref key 未注册 | §5、§4.2/4.3 |
| L1–L3 | `\|\|`/`??`、design token、PDFFinder 拆分 | §4.3、§4.1、§2.1 |

---

## 1. 背景与目标

### 1.1 现状

Leadero 的 `PDFFinder`（541 行 TypeScript，`src/core/metadata/PDFFinder.ts`）已原生实现以下 PDF 来源：

| 来源 | 类型 | 阶段（实际代码） |
|------|------|------|
| OpenAlex | OA 发现 | Phase 1（并行，条件 push） |
| arXiv | 预印本 | Phase 1（并行，需 arxivId） |
| bioRxiv | 预印本 | Phase 1（并行，需 10.1101 前缀） |
| PubMed Central | OA 存档 | Phase 1（并行） |
| Custom Sources | 用户自定义 | Phase 2 第一步 |
| Elsevier TDM | 出版商 API | Phase 2（与 Wiley 并行） |
| Wiley TDM | 出版商 API | Phase 2（与 Elsevier 并行） |
| Unpaywall | OA 发现 | Phase 2（顺序） |
| Crossref | 出版商链接 | Phase 2（顺序） |
| Semantic Scholar | OA 发现 | Phase 2（顺序，含 429 重试） |
| Sci-Hub | 灰色来源 | 兜底（`includeSciHub` 默认 true） |

> **注**：Phase 2 实际顺序为"Custom Sources → TDM 并行 → Unpaywall → Crossref → Semantic Scholar → Sci-Hub"。v1 把 TDM 描述为"顺序"且遗漏 Custom Sources，已修正。

**缺失**：18 个主流出版商的直链 PDF、CORE/EuropePMC API、机构访问（WebVPN/CARSI/EZProxy）、批量下载能力。

### 1.2 目标

1. **出版商直链（区分 OA/订阅）**：通过 DOI prefix 路由到出版商 PDF URL 模板。**对全 OA 出版商（PLOS/Frontiers/MDPI）匿名直链即有效；对订阅型出版商（Nature/Science/IEEE/Wiley/Springer 等）必须配合 §3.3 机构登录注入 cookie 才能取到订阅内容**——不存在"零配置自动下载全部 18 家"的能力，文档不再如此宣称。
2. **CORE / EuropePMC**：补充 OA 发现来源
3. **机构访问**：弹出浏览器窗口完成 SSO 登录，提取会话注入到出版商直链请求（与目标 1 联动，见 §3.1/§3.4）
4. **批量下载**：逐 DOI 调用 `findPDF` + `Attachments.importFromURL`，带 rate limit 与封禁防护（§6.2/§7）
5. **设置面板**：API Key 配置、机构登录状态管理；同步 i18n 三层（§4.4）

### 1.3 排除

- **本扩展不新增 Sci-Hub / LibGen / SciBban 能力**——Leadero 已对 Sci-Hub 有独立可选支持（`PDFFinder.ts` 的 `querySciHub`，`includeSciHub` 偏好控制，默认开启），与本扩展解耦。v1 此处与 §11 自相矛盾，已统一表述。
- 竞速引擎 — Leadero 是触发式场景，Phase 1 并行已足够
- Tor 集成 — 需要独立 Tor 进程，Zotero 环境无法管理
- 出版商浏览器自动化 — 需要 DOM 操作，Zotero BrowserWindow 不支持 Playwright 级自动化（二期：半自动模式）

---

## 2. 架构

### 2.1 文件结构

```
src/core/metadata/
├── PDFFinder.ts             (现 541 行；+60 后逼近 600，触发"考虑拆分"阈值。
│                             若超 600 建议抽 PDFFinderOrchestrator.ts 承载 Phase 编排)
├── PDFFinderPublishers.ts   (新增：~320 行，18 出版商适配器 + arnumber 解析 + OA 标注)
├── PDFFinderAdditionalSources.ts (新增：~100 行，CORE + EuropePMC)
├── PDFFinderInstitutional.ts(新增：~250 行，WebVPN/CARSI/EZProxy + 凭据存储)
├── PDFCache.ts              (已有；需新增失效钩子：机构登录态/CORE key 变更时 clear())
├── CrossrefClient.ts        (已有，不变)
├── PubMedCentralClient.ts   (已有，不变)
├── ElsevierTDMClient.ts     (已有，不变)
└── WileyTDMClient.ts        (已有，不变)

src/core/tool/builtin/
├── definitions/pdf-download.ts (新增：~80 行，Agent 工具定义)
└── handlers/pdf-download.ts    (新增：~90 行，下载执行 + 用户反馈)

src/modules/prefs/
└── prefPdfDownload.ts       (新增：~120 行，设置面板绑定 + i18n)
```

> **PDFCache 失效钩子（修复 M5）**：当前 `PDFCache.clear()` 仅挂在 TDM API key 变更（`prefApiKeys.ts:88-101`）。本扩展需新增：① 机构登录/登出 → `pdfCache.clear()`（登录态改变 PDF 可达性）；② CORE API key 变更 → `pdfCache.clear()`。顺带修复既有漏洞：Sci-Hub 镜像、`pdfFinder.customSources` 变更也应清缓存。

### 2.2 findPDF 扩展流程

```
findPDF(options)
  │
  ├─ Phase 1: OA Discovery (并行，条件 push，已有)
  │   ├── OpenAlex            (if doi)
  │   ├── arXiv               (if resolvedArxivId)
  │   ├── bioRxiv             (if doi.startsWith("10.1101/"))
  │   ├── PubMed Central      (if doi)
  │   ├── CORE                ← 新增（仅 OA）
  │   └── EuropePMC           ← 新增（仅 OA）
  │   [命中] → pdfCache.set → sleep(300) → 返回
  │
  ├─ Phase 2: Custom Sources (已有，第一步；用户自定义源优先级最高)
  │
  ├─ Phase 3: Publisher Direct Links (新增)
  │   └── tryPublisherDirect(doi, { userContextId? })   ← 机构登录态下注入（C2 桥梁）
  │       ├── 全 OA 出版商 (PLOS/Frontiers/MDPI) → 匿名即可
  │       ├── 订阅型出版商 → 需 userContextId（机构 cookie），否则 verifyPdfUrl 恒 false
  │       └── IEEE 需先解析 arnumber（见 §3.1）
  │
  ├─ Phase 4: Metadata APIs (已有)
  │   ├── Elsevier TDM + Wiley TDM (并行)
  │   ├── Unpaywall
  │   ├── Crossref
  │   ├── Semantic Scholar (含 429 重试)
  │   └── Sci-Hub (兜底，受 includeSciHub 偏好控制)
  │
  └─ 返回 PDFFinderResult | null
```

### 2.3 出版商路由表（含 OA/订阅标注）

新增 `access` 字段标注访问模型，决定是否需要机构 cookie：

```typescript
// PDFFinderPublishers.ts

type PublisherAccess = "oa_only" | "mixed" | "subscription_only";

interface PublisherProfile {
  name: string;
  doiPrefixes: string[];
  pdfUrlTemplates: string[];          // {doi} / {doi_quoted} / {doi_suffix} / {arnumber}
  access: PublisherAccess;            // ← 新增：访问模型
  needsArnumber?: boolean;            // ← 新增：IEEE 专用
  verifyHeaders?: Record<string, string>;
}

const PUBLISHER_PROFILES: PublisherProfile[] = [
  // —— 全 OA：匿名直链即可 ——
  { name: "PLOS",          doiPrefixes: ["10.1371"], access: "oa_only",
    pdfUrlTemplates: ["https://journals.plos.org/{doi_suffix}/pdf"] },
  { name: "Frontiers",     doiPrefixes: ["10.3389"], access: "oa_only",
    pdfUrlTemplates: ["https://www.frontiersin.org/articles/{doi}/pdf"] },
  { name: "MDPI",          doiPrefixes: ["10.3390"], access: "oa_only",
    pdfUrlTemplates: ["https://www.mdpi.com/{doi_suffix}/pdf"] },

  // —— 订阅型主体：必须注入机构 cookie，匿名对非 OA 内容恒失败 ——
  { name: "Nature",        doiPrefixes: ["10.1038"], access: "subscription_only",
    pdfUrlTemplates: ["https://www.nature.com/articles/{doi_suffix}.pdf"] },
  { name: "Science",       doiPrefixes: ["10.1126"], access: "subscription_only",
    pdfUrlTemplates: ["https://www.science.org/doi/pdf/{doi}"] },
  { name: "IEEE",          doiPrefixes: ["10.1109"], access: "subscription_only",
    needsArnumber: true,
    pdfUrlTemplates: ["https://ieeexplore.ieee.org/stamp/stampPDF/getPDF.jsp?arnumber={arnumber}"] },
  { name: "Wiley",         doiPrefixes: ["10.1002","10.1111"], access: "subscription_only",
    pdfUrlTemplates: ["https://onlinelibrary.wiley.com/doi/pdfdirect/{doi}"] },
  { name: "Springer",      doiPrefixes: ["10.1007"], access: "mixed",
    pdfUrlTemplates: ["https://link.springer.com/content/pdf/{doi_quoted}.pdf"] },
  { name: "Elsevier",      doiPrefixes: ["10.1016"], access: "subscription_only",
    pdfUrlTemplates: ["https://www.sciencedirect.com/science/article/pii/{pii}/pdfft"] },
  { name: "ACS",           doiPrefixes: ["10.1021"], access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.acs.org/doi/pdf/{doi}"] },
  { name: "RSC",           doiPrefixes: ["10.1039"], access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.rsc.org/en/content/articlepdf/{doi}"] },
  { name: "IOP",           doiPrefixes: ["10.1088","10.1143"], access: "subscription_only",
    pdfUrlTemplates: ["https://iopscience.iop.org/article/{doi}/pdf"] },
  { name: "APS",           doiPrefixes: ["10.1103"], access: "subscription_only",
    pdfUrlTemplates: ["https://link.aps.org/pdf/{doi}"] },
  { name: "ACM",           doiPrefixes: ["10.1145","10.5555"], access: "subscription_only",
    pdfUrlTemplates: ["https://dl.acm.org/doi/pdf/{doi}"] },
  { name: "Oxford",        doiPrefixes: ["10.1093"], access: "mixed",
    pdfUrlTemplates: ["https://academic.oup.com/doi/pdf/{doi}"] },
  { name: "AIP",           doiPrefixes: ["10.1063","10.1116"], access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.aip.org/doi/pdf/{doi}"] },
  { name: "PNAS",          doiPrefixes: ["10.1073"], access: "mixed",
    pdfUrlTemplates: ["https://www.pnas.org/doi/pdf/{doi}?download=true"] },
  { name: "Royal Society", doiPrefixes: ["10.1098"], access: "mixed",
    pdfUrlTemplates: ["https://royalsocietypublishing.org/doi/pdf/{doi}"] },
  { name: "Annual Reviews",doiPrefixes: ["10.1146"], access: "subscription_only",
    pdfUrlTemplates: ["https://annualreviews.org/doi/pdf/{doi}"] },
  { name: "World Scientific",doiPrefixes: ["10.1142"], access: "subscription_only",
    pdfUrlTemplates: ["https://www.worldscientific.com/doi/pdf/{doi}"] },
];
```

> **OA/订阅标注依据**（推测，需实现时抽样验证）：`oa_only` = 该出版商所有内容 OA；`subscription_only` = 主体订阅内容，匿名对非 OA 文章恒返回登录页；`mixed` = 含 Hybrid OA，匿名对 OA 子集有效。参见 §9.2 合规约束。
>
> **IEEE arnumber 解析（修复 H3）**：DOI 与 arnumber 无算法映射。解析路径：`https://doi.org/{doi}` → 302 重定向到 `ieeexplore.ieee.org/document/<arnumber>` → 提取 arnumber → 填入模板。实现见 §3.1。

---

## 3. 模块详细设计

### 3.1 PDFFinderPublishers.ts（新增）

**职责**：18 个出版商直链 PDF 查找，按 access 模型决定是否需要机构 cookie

**接口（修复 C2：接收机构 cookie context）**：
```typescript
export interface PublisherDirectOptions {
  userContextId?: number;        // 机构登录态注入（C2 集成桥梁）
  cookieHeader?: string;         // 或直接传 cookie header（备选）
}

export async function tryPublisherDirect(
  doi: string,
  opts?: PublisherDirectOptions
): Promise<PDFFinderResult | null>
```

**实现**：
1. 提取 DOI prefix（`doi.split("/")[0]`；修正：v1 的 `split("/",1)` 返回单元素数组，应为 `split("/")[0]`）
2. 查找匹配的出版商 profile
3. **若 `profile.needsArnumber`（IEEE）**：先 `resolveArnumber(doi)`（doi.org 302 → 提取 arnumber）。失败则跳过该出版商
4. **访问模型判定**：
   - `oa_only`：直接匿名验证
   - `subscription_only`/`mixed` 且无 `opts.userContextId`：对订阅文章 `verifyPdfUrl` 必然失败，但仍尝试（mixed 的 OA 子集可能成功）。**记录失败原因为"订阅墙拦截"而非静默跳过**，便于上层提示用户启用机构登录
5. 按优先级遍历 `pdfUrlTemplates`，每个模板：
   a. 构造 PDF URL（替换 `{doi}`/`{doi_suffix}`/`{doi_quoted}`/`{arnumber}`）
   b. 调用 `verifyPdfUrl(url, { userContextId: opts.userContextId })`
   c. 验证通过立即返回
6. 全部失败返回 `null`

**verifyPdfUrl 增参（C2 配套）**：现有 `verifyPdfUrl(url: string)` 需扩展为接受可选 `userContextId`，透传到 `Zotero.HTTP.request` 以携带机构 cookie。

**错误处理**：每个 URL 验证独立 try/catch；超时 15s；**429/503 退避重试 1 次**（与 Semantic Scholar 现有策略对齐）；同一出版商连续失败标记短期熔断（§7）。

### 3.2 PDFFinderAdditionalSources.ts（新增）

**职责**：CORE + EuropePMC 查找

```typescript
export async function queryCORE(doi: string): Promise<PDFFinderResult | null>
export async function queryEuropePMC(doi: string): Promise<PDFFinderResult | null>
```

**CORE**：`https://core.ac.uk/api-v2/articles/search/{doi}?apiKey={key}`（需 API key，在 §4.2 配置）
**EuropePMC**：`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=doi:{doi}&resultType=core&format=json`

---

### 3.3 PDFFinderInstitutional.ts（新增）

**职责**：WebVPN / CARSI / EZProxy 的"弹出窗口登录 + 会话提取 + 注入"

#### 3.3.1 接口

```typescript
export class InstitutionalLoginManager {
  // 登录流程
  async startLogin(type: "webvpn" | "carsi" | "ezproxy", config: InstitutionalConfig): Promise<LoginResult>

  // 状态查询
  isLoggedIn(type: string): boolean

  // 登出（破坏性：内部 confirm，见下）
  async logout(type: string): Promise<void>

  // 供 tryPublisherDirect 注入（C2 桥梁）
  getCookieContextId(type: string): number | null
}
```

> **登出 confirm（修复 M4）**：`logout()` 内部用 `Services.prompt.confirm(NULL_WIN, "Leadero", msg)` 二次确认，参照项目既有模式 `prefProviderAuth.ts:163`。登出成功后 `Services.prompt.alert` 提示 + `pdfCache.clear()`。

#### 3.3.2 凭据存储设计（C1 方案 B — OS keychain 无感续登）

> ⚠️ **v1 设计的安全错误**：v1 假设 `setPref(key, value, true)` 第三参数 = encrypted。**这是错的**——`Zotero.Prefs.set(pref, value, global)` 第三参名为 `global`（写根分支 vs 子分支），与加密无关（`zotero/chrome/content/zotero/xpcom/prefs.js:290`）。Zotero prefs 存储为 profile 目录 `prefs.js` **明文文件**。SSO 会话 cookie 明文落盘 = 账号级凭证暴露给任何能读 profile 的进程/备份/同步。

**采用方案：`Zotero.OSKeyStore` + `nsILoginManager` 索引**（用户已选定无感续登）

复刻 Zotero 官方存 API key / WebDAV 密码的事实标准模式（`syncLocal.js:161-183`、`webdav.js:371-389`）：

- `Zotero.OSKeyStore`（`osKeyStore.js:31-117`）封装 Mozilla `OSKeyStore.sys.mjs`，**跨平台**：macOS Keychain / Windows DPAPI / Linux libsecret（gnome-keyring/kwallet 自动选），Zotero 7/8/9 通用（均基于 Gecko 115+）。
- 流程：cookie jar 序列化为 JSON → `OSKeyStore.encrypt()` 得 `oskv1:`+密文 → 存到 `nsILoginInfo.password` → `Services.logins.addLoginAsync`。
- 密文存 nsILoginManager 的 `logins.json`（profile 内），**不进 prefs.js 明文**。

**API**：
- `Zotero.OSKeyStore.available`（bool getter，keychain 是否可用）
- `Zotero.OSKeyStore.encrypt(plaintext): Promise<string>`（返回 `oskv1:` 前缀密文）
- `Zotero.OSKeyStore.decrypt(value): Promise<string>`（自动识别前缀；无前缀原样返回，兼容旧明文）
- `Zotero.OSKeyStore.isEncrypted(value)` / `alertSaveFailed()`

**cookie → nsILoginInfo 映射**：

| 字段 | 值 |
|------|---|
| origin | `chrome://leadero` |
| httpRealm | `Leadero SSO Cookies`（固定常量） |
| username | 出版商/机构域名（如 `sciencedirect.com`） |
| password | `OSKeyStore.encrypt(JSON.stringify(cookies))` |

**伪代码**：
```typescript
// 写：SSO 登录成功后
async function saveSSOCookies(domain: string, cookies: SerializedCookie[]) {
  if (!Zotero.OSKeyStore.available) {
    // fallback：拒绝保存（最安全，符合反对过度工程），用 alertSaveFailed() 话术提示
    Zotero.OSKeyStore.alertSaveFailed?.();
    return;
  }
  const encrypted = await Zotero.OSKeyStore.encrypt(JSON.stringify(cookies));
  const login = newLoginInfo("chrome://leadero", null, "Leadero SSO Cookies",
                              domain, encrypted, "", "");
  const existing = await findExisting(domain);   // searchLoginsAsync
  if (existing) Services.logins.modifyLogin(existing, login);
  else await Services.logins.addLoginAsync(login);   // 必须用 async 版本
}

// 读：Zotero 启动时无感续登
async function loadSSOCookies(domain: string): Promise<SerializedCookie[] | null> {
  const logins = await Services.logins.searchLoginsAsync({
    origin: "chrome://leadero", httpRealm: "Leadero SSO Cookies",
  });
  const entry = logins.find(l => l.username === domain);
  if (!entry) return null;
  try { return JSON.parse(await Zotero.OSKeyStore.decrypt(entry.password)); }
  catch { return null; }   // keychain 锁定 / 跨机复制 → 解密失败，提示重登，不卡死启动
}
```

**关键约束**：
- `addLoginAsync`（异步）而非 `addLogin`（同步版本部分场景抛错）。
- `searchLoginsAsync({ origin, httpRealm })` 而非 `findLogins`（后者 Fx41 后部分场景失效，见 `webdav.js:280`）。
- keychain 不可用（Linux headless 无 gnome-keyring）→ fallback = **拒绝保存**（最安全，跟随 Zotero 不造加密轮子），用 `alertSaveFailed()` 同款话术提示用户每次启动重登。
- 解密失败必须 catch + 提示重登，不能让 cookie 加载卡死启动。

**方案 A/C 不采用**：A（内存不持久化）重启需重登，用户已选无感续登；C（AES-GCM 自加密）key 派生是难点，Zotero 自己都不造轮子，跟随。

#### 3.3.3 登录流程实现

```
startLogin("webvpn", { school: "xxx" })
  │
  ├─ 1. 创建隔离 Cookie Context（内存，不持久化）
  │     cookieContext = Zotero.HTTP.newCookieContext()
  │     userContextId = cookieContext.id
  │
  ├─ 2. 构建登录 URL
  │     WebVPN:  https://webvpn.{school}.edu.cn/
  │     CARSI:   https://ds.carsi.edu.cn/idp/profile/SAML2/Redirect/SSO
  │     EZProxy: https://{url}/login?url={target}
  │
  ├─ 3. 弹出 BrowserWindow
  │     （openInViewer 返回值类型与 close 监听 API 需实现时核对：
  │      v1 用 win.addEventListener("close")，可能需改用 HiddenBrowser 的
  │      unload 或 nsIWebProgress 监听）
  │     win = Zotero.openInViewer(loginUrl, { userContextId, customUserAgent })
  │
  ├─ 4. 监听 URL 变化（检测登录成功，见 §3.3.5）
  ├─ 5. 超时控制（5 分钟）→ reject + 清理 context
  ├─ 6. 用户关闭窗口 → reject（不持久化，无残留）
  │
  └─ 7. 成功
        ├─ 内存保留 cookieContext（getCookieContextId 供 tryPublisherDirect 使用）
        ├─ Services.prompt.alert(NULL_WIN, "Leadero", "WebVPN 登录成功")  ← 反馈
        └─ pdfCache.clear()  ← 登录态改变缓存可达性
```

#### 3.3.4 Cookie 序列化（仅方案 B 适用，含安全校验 — 修复 M2）

若选方案 B（keychain 持久化），序列化/反序列化必须：

```typescript
interface SerializedCookie {
  name: string; value: string;
  domain: string; path: string;
  expires: number | null;   // PRTime 微秒整数（非 Date，修复 v1 的 .getTime() 误用）
  isSecure: boolean; isHttpOnly: boolean;
}

// 反序列化必须 schema 校验（修复 v1 裸 JSON.parse）
function deserializeCookies(raw: string): SerializedCookie[] | null {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }   // try/catch
  if (!Array.isArray(parsed)) return null;
  return parsed
    .filter(isValidCookie)        // domain 须符合 host 正则，防 prefs 被篡改后注入脏值
    .map(c => ({
      name: String(c.name), value: String(c.value),
      domain: String(c.domain), path: String(c.path),
      expires: typeof c.expires === "number" ? c.expires : null,
      isSecure: !!c.isSecure, isHttpOnly: !!c.isHttpOnly,
    }));
}
```

> `nsICookie.expires` 是 PRTime（微秒整数），v1 的 `c.expires.getTime()` 会抛 `getTime is not a function`，已修正为直接存整数。
>
> `Services.cookies.add(...)` 的参数个数/顺序在 Firefox 各版本有变动（9 参 vs 新版 originAttributes 对象），实现时须对照目标 Zotero 版本的 IDL 核对（见 §8）。

#### 3.3.5 登录状态检测策略

| 类型 | 检测方式 | 说明 |
|------|---------|------|
| **WebVPN** | URL 监听 | 登录成功后跳转到目标站点域名 |
| **CARSI** | Cookie 轮询 | 检测 Shibboleth session cookie 出现 |
| **EZProxy** | URL 监听 | 登录成功后 URL 含 `ezproxy` 并重定向到目标 |

### 3.4 PDFFinder.ts 修改（重写 H2 — 修复 3 个 bug）

**变更**：Phase 1 加入 CORE/EuropePMC（条件 push，非无条件 Promise.all）；Phase 3 出版商直链插入在 Custom Sources 之后（不破坏用户自定义源优先级），并注入机构 cookie context。

```typescript
async findPDF(options: FindPDFOptions): Promise<PDFFinderResult | null> {
  const { doi, arxivId } = options;
  const resolvedArxivId = arxivId ?? this.extractArxivIdFromDoi(doi) ?? undefined;  // ← 对齐实际方法（PDFFinder.ts:355，同步）

  // Phase 1: OA Discovery（条件 push，保留 v1 已有的 pdfCache/sleep 逻辑）
  const phase1: Promise<PDFFinderResult | null>[] = [];
  if (doi) {
    phase1.push(this.queryOpenAlex(doi));
    phase1.push(queryPubMedCentral(doi));
    phase1.push(queryCORE(doi));          // ← 新增
    phase1.push(queryEuropePMC(doi));     // ← 新增
  }
  if (resolvedArxivId) phase1.push(this.constructArxivUrl(resolvedArxivId));
  if (doi?.startsWith("10.1101/")) phase1.push(this.queryBiorxiv(doi));

  const phase1Results = await Promise.all(phase1);
  const p1Hit = phase1Results.find(r => r !== null);
  if (p1Hit) { pdfCache.set(doi, p1Hit); await sleep(300); return p1Hit; }  // ← 保留缓存+延迟

  // Phase 2: Custom Sources（已有，第一步；用户自定义源优先级高于出版商直链）
  const custom = await this.queryCustomSources(doi);
  if (custom) return custom;

  // Phase 3: Publisher Direct Links（新增；注入机构 cookie — C2 桥梁）
  const userContextId = institutionalManager.getCookieContextId(/* active type */);
  const publisherResult = await tryPublisherDirect(doi, { userContextId });
  if (publisherResult) return publisherResult;

  // Phase 4: Metadata APIs（已有，顺序：TDM 并行 → Unpaywall → Crossref → SemanticScholar → Sci-Hub）
  // ...（v1 已有逻辑不变）
}
```

> **3 处 bug 修正**：① `arxivId` → `resolvedArxivId`（v1 未定义变量）；② 恢复 `pdfCache.set` + `sleep(300)`（v1 丢失）；③ 出版商直链排在 `queryCustomSources` 之后（v1 会覆盖用户自定义源优先级）。

### 3.5 pdf-download 工具（新增）

（修复 M6：importFromURL 补 libraryID）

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
}): Promise<{ success: boolean; error?: string; attachmentId?: number; url?: string; source?: string }> {
  const result = await pdfFinder.findPDF({ doi });
  if (!result) {
    return { success: false, error: "No PDF found" };   // Agent 在聊天里向用户转述
  }

  if (args.item_id) {
    const parentItem = Zotero.Items.get(args.item_id);
    const attachment = await Zotero.Attachments.importFromURL({
      url: result.url,
      libraryID: parentItem.libraryID,   // ← 修复 M6：必需参数
      parentItemID: args.item_id,
      contentType: "application/pdf",
    });
    return { success: true, attachmentId: attachment?.id, source: result.source };
  }

  return { success: true, url: result.url, source: result.source };
}
```

> **importFromURL 签名**：`importFromURL(options)` 接受对象参数，但 `libraryID` 是**必需**字段（`zotero/attachments.js:509-523` JSDoc）。v1 遗漏，已补。

---

## 4. 设置面板设计

### 4.1 新增 UI 区域

```
Category: 搜索 (Search)
├── Sci-Hub (已有)
├── PDF 下载 (新增)              [i18n: pref-pdf-download-*]
│   ├── 出版商直链状态：已配置 18 个（按 OA/订阅分组只读显示）
│   ├── 批量下载并发数 [number] 默认 5，范围 1-20
│   └── 机构访问
│       ├── WebVPN  [i18n: pref-institutional-webvpn-*]
│       ├── CARSI   [i18n: pref-institutional-carsi-*]
│       └── EZProxy [i18n: pref-institutional-ezproxy-*]
├── Custom PDF Sources (已有)
├── Advanced PDF Analysis (已有)
└── Discovery (已有)
```

> **设计语言（修复 L2）**：所有新增 XUL 元素复用现有 `pref-*` class 与 design tokens（CSS 变量），禁止硬编码颜色/间距/字体；遵循学术文雅风格，无渐变背景、无毛玻璃。禁止 `var(--xxx, fallback)`。

### 4.2 新增 Pref Keys

| Key | 类型 | 默认值 | 说明 |
|-----|------|--------|------|
| `pdfDownload.batchWorkers` | number | 5 | 批量下载并发数（1-20） |
| `pdfDownload.autoFetch` | boolean | false | 新条目自动查找 PDF |
| `pdfDownload.publisherRateLimitMs` | number | 2000 | 单出版商请求最小间隔（§7 封禁防护） |
| `apis.core.apiKey` | string | "" | CORE API key（接入现有 apis.* 命名空间） |
| `institutional.webvpn.school` | string | "" | WebVPN 学校名 |
| `institutional.carsi.idp` | string | "" | CARSI 机构名 |
| `institutional.ezproxy.url` | string | "" | EZProxy 登录 URL |

> **Cookie 不再持久化（C1 方案 A）**：移除 v1 的 `institutional.*.cookies` 三个 key。会话只活内存。
>
> **注册要求（修复 M8）**：所有新 key 必须先在 `addon/prefs.js` 用 `pref("key", default)` 注册默认值，`npm run build` 后自动生成 `PluginPrefsMap` 类型（`typings/prefs.d.ts`）；否则类型化 `getPref<K>("pdfDownload.batchWorkers")` 会编译失败（`getPref` 约束 `K extends keyof PluginPrefsMap`）。

### 4.3 绑定代码（prefPdfDownload.ts）

（修复 L1：`||`→`??`+clamp；修复 M7：bindApiKeyField 需 export）

```typescript
import { getPref, setPref } from "../../utils/prefs";

export function bindPdfDownloadPrefs(doc: Document) {
  const PREFIX = "leadero";

  // 批量并发数（修复 v1 的 || 误用：Number("") === 0 会被 || 吞掉）
  const workers = doc.getElementById(`${PREFIX}-batch-workers`);
  if (workers) {
    workers.value = String(getPref("pdfDownload.batchWorkers") ?? 5);
    workers.addEventListener("input", () => {
      const n = Number(workers.value);
      const clamped = Number.isFinite(n) ? Math.max(1, Math.min(20, Math.trunc(n))) : 5;  // ← clamp + ?? 语义
      setPref("pdfDownload.batchWorkers", clamped);
    });
  }

  // WebVPN 学校名 — bindApiKeyField 需先在 prefApiKeys.ts 改为 export（v1 是 module-private）
  bindApiKeyField(doc, "webvpn-school", "institutional.webvpn.school");

  // 登录按钮 → InstitutionalLoginManager.startLogin() → 成功 alert / 失败 alert
  // 登出按钮 → logout()（内部 confirm + alert + pdfCache.clear()）
}
```

> **复用入口修正（修复 M7）**：v1 称"参考 `prefProviderList.ts` 的 `isLoggedIn`"——该文件无此函数。实际登录态检测参考 `prefProviderAuth.ts:25` 的 `isProviderOAuthActive`。`bindApiKeyField`（`prefApiKeys.ts:67`）当前是 module-private，需先改为 `export` 或照搬其实现。

### 4.4 i18n 三层同步清单（新增 H4）

新增可见 UI 文本需同步三层（CLAUDE.md 硬规范）：

| 文本 | 建议 key |
|------|---------|
| PDF 下载 | `pref-pdf-download-title` |
| 出版商直链状态 | `pref-pdf-download-publishers-status` |
| 批量下载并发数 | `pref-pdf-download-batch-workers` |
| 机构访问 | `pref-pdf-download-institutional` |
| WebVPN / 学校 / 登录 / 登出 | `pref-institutional-webvpn-{title,school,login,logout}` |
| CARSI / 机构 | `pref-institutional-carsi-{title,idp,login,logout}` |
| EZProxy / URL | `pref-institutional-ezproxy-{title,url,login,logout}` |
| 登录成功 / 登录失败 / 确认登出 | `pref-institutional-{login-success,login-failed,logout-confirm}` |

**实现时**：① 在 `addon/locale/{en-US,zh-CN,zh-TW}/preferences.ftl` 各加一份；② `npm run build` 重新生成 `typings/i10n.d.ts` 与 `src/locale-keys.generated.ts`；③ XUL 元素加 `data-l10n-id`。禁止模块顶层 `getString()`。

---

## 5. 设置面板中已有、可复用的部分

| 已有功能 | 位置 | 复用方式 |
|----------|------|---------|
| API Key 分组绑定 | `prefApiKeys.ts`（`bindApiKeyField` 需先改 export） | 扩展 groupId 或新增 |
| 密码框样式 | `preferences.xhtml` | 直接复用 XUL 结构 |
| 分组折叠 | `preferences.xhtml` | 复用 `pref-api-group` class |
| Provider 登录按钮 + confirm 模式 | `prefProviderAuth.ts`（`Services.prompt.confirm` L115/163） | 参考弹窗 + 状态管理 + 登出确认 |
| 登录状态检测 | `prefProviderAuth.ts:25`（`isProviderOAuthActive`） | 参考登录态判定（v1 误指 prefProviderList） |
| 内联反馈 | `prefUtils.ts`（`showConnectionResultGeneric`） | 登录/登出结果显示 |

---

## 6. 数据流

### 6.1 单篇 PDF 下载（修复 C2：cookie 注入）

```
用户/Agent 调用 findPDF({ doi })
  │
  ├─ Phase 1 OA（并行）→ 命中即返回
  ├─ Phase 2 Custom Sources
  ├─ Phase 3 Publisher Direct Links
  │   └── tryPublisherDirect(doi, { userContextId })   ← 机构 cookie 注入（C2）
  │       ├── oa_only 出版商：匿名 verifyPdfUrl
  │       ├── mixed/subscription + 无 userContextId：订阅文章 verifyPdfUrl 恒 false
  │       │   → 记录"订阅墙拦截"，返回 null（上层可提示启用机构登录）
  │       └── mixed/subscription + 有 userContextId：携带机构 cookie verifyPdfUrl
  ├─ Phase 4 Metadata APIs
  └─ null（未找到）
```

### 6.2 批量下载（修复 H1：rate limit + 封禁防护）

```
batchDownload(dois, options)
  │
  ├─ 按出版商分组 DOI（同出版商串行，跨出版商并行）← 避免单出版商触发封禁
  ├─ 单出版商内：请求间隔 ≥ getPref("pdfDownload.publisherRateLimitMs") + 随机抖动
  ├─ 429/503 → 指数退避；连续 3 次 429 → 中止该出版商 + 警告用户
  │
  ├─ for each doi
  │   ├─ findPDF(doi) → result
  │   ├─ if success: importFromURL + progressCallback（对接 useProgressEvents）
  │   └─ if fail: 记录 failed（含失败原因：未找到/订阅墙/封禁）
  │
  └─ return { total, succeeded, failed[] }   ← failed 含原因，供用户排查
```

> **封禁连累风险（§9.2 合规）**：CARSI/EZProxy 出口 IP 是校园段，批量下载触发封禁会连累全校。批量默认串行 + 低并发，并在 UI 明确警示。

### 6.3 机构登录

```
用户点 "WebVPN 登录"
  ├─ startLogin → openInViewer（userContextId）→ 检测登录成功
  ├─ 成功：cookie context 留内存 + alert 反馈 + pdfCache.clear()
  └─ 失败/超时：alert 反馈 + 清理 context

后续 Phase 3 出版商直链请求：
  tryPublisherDirect(doi, { userContextId: manager.getCookieContextId("webvpn") })
  → verifyPdfUrl 透传 userContextId → Zotero.HTTP.request({ userContextId })
  → 自动携带 WebVPN session cookie（C2 桥梁打通）
```

---

## 7. 错误处理（修复 H1：补 rate limit / 封禁 / 重试）

| 场景 | 处理策略 |
|------|---------|
| 出版商 URL 验证超时 | 15s 超时 → catch → 尝试下一个模板/出版商 |
| 出版商返回非 PDF | `verifyPdfUrl` 返回 false → 记录失败原因（OA/订阅墙）→ 跳过 |
| 出版商 429/503 | 指数退避重试 1 次；连续 3 次失败 → 短期熔断该出版商 |
| 单出版商批量请求被封 | 中止该出版商 + 警告用户（"IP 可能被临时封禁，建议降低并发"） |
| **订阅墙拦截**（新增） | subscription_only + 无机构 cookie → 标记"需机构登录"，返回 null + 提示 |
| Cookie 过期 | 请求 401/403 → 标记登录无效 → 提示重新登录（不自动重登） |
| 用户关闭登录窗口 | Promise reject → 清理 cookie context → 反馈"登录已取消" |
| 登录超时（5min） | Promise reject → 清理 context → 反馈"登录超时" |
| 批量下载某 DOI 失败 | 不影响其他，记录 failed（含原因） |
| 临时 5xx/网络抖动 | 1 次重试 + 退避（与 Semantic Scholar 现有策略对齐） |

> **重试原则**（CLAUDE.md）：临时性错误（5xx/429/网络）重试；凭据性错误（401/403 cookie 过期）不重试，需人工重登。PDFCache 永不缓存 null（`PDFCache.ts:82-83` 已正确，无需改）。

---

## 8. Zotero 版本兼容性

> **修正 v1 的"全勾"声明**：核心 API 在 7/8/9 确实存在，但部分签名有版本差异，实现时须对照目标版本 IDL 核对，不能假定"完全兼容"。

| API | Z7 | Z8 | Z9 | 备注 |
|-----|:--:|:--:|:--:|------|
| `Zotero.HTTP.newCookieContext()` | ✅ | ✅ | ✅ | 返回 `{id, getCookies, dispose}`，id 是 storage key 非访问令牌 |
| `Zotero.HTTP.request({ userContextId })` | ✅ | ✅ | ✅ | 支持 |
| `Zotero.openInViewer(url, { userContextId })` | ✅ | ✅ | ✅ | 返回值类型/close 监听 API 实现时核对 |
| `Zotero.Attachments.importFromURL(options)` | ✅ | ✅ | ✅ | 对象参数，`libraryID` 必需 |
| `Services.cookies.add(...)` | ⚠️ | ⚠️ | ⚠️ | **参数签名版本间有变动**（9 参 vs originAttributes 对象），核对 IDL |
| `Services.cookies.getCookiesFromHost()` | ✅ | ✅ | ✅ | |
| `HiddenBrowser` | ✅ | ✅ | ✅ | 半私有 API，稳定性未官方保证 |
| `BrowserRequest._pollForCookie()` | ⚠️ | ⚠️ | ⚠️ | **下划线前缀 = 私有方法**，不建议依赖；本设计未使用 |
| `getPref/setPref`（Leadero 封装） | ✅ | ✅ | ✅ | 2 参数（无第三参加密） |

---

## 9. 安全与合规

### 9.1 Cookie 安全（重写 — 修正 v1 的 4 条失真声明）

| 风险 | v1 声明 | 真相与缓解 |
|------|---------|-----------|
| **兄弟插件读取 cookie** | ❌ "newCookieContext 隔离，其他插件无法访问" | newCookieContext 只做**请求层** cookie jar 隔离（避免把 SSO cookie 附带到无关请求），**不防御** chrome 特权兄弟插件——后者可用 `Services.cookies.cookies` 枚举所有容器 cookie（IDL `nsICookieManager`）。威胁模型须明确：不防恶意兄弟插件。 |
| **Cookie 持久化泄露** | ❌ "prefs 加密存储" | Zotero prefs 是明文 `prefs.js`。**缓解**：§3.3.2 方案 A 不持久化（cookie 只活内存，重启销毁）。 |
| **Cookie 过期未清理** | ✅ dispose() | 登出/退出时清理 cookie context。 |
| **特权代码注入面** | ❌ "chrome 特权无 XSS" | 真实注入面不是 DOM XSS，而是 chrome 代码消费**不可信远程数据**（cookie 值、currentURI、出版商响应）时缺校验。**缓解**：§3.3.4 schema 校验；不 eval 远程数据；URL 拼接做白名单。 |

### 9.2 合规（新增 H5 — v1 完全缺失）

| 风险 | 性质 | 缓解 |
|------|------|------|
| **批量下载违反出版商 ToS** | 几乎所有出版商 ToS 禁止机器人/批量下载，即使持有合法订阅（Springer ~100 篇/会话上限等） | 默认串行低并发；UI 警示；单出版商速率限制（§6.2） |
| **CARSI/EZProxy 条款违规** | 机构访问条款禁止批量爬取，违规可致**全校访问被撤销** | 批量下载前二次确认；明确警示连累校园 IP 段；建议用户遵守所在机构与出版商 ToS |
| **概念区分** | "匿名绕过订阅墙"（v1 P0 事实上试图绕墙）vs "机构授权访问"（合法）法律性质不同 | 文档已区分：P0 对订阅内容依赖 P1 授权 cookie，不鼓励匿名绕墙 |
| **Sci-Hub 立场** | v1 自相矛盾（1.3 排除 vs 11 节"已有支持"） | 已修正：本扩展不新增 Sci-Hub 能力；既有独立支持受偏好控制，与本扩展解耦 |

> **用户告知义务**：启用机构访问 + 批量下载前，UI 应明确提示合规风险与用户/机构/出版商三方责任。本工具提供技术能力，合规使用责任在用户。

### 9.3 用户反馈设计（新增 M3）

| 场景 | 反馈方式 |
|------|---------|
| 机构登录成功 | `Services.prompt.alert` + 设置面板内联状态（`showConnectionResultGeneric`） |
| 机构登录失败/超时/取消 | `Services.prompt.alert` + 内联状态 |
| 登出 | confirm 二次确认 → 执行 → alert 成功 + 内联状态更新 |
| 批量下载进度 | 对接 `useProgressEvents`，聊天流式反馈（completed/total） |
| 批量下载完成 | 汇总 `{total, succeeded, failed[]}`，failed 含原因 |
| 单篇下载失败（Agent） | Agent 工具返回 `{success:false, error}`，Agent 在聊天向用户转述 |
| 订阅墙拦截 | 提示"此文需机构登录，请启用 WebVPN/CARSI/EZProxy" |

### 9.4 URL 安全

| 风险 | 缓解措施 |
|------|---------|
| 出版商 URL 模板被滥用 | 仅 DOI → PDF 查找，不涉及用户输入 |
| 恶意 PDF URL | `verifyPdfUrl` 验证 Content-Type + 魔数 |
| HTTPS 降级 | 所有模板 `https://`，不接受 HTTP |

---

## 10. 工作量估算

| 模块 | 行数 | 优先级 | 依赖 |
|------|------|--------|------|
| `PDFFinderAdditionalSources.ts` | ~100 | P0 | 无 |
| `PDFFinderPublishers.ts`（含 arnumber + OA 标注） | ~320 | P0 | verifyPdfUrl 增参 |
| `PDFFinder.ts` 修改（含 cookie 注入） | +60 | P0 | 上述 + 机构管理器 |
| `verifyPdfUrl` 增参（userContextId） | +20 | P0 | — |
| `PDFFinderInstitutional.ts`（SSO + OSKeyStore） | ~250 | P0 | openInViewer + OSKeyStore |
| `prefPdfDownload.ts` + i18n 三层 | ~220 | P0 | prefApiKeys export |
| `preferences.xhtml` + design token | +60 | P0 | 已有 XUL |
| PDFCache 失效钩子（含既有漏洞修复） | +30 | P0 | — |
| `definitions/pdf-download.ts` | ~80 | P2 | PDFFinder |
| `handlers/pdf-download.ts`（含反馈） | ~90 | P2 | Attachments |
| **合计** | **~1230** | — | — |

> v1 估算 ~950 行偏低。凭据存储重设计（C1）、cookie 注入桥（C2）、arnumber 解析（H3）、i18n 三层（H4）、合规与反馈（H5/M3）、rate limit（H1）均增加工作量。
>
> **P0/P1 合并**（2026-07-04 用户决策）：付费墙内容下载依赖机构登录闭环，故原 P1（机构访问 + 设置面板 + i18n + 缓存钩子）并入 P0。P0 现在 ≈ 原 P0+P1，~1060 行（不含 P2）。三种 SSO（WebVPN/CARSI/EZProxy）的登录成功检测需真实校园账号环境调试，自动化测试覆盖不了，是 P0 最大不确定性。

**P0**（核心能力 + 机构访问）：CORE/EuropePMC + 出版商直链（OA 标注 + arnumber + cookie 注入桥）+ 机构访问（SSO 三种 + OSKeyStore 无感续登）+ 设置面板 + i18n 三层 + 缓存钩子
**P1**：已并入 P0
**P2**（Agent 工具 + 批量下载 + 反馈）

---

## 11. 与 scansci-pdf 的差异

| 维度 | scansci-pdf | Leadero |
|------|------------|--------|
| 语言 | Python | TypeScript |
| 运行环境 | 独立 CLI | Zotero 插件（XPCOM） |
| HTTP 层 | `requests` | `Zotero.HTTP.request` |
| Cookie 管理 | `requests.Session` + cookie jar | `newCookieContext()` + `userContextId` |
| 浏览器自动化 | CloakBrowser (Playwright) | `openInViewer`（用户手动 SSO） |
| 竞速引擎 | 核心特性 | 不采用（触发式场景不需要） |
| 批量下载 | `ThreadPoolExecutor` | 分组串行 + rate limit（封禁防护） |
| 配置持久化 | JSON 文件 | Zotero prefs（**明文**，cookie 不持久化） |
| Sci-Hub | 默认启用 | 已有独立可选支持（本扩展不涉及） |

---

## 附录 A：待实现时核对的项

| 项 | 原因 |
|----|------|
| `openInViewer` 返回值类型与 close 监听 API | v1 假设 `win.addEventListener("close")`，需核对实际返回对象 |
| `Services.cookies.add` 参数签名 | 版本间 9 参 vs originAttributes 对象有变 |
| 各出版商 2026 年 URL 模板时效 | 抽样验证 Nature/IEEE/Elsevier/Wiley/Springer 实际 PDF 路径 |
| Cloudflare/CAPTCHA 对非浏览器请求的拦截率 | 决定 subscription_only 出版商机构访问的实际成功率 |
| OA/订阅标注（§2.3）抽样验证 | 推测标注，需对每家抽样确认 |

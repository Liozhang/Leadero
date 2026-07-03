# PDF 下载 P0-A「查找增强」Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 给 Leadero 的 PDFFinder 增加 CORE/EuropePMC 两个 OA 来源 + 18 家出版商直链（含 IEEE arnumber 解析、OA/订阅标注），并给 `verifyPdfUrl` 增参 `userContextId` 为后续机构登录注入预留接口——完成后匿名即可下载 OA 论文。

**Architecture:** 沿用现有 metadata 模块的「模块级导出函数 + 单例 PDFFinder 类」混合形态。新 Client 照搬 `PubMedCentralClient` 范式（`Zotero.HTTP.request` → JSON 解析 → `verifyPdfUrl` 兜底）；出版商直链混合 Elsevier/Wiley TDM 范式（构造 URL + headers）。`findPDF` 在 Phase 1 加 CORE/EuropePMC（条件 push），在 Phase 2 Custom Sources 之后加 Phase 3 出版商直链。Cookie 注入桥 P0-A 只做接口预留（传 `undefined`），实际 `InstitutionalLoginManager` 在 P0-B 接入。

**Tech Stack:** TypeScript、Zotero 7/8/9 XPCOM（`Zotero.HTTP.request`）、vitest（单元测试，mock 全局 `Zotero`）。

**参考 spec：** `docs/superpowers/specs/2026-07-03-pdf-download-design.md` §2.3（路由表）、§3.1（tryPublisherDirect）、§3.2（CORE/EuropePMC）、§3.4（findPDF 集成）。

---

## File Structure

| 文件 | 责任 | 动作 |
|------|------|------|
| `package.json` | 恢复 vitest 到 devDeps + `test:unit` 脚本 | 修改（Task 0） |
| `src/core/metadata/PDFFinder.ts` | `verifyPdfUrl` 增参；`findPDF` 接入新源 | 修改（Task 1/4/8） |
| `src/core/metadata/PDFFinderAdditionalSources.ts` | CORE + EuropePMC 查找 | 新增（Task 2/3） |
| `src/core/metadata/PDFFinderPublishers.ts` | 18 出版商路由 + arnumber + tryPublisherDirect | 新增（Task 5/6/7） |
| `tests/core/metadata/verifyPdfUrl.test.ts` | verifyPdfUrl 单元测试 | 新增（Task 1） |
| `tests/core/metadata/PDFFinderAdditionalSources.test.ts` | CORE/EuropePMC 单元测试 | 新增（Task 2/3） |
| `tests/core/metadata/PDFFinderPublishers.test.ts` | 路由/URL/tryPublisherDirect 单元测试 | 新增（Task 5/6/7） |

**关键约束（来自 spec + 代码核对）：**
- 所有 Client 直接用全局 `Zotero.HTTP.request`（无 import），测试用 `vi.stubGlobal('Zotero', ...)` mock。
- 现有 Client 用 `getPrefDynamic`（非类型化 `getPref`）读 API key；CORE key UI 字段已存在（`apis.core.apiKey`），无需改 UI。
- `PDFFinderResult = { url: string; source: string; headers?: Record<string,string> }`。
- Phase 1 命中后 `pdfCache.set(cacheKey, result)` + return；全 miss 才 `sleep(300)`。
- 每个 task 独立 commit。subagent 在 worktree 内执行，`npx vitest run <file>` 验证（不需 Zotero GUI）。

---

## Task 0: 恢复 vitest 测试基础设施

**背景：** 项目 `tests/**/*.test.ts` 用 vitest，但 `package.json` devDeps 没有 vitest（commit `e6dc6944` 从 mocha 切换时遗留），目前靠 npx 缓存跑，subagent 干净环境会失败。本 task 修这个债。

**Files:**
- Modify: `package.json`（devDependencies + scripts）

- [ ] **Step 1: 确认 worktree 有 node_modules（若无则 install）**

Run:
```bash
ls node_modules/.bin/vitest 2>/dev/null && echo "已有 vitest" || echo "需要 install"
ls node_modules/.package-lock.json 2>/dev/null && echo "node_modules 存在" || echo "node_modules 缺失，需 npm install"
```
Expected: 若 node_modules 缺失，先 `npm install`（worktree 共享 package-lock，会用锁文件版本装；首次较慢）。

- [ ] **Step 2: package.json devDependencies 加 vitest**

在 `package.json` 的 `devDependencies` 里按字母序加入：
```json
"vitest": "^4.1.0",
```
（放在 `typescript` 之后、`webpack` 之前，保持字母序。版本对齐 npx 缓存验证过的 4.1.9，`^4.1.0` 兼容。）

- [ ] **Step 3: package.json scripts 加 test:unit**

在 `"scripts"` 的 `"test": "zotero-plugin test --exit-on-finish"` 之后加一行：
```json
"test:unit": "vitest run",
```

- [ ] **Step 4: 安装 vitest**

Run: `npm install`
Expected: 安装 vitest 到 node_modules，`node_modules/.bin/vitest` 存在，package-lock.json 更新。

- [ ] **Step 5: 验证现有测试能跑**

Run: `npx vitest run tests/utils/formatAuthors.test.ts`
Expected: `Test Files 1 passed` + `Tests 6 passed`，EXIT 0。

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json
git commit -m "🔧 chore(test): 恢复 vitest 到 devDependencies + test:unit 脚本

tests/**/*.test.ts 用 vitest 但 devDeps 缺失（e6dc6944 从 mocha 切换遗留），
靠 npx 缓存跑。加回 vitest ^4.1.0 + test:unit 脚本，subagent 干净环境可跑。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 1: verifyPdfUrl 增参 userContextId

**Files:**
- Modify: `src/core/metadata/PDFFinder.ts:35-86`（verifyPdfUrl）
- Test: `tests/core/metadata/verifyPdfUrl.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `tests/core/metadata/verifyPdfUrl.test.ts`：
```typescript
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

beforeEach(() => {
  vi.stubGlobal("Zotero", {
    HTTP: { request: vi.fn() },
    debug: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

function setRequest(responses: Array<{
  status: number;
  contentType?: string;
  body?: string | ArrayBuffer;
}>) {
  const queue = [...responses];
  (Zotero.HTTP.request as any).mockImplementation(async () => {
    const r = queue.shift();
    if (!r) throw new Error("no more mocked responses");
    return {
      status: r.status,
      responseText: typeof r.body === "string" ? r.body : undefined,
      response: r.body instanceof ArrayBuffer ? r.body : undefined,
      getResponseHeader: (h: string) =>
        h.toLowerCase() === "content-type" ? r.contentType ?? "" : "",
    };
  });
}

describe("verifyPdfUrl", () => {
  it("HEAD application/pdf → true", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([{ status: 200, contentType: "application/pdf" }]);
    expect(await verifyPdfUrl("https://x.com/a.pdf")).toBe(true);
  });

  it("GET %PDF- 魔数 → true（HEAD 非 pdf 时回退 GET）", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    const pdf = new ArrayBuffer(5);
    new Uint8Array(pdf).set([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    setRequest([
      { status: 200, contentType: "application/octet-stream" }, // HEAD
      { status: 200, contentType: "application/pdf", body: pdf }, // GET
    ]);
    expect(await verifyPdfUrl("https://x.com/a.pdf")).toBe(true);
  });

  it("非 PDF（HTML 登录页）→ false", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([
      { status: 200, contentType: "text/html" }, // HEAD
      { status: 200, contentType: "text/html", body: "<html>login</html>" }, // GET
    ]);
    expect(await verifyPdfUrl("https://x.com/a.pdf")).toBe(false);
  });

  it("透传 userContextId 到 HTTP.request options", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([{ status: 200, contentType: "application/pdf" }]);
    await verifyPdfUrl("https://x.com/a.pdf", 12345);
    const args = (Zotero.HTTP.request as any).mock.calls[0];
    expect(args[0]).toBe("HEAD");
    expect(args[1]).toBe("https://x.com/a.pdf");
    expect(args[2].userContextId).toBe(12345);
  });

  it("userContextId 为 undefined 时不设置该字段", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([{ status: 200, contentType: "application/pdf" }]);
    await verifyPdfUrl("https://x.com/a.pdf");
    const args = (Zotero.HTTP.request as any).mock.calls[0];
    expect(args[2].userContextId).toBeUndefined();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/verifyPdfUrl.test.ts`
Expected: FAIL（`userContextId` 透传用例失败——当前签名不接收第二参数）。

- [ ] **Step 3: 修改 verifyPdfUrl 实现**

`src/core/metadata/PDFFinder.ts:35` 起的 `verifyPdfUrl`，按以下改：

签名改：
```typescript
export async function verifyPdfUrl(
  url: string,
  userContextId?: number,
): Promise<boolean> {
```

在函数体最前面（headers 定义之后）加一个 options 构造：
```typescript
  const httpOptions = (extra: Record<string, unknown>) => {
    const o: Record<string, unknown> = { ...extra };
    if (userContextId !== undefined) o.userContextId = userContextId;
    return o;
  };
```

HEAD 请求调用改（替换原 HEAD 的 options 字面量）：
```typescript
    const resp = await Zotero.HTTP.request(
      "HEAD",
      url,
      httpOptions({ timeout: 10000, headers }) as any,
    );
```

GET 请求调用改：
```typescript
    const resp = await Zotero.HTTP.request(
      "GET",
      url,
      httpOptions({ timeout: 15000, headers, responseType: "arraybuffer" }) as any,
    );
```

> 注：保留原有 HEAD/GET 两阶段逻辑、Content-Type 判断、`%PDF-` 魔数判断、catch 回退，只改 options 透传。现有 3 个调用方（`constructArxivUrl`、`queryCustomSources`、`PubMedCentralClient`）不传第二参，行为不变（undefined）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/verifyPdfUrl.test.ts`
Expected: 5 个用例全 PASS。

- [ ] **Step 5: tsc 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误（`as any` 维持现有模式）。

- [ ] **Step 6: Commit**

```bash
git add src/core/metadata/PDFFinder.ts tests/core/metadata/verifyPdfUrl.test.ts
git commit -m "✨ feat(pdf-finder): verifyPdfUrl 增参 userContextId 透传

为机构登录 cookie 注入预留接口（P0-B 接 InstitutionalLoginManager）。
现有调用方不传第二参，行为不变。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 2: queryEuropePMC

**Files:**
- Create: `src/core/metadata/PDFFinderAdditionalSources.ts`
- Test: `tests/core/metadata/PDFFinderAdditionalSources.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `tests/core/metadata/PDFFinderAdditionalSources.test.ts`：
```typescript
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

beforeEach(() => {
  vi.stubGlobal("Zotero", {
    HTTP: { request: vi.fn() },
    debug: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("queryEuropePMC", () => {
  it("命中 pdfURL → 返回 result", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    // EuropePMC search 响应
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify({
        resultList: { result: [{ pmid: "123", pdfURL: "https://x.com/a.pdf" }] },
      }),
    });
    // verifyPdfUrl HEAD 响应
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    const r = await queryEuropePMC("10.1000/xyz");
    expect(r).toEqual({ url: "https://x.com/a.pdf", source: "Europe PMC" });
  });

  it("无结果 → null", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify({ resultList: { result: [] } }),
    });
    expect(await queryEuropePMC("10.1000/xyz")).toBeNull();
  });

  it("verifyPdfUrl 失败 → null", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify({
        resultList: { result: [{ pdfURL: "https://x.com/a.pdf" }] },
      }),
    });
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      getResponseHeader: () => "text/html",
    });
    expect(await queryEuropePMC("10.1000/xyz")).toBeNull();
  });

  it("HTTP 错误 → catch → null", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockRejectedValueOnce(new Error("net"));
    expect(await queryEuropePMC("10.1000/xyz")).toBeNull();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/PDFFinderAdditionalSources.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 创建 PDFFinderAdditionalSources.ts（queryEuropePMC 部分）**

创建 `src/core/metadata/PDFFinderAdditionalSources.ts`：
```typescript
import { verifyPdfUrl, type PDFFinderResult } from "./PDFFinder";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

/**
 * Europe PMC — 免费 OA 发现 API（无需 API key）。
 * 通过 DOI 查文章元数据，取 pdfURL（OA 全文）。
 */
export async function queryEuropePMC(
  doi: string,
): Promise<PDFFinderResult | null> {
  try {
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:${encodeURIComponent(doi)}&resultType=core&format=json`;
    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json", ...LEADERO_HTTP_HEADERS },
      timeout: 10000,
    } as any);
    if (resp.status !== 200 || !resp.responseText) return null;
    const data = JSON.parse(resp.responseText);
    const hit = data?.resultList?.result?.[0];
    if (!hit || !hit.pdfURL) return null;
    const valid = await verifyPdfUrl(hit.pdfURL as string);
    if (!valid) return null;
    return { url: hit.pdfURL as string, source: "Europe PMC" };
  } catch {
    return null;
  }
}
```

> 注：EuropePMC 响应结构（`resultList.result[0].pdfURL`）基于 API 文档；实现时若实际结构不同，调整访问路径（spec 附录 A 已标待核对）。`queryCore` 在 Task 3 加入同文件。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/PDFFinderAdditionalSources.test.ts`
Expected: 4 个 queryEuropePMC 用例全 PASS。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinderAdditionalSources.ts tests/core/metadata/PDFFinderAdditionalSources.test.ts
git commit -m "✨ feat(pdf-finder): 新增 queryEuropePMC OA 来源

EuropePMC 免费 API（无需 key），照 PubMedCentralClient 范式。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 3: queryCORE

**Files:**
- Modify: `src/core/metadata/PDFFinderAdditionalSources.ts`（加 queryCore）
- Modify: `tests/core/metadata/PDFFinderAdditionalSources.test.ts`（加用例）

- [ ] **Step 1: 写失败测试（追加到现有测试文件）**

(a) 在 `tests/core/metadata/PDFFinderAdditionalSources.test.ts` 顶部（`afterEach` 定义之前）加 prefs 模块 mock（queryCore 用 `getPrefDynamic` 读 API key；getPrefDynamic 是 import 的，必须用 `vi.mock` 而非 stubGlobal）：
```typescript
vi.mock("../../../src/utils/prefs", () => ({
  getPrefDynamic: (key: string) =>
    key === "apis.core.apiKey" ? "fake-key" : "",
}));
```
（`vi` 已在 Task 2 的 vitest import 中。queryEuropePMC 用例不依赖 prefs，加 mock 不影响。）

(b) 文件末尾追加 queryCore 用例：
```typescript
describe("queryCore", () => {
  it("命中 downloadUrl → result（prefs mock 提供 fake-key）", async () => {
    const { queryCore } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify([{ downloadUrl: "https://x.com/a.pdf" }]),
    });
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    const r = await queryCore("10.1000/xyz");
    expect(r).toEqual({ url: "https://x.com/a.pdf", source: "CORE" });
  });

  it("HTTP 错误 → catch → null", async () => {
    const { queryCore } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockRejectedValueOnce(new Error("net"));
    expect(await queryCore("10.1000/xyz")).toBeNull();
  });
});
```

> 注：「无 API key → null」分支是 `if (!key) return null` 一行，由代码审查保证，不单独写用例（vi.mock 固定返回 fake-key，单文件内难以同时测两态）。

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/PDFFinderAdditionalSources.test.ts`
Expected: queryCore 用例 FAIL（函数不存在）。

- [ ] **Step 3: 加 queryCore 实现**

在 `src/core/metadata/PDFFinderAdditionalSources.ts` 顶部 import 加 `getPrefDynamic`：
```typescript
import { verifyPdfUrl, type PDFFinderResult } from "./PDFFinder";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import { getPrefDynamic } from "../../utils/prefs";
```

文件末尾加：
```typescript
/**
 * CORE — OA 论文库聚合 API（需 API key，在设置面板 apis.core.apiKey）。
 * 无 key 直接返回 null（不请求）。
 */
export async function queryCore(
  doi: string,
): Promise<PDFFinderResult | null> {
  try {
    const key = getPrefDynamic("apis.core.apiKey") as string;
    if (!key) return null;
    const url = `https://core.ac.uk/api-v2/articles/search/${encodeURIComponent(doi)}?apiKey=${encodeURIComponent(key)}`;
    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json", ...LEADERO_HTTP_HEADERS },
      timeout: 10000,
    } as any);
    if (resp.status !== 200 || !resp.responseText) return null;
    const data = JSON.parse(resp.responseText);
    const hit = Array.isArray(data) ? data[0] : data?.data?.[0];
    if (!hit) return null;
    const pdfUrl: string | undefined = hit.downloadUrl ?? hit.fullTextUrl;
    if (!pdfUrl) return null;
    const valid = await verifyPdfUrl(pdfUrl);
    if (!valid) return null;
    return { url: pdfUrl, source: "CORE" };
  } catch {
    return null;
  }
}
```

> 注：CORE API v2 响应结构（数组首元素或 `data[0]`，`downloadUrl`/`fullTextUrl` 字段）基于 API 文档；实现时核对（spec 附录 A）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/PDFFinderAdditionalSources.test.ts`
Expected: 全部 PASS（queryEuropePMC 4 + queryCore 2）。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinderAdditionalSources.ts tests/core/metadata/PDFFinderAdditionalSources.test.ts
git commit -m "✨ feat(pdf-finder): 新增 queryCORE OA 来源（需 API key）

CORE 聚合 API，key 从 apis.core.apiKey（UI 字段已存在）读取，无 key 不请求。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 4: findPDF Phase 1 接入 CORE + EuropePMC

**Files:**
- Modify: `src/core/metadata/PDFFinder.ts`（findPDF Phase 1 块，约 L440-458）

- [ ] **Step 1: import 新 Client**

`PDFFinder.ts` 顶部已有的 import 区（与 `queryPubMedCentral` 同位置）加：
```typescript
import { queryCore, queryEuropePMC } from "./PDFFinderAdditionalSources";
```

- [ ] **Step 2: Phase 1 push 新源**

在 `findPDF` 的 Phase 1 块（`if (doi) { parallelTasks.push(queryPubMedCentral(doi)...) }` 之后）加一个 push 块：
```typescript
  if (doi) {
    parallelTasks.push(queryCore(doi).catch((): null => null));
    parallelTasks.push(queryEuropePMC(doi).catch((): null => null));
  }
```

> 注：放在现有 `if (doi) { ...queryPubMedCentral... }` 之后即可（与 PMC 平级，匿名/OA 源顺序不影响正确性，命中即返回）。命中后的 `pdfCache.set` + `sleep(300)` 逻辑不变（现有代码已处理）。

- [ ] **Step 3: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 4: 回归测试（确保现有 PDFFinder 测试不破）**

Run: `npx vitest run tests/core/metadata/`
Expected: 现有 verifyPdfUrl + AdditionalSources 测试全 PASS（本 task 不改测试，确保 import 不破编译）。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinder.ts
git commit -m "✨ feat(pdf-finder): Phase 1 接入 CORE + EuropePMC

在 findPDF Phase 1 条件 push CORE/EuropePMC（与 PMC 平级），命中经 verifyPdfUrl 兜底。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 5: PDFFinderPublishers 路由表 + URL 构造（纯逻辑）

**Files:**
- Create: `src/core/metadata/PDFFinderPublishers.ts`（路由表 + findPublisherProfile + buildPublisherUrl）
- Test: `tests/core/metadata/PDFFinderPublishers.test.ts`

- [ ] **Step 1: 写失败测试（纯逻辑，不需 mock HTTP）**

创建 `tests/core/metadata/PDFFinderPublishers.test.ts`：
```typescript
import { describe, it, expect } from "vitest";
import {
  PUBLISHER_PROFILES,
  findPublisherProfile,
  buildPublisherUrl,
} from "../../../src/core/metadata/PDFFinderPublishers";

describe("PUBLISHER_PROFILES", () => {
  it("覆盖 18 家出版商", () => {
    expect(PUBLISHER_PROFILES.length).toBe(18);
  });

  it("每家都有 access 字段", () => {
    for (const p of PUBLISHER_PROFILES) {
      expect(["oa_only", "mixed", "subscription_only"]).toContain(p.access);
    }
  });
});

describe("findPublisherProfile", () => {
  it("按 DOI prefix 匹配", () => {
    expect(findPublisherProfile("10.1038/s41586-023-001").name).toBe("Nature");
    expect(findPublisherProfile("10.1109/TPAMI.2024.123").name).toBe("IEEE");
    expect(findPublisherProfile("10.1371/journal.pone.001").name).toBe("PLOS");
  });

  it("未知 prefix → null", () => {
    expect(findPublisherProfile("10.9999/unknown")).toBeNull();
  });
});

describe("buildPublisherUrl", () => {
  it("替换 {doi}", () => {
    const u = buildPublisherUrl("https://x.com/doi/pdf/{doi}", "10.1038/abc");
    expect(u).toBe("https://x.com/doi/pdf/10.1038/abc");
  });

  it("替换 {doi_quoted}（编码斜杠）", () => {
    const u = buildPublisherUrl(
      "https://x.com/pdf/{doi_quoted}.pdf",
      "10.1007/978-3-030",
    );
    expect(u).toBe("https://x.com/pdf/10.1007%2F978-3-030.pdf");
  });

  it("替换 {doi_suffix}（prefix 后部分）", () => {
    const u = buildPublisherUrl(
      "https://x.com/{doi_suffix}/pdf",
      "10.1371/journal.pone.001",
    );
    expect(u).toBe("https://x.com/journal.pone.001/pdf");
  });

  it("替换 {arnumber}", () => {
    const u = buildPublisherUrl(
      "https://x.com/stamp?arnumber={arnumber}",
      "10.1109/TPAMI.2024",
      "10622802",
    );
    expect(u).toBe("https://x.com/stamp?arnumber=10622802");
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/PDFFinderPublishers.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 创建 PDFFinderPublishers.ts（路由表 + 工具函数）**

创建 `src/core/metadata/PDFFinderPublishers.ts`：
```typescript
import type { PDFFinderResult } from "./PDFFinder";
import { verifyPdfUrl } from "./PDFFinder";

export type PublisherAccess = "oa_only" | "mixed" | "subscription_only";

export interface PublisherProfile {
  name: string;
  doiPrefixes: string[];
  pdfUrlTemplates: string[];
  access: PublisherAccess;
  needsArnumber?: boolean;
}

/**
 * 18 出版商路由表（OA/订阅标注）。
 * - oa_only: 全 OA，匿名直链即可（PLOS/Frontiers/MDPI）
 * - mixed: 含 Hybrid OA，匿名对 OA 子集可能有效
 * - subscription_only: 主体订阅内容，匿名对非 OA 恒失败，需机构 cookie（P0-B）
 */
export const PUBLISHER_PROFILES: PublisherProfile[] = [
  // —— 全 OA ——
  {
    name: "PLOS",
    doiPrefixes: ["10.1371"],
    access: "oa_only",
    pdfUrlTemplates: ["https://journals.plos.org/{doi_suffix}/pdf"],
  },
  {
    name: "Frontiers",
    doiPrefixes: ["10.3389"],
    access: "oa_only",
    pdfUrlTemplates: ["https://www.frontiersin.org/articles/{doi}/pdf"],
  },
  {
    name: "MDPI",
    doiPrefixes: ["10.3390"],
    access: "oa_only",
    pdfUrlTemplates: ["https://www.mdpi.com/{doi_suffix}/pdf"],
  },
  // —— 订阅型 ——
  {
    name: "Nature",
    doiPrefixes: ["10.1038"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://www.nature.com/articles/{doi_suffix}.pdf"],
  },
  {
    name: "Science",
    doiPrefixes: ["10.1126"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://www.science.org/doi/pdf/{doi}"],
  },
  {
    name: "IEEE",
    doiPrefixes: ["10.1109"],
    access: "subscription_only",
    needsArnumber: true,
    pdfUrlTemplates: [
      "https://ieeexplore.ieee.org/stamp/stampPDF/getPDF.jsp?arnumber={arnumber}",
    ],
  },
  {
    name: "Wiley",
    doiPrefixes: ["10.1002", "10.1111"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://onlinelibrary.wiley.com/doi/pdfdirect/{doi}"],
  },
  {
    name: "Springer",
    doiPrefixes: ["10.1007"],
    access: "mixed",
    pdfUrlTemplates: ["https://link.springer.com/content/pdf/{doi_quoted}.pdf"],
  },
  {
    name: "Elsevier",
    doiPrefixes: ["10.1016"],
    access: "subscription_only",
    pdfUrlTemplates: [
      "https://www.sciencedirect.com/science/article/pii/{doi_suffix}/pdfft",
    ],
  },
  {
    name: "ACS",
    doiPrefixes: ["10.1021"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.acs.org/doi/pdf/{doi}"],
  },
  {
    name: "RSC",
    doiPrefixes: ["10.1039"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.rsc.org/en/content/articlepdf/{doi}"],
  },
  {
    name: "IOP",
    doiPrefixes: ["10.1088", "10.1143"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://iopscience.iop.org/article/{doi}/pdf"],
  },
  {
    name: "APS",
    doiPrefixes: ["10.1103"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://link.aps.org/pdf/{doi}"],
  },
  {
    name: "ACM",
    doiPrefixes: ["10.1145", "10.5555"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://dl.acm.org/doi/pdf/{doi}"],
  },
  {
    name: "Oxford",
    doiPrefixes: ["10.1093"],
    access: "mixed",
    pdfUrlTemplates: ["https://academic.oup.com/doi/pdf/{doi}"],
  },
  {
    name: "AIP",
    doiPrefixes: ["10.1063", "10.1116"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.aip.org/doi/pdf/{doi}"],
  },
  {
    name: "PNAS",
    doiPrefixes: ["10.1073"],
    access: "mixed",
    pdfUrlTemplates: ["https://www.pnas.org/doi/pdf/{doi}?download=true"],
  },
  {
    name: "Royal Society",
    doiPrefixes: ["10.1098"],
    access: "mixed",
    pdfUrlTemplates: ["https://royalsocietypublishing.org/doi/pdf/{doi}"],
  },
];

/** 按 DOI prefix 查出版商 profile，未知返回 null。 */
export function findPublisherProfile(doi: string): PublisherProfile | null {
  const prefix = doi.split("/")[0];
  return PUBLISHER_PROFILES.find((p) => p.doiPrefixes.includes(prefix)) ?? null;
}

/** 构造出版商 PDF URL（替换 {doi}/{doi_quoted}/{doi_suffix}/{arnumber}）。 */
export function buildPublisherUrl(
  template: string,
  doi: string,
  arnumber?: string,
): string {
  const suffix = doi.split("/").slice(1).join("/");
  return template
    .replace("{doi_quoted}", encodeURIComponent(doi))
    .replace("{doi_suffix}", suffix)
    .replace("{doi}", doi)
    .replace("{arnumber}", arnumber ?? "");
}
```

> 注：buildPublisherUrl 的 replace 顺序很重要——`{doi_quoted}` 和 `{doi_suffix}` 必须在 `{doi}` 之前替换（否则 `{doi}` 先替换后，`{doi_quoted}` 里的 `doi` 已被替换成实际 doi 字符串，导致 `{doi_quoted}` 匹配不到）。`{arnumber}` 无冲突。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/PDFFinderPublishers.test.ts`
Expected: 全 PASS。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinderPublishers.ts tests/core/metadata/PDFFinderPublishers.test.ts
git commit -m "✨ feat(pdf-finder): 新增 18 出版商路由表 + DOI/URL 构造

含 OA/订阅标注（oa_only/mixed/subscription_only），IEEE 标记 needsArnumber。
buildPublisherUrl 支持 {doi}/{doi_quoted}/{doi_suffix}/{arnumber} 替换。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 6: IEEE arnumber 解析

**Files:**
- Modify: `src/core/metadata/PDFFinderPublishers.ts`（加 resolveArnumber）
- Modify: `tests/core/metadata/PDFFinderPublishers.test.ts`（加用例）

- [ ] **Step 1: 写失败测试**

在 `tests/core/metadata/PDFFinderPublishers.test.ts` 顶部加 mock（文件原本无 mock）：
```typescript
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

beforeEach(() => {
  vi.stubGlobal("Zotero", { HTTP: { request: vi.fn() }, debug: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());
```
（替换原 `import { describe, it, expect } from "vitest"`，并保持已有的 PUBLISHER_PROFILES/findPublisherProfile/buildPublisherUrl import 和用例。）

文件末尾加：
```typescript
describe("resolveArnumber", () => {
  it("从 doi.org 重定向的最终 URL 提取 arnumber", async () => {
    const { resolveArnumber } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 302,
      finalUrl: "https://ieeexplore.ieee.org/document/10622802",
    });
    const a = await resolveArnumber("10.1109/TPAMI.2024.1234567");
    expect(a).toBe("10622802");
  });

  it("finalUrl 无 arnumber → undefined", async () => {
    const { resolveArnumber } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      finalUrl: "https://ieeexplore.ieee.org/xpl/RecentSP.jsp",
    });
    expect(await resolveArnumber("10.1109/xxx")).toBeUndefined();
  });

  it("HTTP 错误 → catch → undefined", async () => {
    const { resolveArnumber } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockRejectedValueOnce(new Error("net"));
    expect(await resolveArnumber("10.1109/xxx")).toBeUndefined();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/PDFFinderPublishers.test.ts`
Expected: resolveArnumber 用例 FAIL（未导出）。

- [ ] **Step 3: 加 resolveArnumber 实现**

在 `src/core/metadata/PDFFinderPublishers.ts` 末尾加：
```typescript
/**
 * IEEE 专用：DOI → arnumber 解析。
 * DOI 与 arnumber 无算法映射，通过 doi.org 重定向到 ieeexplore 文章页提取数字 arnumber。
 * 失败返回 undefined（调用方跳过 IEEE）。
 */
export async function resolveArnumber(doi: string): Promise<string | undefined> {
  try {
    const resp = await Zotero.HTTP.request("GET", `https://doi.org/${doi}`, {
      timeout: 10000,
      // Zotero.HTTP.request 默认跟随重定向，finalUrl 是落地 URL
    } as any);
    const finalUrl: string =
      (resp as any).finalUrl || (resp as any).responseURL || "";
    const m = finalUrl.match(/ieeexplore\.ieee\.org\/(?:document|stamp\/stamp)\D*(\d+)/);
    return m?.[1];
  } catch {
    return undefined;
  }
}
```

> 注：`Zotero.HTTP.request` 是否返回 `finalUrl`（重定向后 URL）需核对 Zotero 源码（spec 附录 A 已标）。若实际字段不同（如 `responseURL`），实现时调整。正则同时匹配 `/document/<arnumber>` 和 stamp 路径。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/PDFFinderPublishers.test.ts`
Expected: 全 PASS（含 resolveArnumber 3 个）。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinderPublishers.ts tests/core/metadata/PDFFinderPublishers.test.ts
git commit -m "✨ feat(pdf-finder): IEEE DOI → arnumber 解析

doi.org 重定向到 ieeexplore 文章页，正则提取数字 arnumber。
失败返回 undefined（tryPublisherDirect 跳过 IEEE）。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 7: tryPublisherDirect 主体

**Files:**
- Modify: `src/core/metadata/PDFFinderPublishers.ts`（加 tryPublisherDirect）
- Modify: `tests/core/metadata/PDFFinderPublishers.test.ts`（加用例）

- [ ] **Step 1: 写失败测试**

在 `tests/core/metadata/PDFFinderPublishers.test.ts` 末尾加：
```typescript
describe("tryPublisherDirect", () => {
  it("oa_only 出版商匿名命中 → result", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    // PLOS, verifyPdfUrl HEAD → pdf
    (Zotero.HTTP.request as any).mockResolvedValue({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    const r = await tryPublisherDirect("10.1371/journal.pone.0123456");
    expect(r?.source).toBe("PLOS");
    expect(r?.url).toContain("journals.plos.com");
  });

  it("IEEE 先解析 arnumber 再 verify（两次请求）", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any)
      .mockResolvedValueOnce({
        status: 302,
        finalUrl: "https://ieeexplore.ieee.org/document/10622802",
      }) // resolveArnumber
      .mockResolvedValueOnce({
        status: 200,
        getResponseHeader: () => "application/pdf",
      }); // verifyPdfUrl HEAD
    const r = await tryPublisherDirect("10.1109/TPAMI.2024.123");
    expect(r?.source).toBe("IEEE");
    expect(r?.url).toContain("arnumber=10622802");
  });

  it("verifyPdfUrl 全失败 → null", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValue({
      status: 200,
      getResponseHeader: () => "text/html",
    });
    expect(await tryPublisherDirect("10.1038/s41586-023-001")).toBeNull();
  });

  it("未知 prefix → null（不请求）", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    expect(await tryPublisherDirect("10.9999/unknown")).toBeNull();
    expect((Zotero.HTTP.request as any)).not.toHaveBeenCalled();
  });

  it("透传 userContextId（机构 cookie）", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValue({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    await tryPublisherDirect("10.1371/journal.pone.001", { userContextId: 999 });
    // verifyPdfUrl 的 HEAD 调用应含 userContextId
    const headCall = (Zotero.HTTP.request as any).mock.calls.find(
      (c: unknown[]) => c[0] === "HEAD",
    );
    expect((headCall?.[2] as any).userContextId).toBe(999);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/PDFFinderPublishers.test.ts`
Expected: tryPublisherDirect 用例 FAIL（未导出）。

- [ ] **Step 3: 加 tryPublisherDirect 实现**

在 `src/core/metadata/PDFFinderPublishers.ts` 末尾加：
```typescript
export interface PublisherDirectOptions {
  /** 机构登录 cookie context（P0-B InstitutionalLoginManager 注入）；undefined = 匿名 */
  userContextId?: number;
}

/**
 * 18 出版商直链 PDF 查找。
 * - 按 DOI prefix 路由到出版商 profile
 * - IEEE 先解析 arnumber（needsArnumber）
 * - 遍历 pdfUrlTemplates，verifyPdfUrl 验证通过即返回
 * - opts.userContextId 透传给 verifyPdfUrl（机构访问付费墙）
 * 全部失败/未知 prefix 返回 null。
 */
export async function tryPublisherDirect(
  doi: string,
  opts?: PublisherDirectOptions,
): Promise<PDFFinderResult | null> {
  const profile = findPublisherProfile(doi);
  if (!profile) return null;

  let arnumber: string | undefined;
  if (profile.needsArnumber) {
    arnumber = await resolveArnumber(doi).catch(() => undefined);
    if (!arnumber) return null; // arnumber 解析失败，跳过该出版商
  }

  for (const template of profile.pdfUrlTemplates) {
    const url = buildPublisherUrl(template, doi, arnumber);
    try {
      const valid = await verifyPdfUrl(url, opts?.userContextId);
      if (valid) return { url, source: profile.name };
    } catch {
      // 单模板失败，尝试下一个
    }
  }
  return null;
}
```

> 注：`resolveArnumber` 失败时 `return null`（跳过 IEEE，不抛错）。这符合 spec §3.1"失败则跳过该出版商"。subscription_only 出版商在 P0-A（无 cookie）对订阅文章 verifyPdfUrl 恒 false → 返回 null，符合预期（P0-B 注入 cookie 后才有效）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/PDFFinderPublishers.test.ts`
Expected: 全 PASS（含 tryPublisherDirect 5 个）。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinderPublishers.ts tests/core/metadata/PDFFinderPublishers.test.ts
git commit -m "✨ feat(pdf-finder): tryPublisherDirect 出版商直链查找

DOI prefix 路由 → arnumber 解析（IEEE）→ 遍历模板 verifyPdfUrl。
接收 opts.userContextId（机构 cookie 注入桥，P0-A 传 undefined）。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 8: findPDF 接入 Phase 3 出版商直链（cookie 桥接口预留）

**Files:**
- Modify: `src/core/metadata/PDFFinder.ts`（findPDF Phase 2 Custom Sources 之后加 Phase 3）

- [ ] **Step 1: import tryPublisherDirect**

`PDFFinder.ts` 顶部 import 区加：
```typescript
import { tryPublisherDirect } from "./PDFFinderPublishers";
```

- [ ] **Step 2: 在 Phase 2 Custom Sources 之后插入 Phase 3**

找到 `findPDF` 中 Phase 2 的 `this.queryCustomSources(doi)` 块（约 L472-479，命中即 return）。在它**之后**（Custom Sources miss 后）、TDM 并行块**之前**，插入：
```typescript
  // Phase 3: Publisher Direct Links（cookie 注入桥接口预留 — P0-B 接 InstitutionalLoginManager）
  // P0-A 阶段 userContextId 传 undefined（匿名），仅 oa_only 出版商 + 其他家 OA 子集有效。
  // P0-B 在此处注入 institutionalManager.getCookieContextId() 返回值。
  const publisherResult = await tryPublisherDirect(doi).catch((): null => null);
  if (publisherResult) {
    if (cacheKey) pdfCache.set(cacheKey, publisherResult);
    return publisherResult;
  }
```

> 注：插入位置**必须**在 `queryCustomSources` 之后（用户自定义源优先级高于出版商直链，spec §3.4 H2 修正点）。`.catch((): null => null)` 兜底与现有 Phase 一致。`cacheKey` 是 findPDF 顶部已定义的 `doi || arxivId`。

- [ ] **Step 3: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 4: 全量单元测试回归**

Run: `npx vitest run tests/core/metadata/`
Expected: 全 PASS（verifyPdfUrl + AdditionalSources + Publishers，本 task 不改测试）。

- [ ] **Step 5: 构建冒烟（确保编译进产物）**

Run: `npm run build`
Expected: 构建成功（无 tsc 错误、locale 生成正常）。构建产物包含新 Client（`zotero-plugin build` 会打包 `src/core/metadata/`）。若构建因无关原因失败（如 katex/mermaid），记录但不阻塞（本 task 只验证 TS 编译 + 单测）。

- [ ] **Step 6: Commit**

```bash
git add src/core/metadata/PDFFinder.ts
git commit -m "✨ feat(pdf-finder): Phase 3 接入出版商直链（cookie 桥接口预留）

在 Custom Sources 之后插入 tryPublisherDirect（不破坏用户自定义源优先级）。
P0-A 阶段 userContextId 传 undefined（匿名）；P0-B 接 InstitutionalLoginManager。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## 收尾：P0-A 完成验证

- [ ] **所有单元测试通过**：`npx vitest run tests/core/metadata/` 全绿。
- [ ] **tsc 无错**：`npx tsc --noEmit`。
- [ ] **构建成功**：`npm run build`（或至少 TS 编译 + 打包通过）。
- [ ] **commit 历史**：8 个原子 commit（Task 0-8 各一个），信息清晰。
- [ ] **spec 对齐**：实现覆盖 spec §2.3（路由表）、§3.1（tryPublisherDirect + arnumber）、§3.2（CORE/EuropePMC）、§3.4（findPDF 集成，含 H2 三处 bug 修正）。

**P0-A 完成后的能力**：匿名即可下载 PLOS/Frontiers/MDPI（全 OA）+ CORE/EuropePMC 收录的 OA 全文 + 各家 Hybrid OA 子集。订阅型出版商（Nature/IEEE/Wiley 等）对订阅内容仍失败——需 P0-B 机构登录注入 cookie。

**留给 P0-B 的接口**：
- `verifyPdfUrl(url, userContextId?)` 已就绪
- `tryPublisherDirect(doi, { userContextId? })` 已就绪
- `findPDF` Phase 3 的 `tryPublisherDirect(doi)` 调用点已标注「P0-B 注入 institutionalManager.getCookieContextId()」

---

## 待实现时核对的项（spec 附录 A）

| 项 | 触发 task | 风险 |
|----|----------|------|
| EuropePMC 响应结构（`resultList.result[0].pdfURL`） | Task 2 | 字段路径可能不同，实现时用真实 DOI 调一次核对 |
| CORE API v2 响应结构（数组 / `data[0]` / `downloadUrl`） | Task 3 | 同上 |
| `Zotero.HTTP.request` 是否返回 `finalUrl`（重定向落地 URL） | Task 6 | 若否，改用 `responseURL` 或手动 follow Location |
| 出版商 URL 模板时效（Nature/IEEE 各抽样 1 篇） | Task 7/8 | 改版则模板失效，verifyPdfUrl 恒 false（不报错，静默 null） |

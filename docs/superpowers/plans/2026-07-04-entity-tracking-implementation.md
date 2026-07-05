# 领域实体追踪 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现手动触发、增量更新的作者/PI/实验室/机构追踪，基于 ORCID + OpenAlex 双数据源

**Architecture:** 在现有 Domain Lens 基础设施上叠加追踪能力，4 个新文件（ORCIDClient + OpenAlexAuthorClient + EntityTracker + index），修改 5 个现有文件，不引入新表/新 Store/新 Cron

**Tech Stack:** TypeScript, Zotero.DB, Zotero.HTTP, OpenAlex REST API, ORCID REST API

---

## 文件结构

### 新文件

```
src/core/entityTracking/
├── ORCIDClient.ts           ← ORCID API 调用，解析 works（支持 Member API token）
├── OpenAlexAuthorClient.ts  ← OpenAlex author/institution 查询
│                              (/authors/{id}/works, /institutions/{id}/works, /works/{doi})
├── EntityTracker.ts         ← 追踪编排：读实体 → 调 Client → 补全 → 写 Activity
└── index.ts                 ← 导出 singleton
```

### 修改文件

| 文件 | 变更 |
|------|------|
| `src/core/tool/builtin/handlers/academic-search/sources.ts` | 新增 3 个 OpenAlex 函数 |
| `src/modules/prefs/prefApiKeys.ts` | 新增 `apis.orcid.accessToken` 偏好绑定 |
| `src/ui/discovery/DiscoveryWindowBridge.ts` | 注册 `entityTracker.check` handler |
| `src/hooks/servicesInit.ts` | 注册 EntityTracker 模块 |
| `src/react/components/Discovery/EntityCard.tsx` | 添加「检查更新」按钮 + 追踪状态显示 |
| `src/react/components/Discovery/ManualEntityForm.tsx` | 添加 ORCID / OpenAlex ID 输入字段 |
| `src/react/components/Discovery/DomainDetail.tsx` | 渲染 new_publication activity 类型 |

---

### Task 1: ORCID API Key 偏好配置

**Files:**
- Modify: `src/modules/prefs/prefApiKeys.ts:22-64`
- Test: 无需独立测试（prefApiKeys 已有测试覆盖 bindApiKeyEvents 模式）

- [ ] **Step 1: 在 API_KEY_FIELDS 的 academic group 中添加 ORCID token**

在 `academic` group 的 `fieldIds` 和 `prefKeys` 数组中各追加一个条目：

```typescript
{
  groupId: "academic",
  fieldIds: [
    "apis-core-apiKey", "apis-semanticscholar-apiKey", "apis-openalex-apiKey",
    "apis-dimensions-apiKey", "apis-pubmed-apiKey", "apis-github-token",
    "apis-orcid-accessToken",  // ← 新增
  ],
  prefKeys: [
    "apis.core.apiKey", "apis.semanticScholar.apiKey", "apis.openalex.apiKey",
    "apis.dimensions.apiKey", "apis.pubmed.apiKey", "apis.github.token",
    "apis.orcid.accessToken",  // ← 新增
  ],
},
```

对应的 preferences XHTML 中需要有一个 `id="PREFIX-orcid-accessToken"` 的 password input（在后续 UI 任务中处理）。此处只改 TypeScript 绑定层。

- [ ] **Step 2: 运行 tsc 检查类型**

Run: `npx tsc --noEmit 2>&1 | grep -i "orcid\|prefApiKeys" || echo "No errors"`

- [ ] **Step 3: Commit**

```bash
git add src/modules/prefs/prefApiKeys.ts
git commit -m "feat(prefs): add apis.orcid.accessToken preference binding"
```

---

### Task 2: ORCIDClient — ORCID API 调用层

**Files:**
- Create: `src/core/entityTracking/ORCIDClient.ts`
- Test: `test/entity-tracking-orcid.spec.js`

- [ ] **Step 1: 编写失败测试**

`test/entity-tracking-orcid.spec.js`:

```javascript
const TEST_PREFIX = 'TestORCID';

describe('ORCIDClient', function () {
  this.timeout(15000);

  it('parses works from mock ORCID response', async function () {
    const mockResponse = JSON.stringify({
      group: [
        {
          'work-summary': [
            {
              title: { title: 'Test Paper 1' },
              'publication-date': { year: { value: '2024' }, month: { value: '06' }, day: { value: '15' } },
              'external-ids': { 'external-id': [{ 'external-id-type': 'doi', 'external-id-value': '10.1234/test.1' }] },
              path: '/work/12345678'
            },
            {
              title: { title: 'Test Paper 2' },
              'publication-date': { year: { value: '2023' }, month: { value: '01' } },
              'external-ids': { 'external-id': [] },
              path: '/work/87654321'
            }
          ]
        }
      ]
    });

    // Mock Zotero.HTTP.request
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('orcid.org')) {
        return { status: 200, responseText: mockResponse };
      }
      return originalRequest(method, url, options);
    };

    const { ORCIDClient } = await import('../src/core/entityTracking/ORCIDClient.js');
    const works = await ORCIDClient.fetchWorks('0000-0001-2345-6789');

    expect(works).to.have.length(2);
    expect(works[0].doi).to.equal('10.1234/test.1');
    expect(works[0].publicationDate).to.equal('2024-06-15');
    expect(works[0].title).to.equal('Test Paper 1');
    // 无 day 时 fallback 到 01
    expect(works[1].publicationDate).to.equal('2023-01-01');
    expect(works[1].doi).to.be.undefined;

    Zotero.HTTP.request = originalRequest;
  });

  it('returns empty array on HTTP error', async function () {
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('orcid.org')) {
        return { status: 429, responseText: '' };
      }
      return originalRequest(method, url, options);
    };

    const { ORCIDClient } = await import('../src/core/entityTracking/ORCIDClient.js');
    const works = await ORCIDClient.fetchWorks('0000-0001-2345-6789');
    expect(works).to.have.length(0);

    Zotero.HTTP.request = originalRequest;
  });

  it('includes access token in header when provided', async function () {
    let capturedHeaders = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('orcid.org')) {
        capturedHeaders = options?.headers || {};
        return { status: 200, responseText: JSON.stringify({ group: [] }) };
      }
      return originalRequest(method, url, options);
    };

    const { ORCIDClient } = await import('../src/core/entityTracking/ORCIDClient.js');
    await ORCIDClient.fetchWorks('0000-0001-2345-6789', undefined, 'test-token-123');
    expect(capturedHeaders?.Authorization).to.equal('Bearer test-token-123');

    Zotero.HTTP.request = originalRequest;
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- --grep "ORCIDClient" 2>&1 | tail -20`
Expected: FAIL with "Cannot find module" (模块尚未创建)

- [ ] **Step 3: 实现 ORCIDClient**

`src/core/entityTracking/ORCIDClient.ts`:

```typescript
/**
 * ORCIDClient — 调用 ORCID Public API 获取作者 works 列表。
 *
 * 公开层（无 token）：10,000 请求/天
 * Member API（有 token）：更高限额 + 更多字段
 *
 * @module core/entityTracking/ORCIDClient
 */

import { LEADERO_HTTP_HEADERS } from "../../../utils/httpHeaders";

export interface OrcidWork {
  doi?: string;
  title: string;
  publicationDate: string;   // "YYYY-MM-DD"
  path: string;               // "/work/12345678"
}

export class ORCIDClient {
  private static BASE_URL = 'https://api.orcid.org/v3.0';

  /**
   * Fetch works for an ORCID iD.
   * @param orcid - ORCID iD (e.g. "0000-0001-2345-6789")
   * @param accessToken - Optional Member API token
   * @returns Array of works, sorted by publication date descending
   */
  async fetchWorks(orcid: string, accessToken?: string): Promise<OrcidWork[]> {
    const url = `${ORCIDClient.BASE_URL}/${encodeURIComponent(orcid)}/works`;

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...LEADERO_HTTP_HEADERS,
    };
    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    try {
      const response = await Zotero.HTTP.request("GET", url, {
        headers,
        timeout: 15000,
        errorDelayMax: 0,
      } as any);

      if (response.status !== 200 || !response.responseText) {
        return [];
      }

      const data = JSON.parse(response.responseText);
      const groups = data?.group || [];

      const works: OrcidWork[] = [];
      for (const group of groups) {
        const summaries = group['work-summary'] || [];
        for (const summary of summaries) {
          const title = summary?.title?.title || '';
          if (!title) continue;

          const pubDate = this.parsePublicationDate(summary?.['publication-date']);
          const doi = this.extractDoi(summary?.['external-ids']?.['external-id']);

          works.push({
            title,
            publicationDate: pubDate,
            doi,
            path: summary?.path || '',
          });
        }
      }

      // Sort by publication date descending
      works.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
      return works;
    } catch {
      return [];
    }
  }

  /**
   * Parse ORCID publication-date object to ISO date string "YYYY-MM-DD".
   * Falls back: no day → month-01, no month → year-01-01
   */
  private parsePublicationDate(dateObj: any): string {
    if (!dateObj) return '0000-01-01';

    const year = dateObj?.year?.value || '0000';
    const month = dateObj?.month?.value || '01';
    const day = dateObj?.day?.value || '01';

    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  /**
   * Extract DOI from ORCID external-ids array.
   */
  private extractDoi(externalIds: any[]): string | undefined {
    if (!Array.isArray(externalIds)) return undefined;
    const doiEntry = externalIds.find(
      (e: any) => e?.['external-id-type'] === 'doi'
    );
    return doiEntry?.['external-id-value'] || undefined;
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -- --grep "ORCIDClient" 2>&1 | tail -20`
Expected: All 3 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/entityTracking/ORCIDClient.ts test/entity-tracking-orcid.spec.js
git commit -m "feat(entityTracking): add ORCIDClient for ORCID works API"
```

---

### Task 3: OpenAlex Author/Institution/DOI 查询扩展

**Files:**
- Modify: `src/core/tool/builtin/handlers/academic-search/sources.ts`
- Test: `test/entity-tracking-openalex-author.spec.js`

- [ ] **Step 1: 编写失败测试**

`test/entity-tracking-openalex-author.spec.js`:

```javascript
const TEST_PREFIX = 'TestOA';

describe('OpenAlex Author/Institution queries', function () {
  this.timeout(15000);

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE name LIKE ?`,
      [`${TEST_PREFIX}%`]
    );
  });

  it('searchOpenAlexByAuthor builds correct URL with author ID', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works')) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            results: [{
              id: 'https://openalex.org/W123456',
              doi: 'https://doi.org/10.1234/test',
              title: 'Author Paper',
              authorships: [{ author: { display_name: 'Test Author' } }],
              publication_year: 2024,
              cited_by_count: 42,
              primary_location: { source: { display_name: 'Test Journal' } },
            }],
            meta: { count: 1 }
          })
        };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexByAuthor } = await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    const result = await searchOpenAlexByAuthor({ authorId: 'A5023888390' });

    expect(capturedUrl).to.include('filter=author.id:A5023888390');
    expect(result.articles).to.have.length(1);
    expect(result.articles[0].title).to.equal('Author Paper');

    Zotero.HTTP.request = originalRequest;
  });

  it('searchOpenAlexByAuthor applies since date filter', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works')) {
        capturedUrl = url;
        return { status: 200, responseText: JSON.stringify({ results: [], meta: { count: 0 } }) };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexByAuthor } = await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    const since = new Date('2024-06-01');
    await searchOpenAlexByAuthor({ authorId: 'A5023888390', since });

    expect(capturedUrl).to.include('from_publication_date:2024-06-01');

    Zotero.HTTP.request = originalRequest;
  });

  it('searchOpenAlexWorksByInstitution builds correct URL', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works')) {
        capturedUrl = url;
        return { status: 200, responseText: JSON.stringify({ results: [], meta: { count: 0 } }) };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexWorksByInstitution } = await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    await searchOpenAlexWorksByInstitution({ institutionId: 'I40233095' });

    expect(capturedUrl).to.include('author_institutions.id:I40233095');

    Zotero.HTTP.request = originalRequest;
  });

  it('searchOpenAlexByDoi returns single work', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works') && url.includes('doi.org')) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            id: 'https://openalex.org/W123456',
            doi: 'https://doi.org/10.1234/test',
            title: 'DOI Paper',
            authorships: [{ author: { display_name: 'Author' } }],
            publication_year: 2024,
            cited_by_count: 100,
            primary_location: { source: { display_name: 'Journal' } },
          })
        };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexByDoi } = await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    const result = await searchOpenAlexByDoi({ doi: '10.1234/test' });

    expect(result?.title).to.equal('DOI Paper');
    expect(result?.citationCount).to.equal(100);

    Zotero.HTTP.request = originalRequest;
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- --grep "OpenAlex Author" 2>&1 | tail -10`
Expected: FAIL with "searchOpenAlexByAuthor is not exported"

- [ ] **Step 3: 在 sources.ts 中实现 3 个新函数**

在 `src/core/tool/builtin/handlers/academic-search/sources.ts` 末尾追加：

```typescript
// ─── OpenAlex: Author Works (by ID) ─────────────────────────────────

export async function searchOpenAlexByAuthor(args: {
  authorId: string;
  since?: Date;
  maxResults?: number;
}): Promise<{ articles: any[]; total: number; source: string }> {
  const maxResults = Math.min(args.maxResults ?? 25, 25);
  try {
    const filterParts: string[] = [`author.id:${args.authorId}`];
    if (args.since) {
      filterParts.push(`from_publication_date:${args.since.toISOString().slice(0, 10)}`);
    }

    const url = `https://api.openalex.org/works?filter=${filterParts.join(',')}&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type`;

    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) url += `&mailto=${encodeURIComponent(openalexKey)}`;

    const result = await httpJsonGet(url);
    if (!result.ok) {
      return { articles: [], total: 0, source: "openalex" };
    }

    const data = JSON.parse(result.body);
    const results = data.results || [];

    const articles = results.map((work: any) => mapOpenAlexWork(work));
    return { articles, total: data.meta?.count || results.length, source: "openalex" };
  } catch (e: any) {
    return { articles: [], total: 0, source: "openalex" };
  }
}

// ─── OpenAlex: Institution Works (by ID) ─────────────────────────────

export async function searchOpenAlexWorksByInstitution(args: {
  institutionId: string;
  since?: Date;
  maxResults?: number;
}): Promise<{ articles: any[]; total: number; source: string }> {
  const maxResults = Math.min(args.maxResults ?? 25, 25);
  try {
    const filterParts: string[] = [`author_institutions.id:${args.institutionId}`];
    if (args.since) {
      filterParts.push(`from_publication_date:${args.since.toISOString().slice(0, 10)}`);
    }

    const url = `https://api.openalex.org/works?filter=${filterParts.join(',')}&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type`;

    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) url += `&mailto=${encodeURIComponent(openalexKey)}`;

    const result = await httpJsonGet(url);
    if (!result.ok) {
      return { articles: [], total: 0, source: "openalex" };
    }

    const data = JSON.parse(result.body);
    const results = data.results || [];

    const articles = results.map((work: any) => mapOpenAlexWork(work));
    return { articles, total: data.meta?.count || results.length, source: "openalex" };
  } catch (e: any) {
    return { articles: [], total: 0, source: "openalex" };
  }
}

// ─── OpenAlex: Single Work by DOI ─────────────────────────────────────

export async function searchOpenAlexByDoi(args: {
  doi: string;
}): Promise<any | null> {
  try {
    const url = `https://api.openalex.org/works/doi:${encodeURIComponent(args.doi)}?select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type`;

    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) url += `&mailto=${encodeURIComponent(openalexKey)}`;

    const result = await httpJsonGet(url);
    if (!result.ok) return null;

    const data = JSON.parse(result.body);
    return mapOpenAlexWork(data);
  } catch {
    return null;
  }
}

// ─── Shared mapper (extracted from searchOpenAlex) ────────────────────

function mapOpenAlexWork(work: any): any {
  const authors = (work.authorships || [])
    .map((a: any) => a.author?.display_name || a.author?.name || "")
    .filter(Boolean)
    .join(", ");

  let abstract = "";
  if (work.abstract_inverted_index) {
    const words: { word: string; pos: number }[] = [];
    for (const [word, positions] of Object.entries(work.abstract_inverted_index) as [string, number[]][]) {
      for (const pos of positions) words.push({ word, pos });
    }
    words.sort((a, b) => a.pos - b.pos);
    abstract = words.map(w => w.word).join(" ");
  }

  return {
    title: work.title || "",
    authors,
    year: work.publication_year || "",
    abstract,
    doi: work.doi || "",
    url: work.id ? `https://openalex.org/works/${work.id.replace("https://openalex.org/", "")}` : "",
    oaUrl: work.open_access?.oa_url || "",
    pdfUrl: work.open_access?.oa_url || "",
    citationCount: work.cited_by_count ?? 0,
    source: "openalex" as const,
    containerTitle: work.primary_location?.source?.display_name || undefined,
    journalName: work.primary_location?.source?.display_name || undefined,
    issn: (work.primary_location?.source?.issn || [])[0] || undefined,
    volume: work.biblio?.volume || undefined,
    issue: work.biblio?.issue || undefined,
    pages: work.biblio?.first_page
      ? (work.biblio?.last_page ? `${work.biblio.first_page}-${work.biblio.last_page}` : work.biblio.first_page)
      : undefined,
    publicationType: work.type || undefined,
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -- --grep "OpenAlex Author" 2>&1 | tail -15`
Expected: All 4 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/tool/builtin/handlers/academic-search/sources.ts test/entity-tracking-openalex-author.spec.js
git commit -m "feat(openalex): add author/institution/DOI query functions"
```

---

### Task 4: OpenAlexAuthorClient — 追踪专用客户端

**Files:**
- Create: `src/core/entityTracking/OpenAlexAuthorClient.ts`
- Test: `test/entity-tracking-openalex-author.spec.js` (追加测试)

- [ ] **Step 1: 追加失败测试到已有测试文件**

在 `test/entity-tracking-openalex-author.spec.js` 追加：

```javascript
describe('OpenAlexAuthorClient', function () {
  this.timeout(15000);

  it('fetchWorksByAuthor returns papers since date', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works') && url.includes('author.id')) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            results: [
              { id: 'W1', title: 'New Paper', publication_year: 2024, cited_by_count: 5,
                authorships: [], primary_location: { source: { display_name: 'Journal' } } },
            ],
            meta: { count: 1 }
          })
        };
      }
      return originalRequest(method, url, options);
    };

    const { OpenAlexAuthorClient } = await import('../src/core/entityTracking/OpenAlexAuthorClient.js');
    const client = new OpenAlexAuthorClient();
    const papers = await client.fetchWorksByAuthor('A5023888390', new Date('2024-06-01'));

    expect(capturedUrl).to.include('from_publication_date:2024-06-01');
    expect(papers).to.have.length(1);

    Zotero.HTTP.request = originalRequest;
  });

  it('fetchWorksByInstitution returns papers', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works') && url.includes('author_institutions.id')) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            results: [
              { id: 'W2', title: 'Inst Paper', publication_year: 2024, cited_by_count: 10,
                authorships: [], primary_location: { source: { display_name: 'Journal' } } },
            ],
            meta: { count: 1 }
          })
        };
      }
      return originalRequest(method, url, options);
    };

    const { OpenAlexAuthorClient } = await import('../src/core/entityTracking/OpenAlexAuthorClient.js');
    const client = new OpenAlexAuthorClient();
    const papers = await client.fetchWorksByInstitution('I40233095');

    expect(capturedUrl).to.include('author_institutions.id:I40233095');
    expect(papers).to.have.length(1);

    Zotero.HTTP.request = originalRequest;
  });

  it('enrichByDoi adds metadata to paper', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works') && url.includes('doi.org/10.rich')) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            id: 'https://openalex.org/W3',
            title: 'Enriched Paper',
            publication_year: 2024,
            cited_by_count: 99,
            primary_location: { source: { display_name: 'Rich Journal', issn: ['1234-5678'] } },
            biblio: { volume: '10', issue: '2', first_page: '100', last_page: '120' },
          })
        };
      }
      return originalRequest(method, url, options);
    };

    const { OpenAlexAuthorClient } = await import('../src/core/entityTracking/OpenAlexAuthorClient.js');
    const client = new OpenAlexAuthorClient();
    const enriched = await client.enrichByDoi('10.rich/test');

    expect(enriched?.citationCount).to.equal(99);
    expect(enriched?.journalName).to.equal('Rich Journal');
    expect(enriched?.volume).to.equal('10');

    Zotero.HTTP.request = originalRequest;
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- --grep "OpenAlexAuthorClient" 2>&1 | tail -10`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: 实现 OpenAlexAuthorClient**

`src/core/entityTracking/OpenAlexAuthorClient.ts`:

```typescript
/**
 * OpenAlexAuthorClient — 查询 OpenAlex author/institution 的 works 列表
 * 以及单篇论文详情（用于元数据补全）。
 *
 * 复用 sources.ts 中已有的 httpJsonGet + OPENALEX 配置。
 *
 * @module core/entityTracking/OpenAlexAuthorClient
 */

import { searchOpenAlexByAuthor, searchOpenAlexWorksByInstitution, searchOpenAlexByDoi } from '../../tool/builtin/handlers/academic-search/sources';

export interface EnrichedPaper {
  title: string;
  doi?: string;
  year?: number;
  journalName?: string;
  citationCount?: number;
  url?: string;
  publicationDate?: string;
}

export class OpenAlexAuthorClient {
  /**
   * Fetch works by OpenAlex author ID, optionally filtered by date.
   */
  async fetchWorksByAuthor(authorId: string, since?: Date): Promise<EnrichedPaper[]> {
    const result = await searchOpenAlexByAuthor({ authorId, since });
    return result.articles.map((a: any) => this.toEnrichedPaper(a));
  }

  /**
   * Fetch works by OpenAlex institution ID.
   */
  async fetchWorksByInstitution(institutionId: string, since?: Date): Promise<EnrichedPaper[]> {
    const result = await searchOpenAlexWorksByInstitution({ institutionId, since });
    return result.articles.map((a: any) => this.toEnrichedPaper(a));
  }

  /**
   * Enrich a paper with full metadata by DOI.
   * Returns null if DOI not found on OpenAlex.
   */
  async enrichByDoi(doi: string): Promise<EnrichedPaper | null> {
    if (!doi) return null;
    const work = await searchOpenAlexByDoi({ doi });
    if (!work) return null;
    return this.toEnrichedPaper(work);
  }

  /**
   * Convert OpenAlex work format to EnrichedPaper.
   */
  private toEnrichedPaper(work: any): EnrichedPaper {
    return {
      title: work.title || '',
      doi: work.doi || undefined,
      year: work.year ? parseInt(work.year, 10) || undefined : undefined,
      journalName: work.journalName || work.containerTitle || undefined,
      citationCount: work.citationCount ?? undefined,
      url: work.url || undefined,
    };
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -- --grep "OpenAlexAuthorClient" 2>&1 | tail -15`
Expected: All 3 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/entityTracking/OpenAlexAuthorClient.ts test/entity-tracking-openalex-author.spec.js
git commit -m "feat(entityTracking): add OpenAlexAuthorClient for author/institution queries"
```

---

### Task 5: EntityTracker — 追踪编排层

**Files:**
- Create: `src/core/entityTracking/EntityTracker.ts`
- Create: `src/core/entityTracking/index.ts`
- Test: `test/entity-tracking-entity-tracker.spec.js`

- [ ] **Step 1: 编写失败测试**

`test/entity-tracking-entity-tracker.spec.js`:

```javascript
const TEST_PREFIX = 'TestTrack';

describe('EntityTracker', function () {
  this.timeout(30000);

  let entityId;

  beforeEach(async function () {
    // Create a test researcher entity with ORCID tracking config
    const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
    const domain = await store.createDomain({ name: `${TEST_PREFIX}Domain`, seedKeywords: ['test'] });
    const entity = await store.addEntity({
      domainId: domain.id,
      entityType: 'researcher',
      name: `${TEST_PREFIX} Author`,
      description: 'Test researcher for tracking',
      metadata: {
        orcid: '0000-0001-9999-9999',
        tracking: {
          source: 'orcid',
          identifier: '0000-0001-9999-9999',
          lastSeenDate: null,
          lastCheckedAt: 0,
          status: 'active',
        }
      }
    });
    entityId = entity.id;
  });

  afterEach(async function () {
    const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
    const domains = await store.listDomains();
    const domain = domains.find(d => d.name === `${TEST_PREFIX}Domain`);
    if (domain) {
      await store.deleteDomain(domain.id);
    }
  });

  it('returns TrackResult with new papers from ORCID', async function () {
    // Mock ORCID response with 2 new papers
    const mockOrcidResponse = JSON.stringify({
      group: [{
        'work-summary': [
          {
            title: { title: `${TEST_PREFIX} New Paper 1` },
            'publication-date': { year: { value: '2024' }, month: { value: '07' }, day: { value: '01' } },
            'external-ids': { 'external-id': [{ 'external-id-type': 'doi', 'external-id-value': '10.1234/track.1' }] },
            path: '/work/111'
          },
          {
            title: { title: `${TEST_PREFIX} Old Paper` },
            'publication-date': { year: { value: '2023' }, month: { value: '01' }, day: { value: '01' } },
            'external-ids': { 'external-id': [] },
            path: '/work/222'
          }
        ]
      }]
    });

    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('orcid.org')) {
        return { status: 200, responseText: mockOrcidResponse };
      }
      // OpenAlex DOI enrichment
      if (url.includes('openalex.org/works/doi')) {
        return {
          status: 200,
          responseText: JSON.stringify({
            id: 'https://openalex.org/W1',
            title: `${TEST_PREFIX} New Paper 1`,
            publication_year: 2024,
            cited_by_count: 5,
            primary_location: { source: { display_name: 'Test Journal' } },
          })
        };
      }
      return originalRequest(method, url, options);
    };

    const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
    const tracker = new EntityTracker();
    const result = await tracker.check(entityId);

    expect(result.added).to.equal(1);
    expect(result.newPapers).to.have.length(1);
    expect(result.newPapers[0].title).to.equal(`${TEST_PREFIX} New Paper 1`);
    expect(result.error).to.be.undefined;

    Zotero.HTTP.request = originalRequest;
  });

  it('updates entity metadata.tracking after successful check', async function () {
    const mockOrcidResponse = JSON.stringify({
      group: [{
        'work-summary': [
          {
            title: { title: `${TEST_PREFIX} Paper` },
            'publication-date': { year: { value: '2024' }, month: { value: '07' }, day: { value: '01' } },
            'external-ids': { 'external-id': [] },
            path: '/work/111'
          }
        ]
      }]
    });

    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('orcid.org')) {
        return { status: 200, responseText: mockOrcidResponse };
      }
      return originalRequest(method, url, options);
    };

    const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
    const tracker = new EntityTracker();
    await tracker.check(entityId);

    const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
    const entity = await store.getEntity(entityId);
    const tracking = JSON.parse(entity.metadata).tracking;

    expect(tracking.lastSeenDate).to.equal('2024-07-01');
    expect(tracking.lastCheckedAt).to.be.a('number');
    expect(tracking.status).to.equal('active');

    Zotero.HTTP.request = originalRequest;
  });

  it('creates DomainActivity for new papers', async function () {
    const mockOrcidResponse = JSON.stringify({
      group: [{
        'work-summary': [
          {
            title: { title: `${TEST_PREFIX} Activity Paper` },
            'publication-date': { year: { value: '2024' }, month: { value: '07' }, day: { value: '01' } },
            'external-ids': { 'external-id': [] },
            path: '/work/111'
          }
        ]
      }]
    });

    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('orcid.org')) {
        return { status: 200, responseText: mockOrcidResponse };
      }
      return originalRequest(method, url, options);
    };

    const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
    const tracker = new EntityTracker();
    await tracker.check(entityId);

    const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
    const domain = await store.listDomains();
    const d = domain.find(d => d.name === `${TEST_PREFIX}Domain`);
    const activities = await store.getActivities(d.id);
    const newPubActivities = activities.items.filter(a => a.activity_type === 'new_publication');

    expect(newPubActivities).to.have.length(1);
    expect(newPubActivities[0].title).to.include(`${TEST_PREFIX} Author`);
    expect(newPubActivities[0].title).to.include(`${TEST_PREFIX} Activity Paper`);

    Zotero.HTTP.request = originalRequest;
  });

  it('returns error when entity has no tracking source', async function () {
    const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
    // Update entity to remove tracking
    await store.updateEntity(entityId, {
      metadata: JSON.stringify({ orcid: '0000-0001-9999-9999' }) // no tracking block
    });

    const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
    const tracker = new EntityTracker();
    const result = await tracker.check(entityId);

    expect(result.error).to.include('no tracking source');
    expect(result.added).to.equal(0);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- --grep "EntityTracker" 2>&1 | tail -10`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: 实现 EntityTracker + index.ts**

`src/core/entityTracking/EntityTracker.ts`:

```typescript
/**
 * EntityTracker — 追踪领域实体的增量产出变化。
 *
 * 编排层：读取实体 tracking 配置 → 调用数据源 Client → 增量过滤 →
 *         OpenAlex 元数据补全 → 创建 DomainActivity → 更新实体状态。
 *
 * @module core/entityTracking/EntityTracker
 */

import domainEntityStore from '../../discovery/DomainEntityStore';
import { ORCIDClient } from './ORCIDClient';
import { OpenAlexAuthorClient } from './OpenAlexAuthorClient';

export interface TrackedPaper {
  title: string;
  doi?: string;
  year?: number;
  journalName?: string;
  citationCount?: number;
  url?: string;
}

export interface TrackResult {
  entityId: number;
  entityName: string;
  source: string;
  checkedAt: number;
  newPapers: TrackedPaper[];
  added: number;
  error?: string;
}

export class EntityTracker {
  private orcidClient: ORCIDClient;
  private openAlexClient: OpenAlexAuthorClient;

  constructor() {
    this.orcidClient = new ORCIDClient();
    this.openAlexClient = new OpenAlexAuthorClient();
  }

  /**
   * Check an entity for new publications since last check.
   * @param entityId - Domain entity ID
   * @returns TrackResult with new papers and status
   */
  async check(entityId: number): Promise<TrackResult> {
    const entity = await domainEntityStore.getEntity(entityId);
    if (!entity) {
      return { entityId, entityName: '', source: '', checkedAt: Date.now(), newPapers: [], added: 0, error: 'entity not found' };
    }

    const metadata = typeof entity.metadata === 'string' ? JSON.parse(entity.metadata) : entity.metadata;
    const tracking = metadata?.tracking;

    if (!tracking || !tracking.source || !tracking.identifier) {
      return {
        entityId,
        entityName: entity.name,
        source: 'none',
        checkedAt: Date.now(),
        newPapers: [],
        added: 0,
        error: 'no tracking source configured'
      };
    }

    const checkedAt = Date.now();
    const lastSeenDate = tracking.lastSeenDate || null;
    let newPapers: TrackedPaper[] = [];
    let source = tracking.source;
    let error: string | undefined;

    try {
      switch (tracking.source) {
        case 'orcid': {
          const orcidToken = this.getOrcidToken();
          const works = await this.orcidClient.fetchWorks(tracking.identifier, orcidToken);
          newPapers = await this.processOrcidWorks(works, lastSeenDate);
          break;
        }
        case 'openalex': {
          const papers = await this.openAlexClient.fetchWorksByAuthor(
            tracking.identifier,
            lastSeenDate ? new Date(lastSeenDate) : undefined
          );
          newPapers = papers;
          break;
        }
        case 'openalex_institution': {
          const papers = await this.openAlexClient.fetchWorksByInstitution(
            tracking.identifier,
            lastSeenDate ? new Date(lastSeenDate) : undefined
          );
          newPapers = papers;
          break;
        }
        default:
          error = `unknown tracking source: ${tracking.source}`;
      }
    } catch (e: any) {
      error = e?.message || String(e);
    }

    // Update entity state
    const maxDate = this.getMaxPublicationDate(newPapers);
    if (newPapers.length > 0 && maxDate) {
      await this.createActivities(entity, newPapers, maxDate);
      metadata.tracking = {
        ...tracking,
        lastCheckedAt: checkedAt,
        lastSeenDate: maxDate,
        status: 'active',
        error: null,
      };
    } else if (!error) {
      // No new papers, just update lastCheckedAt
      metadata.tracking = {
        ...tracking,
        lastCheckedAt: checkedAt,
        status: 'active',
        error: null,
      };
    } else {
      // Error occurred, record it
      metadata.tracking = {
        ...tracking,
        lastCheckedAt: checkedAt,
        status: 'error',
        error,
      };
    }

    await domainEntityStore.updateEntity(entityId, {
      metadata: JSON.stringify(metadata),
    });

    // Also update last_active_at on entity
    if (maxDate) {
      await domainEntityStore.updateEntity(entityId, {
        last_active_at: new Date(maxDate).getTime(),
      } as any);
    }

    return {
      entityId,
      entityName: entity.name,
      source,
      checkedAt,
      newPapers,
      added: newPapers.length,
      error,
    };
  }

  /**
   * Process ORCID works: filter by lastSeenDate, enrich each with OpenAlex metadata.
   */
  private async processOrcidWorks(works: any[], lastSeenDate: string | null): Promise<TrackedPaper[]> {
    const newPapers: TrackedPaper[] = [];

    for (const work of works) {
      if (lastSeenDate && work.publicationDate <= lastSeenDate) continue;

      let enriched: TrackedPaper = {
        title: work.title,
        doi: work.doi,
        year: work.publicationDate ? parseInt(work.publicationDate.slice(0, 4), 10) || undefined : undefined,
        publicationDate: work.publicationDate,
      };

      // Enrich with OpenAlex if DOI available
      if (work.doi) {
        try {
          const meta = await this.openAlexClient.enrichByDoi(work.doi);
          if (meta) {
            enriched = { ...enriched, ...meta };
          }
        } catch {
          // Non-critical: use basic info from ORCID
        }
      }

      newPapers.push(enriched);
    }

    return newPapers;
  }

  /**
   * Create DomainActivity entries for new papers.
   */
  private async createActivities(entity: any, papers: TrackedPaper[], maxDate: string): Promise<void> {
    const importance = papers.length >= 3 ? 'high' : 'medium';
    const description = `检测到自 ${maxDate} 以来的 ${papers.length} 篇新论文`;

    const { default: store } = await import('../../discovery/DomainEntityStore');
    const domain = await store.getDomain(entity.domain_id);
    if (!domain) return;

    // Create one activity per paper (for granular tracking)
    for (const paper of papers.slice(0, 10)) { // Cap at 10 per check
      await store.addActivity({
        domainId: entity.domain_id,
        activityType: 'new_publication',
        title: `${entity.name} 新增论文: ${paper.title}`,
        description: paper.doi ? `DOI: ${paper.doi}` : undefined,
        importance,
        relatedEntityIds: [entity.id],
      });
    }
  }

  /**
   * Get the maximum publication date from papers.
   */
  private getMaxPublicationDate(papers: TrackedPaper[]): string | null {
    if (papers.length === 0) return null;
    const dates = papers.map(p => p.publicationDate).filter(Boolean) as string[];
    if (dates.length === 0) return null;
    return dates.sort().reverse()[0];
  }

  /**
   * Get ORCID access token from preferences.
   */
  private getOrcidToken(): string | undefined {
    try {
      const { getPrefDynamic } = require('../../utils/prefs');
      return getPrefDynamic('apis.orcid.accessToken') as string || undefined;
    } catch {
      return undefined;
    }
  }
}
```

`src/core/entityTracking/index.ts`:

```typescript
/**
 * entityTracking — Singleton exports
 *
 * @module core/entityTracking
 */

import { EntityTracker } from './EntityTracker';
import { ORCIDClient } from './ORCIDClient';
import { OpenAlexAuthorClient } from './OpenAlexAuthorClient';

export { EntityTracker, ORCIDClient, OpenAlexAuthorClient };

export const entityTracker = new EntityTracker();
export const orcidClient = new ORCIDClient();
export const openAlexAuthorClient = new OpenAlexAuthorClient();
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -- --grep "EntityTracker" 2>&1 | tail -15`
Expected: All 4 tests PASS

- [ ] **Step 5: 运行 tsc 检查**

Run: `npx tsc --noEmit 2>&1 | grep -i "entityTracking" || echo "No type errors"`

- [ ] **Step 6: Commit**

```bash
git add src/core/entityTracking/ test/entity-tracking-entity-tracker.spec.js test/entity-tracking-openalex-author.spec.js test/entity-tracking-orcid.spec.js
git commit -m "feat(entityTracking): add EntityTracker orchestrator with incremental logic"
```

---

### Task 6: DiscoveryWindowBridge — 注册 entityTracker.check handler

**Files:**
- Modify: `src/ui/discovery/DiscoveryWindowBridge.ts`
- Test: `test/entity-tracking-bridge.spec.js`

- [ ] **Step 1: 编写失败测试**

`test/entity-tracking-bridge.spec.js`:

```javascript
const TEST_PREFIX = 'TestBridge';

describe('DiscoveryWindowBridge: entityTracker', function () {
  this.timeout(15000);

  let bridge;

  beforeEach(async function () {
    ({ default: Bridge } = await import('../src/ui/discovery/DiscoveryWindowBridge.js'));
    bridge = new Bridge();
    await bridge.init();
  });

  afterEach(async function () {
    if (bridge && bridge.destroy) {
      bridge.destroy();
    }
  });

  it('registers entityTracker.check handler', async function () {
    const handlers = bridge.getRegisteredHandlers?.() || {};
    expect(handlers['entityTracker.check']).to.be.a('function');
  });

  it('entityTracker.check returns result through bridge', async function () {
    // Create a test entity
    const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
    const domain = await store.createDomain({ name: `${TEST_PREFIX}Bridge`, seedKeywords: ['test'] });
    const entity = await store.addEntity({
      domainId: domain.id,
      entityType: 'researcher',
      name: `${TEST_PREFIX} Bridge Author`,
      description: 'Test',
      metadata: {
        orcid: '0000-0001-8888-8888',
        tracking: {
          source: 'orcid',
          identifier: '0000-0001-8888-8888',
          lastSeenDate: null,
          lastCheckedAt: 0,
          status: 'active',
        }
      }
    });

    // Mock ORCID
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('orcid.org')) {
        return { status: 200, responseText: JSON.stringify({ group: [{
          'work-summary': [
            {
              title: { title: `${TEST_PREFIX} Bridge Paper` },
              'publication-date': { year: { value: '2024' }, month: { value: '07' } },
              'external-ids': { 'external-id': [] },
              path: '/work/999'
            }
          ]
        }]})};
      }
      return originalRequest(method, url, options);
    };

    const result = await bridge.sendMessage('entityTracker.check', { entityId: entity.id });

    expect(result.added).to.equal(1);
    expect(result.entityName).to.equal(`${TEST_PREFIX} Bridge Author`);

    // Cleanup
    await store.deleteDomain(domain.id);
    Zotero.HTTP.request = originalRequest;
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- --grep "DiscoveryWindowBridge.*entityTracker" 2>&1 | tail -10`
Expected: FAIL with "entityTracker.check is not a registered handler" or similar

- [ ] **Step 3: 实现 handler 注册**

在 `src/ui/discovery/DiscoveryWindowBridge.ts` 的 `handleRequest` switch 中追加 case：

```typescript
case 'entityTracker.check': {
  const { entityTracker } = await import('../../core/entityTracking');
  result = await entityTracker.check(payload?.entityId);
  break;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test -- --grep "DiscoveryWindowBridge.*entityTracker" 2>&1 | tail -15`
Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/discovery/DiscoveryWindowBridge.ts test/entity-tracking-bridge.spec.js
git commit -m "feat(bridge): register entityTracker.check handler in DiscoveryWindowBridge"
```

---

### Task 7: servicesInit — 注册 EntityTracker

**Files:**
- Modify: `src/hooks/servicesInit.ts`

- [ ] **Step 1: EntityTracker 是轻量级 singleton，无需显式初始化**

在 `src/hooks/servicesInit.ts` 的 import 区域追加：
```typescript
import { entityTracker } from '../core/entityTracking';
```

在 Phase 1 的 `phase1Names` 数组中追加：
```typescript
"EntityTracker",
```

- [ ] **Step 2: 运行 tsc 检查**

Run: `npx tsc --noEmit 2>&1 | grep -i "entityTracking\|servicesInit" || echo "No type errors"`

- [ ] **Step 3: 运行相关测试确认无破坏**

Run: `npm test -- --grep "DomainEntityStore" 2>&1 | tail -5`
Expected: Existing tests still pass

- [ ] **Step 4: Commit**

```bash
git add src/hooks/servicesInit.ts
git commit -m "feat(hooks): register EntityTracker in servicesInit"
```

---

### Task 8: 实体卡片 UI — 「检查更新」按钮

**Files:**
- Modify: `src/react/components/Discovery/EntityCard.tsx`
- Test: 组件级测试（如已有）

- [ ] **Step 1: 在 EntityCard 的 action menu 中添加「检查更新」选项**

在 `EntityCard.tsx` 的 `menuItems` 中追加：
```typescript
{
  label: getString('entity-check-updates') || '检查更新',
  onClick: async () => {
    setMenuOpen(false);
    setChecking(true);
    try {
      const { entityTracker } = await import('../../../core/entityTracking');
      const result = await entityTracker.check(entity.id);
      // Show toast: result.added + papers
      if (result.added > 0) {
        showToast(`发现 ${result.added} 篇新论文`);
      } else if (!result.error) {
        showToast('无新论文');
      } else {
        showToast(`检查失败: ${result.error}`);
      }
    } catch (e: any) {
      showToast(`检查失败: ${e?.message || 'unknown error'}`);
    } finally {
      setChecking(false);
    }
  },
  disabled: !metadata.tracking,
  icon: checking ? <Spinner /> : undefined,
}
```

需要新增 state：`const [checking, setChecking] = useState(false)`。

- [ ] **Step 2: 在实体卡片 metadata 区域添加追踪状态显示**

在现有 metadata entries 渲染之后，追加追踪信息：
```typescript
{metadata.tracking && (
  <div className="entity-tracking-status">
    <span className="tracking-source">{metadata.tracking.source}</span>
    {metadata.tracking.lastSeenDate && (
      <span className="tracking-last-seen">上次: {metadata.tracking.lastSeenDate}</span>
    )}
    {metadata.tracking.status === 'error' && (
      <span className="tracking-error">!</span>
    )}
  </div>
)}
```

- [ ] **Step 3: 构建验证**

Run: `npm run build 2>&1 | tail -5`
Expected: Build succeeds

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Discovery/EntityCard.tsx
git commit -m "feat(ui): add check-updates button to entity cards"
```

---

### Task 9: 实体创建/编辑表单 — 追踪字段

**Files:**
- Modify: `src/react/components/Discovery/ManualEntityForm.tsx`

- [ ] **Step 1: 在表单中添加追踪字段**

在 `ManualEntityForm.tsx` 中，根据 `entityType` 条件渲染不同的追踪字段：

- `researcher` / `lab` 类型：
  - ORCID iD 输入框（placeholder: `0000-0001-XXXX-XXXX`）
  - OpenAlex Author ID 输入框（placeholder: `A5023888390`）

- `institution` 类型：
  - OpenAlex Institution ID 输入框（placeholder: `I40233095`）

字段存入 `metadata.tracking` 对象。

- [ ] **Step 2: 添加失焦验证**

输入 ORCID 后失焦时，调用 `orcidClient.fetchWorks(orcid)` 验证格式 + 预填姓名。
输入 OpenAlex ID 后失焦时，调用 OpenAlex `/authors/{id}` 或 `/institutions/{id}` 验证 + 预填元数据。

- [ ] **Step 3: 构建验证**

Run: `npm run build 2>&1 | tail -5`

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Discovery/ManualEntityForm.tsx
git commit -m "feat(ui): add ORCID/OpenAlex ID fields to entity form"
```

---

### Task 10: Activity 展示 — new_publication 类型

**Files:**
- Modify: `src/react/components/Discovery/DomainDetail.tsx` (Activity 时间线组件)

- [ ] **Step 1: 在 Activity 时间线中处理 `new_publication` 类型**

在 `DomainDetail.tsx` 的 activity 渲染逻辑中，对 `activity_type === 'new_publication'` 的条目渲染为：

```tsx
<div className="activity-item activity-new-publication">
  <span className="activity-icon">📄</span>
  <div className="activity-content">
    <div className="activity-title">{activity.title}</div>
    {activity.description && (
      <div className="activity-description">{activity.description}</div>
    )}
  </div>
  {activity.description?.startsWith('DOI:') && (
    <button className="activity-import-btn"
      onClick={() => importArticle(extractDoi(activity.description))}>
      导入 Zotero
    </button>
  )}
</div>
```

- [ ] **Step 2: 构建验证**

Run: `npm run build 2>&1 | tail -5`

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Discovery/DomainDetail.tsx
git commit -m "feat(ui): render new_publication activities with import button"
```

---

### Task 11: 端到端验证

**Files:**
- 涉及所有新/改文件

- [ ] **Step 1: 运行全部测试**

Run: `npm test 2>&1 | tail -30`
Expected: All tests pass (including new entity tracking tests)

- [ ] **Step 2: 运行 tsc**

Run: `npx tsc --noEmit`
Expected: No type errors

- [ ] **Step 3: 构建**

Run: `npm run build`
Expected: Build succeeds, output contains entityTracking files

- [ ] **Step 4: 功能验证清单**

| 验证项 | 方法 |
|--------|------|
| 创建 researcher 实体 + 填写 ORCID | Discovery → Domain Detail → 创建实体 → 填写 ORCID → 保存 |
| 点击「检查更新」→ 发现新论文 | 点击按钮 → toast 显示结果 |
| 实体 metadata.tracking 更新 | 检查 DB 中实体 metadata JSON |
| DomainActivity 创建 | 检查 Activity 时间线 |
| OpenAlex author 路径 | 创建无 ORCID 但有 OpenAlex ID 的实体，检查更新 |
| OpenAlex institution 路径 | 创建 institution 实体，检查更新 |

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(entityTracking): complete entity tracking with ORCID + OpenAlex support"
```

---

## 执行顺序

```
Task 1 (prefs) → Task 2 (ORCIDClient) → Task 3 (OpenAlex sources) → Task 4 (OpenAlexAuthorClient)
    ↓
Task 5 (EntityTracker) → Task 6 (Bridge) → Task 7 (hooks) → Task 8+9+10 (UI)
    ↓
Task 11 (E2E verification)
```

每步独立可测试，可随时停止。

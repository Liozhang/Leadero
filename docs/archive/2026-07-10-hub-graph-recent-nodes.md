# Hub Graph「最近 30 天节点」实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 去掉 Hub graph 功能区的 topics(domain) 侧边栏，graph 直接展示「最近 30 天建立的三层节点 + 关系」。

**Architecture:** graph 三层图从「种子/domain 驱动的局部图」改为「按时间窗口取全局节点」。三层各自新增 `*RecentGraph` 方法 + handler 加 `sinceDays` 分支（保兼容旧调用）：
- **concept**：概念「建立时间」= 其来源文章里最新的 `dateAdded`（聚合 max）。`source_item_ids` 是 JSON 数组（schema.ts:127），不能 SQL LIKE（数字子串误匹配），必须应用层 `JSON.parse` 过滤（同 `cleanupForItems` 模式）。
- **paper**：用 `Zotero.Search` 的 `dateAdded isAfter` 取近 N 天入库 item，复用 `buildCollectionGraph` 构图。
- **cross**：实体「建立时间」= `leadero_domain_entities.created_at`。关系强绑 `domain_id`，跨域实体无关系 → 按 domain 分组查同域关系。

**Tech Stack:** TypeScript, Zotero 7/8/9 API（`Zotero.DB.queryAsync` / `Zotero.Items.getAsync` / `Zotero.Search`）, React, Mocha 集成测试。

---

## 测试策略与执行约束（必读）

- Leadero 的 core DB 逻辑用 **Mocha 集成测试**（`test/*.spec.js`，真实 Zotero + 真实 DB），**不是** Vitest 单元测试。brain/citation/discovery 三个模块目前**没有任何单元测试**，参考样板是 `test/domain-lens-store.spec.js`。
- 集成测试只能**主对话执行**（`npm test` 启动真实 Zotero，`.scaffold/test/profile` 文件锁；subagent 跑不了）。subagent-driven 执行时：subagent 写实现代码 + 自查 `npx tsc --noEmit`，**集成测试 `.spec.js` 的运行留给主对话**。
- 项目规范（memory `no-new-zotero-debug`）：新增方法**禁止 `Zotero.debug`**。错误自然上抛，由前端 GraphPane 的 per-task `.catch(() => null)` 兜底成 empty 状态（给用户可见反馈）。

---

## File Structure

| 文件 | 改动 | 责任 |
|---|---|---|
| `src/core/brain/AcademicBrainStore.ts` | 新增方法 | `getRecentConceptGraph(sinceMs, maxNodes)` |
| `src/core/discovery/DomainEntityStore.ts` | 新增方法 | `getRecentEntityGraph(sinceMs, maxNodes)` |
| `src/core/citation/CitationGraphBuilder.ts` | 新增方法 | `buildRecentGraph(days, maxNodes)` |
| `src/ui/hub/HubWindowBridge.ts` | 修改 3 个 handler | `brain.getNetwork` / `citation.buildGraph` / `discovery.getEntityGraph` 加 `sinceDays` 分支 |
| `src/react/components/Hub/GraphPane.tsx` | 修改 | 去 `domainId` 依赖，三个请求传 `sinceDays: 30` |
| `src/react/components/Hub/HubMainArea.tsx` | 修改 | 不再给 `<GraphPane>` 传 `domainId` |
| `src/react/components/Hub/hubTypes.ts` | 修改 | `graph.sidebar = null` |
| `test/brain-recent-graph.spec.js` | 新建 | concept 集成测试 |
| `test/discovery-recent-entity.spec.js` | 新建 | cross 集成测试 |
| `test/citation-recent-graph.spec.js` | 新建 | paper 集成测试 |

---

## Task 1: concept 层 — `getRecentConceptGraph` + handler 分支

**Files:**
- Modify: `src/core/brain/AcademicBrainStore.ts`（在 `getNetworkGraph` 方法后，约 :466 处插入）
- Modify: `src/ui/hub/HubWindowBridge.ts:172-180`
- Test: `test/brain-recent-graph.spec.js`（新建）

**依据：** `getNetworkGraph`（AcademicBrainStore.ts:374-466）已有 `getKnowledgeBatch`（:444）、`chunkArray(ids, BATCH_SIZE)`（:403）、relations SQL 模板（:408-412）。`source_item_ids` JSON 解析模式见 `cleanupForItems`（:702-742，注释 :717 明确「avoids LIKE '%id%' false positives」）。`BATCH_SIZE=900`（import 自 `../../utils/constants`）。`Zotero.Items.getAsync(ids)` 项目通用（ConceptExtractor.ts:114）。

- [ ] **Step 1: 写失败测试 `test/brain-recent-graph.spec.js`**

```javascript
describe('AcademicBrainStore.getRecentConceptGraph', function () {
  this.timeout(30000);
  const TEST_CONCEPT = 'TestRecentConcept';
  let store;
  let testItemId;

  beforeEach(async function () {
    ({ default: store } = await import('../src/core/brain/AcademicBrainStore.js'));
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE concept = ?`, [TEST_CONCEPT],
    );
    // 新建 Zotero item，dateAdded 默认 = now，天然落在 30 天窗口内
    const item = new Zotero.Item('journalArticle');
    item.setField('title', 'Test Source Paper');
    await item.saveTx();
    testItemId = item.id;

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, knowledge_type, domain, confidence, source_item_ids, status, is_hidden)
       VALUES (?, ?, 'L2', 'method', NULL, 0.8, ?, 'active', 0)`,
      [TEST_CONCEPT, 'desc', JSON.stringify([testItemId])],
    );
  });

  afterEach(async function () {
    if (testItemId) {
      const item = Zotero.Items.get(testItemId);
      if (item) await item.eraseTx();
    }
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE concept = ?`, [TEST_CONCEPT],
    );
  });

  it('返回来源文章在窗口内的概念', async function () {
    const sinceMs = Date.now() - 30 * 86400000;
    const graph = await store.getRecentConceptGraph(sinceMs, 30);
    expect(graph.nodes.some(n => n.label === TEST_CONCEPT)).to.be.true;
  });

  it('窗口外（sinceMs 在未来）不返回概念', async function () {
    const sinceMs = Date.now() + 86400000; // 明天
    const graph = await store.getRecentConceptGraph(sinceMs, 30);
    expect(graph.nodes.some(n => n.label === TEST_CONCEPT)).to.be.false;
  });
});
```

- [ ] **Step 2: 运行测试确认失败（主对话执行）**

Run: `npm test`
Expected: FAIL — `store.getRecentConceptGraph is not a function`

- [ ] **Step 3: 实现 `getRecentConceptGraph`**（AcademicBrainStore.ts，插入到 `getNetworkGraph` 结束 `}` 之后、`// ─── Processing Log` 注释之前）

```typescript
  /**
   * 最近 N 天建立的 concept 子图。概念「建立时间」= 其来源文章里最新的 dateAdded
   * （source_item_ids 记录概念来自哪些 Zotero item）。source_item_ids 是 JSON 数组，
   * 不能用 SQL LIKE 匹配（数字子串误匹配），必须应用层 JSON.parse 后按文章 dateAdded
   * 过滤——同 cleanupForItems 的模式。
   */
  async getRecentConceptGraph(
    sinceMs: number,
    maxNodes: number,
  ): Promise<BrainNetworkGraph> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT id, source_item_ids FROM leadero_academic_knowledge
       WHERE status = 'active' AND is_hidden = 0 AND source_item_ids IS NOT NULL`,
    )) as any[];

    // 应用层：解析 source_item_ids，聚合 max(item.dateAdded) 为概念「最近建立时间」
    const candidates: Array<{ id: number; createdAt: number }> = [];
    for (const row of rows) {
      let ids: number[] = [];
      try {
        ids = row.source_item_ids ? JSON.parse(row.source_item_ids) : [];
      } catch {
        continue; // 单条损坏不拖垮全部
      }
      if (ids.length === 0) continue;
      const items = (await Zotero.Items.getAsync(ids)) as any[];
      const valid = Array.isArray(items) ? items : items ? [items] : [];
      let maxDate = 0;
      for (const it of valid) {
        if (!it || !it.dateAdded) continue;
        // item.dateAdded 是 SQL datetime 字符串，转毫秒时间戳
        // （同 Zotero 源码 itemTest.js:321 的 sqlToDate(item.dateAdded, true) 用法）
        const d = (Zotero as any).Date.sqlToDate(it.dateAdded, true);
        const ts = d ? d.getTime() : 0;
        if (ts > maxDate) maxDate = ts;
      }
      if (maxDate >= sinceMs) candidates.push({ id: row.id, createdAt: maxDate });
    }

    candidates.sort((a, b) => b.createdAt - a.createdAt);
    const topIds = candidates.slice(0, maxNodes).map((c) => c.id);

    // 复用 getKnowledgeBatch 组装节点（类型干净，DRY）
    const knowledgeMap = await this.getKnowledgeBatch(topIds);
    const nodes: BrainNetworkNode[] = [];
    for (const id of topIds) {
      const k = knowledgeMap.get(id);
      if (k) {
        nodes.push({
          id: k.id,
          label: k.concept,
          level: k.level,
          knowledgeType: k.knowledgeType,
          domain: k.domain,
          confidence: k.confidence,
        });
      }
    }

    // 取这些节点间的关系（分批 + 双端 IN 去重）
    const idSet = new Set(topIds);
    const edges: BrainNetworkEdge[] = [];
    const seenEdge = new Set<string>();
    for (const batch of this.chunkArray(topIds, BATCH_SIZE)) {
      const placeholders = batch.map(() => '?').join(',');
      const relRows = (await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_knowledge_relations
         WHERE source_id IN (${placeholders}) OR target_id IN (${placeholders})`,
        [...batch, ...batch],
      )) as any[];
      for (const r of relRows || []) {
        const key = `${r.source_id}:${r.target_id}:${r.relation_type}`;
        if (idSet.has(r.source_id) && idSet.has(r.target_id) && !seenEdge.has(key)) {
          seenEdge.add(key);
          edges.push({
            source: r.source_id,
            target: r.target_id,
            type: r.relation_type,
            strength: r.strength,
          });
        }
      }
    }

    return { nodes, edges };
  }
```

- [ ] **Step 4: 修改 handler `brain.getNetwork`**（HubWindowBridge.ts:172-180，替换整个 case）

```typescript
        case 'brain.getNetwork': {
          if (payload?.sinceDays != null) {
            const { default: store } = await import('../../core/brain/AcademicBrainStore');
            const sinceMs = Date.now() - payload.sinceDays * 86_400_000;
            result = await store.getRecentConceptGraph(sinceMs, payload?.maxNodes ?? 30);
          } else {
            const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
            result = await relationBuilder.expandNetwork(
              payload?.seedConcepts || [],
              payload?.depth ?? 2,
              payload?.maxNodes ?? 30,
            );
          }
          break;
        }
```

- [ ] **Step 5: tsc 自查**

Run: `npx tsc --noEmit`
Expected: 无新增报错（`BrainNetworkGraph` / `BrainNetworkNode` / `BrainNetworkEdge` 已在该文件 import，`BATCH_SIZE` / `chunkArray` 已是 class 成员）。

- [ ] **Step 6: 运行集成测试确认通过（主对话执行）**

Run: `npm test`
Expected: PASS — 两个用例通过。

- [ ] **Step 7: Commit**

```bash
git add src/core/brain/AcademicBrainStore.ts src/ui/hub/HubWindowBridge.ts test/brain-recent-graph.spec.js
git commit -m "✨ feat(graph): concept 层 getRecentConceptGraph 按来源文章 dateAdded 取最近 N 天概念"
```

---

## Task 2: cross 层 — `getRecentEntityGraph` + handler 分支

**Files:**
- Modify: `src/core/discovery/DomainEntityStore.ts`（在 `getEntityGraph` 方法后，约 :509 处插入）
- Modify: `src/ui/hub/HubWindowBridge.ts:186-190`
- Test: `test/discovery-recent-entity.spec.js`（新建）

**依据：** `getEntityGraph`（DomainEntityStore.ts:459-509）的关系查询模式（按 name IN 分批 + `domain_id` 过滤）。schema：`leadero_domain_entities` 有 `created_at`（DomainSchema.ts:59）、`domain_id`（:47）；`leadero_entity_relations` 强绑 `domain_id`（:86，UNIQUE 含 domain_id :88）→ 跨域实体间无关系记录，按 domain 分组查。`queryPlain`（:95）、`BATCH_SIZE`（import :30）已是模块可用。`EntityType` 已 import。

- [ ] **Step 1: 写失败测试 `test/discovery-recent-entity.spec.js`**

```javascript
describe('DomainEntityStore.getRecentEntityGraph', function () {
  this.timeout(30000);
  const TEST_DOMAIN = 'test-recent-domain';
  const TEST_ENTITY = 'TestRecentEntity';
  let store;

  beforeEach(async function () {
    ({ default: store } = await import('../src/core/discovery/DomainEntityStore.js'));
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE name = ?`, [TEST_ENTITY],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domains (id, name) VALUES (?, ?)`,
      [TEST_DOMAIN, TEST_DOMAIN],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domain_entities
       (entity_type, name, description, domain_id, domain_name, confidence, created_at)
       VALUES ('method', ?, 'desc', ?, ?, 0.8, ?)`,
      [TEST_ENTITY, TEST_DOMAIN, TEST_DOMAIN, Date.now()],
    );
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE name = ?`, [TEST_ENTITY],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domains WHERE id = ?`, [TEST_DOMAIN],
    );
  });

  it('返回 created_at 在窗口内的实体', async function () {
    const sinceMs = Date.now() - 30 * 86400000;
    const graph = await store.getRecentEntityGraph(sinceMs, 50);
    expect(graph.nodes.some(n => n.name === TEST_ENTITY)).to.be.true;
  });

  it('窗口外不返回', async function () {
    const sinceMs = Date.now() + 86400000;
    const graph = await store.getRecentEntityGraph(sinceMs, 50);
    expect(graph.nodes.some(n => n.name === TEST_ENTITY)).to.be.false;
  });
});
```

> 注意：`leadero_domains` 表的真实字段以 DomainSchema.ts 为准（id/name）。若 `leadero_domains` 有 NOT NULL 列导致上面的 INSERT 失败，执行时按 `PRAGMA table_info(leadero_domains)` 补齐必需列。

- [ ] **Step 2: 运行测试确认失败（主对话执行）**

Run: `npm test`
Expected: FAIL — `store.getRecentEntityGraph is not a function`

- [ ] **Step 3: 实现 `getRecentEntityGraph`**（DomainEntityStore.ts，插入到 `getEntityGraph` 结束 `}` 之后）

```typescript
  /**
   * 全库最近 N 天建立的实体图（跨域）。实体「建立时间」= created_at。
   * leadero_entity_relations 强绑 domain_id，跨域实体间无关系记录 →
   * 先按 domain_id 分组，再每组内按 name IN 查同域关系（同 getEntityGraph 模式）。
   */
  async getRecentEntityGraph(
    sinceMs: number,
    maxNodes: number,
  ): Promise<EntityGraph> {
    const entityRows = (await queryPlain(
      `SELECT id, entity_type, name, confidence, domain_id
       FROM leadero_domain_entities
       WHERE created_at >= ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [sinceMs, maxNodes],
    )) as any[];

    const nodes = entityRows.map((r: any) => ({
      id: `entity_${r.id}`,
      type: r.entity_type as EntityType,
      name: r.name,
      confidence: r.confidence,
    }));
    if (nodes.length === 0) return { nodes: [], edges: [] };

    // 按 domain 分组（关系按 domain_id 分区，只能组内查）
    const byDomain = new Map<string, Array<{ id: string; name: string; type: string }>>();
    for (let i = 0; i < entityRows.length; i++) {
      const r = entityRows[i] as any;
      const arr = byDomain.get(r.domain_id) ?? [];
      arr.push({ id: nodes[i].id, name: nodes[i].name, type: nodes[i].type });
      byDomain.set(r.domain_id, arr);
    }

    const edges: EntityGraph['edges'] = [];
    for (const [domainId, group] of byDomain) {
      const names = group.map((n) => n.name);
      for (let i = 0; i < names.length; i += Math.floor(BATCH_SIZE / 2)) {
        const batch = names.slice(i, i + Math.floor(BATCH_SIZE / 2));
        const placeholders = batch.map(() => '?').join(',');
        const relRows = (await queryPlain(
          `SELECT * FROM leadero_entity_relations
           WHERE domain_id = ? AND source_name IN (${placeholders}) AND target_name IN (${placeholders})`,
          [domainId, ...batch, ...batch],
        )) as any[];
        for (const r of relRows) {
          const sourceNode = group.find((n) => n.name === r.source_name && n.type === r.source_type);
          const targetNode = group.find((n) => n.name === r.target_name && n.type === r.target_type);
          if (sourceNode && targetNode) {
            edges.push({
              source: sourceNode.id,
              target: targetNode.id,
              relation_type: r.relation_type,
              strength: r.strength,
            });
          }
        }
      }
    }

    return { nodes, edges };
  }
```

- [ ] **Step 4: 修改 handler `discovery.getEntityGraph`**（HubWindowBridge.ts:186-190，替换整个 case）

```typescript
        case 'discovery.getEntityGraph': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          if (payload?.sinceDays != null) {
            const sinceMs = Date.now() - payload.sinceDays * 86_400_000;
            result = await store.getRecentEntityGraph(sinceMs, payload?.maxNodes ?? 50);
          } else {
            result = await store.getEntityGraph(payload?.domainId, payload?.entityType);
          }
          break;
        }
```

- [ ] **Step 5: tsc 自查**

Run: `npx tsc --noEmit`
Expected: 无新增报错。

- [ ] **Step 6: 运行集成测试确认通过（主对话执行）**

Run: `npm test`
Expected: PASS。

- [ ] **Step 7: Commit**

```bash
git add src/core/discovery/DomainEntityStore.ts src/ui/hub/HubWindowBridge.ts test/discovery-recent-entity.spec.js
git commit -m "✨ feat(graph): cross 层 getRecentEntityGraph 按 created_at 取最近 N 天全库实体"
```

---

## Task 3: paper 层 — `buildRecentGraph` + handler 分支

**Files:**
- Modify: `src/core/citation/CitationGraphBuilder.ts`（在 `buildCollectionGraph` 方法后，约 :223 处插入）
- Modify: `src/ui/hub/HubWindowBridge.ts:181-185`
- Test: `test/citation-recent-graph.spec.js`（新建）

**依据：** `buildCollectionGraph(seedItemIds, depth)`（CitationGraphBuilder.ts:166-223）已实现多 seed BFS + 共被引。`MAX_GRAPH_NODES=150`（:17）。Zotero.Search `dateAdded isAfter` 写法见 `feedTools.ts:360-363`。`buildGraph` 返回 `PaperGraphData = { nodes, edges, seedId }`（:159）。

**风险（已告知用户，非 bug）：** 最近 30 天新入库的论文彼此引用稀疏 → paper 图节点零散、边少，是数据本质决定的。

- [ ] **Step 1: 写失败测试 `test/citation-recent-graph.spec.js`**

```javascript
describe('CitationGraphBuilder.buildRecentGraph', function () {
  this.timeout(30000);
  let builder;
  let testItemId;

  beforeEach(async function () {
    ({ default: builder } = await import('../src/core/citation/CitationGraphBuilder.js'));
    const item = new Zotero.Item('journalArticle');
    item.setField('title', 'Test Recent Paper');
    await item.saveTx(); // dateAdded = now，落在窗口内
    testItemId = item.id;
  });

  afterEach(async function () {
    if (testItemId) {
      const item = Zotero.Items.get(testItemId);
      if (item) await item.eraseTx();
    }
  });

  it('返回最近 N 天入库的论文节点', async function () {
    const graph = await builder.buildRecentGraph(30, 50);
    expect(graph.nodes.some(n => n.id === testItemId)).to.be.true;
  });

  it('窗口为 0 天不返回', async function () {
    const graph = await builder.buildRecentGraph(0, 50);
    expect(graph.nodes.some(n => n.id === testItemId)).to.be.false;
  });
});
```

- [ ] **Step 2: 运行测试确认失败（主对话执行）**

Run: `npm test`
Expected: FAIL — `builder.buildRecentGraph is not a function`

- [ ] **Step 3: 实现 `buildRecentGraph`**（CitationGraphBuilder.ts，插入到 `buildCollectionGraph` 结束 `}` 之后）

```typescript
  /**
   * 最近 N 天导入文库的论文图：Zotero.Search 按 dateAdded isAfter 取 item id，
   * 复用 buildCollectionGraph 的 BFS + 共被引逻辑构建关系。
   * 最近入库论文彼此引用稀疏，关系可能很少（数据本质，非 bug）。
   */
  async buildRecentGraph(days: number, maxNodes: number): Promise<PaperGraphData> {
    const search = new Zotero.Search();
    search.addCondition('dateAdded', 'isAfter', `${days} days ago`);
    search.addCondition('itemType', 'is', 'journalArticle');
    const ids = (await search.search()) as number[];
    if (ids.length === 0) return { nodes: [], edges: [], seedId: 0 };

    const capped = ids.slice(0, maxNodes);
    // depth=1：最近论文引用稀疏，只取直接关系避免图爆炸
    const graph = await this.buildCollectionGraph(capped, 1);
    return {
      nodes: graph.nodes,
      edges: graph.edges,
      seedId: capped[0] ?? 0,
    };
  }
```

> 注意：`CollectionGraphData`（buildCollectionGraph 返回类型）字段为 `{ nodes, edges, seedIds }`，转成 `PaperGraphData`（`{ nodes, edges, seedId }`）。执行时确认两者类型定义一致；若字段名不符，按实际类型调整。

- [ ] **Step 4: 修改 handler `citation.buildGraph`**（HubWindowBridge.ts:181-185，替换整个 case）

```typescript
        case 'citation.buildGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          if (payload?.sinceDays != null) {
            result = await builder.buildRecentGraph(payload.sinceDays, payload?.maxNodes ?? 50);
          } else {
            result = await builder.buildGraph(payload?.itemId, payload?.depth ?? 2);
          }
          break;
        }
```

- [ ] **Step 5: tsc 自查**

Run: `npx tsc --noEmit`
Expected: 无新增报错。

- [ ] **Step 6: 运行集成测试确认通过（主对话执行）**

Run: `npm test`
Expected: PASS。

- [ ] **Step 7: Commit**

```bash
git add src/core/citation/CitationGraphBuilder.ts src/ui/hub/HubWindowBridge.ts test/citation-recent-graph.spec.js
git commit -m "✨ feat(graph): paper 层 buildRecentGraph 按 Zotero dateAdded 取最近 N 天入库论文"
```

---

## Task 4: 前端 — GraphPane 接 sinceDays + 去侧边栏

**Files:**
- Modify: `src/react/components/Hub/GraphPane.tsx`
- Modify: `src/react/components/Hub/HubMainArea.tsx:24`
- Modify: `src/react/components/Hub/hubTypes.ts:20`

**依据：** GraphPane 当前 `fetchData`（:104-158）三个 `hubRequest` 调用 + `Props.domainId`（:80-85）+ empty 文案分支（:302-307）。HubMainArea 传 `domainId={selectedDomainId ?? ''}`（:24）。`hubTypes.ts` `graph: { sidebar: 'topic' }`（:20）。

- [ ] **Step 1: 修改 GraphPane Props — 去掉 `domainId`**（GraphPane.tsx:80-85）

旧：
```typescript
interface Props {
  /** 当前 domain id；cross 层用它拉 discovery 实体图。 */
  domainId: string;
  /** 切换 Hub 功能区（「在研究中打开」用）。 */
  onSwitchFunc?: (func: HubFunc) => void;
}

export function GraphPane({ domainId, onSwitchFunc }: Props): React.ReactElement {
```

新：
```typescript
interface Props {
  /** 切换 Hub 功能区（「在研究中打开」用）。 */
  onSwitchFunc?: (func: HubFunc) => void;
}

export function GraphPane({ onSwitchFunc }: Props): React.ReactElement {
```

- [ ] **Step 2: 修改 `fetchData` — 三个请求改传 `sinceDays`，去掉 domainId 依赖**（GraphPane.tsx:104-158）

把 `fetchData` 内部的三个 task 替换为：

```typescript
  const RECENT_DAYS = 30;

  const fetchData = useCallback(async () => {
    const myId = ++reqIdRef.current;
    setLoading(true);
    try {
      const tasks: Promise<UnifiedGraphData | null>[] = [];

      if (activeLayers.has('concept')) {
        tasks.push(
          hubRequest<BrainNetworkGraph>('brain.getNetwork', {
            sinceDays: RECENT_DAYS,
            maxNodes: 30,
          })
            .then(r => r ? brainToUnified(r.nodes ?? [], r.edges ?? []) : null)
            .catch(() => null)
        );
      }

      if (activeLayers.has('paper')) {
        tasks.push(
          hubRequest<PaperGraph>('citation.buildGraph', {
            sinceDays: RECENT_DAYS,
            maxNodes: 50,
          })
            .then(r => r ? paperToUnified(r.nodes ?? [], r.edges ?? []) : null)
            .catch(() => null)
        );
      }

      if (activeLayers.has('cross')) {
        tasks.push(
          hubRequest<EntityGraph>('discovery.getEntityGraph', {
            sinceDays: RECENT_DAYS,
            maxNodes: 50,
          })
            .then(r => r ? domainToUnified(r.nodes ?? [], r.edges ?? []) : null)
            .catch(() => null)
        );
      }

      const results = await Promise.all(tasks);
      if (myId !== reqIdRef.current) return;
      const parts = results.filter((r): r is UnifiedGraphData => r !== null);
      setData(parts.length ? mergeLayers(...parts) : EMPTY_DATA);
    } catch {
      if (myId !== reqIdRef.current) return;
      setData(EMPTY_DATA);
    } finally {
      if (myId === reqIdRef.current) setLoading(false);
    }
  }, [activeLayers]);
```

> 关键：`useCallback` 依赖数组从 `[activeLayers, domainId]` 改为 `[activeLayers]`。

- [ ] **Step 3: 简化 empty 文案 — 删除 domain 选择分支**（GraphPane.tsx:302-307）

旧：
```tsx
          {isEmpty && (
            <div className="hub-graph-empty">
              {activeLayers.has('cross') && !domainId
                ? getString('hub-graph-empty-select-domain')
                : getString('hub-graph-empty')}
            </div>
          )}
```

新：
```tsx
          {isEmpty && (
            <div className="hub-graph-empty">
              {getString('hub-graph-empty')}
            </div>
          )}
```

> `hub-graph-empty-select-domain` locale key 变为无引用。三层 locale 删除有连锁风险，本步**保留 key 不删**（留作后续清理）。grep 确认无其他引用后可另起 PR 删除。

- [ ] **Step 4: 修改 HubMainArea — 不再传 domainId**（HubMainArea.tsx:24）

旧：
```tsx
        {mounted.has('graph') && slot(func === 'graph', <GraphPane domainId={selectedDomainId ?? ''} onSwitchFunc={onSwitchFunc} />)}
```

新：
```tsx
        {mounted.has('graph') && slot(func === 'graph', <GraphPane onSwitchFunc={onSwitchFunc} />)}
```

> `HubMainArea` 仍接收 `selectedDomainId`（ResearchPane 等其他 pane 用），仅不传给 GraphPane。

- [ ] **Step 5: 修改 hubTypes — 去掉 graph 侧边栏**（hubTypes.ts:20）

旧：
```typescript
  graph:    { sidebar: 'topic'  },
```

新：
```typescript
  graph:    { sidebar: null     },
```

- [ ] **Step 6: 构建验证**

Run: `npm run update`（改 React 最快）
Expected: 构建成功，`addon/content/chat/react/*.js` 产物更新。

- [ ] **Step 7: Commit**

```bash
git add src/react/components/Hub/GraphPane.tsx src/react/components/Hub/HubMainArea.tsx src/react/components/Hub/hubTypes.ts
git commit -m "♻️ refactor(hub): graph 去 topics 侧边栏，三层图改拉最近 30 天节点"
```

---

## Task 5: 最终验证

- [ ] **Step 1: 全量构建**

Run: `npm run rebuild`
Expected: 成功（deploy 自动 stop→start Zotero，无需手动关）。

- [ ] **Step 2: 手动验证（打开 Hub 窗口 → graph tab）**

预期：
1. graph tab **左侧无 domain 侧边栏**，主区全宽。
2. 图谱显示最近 30 天的节点（concept 来自近 30 天入库的文章；paper 近 30 天入库；cross 近 30 天 created）。
3. 切换三层 toggle，各层独立加载。
4. 点节点 → 左右详情面板正常。
5. 无节点时显示 `hub-graph-empty` 文案。
6. 浏览器控制台（Ctrl+Shift+J）无 Leadero 相关报错。

- [ ] **Step 3: 独立审核（用不同 subagent）**

派 code-reviewer 审：① 问题真实性（是否符合用户需求）② 代码正确性（handler 分支、JSON.parse 容错、去重、依赖数组）。

---

## Self-Review

**1. Spec coverage：**
- 去掉 topics 侧边栏 → Task 4 Step 5（hubTypes）+ Step 4（HubMainArea 不传 domainId）✓
- concept 用来源文章时间 → Task 1（getRecentConceptGraph，max dateAdded）✓
- paper 用导入时间 → Task 3（buildRecentGraph，dateAdded isAfter）✓
- cross 用 created_at → Task 2 ✓
- 三层都保留 + 前端筛选 → Task 4（前端统一传 sinceDays:30；时间过滤在后端 SQL/应用层完成，因接口须返回带时间维度的节点，纯前端无法实现——已在「测试策略」与对话中说明）✓
- handler 保兼容（旧 seedConcepts/itemId/domainId 调用不变）→ 三个 case 的 else 分支 ✓

**2. Placeholder scan：** 无 TBD/TODO。「按 PRAGMA table_info 补齐」「按实际类型调整」是执行时遇 schema/类型不符的容错指引，已给出具体定位方法，非占位。

**3. Type consistency：**
- `getRecentConceptGraph(sinceMs, maxNodes)` → handler `getRecentConceptGraph(sinceMs, ...)` ✓
- `getRecentEntityGraph(sinceMs, maxNodes)` → handler 一致 ✓
- `buildRecentGraph(days, maxNodes)` → handler `buildRecentGraph(sinceDays, ...)` ✓
- handler 传参：concept/cross 用 `sinceDays`→`sinceMs`（后端算），paper 直接传 `days`。**注意**：Task 3 handler 传 `payload.sinceDays` 给 `buildRecentGraph(payload.sinceDays, ...)`，签名第一个参数是 `days`（天），与 concept/cross 的 `sinceMs`（毫秒）不同——这是有意的（paper 内部用 `Zotero.Search` 的 "N days ago" 字符串），**执行时勿混淆**。

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-07-10-hub-graph-recent-nodes.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — 每个 Task 派新 subagent，Task 间审核。subagent 写实现 + `npx tsc --noEmit`，**集成测试 `.spec.js` 留主对话跑**（文件锁约束）。

**2. Inline Execution** — 本会话按 executing-plans 批量执行 + checkpoint 审核。

**Which approach?**

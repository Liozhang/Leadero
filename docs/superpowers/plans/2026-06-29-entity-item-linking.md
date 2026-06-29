# Entity-Item Linking + Collection Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Link domain entities to Zotero items, ensure research/domain collections are properly named (no prefixes), and close the deep-research → domain-following gap so items and entities transfer correctly.

**Architecture:** Expose `relatedItemIds` on entity tools so AI can link entities to Zotero items during research. Auto-add imported items to the correct collection during research. Create a Zotero collection per domain. When research transitions to domain following, reparent the research collection under the domain collection and migrate entities.

**Tech Stack:** TypeScript, Zotero API (Items, Collections), SQLite (leadero_domains / leadero_domain_entities)

---

## Task 1: Remove `Research:` prefix from research collection naming

**Files:**
- Modify: `src/core/pipeline/presets/research-task.ts:764-765`

- [ ] **Step 1: Edit collection name**

In `beforePipeline` (line 764-765), change:

```typescript
// Before:
collection.name = `Research: ${collectionTitle}`;

// After:
collection.name = collectionTitle;
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```
chore: remove Research: prefix from collection naming
```

---

## Task 2: Add `collection_id` to `leadero_domains` table

**Files:**
- Modify: `src/core/discovery/DomainSchema.ts` (schema migration in `initialize()`)

- [ ] **Step 1: Add migration block**

After the existing `v3` block (around line 208), add a `v4` migration:

```typescript
// ── v4: collection_id on leadero_domains ──
if (currentVersion < 4) {
  const cols = await Zotero.DB.queryAsync(
    "PRAGMA table_info(leadero_domains)"
  );
  const colNames = new Set((cols as any[]).map((c: any) => c.name));
  if (!colNames.has("collection_id")) {
    await Zotero.DB.queryAsync(
      "ALTER TABLE leadero_domains ADD COLUMN collection_id INTEGER"
    );
  }
  const { invalidateTableColumnsCache } = await import('./DomainEntityStore');
  invalidateTableColumnsCache('leadero_domains');
}
```

- [ ] **Step 2: Bump `SCHEMA_VERSION`**

Change `const SCHEMA_VERSION = 3;` (line 13) to `const SCHEMA_VERSION = 4;`

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```
feat(discovery): add collection_id column to leadero_domains
```

---

## Task 3: Create Zotero collection when domain is created

**Files:**
- Modify: `src/core/discovery/DomainEntityStore.ts:166-179` (`createDomain` method)
- Modify: `src/core/discovery/DomainEntityStore.ts:215-223` (`deleteDomain` method)

- [ ] **Step 1: Update `createDomain` to create a Zotero collection**

In `createDomain()` (line 166), after the INSERT (line 177), add collection creation:

```typescript
async createDomain(payload: CreateDomainPayload & { config?: string }): Promise<ResearchDomain> {
  const id = generateDomainId();
  const now = Date.now();
  const keywords = JSON.stringify(payload.seedKeywords || []);
  const paperIds = JSON.stringify(payload.seedPaperIds || []);
  const config = payload.config || '{}';

  await Zotero.DB.queryAsync(
    `INSERT INTO leadero_domains (id, name, seed_keywords, seed_paper_ids, scope, status, config, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
    [id, payload.name, keywords, paperIds, payload.scope || '', config, now, now],
  );

  // Create Zotero collection for this domain (name = domain name, no prefix)
  let collectionId: number | undefined;
  try {
    const col = new Zotero.Collection();
    col.name = payload.name;
    await col.saveTx();
    collectionId = col.id;
    await Zotero.DB.queryAsync(
      `UPDATE leadero_domains SET collection_id = ? WHERE id = ?`,
      [collectionId, id],
    );
  } catch (e) {
    Zotero.debug(`[Leadero] createDomain: collection creation failed: ${e}`);
  }

  return (await this.getDomain(id))!;
}
```

- [ ] **Step 2: Update `deleteDomain` to detach child collections before erasing**

> **IMPORTANT:** `Zotero.Collection.eraseTx()` cascade-deletes all child collections. If a research collection was reparented under the domain collection (via addToFollowing), erasing the domain collection would destroy the research collection structure. We must detach child collections first.

In `deleteDomain()` (line 215), before the DELETE queries:

```typescript
async deleteDomain(id: string): Promise<void> {
  if (!id) throw new Error('deleteDomain: id is required');

  // Clean up Zotero collection — detach children first to prevent cascade-delete
  try {
    const domain = await this.getDomain(id);
    if (domain?.collection_id) {
      const col = Zotero.Collections.get(domain.collection_id);
      if (col) {
        // Reparent any child collections to root before erasing
        const descendents = col.getDescendents(false, 'collection', true);
        for (const d of descendents) {
          if (d.type === 'collection') {
            const child = Zotero.Collections.get(d.id);
            if (child) {
              child.parentID = null;
              await child.saveTx();
            }
          }
        }
        await col.eraseTx();
      }
    }
  } catch (e) {
    Zotero.debug(`[Leadero] deleteDomain: collection cleanup failed: ${e}`);
  }

  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_domain_activities WHERE domain_id = ?`, [id]);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_entity_relations WHERE domain_id = ?`, [id]);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_domain_entities WHERE domain_id = ?`, [id]);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_domains WHERE id = ?`, [id]);
  });
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```
feat(discovery): create Zotero collection on domain create/delete
```

---

## Task 4: Expose `relatedItemIds` on entity tools

**Files:**
- Modify: `src/core/tool/builtin/definitions/discovery.ts:77-132` (`discover-add-entity` params)
- Modify: `src/core/tool/builtin/definitions/discovery.ts:283-320` (`discover-update-entity` params)
- Modify: `src/core/tool/builtin/handlers/discovery.ts:89-141` (`discoverAddEntity` handler)
- Modify: `src/core/tool/builtin/handlers/discovery.ts:242-264` (`discoverUpdateEntity` handler)

- [ ] **Step 1: Add `relatedItemIds` param to `discover-add-entity` definition**

In the `parameters` array (after `aliases`, around line 131), add:

```typescript
{
  name: "relatedItemIds",
  type: "array",
  description: "Zotero item IDs in the user's library related to this entity (e.g., papers by a researcher, issues of a journal)",
  required: false,
  items: { type: "number" },
},
```

- [ ] **Step 2: Add `relatedItemIds` param to `discover-update-entity` definition**

In the `parameters` array (after `isInLibrary`, around line 319), add:

```typescript
{
  name: "relatedItemIds",
  type: "array",
  description: "Updated Zotero item IDs related to this entity (replaces the existing list)",
  required: false,
  items: { type: "number" },
},
```

- [ ] **Step 3: Update `discoverAddEntity` handler to use provided IDs**

In `src/core/tool/builtin/handlers/discovery.ts` line 125, change:

```typescript
// Before:
relatedItemIds: [],

// After:
relatedItemIds: args.relatedItemIds ?? [],
```

Also add `relatedItemIds` to the handler's args type (line 98):

```typescript
async discoverAddEntity(args: {
  domainId: string;
  entityType: EntityType;
  name: string;
  description: string;
  metadata?: Record<string, any>;
  confidence?: number;
  sourceUrls?: string[];
  aliases?: string[];
  relatedItemIds?: number[];   // ← add this
}): Promise<{ success: boolean; entity?: any; error?: string }> {
```

- [ ] **Step 4: Update `discoverUpdateEntity` handler to patch `related_item_ids`**

In `discoverUpdateEntity` handler (line 242), add `relatedItemIds` to args type and handler logic:

```typescript
async discoverUpdateEntity(args: {
  entityId: number;
  description?: string;
  metadata?: Record<string, any>;
  confidence?: number;
  relevanceScore?: number;
  isInLibrary?: boolean;
  relatedItemIds?: number[];   // ← add this
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { default: store } = await import("../../../discovery/DomainEntityStore");
    const patch: any = {};
    if (args.description !== undefined) patch.description = args.description;
    if (args.metadata !== undefined) patch.metadata = JSON.stringify(args.metadata);
    if (args.confidence !== undefined) patch.confidence = args.confidence;
    if (args.relevanceScore !== undefined) patch.relevance_score = args.relevanceScore;
    if (args.isInLibrary !== undefined) patch.is_in_library = args.isInLibrary ? 1 : 0;
    if (args.relatedItemIds !== undefined) patch.related_item_ids = JSON.stringify(args.relatedItemIds);  // ← add this

    await store.updateEntity(args.entityId, patch);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message || String(e) };
  }
},
```

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 6: Commit**

```
feat(discovery): expose relatedItemIds on entity add/update tools
```

---

## Task 5: Auto-add `import-article` results to research collection

**Files:**
- Modify: `src/core/pipeline/presets/research-task.ts:202-224` (`onToolResult` import-article block)

- [ ] **Step 1: Add collection assignment in `onToolResult`**

> **IMPORTANT:** import-article returns `{ total, succeeded, failed, results: [{ itemId, ... }] }`. The `itemId` is inside the `results` array, NOT at the top level. Existing code at line 205 (`parsed?.itemId`) has this same bug — our new code must iterate `parsed.results` correctly.

In the `import-article` result handling block (around line 202), add a new block **before** the existing CitationNetwork block:

```typescript
// Auto-add imported items to research output collection
if (toolName === 'import-article') {
  try {
    const parsed = JSON.parse(text);
    const itemIds: number[] = (parsed?.results || [])
      .filter((r: any) => r.success && r.itemId)
      .map((r: any) => r.itemId);
    const outputColId = state.mutable._adapterConfig?.outputCollectionId;
    if (outputColId && itemIds.length > 0) {
      try {
        const col = Zotero.Collections.get(outputColId);
        if (col) {
          await col.addItems(itemIds);
        }
      } catch { /* best effort */ }
    }
  } catch { /* skip */ }
}
```

> **Note:** Insert this as a new `if` block immediately before the existing CitationNetwork `if (toolName === 'import-article')` block (line 202). Do NOT modify the existing CitationNetwork or BrainTriggers logic.

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```
feat(research): auto-add imported items to research collection
```

---

## Task 6: Add entity linking guidance to research prompts

**Files:**
- Modify: `src/core/research/prompts.ts:59-63` (evidence archiving section)
- Modify: `src/core/research/prompts.ts:82-86` (`EVIDENCE_ARCHIVING_NOTE`)

- [ ] **Step 1: Update main research prompt's evidence archiving section**

In the main research system prompt (line 59-63), replace the evidence archiving bullet:

```typescript
// Before:
- Your tool results (PDF text, webpage content, academic search results) are automatically archived to Zotero notes (prefixed with [Evidence] or [Search])

// After:
- Your tool results (PDF text, webpage content, academic search results) are automatically archived to Zotero notes
- When creating or updating entities, if you know the corresponding Zotero item IDs (from PDF reading input, import-article results, or check-entities-in-library), pass them via relatedItemIds to link entities to library items
```

- [ ] **Step 2: Update `EVIDENCE_ARCHIVING_NOTE`**

In `EVIDENCE_ARCHIVING_NOTE` (line 82-86), add a bullet:

```typescript
export const EVIDENCE_ARCHIVING_NOTE = `### Evidence Archiving
- Your tool results (PDF text, webpage content, academic search results) are automatically archived to Zotero notes
- These archived notes persist in Zotero regardless of conversation length
- When you need evidence details, use get-item-notes to read the archived notes by note ID
- Do NOT worry about context limits — your materials are safely stored
- When you create entities, pass relatedItemIds for any Zotero items you know are related (from import-article results, PDF item IDs, or check-entities-in-library results)`;
```

- [ ] **Step 3: Commit**

```
feat(prompts): guide AI to link entities with Zotero items
```

---

## Task 7: Wire addToFollowing to reparent collection and migrate entities

**Files:**
- Modify: `src/ui/research/ResearchWindowBridge.ts:274-319` (`addToFollowing` handler)

- [ ] **Step 1: Update `addToFollowing` to reparent research collection under domain collection**

In the `addToFollowing` handler (line 274-319), after `const domain = await store.createDomain(...)` (line 287), add:

```typescript
case 'research.addToFollowing': {
  const sessionId = payload?.sessionId;
  if (!sessionId) { error = 'sessionId is required'; break; }
  try {
    const { default: store } = await import('../../core/discovery/DomainEntityStore');
    const topicName = payload?.topicName || `Research ${sessionId.slice(0, 8)}`;
    const keywords = payload?.keywords || [];
    const field = payload?.field || '';
    const scope = field ? field : '';
    const domain = await store.createDomain({
      name: topicName,
      seedKeywords: keywords,
      scope,
    });

    // ── NEW: Reparent research collection under domain collection ──
    if (domain.collection_id && payload?.researchCollectionId) {
      try {
        const researchCol = Zotero.Collections.get(payload.researchCollectionId);
        if (researchCol) {
          researchCol.parentID = domain.collection_id;
          await researchCol.saveTx();
        }
      } catch (e) {
        Zotero.debug(`[Leadero] addToFollowing: reparent collection failed: ${e}`);
      }
    }

    // Persist domainId back to session config so it survives refresh
    const engine = await getEngine();
    const session = await engine.getSession(sessionId);
    if (session?.config) {
      const { default: MemoryStore } = await import('../../core/memory/MemoryStore');
      const updatedConfig = { ...session.config, addedToDomainId: domain.id };
      await MemoryStore.create({
        id: `pipeline-${sessionId}`,
        soulId: 'pipeline-sessions',
        tier: 'facts',
        key: 'session',
        content: JSON.stringify({ ...session, config: updatedConfig }),
        timestamp: Date.now(),
      });
    }

    // Show Zotero progressWindow notification
    const api = buildLeaderoAPI();
    const headline = topicName;
    const body = api.locale.getString('research-add-to-following-success');
    const pw = (Zotero as any).getMainWindow?.()?.document?.defaultView;
    if (pw) {
      (pw as any).Zotero?.progressWindow?.({
        closeOnClick: true,
        headline,
        body,
      });
    }
    result = { success: true, domainId: domain.id };
  } catch (err: any) {
    error = err?.message || String(err);
  }
  break;
}
```

- [ ] **Step 2: Fix `ResearchWindowBridge.listSessions` field mapping**

> **BUG:** `listSessions` doesn't map `outputCollectionId` → `researchCollectionId`, so the frontend's `session.researchCollectionId` is always undefined. `DiscoveryWindowBridge.ts:428` does this correctly — we match that pattern.

In `src/ui/research/ResearchWindowBridge.ts`, find the `research.listSessions` handler and add the field mapping:

```typescript
result = (sessions as any[]).map((s: any) => ({
  ...s,
  researchCollectionId: s.outputCollectionId,  // ← add this line
}));
```

- [ ] **Step 3: Pass `researchCollectionId` from UI**

In `src/react/components/Research/CompletedResearchView.tsx` (around line 53-70), the `handleAddToFollowing` call needs to include `researchCollectionId`:

```typescript
const handleAddToFollowing = async () => {
  setAddToFollowingState('pending');
  try {
    await researchRequest('research.addToFollowing', {
      sessionId: session.sessionId,
      topicName: session.topicName,
      keywords: session.keywords,
      field: session.field,
      researchCollectionId: session.researchCollectionId,  // ← add this line
    });
    setAddToFollowingState('success');
  } catch (e: any) {
    // ... existing error handling
  }
};
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 5: Commit**

```
feat(research): reparent collection under domain on addToFollowing
```

---

## Verification

1. **Research collection naming**: Start a deep research session → verify Zotero collection is created with just the topic name (no `Research:` prefix)
2. **Domain collection creation**: Create a domain → verify a Zotero collection appears with the domain name (no prefix)
3. **Entity-item linking**: During deep research, when AI creates entities with `relatedItemIds`, verify `leadero_domain_entities.related_item_ids` is populated
4. **Imported items in collection**: During research, import an article via `import-article` → verify it appears in the research collection
5. **AddToFollowing**: Complete a research session, click "Add to Following" → verify the research collection becomes a child of the domain collection
6. **Domain deletion**: Delete a domain → verify both the SQLite records and Zotero collection are cleaned up
7. **Type check**: `npx tsc --noEmit` passes with no errors

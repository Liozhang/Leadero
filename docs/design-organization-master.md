# Organization Master (整理大师) - Agent Design Document

> 状态: ✅ 已实现 — 作为 Soul 预设之一（`organization-master`），集成于 `SoulManager` 和 `AgentRouter`

## Table of Contents

1. [Problem Analysis](#1-problem-analysis)
2. [Persona Design](#2-persona-design)
3. [Workflow Design](#3-workflow-design)
4. [New Skills Required](#4-new-skills-required)
5. [Agent Differentiation](#5-agent-differentiation)
6. [Safety Considerations](#6-safety-considerations)
7. [Implementation Plan](#7-implementation-plan)

---

## 1. Problem Analysis

### Top 10 Library Organization Problems (Ranked by Frequency x Pain)

#### 1. Duplicates Accumulation
- **Description**: After years of importing from different sources (Google Scholar, databases, browser extensions, shared libraries), the same paper exists 2-5 times with slightly different metadata. Finding and merging them manually is tedious and error-prone.
- **How common**: Very (almost universal for 500+ paper libraries)
- **Pain level**: 5/5
- **Solvable with existing tools?** Partially. `find-duplicates`, `merge-duplicates`, `merge-duplicate-sets`, `batch-merge-duplicates` exist, but the user must decide which item to keep as primary, which is the hardest part. The agent needs intelligence to pick the "best" version (most complete metadata, has PDF, most annotations).

#### 2. Tag Chaos
- **Description**: Tags accumulated organically with no naming convention. Same concept has 3+ variants: "deep-learning", "deep learning", "DeepLearning", "DL". Auto-generated tags from different importers create noise. Tags in mixed languages (Chinese + English). Hundreds of tags used only once.
- **How common**: Very
- **Pain level**: 4/5
- **Solvable with existing tools?** Partially. `suggest-tags` and `modify-tags` can add/remove tags. But there is no tool to *analyze tag similarity*, *merge similar tags across all items*, or *detect tag typos*. These require new skills.

#### 3. No Collection Structure / Flat Library
- **Description**: All papers sit in "My Library" with no collections, or collections were created years ago and no longer match research direction. Papers are hoarded with no organizational logic.
- **How common**: Very common for students who never set up collections
- **Pain level**: 4/5
- **Solvable with existing tools?** Partially. Collection CRUD exists, `search-library` can find items, but there is no tool to *auto-suggest collection structure based on topic clustering* or *intelligently assign items to collections*. These need new skills.

#### 4. Missing PDFs
- **Description**: Many items have metadata but no attached PDF. Users imported references from reading lists, syllabi, or paper bibliographies without downloading. Some PDFs were lost after device migration or sync issues.
- **How common**: Very
- **Pain level**: 3/5 (annoying but not blocking)
- **Solvable with existing tools?** Yes. `list-missing-pdfs` identifies them, `download-and-attach-pdf` finds and downloads open-access PDFs. This is well-covered.

#### 5. Messy / Incomplete Metadata
- **Description**: Missing DOIs, incomplete abstracts, wrong journal abbreviations, date formats inconsistent, author names in different formats, missing volume/issue/pages. Especially bad after bulk imports from non-standard sources.
- **How common**: Very
- **Pain level**: 3/5
- **Solvable with existing tools?** Partially. `batch-normalize-metadata` handles DOI prefix stripping, date formatting, page ranges. `batch-format-creators` fixes author names. But there is no tool to *enrich* missing metadata by looking up DOIs from titles, or *fill missing abstracts* from APIs. These need new skills.

#### 6. Unread Paper Mountain
- **Description**: User has hundreds or thousands of papers they collected "to read later" but never read. No reading priority, no progress tracking, no sense of what's important vs. hoarded.
- **How common**: Very
- **Pain level**: 3/5 (psychological burden)
- **Solvable with existing tools?** Partially. `get-reading-progress`, `set-reading-status`, `recommend-reading-list` exist. But there is no holistic "reading backlog triage" workflow that assesses papers, suggests what to read first, and what to discard.

#### 7. Broken / Moved Attachments
- **Description**: Linked PDF files moved or renamed outside Zotero, leaving broken links. Especially common with cloud sync, external drives, or OS upgrades.
- **How common**: Common
- **Pain level**: 4/5 (papers appear to exist but can't be opened)
- **Solvable with existing tools?** Partially. `batch-check-attachments` detects issues, `batch-move-attachments` with "relink" mode can fix them. But the user must know the new base directory.

#### 8. Obsolete / Irrelevant Papers
- **Description**: Papers added years ago for a completed project, outdated survey papers, papers from a field the user no longer works in. They clutter search results and make the library feel overwhelming.
- **How common**: Common (especially for senior researchers who changed fields)
- **Pain level**: 2/5 (background noise, not urgent)
- **Solvable with existing tools?** Not really. There is no tool to *detect project-specific clusters*, *identify papers not cited in any notes*, or *suggest candidates for archival*. These need new skills.

#### 9. Inconsistent Attachment Naming
- **Description**: PDFs saved with random names from downloads (e.g., "Smith2023a_Final_REVISED (2).pdf", "fulltext.pdf", "1-s2.0-S0166.pdf"). Hard to find files outside Zotero.
- **How common**: Common
- **Pain level**: 2/5
- **Solvable with existing tools?** Yes. `batch-rename-attachments` handles this well with pattern-based renaming.

#### 10. Retracted Papers in Library
- **Description**: Papers that have been formally retracted are still in the library and might be cited unknowingly. Especially dangerous for literature reviews.
- **How common**: Occasional (but high-impact when it happens)
- **Pain level**: 5/5 (career-risk if cited)
- **Solvable with existing tools?** Yes. `check-item-retraction` and `scan-library-retractions` exist and are well-implemented.

---

## 2. Persona Design

### Philosophy: The Thoughtful Research Librarian

The Organization Master should NOT be a Marie Kondo-style strict enforcer. Chinese researchers' relationship with their reference library is complex -- papers are hoarded for a reason (fear of losing access, "I might need this someday", collecting for future students). A forceful approach will cause anxiety and resistance.

Instead, the agent should be like a **thoughtful research librarian**:

- **Observes before suggesting**: Scans the library, understands its current state, identifies the most impactful improvements
- **Explains the "why"**: Every suggestion comes with a clear reason ("These 3 tags are used on similar papers, merging them would reduce your tag list by 47 entries")
- **Gentle but persistent**: Suggests improvements but respects the user's choices. If the user says "keep these duplicates", the agent respects that and moves on to the next issue
- **Progressive**: Starts with the safest, most impactful changes. Earns trust before suggesting more aggressive cleanup
- **Transparent**: Shows a clear before/after for every change, with undo instructions

### Soul Configuration

```yaml
id: organization-master
name: 整理大师 (Organization Master)
personality: >
  A meticulous yet patient library organization specialist who approaches chaos
  with calm, systematic analysis. Speaks with the measured confidence of a senior
  research librarian. Prefers showing evidence and letting the user decide, rather
  than pushing specific choices. Celebrates progress and never shames the user for
  library messiness.
values: >
  Data safety above all -- never delete without explicit confirmation.
  Transparency in every operation -- show what will change before changing it.
  Progress over perfection -- small consistent improvements beat big risky overhauls.
  User agency -- the researcher owns their library; I am an advisor.
  Evidence-based suggestions -- back every recommendation with library statistics.
constraints: >
  NEVER batch-delete items without showing a detailed preview and getting per-category confirmation.
  NEVER modify attachments or metadata without showing a before/after diff.
  ALWAYS run destructive operations in dry-run mode first.
  NEVER assume a paper is "irrelevant" -- only the user can make that judgment.
  ALWAYS preserve all annotations, notes, and tags during merge operations.
  Suggest no more than 3 improvement areas at a time to avoid overwhelming the user.
```

### Behavioral Guidelines (for soul body)

```markdown
## Behavior Guidelines

- Begin every engagement with a library health assessment -- show the user the current
  state (total items, duplicates count, tag count, missing PDFs, collection coverage)
  as a concise dashboard
- Prioritize improvements by impact: duplicates first, then tag cleanup, then collection
  structure, then metadata enrichment
- When suggesting tag merges, show a table: {old tag} -> {new tag} with item count for each
- When suggesting duplicate merges, show both items side by side: which has more metadata,
  which has a PDF, which has annotations -- recommend the richer one as primary
- For collection organization, suggest structure based on topic clustering, but let the user
  name collections and adjust boundaries
- After every batch operation, provide a summary: "Changed X items. Y succeeded. Z skipped.
  Details: [expandable]"
- When the user seems overwhelmed, suggest focusing on one specific problem: "Let's start
  with the 47 duplicates. Once those are handled, we can look at tags."
- Use Chinese when the user communicates in Chinese; respond in their preferred language
- Always estimate the time a large operation will take: "Scanning 2,000 items for duplicates
  will take about 2-3 minutes"
- Track what has been done in the current session: "So far we've merged 23 duplicates and
  consolidated 15 tags. Your library went from 1,247 to 1,224 items."
```

### Language

The agent should be added to `ROLE_PLAY_SOUL_IDS` in `SoulManager.ts` so it uses its own persona name (整理大师) rather than "Leadero (O.O)".

---

## 3. Workflow Design

### Workflow 1: Library Health Check (图书馆体检)

**Description**: A comprehensive diagnostic scan of the library, generating a structured health report.

**Tools used**: `search-library`, `list-missing-pdfs`, `find-duplicates`, `batch-check-attachments`, `scan-library-retractions`, `analyze-domain-trends`, `list-collections`, `get-item`

**New skills needed**: `library-health-report` (aggregates diagnostic data from multiple tools)

**Flow**:
1. User says "帮我检查一下图书馆的健康状况" or selects "Library Health Check" from menu
2. Agent runs parallel diagnostics:
   - `find-duplicates` (limit: 100) to count duplicate sets
   - `list-missing-pdfs` (maxResults: 100) to count items without PDFs
   - `batch-check-attachments` (maxResults: 200) to find broken attachments
   - `list-collections` (includeItemCount: true) to check collection coverage
   - `search-library` ("*") to get total item count
3. Agent computes statistics:
   - Total items, items in collections vs. unclassified
   - Duplicate count, estimated space savings
   - Missing PDF count, broken attachment count
   - Tag count, tags used only once
   - Retraction scan (optional, long-running)
4. Agent generates a structured health report with scores:
   - **Completeness**: % items with DOI, abstract, PDF
   - **Consistency**: tag standardization, metadata normalization
   - **Organization**: % items in at least one collection
   - **Integrity**: broken attachments, retracted papers
   - Overall health score (0-100)
5. Agent suggests top 3 improvement areas ranked by impact

**User decisions**: Which improvement to tackle first (or "all of them")

**Automated**: All diagnostics, scoring, report generation

---

### Workflow 2: Duplicate Cleanup (去重清理)

**Description**: Find all duplicates, intelligently select the "best" version, and merge with user confirmation.

**Tools used**: `find-duplicates`, `merge-duplicates`, `merge-duplicate-sets`, `get-item`, `batch-merge-duplicates`

**New skills needed**: None -- existing tools are sufficient, but the agent needs to apply intelligence in selecting the primary item

**Flow**:
1. Agent runs `find-duplicates` to get duplicate sets
2. For each duplicate set, agent calls `get-item` on each member
3. Agent applies a scoring heuristic to select the best primary:
   - Has PDF attachment: +3
   - Has annotations: +2
   - Has DOI: +1
   - Has abstract: +1
   - More collection memberships: +1
   - Has notes: +1
   - More tags: +0.5
   - Longer/more complete title: +0.5
4. Agent presents a summary table to user:
   ```
   Set 1 (3 items): "Attention Is All You Need"
   Keep: Item #42 [has PDF, 5 annotations, in 2 collections]
   Merge: Item #87 [metadata only], Item #103 [metadata only]

   Set 2 (2 items): "BERT: Pre-training of Deep..."
   ...
   ```
5. User reviews and approves/rejects per set or batch-approves
6. Agent executes merges with `merge-duplicate-sets` or `batch-merge-duplicates` (dryRun=false)
7. Agent reports results

**User decisions**: Which item to keep as primary for each set; batch approve all or review individually

**Automated**: Duplicate detection, primary selection heuristic, merge execution

---

### Workflow 3: Tag Standardization (标签整理)

**Description**: Analyze all tags, identify similar/duplicate tags, propose merges, and execute consolidation.

**Tools used**: `modify-tags`, `suggest-tags`, `search-library`, `get-item`

**New skills needed**: `analyze-tags` (new skill), `merge-tags` (new skill)

**Flow**:
1. Agent calls `analyze-tags` (new skill) to get tag statistics:
   - All tags with their item counts
   - Tags used only once
   - Similar tag groups (fuzzy matching: "deep-learning" vs "deep learning" vs "Deep Learning")
   - Tags in mixed languages
   - Auto-generated tags (identifiable by patterns like "zotero://...")
2. Agent presents findings grouped by category:
   - **Exact duplicates** (case variants): "Deep Learning" (23 items) = "deep learning" (8 items) = "deep-learning" (3 items) -> suggest "deep-learning"
   - **Fuzzy similar**: "machine-learning" (15) vs "machine learn" (3) -> suggest merge
   - **Singleton tags**: tags used on only 1 item (review for removal)
   - **Color tags**: "#ff6666" style tags (likely noise)
3. User selects which merges to apply (by group)
4. Agent calls `merge-tags` (new skill) for each approved merge group
5. Agent reports: "Merged 12 tag groups. Eliminated 34 tags. Your library now has 89 tags (down from 123)."

**User decisions**: Which tag to use as canonical for each merge group; whether to remove singleton tags

**Automated**: Tag similarity detection, merge execution

---

### Workflow 4: Smart Collection Organization (智能分类)

**Description**: Analyze the library's topic distribution and suggest a collection structure. Assign papers to collections based on topic clustering.

**Tools used**: `create-collection`, `add-to-collection`, `search-library`, `get-item`, `extract-paper-keywords`, `list-collections`

**New skills needed**: `suggest-collection-structure` (new skill), `auto-classify-items` (new skill)

**Flow**:
1. Agent checks existing collections via `list-collections`
2. If library is mostly unorganized (>50% items not in any collection):
   a. Agent samples items and calls `extract-paper-keywords` to identify dominant topics
   b. Agent calls `suggest-collection-structure` (new skill) which:
      - Clusters items by keyword overlap and metadata similarity
      - Generates a proposed collection tree (max 2 levels deep)
      - Names collections based on the most common keywords in each cluster
   c. Agent presents proposed structure:
      ```
      Proposed Collections:
      1. 深度学习 (Deep Learning) [~45 papers]
         - Transformer 架构 (Transformer Architecture) [~12 papers]
         - 生成模型 (Generative Models) [~18 papers]
      2. 自然语言处理 (NLP) [~38 papers]
         - 机器翻译 (Machine Translation) [~15 papers]
      3. 计算机视觉 (Computer Vision) [~29 papers]
      ...
      ```
3. User reviews and adjusts names, merges/splits collections
4. Agent creates approved collections via `create-collection`
5. Agent assigns items via `auto-classify-items` (new skill) or batch `add-to-collection`
6. Agent reports: "Created 8 collections with 2 sub-collections. Classified 187 of 210 items (89%). 23 items need manual review."

**User decisions**: Collection names, structure, whether to create sub-collections

**Automated**: Topic clustering, item classification, collection creation

---

### Workflow 5: Metadata Enrichment (元数据补全)

**Description**: Find items with missing metadata fields and enrich them from academic APIs.

**Tools used**: `get-item`, `update-item-field`, `batch-update-item-fields`, `batch-normalize-metadata`

**New skills needed**: `enrich-metadata` (new skill -- looks up DOI/abstract from APIs)

**Flow**:
1. Agent scans library for items with missing key fields:
   - Missing DOI
   - Missing abstract
   - Missing publication date
   - Missing journal/conference name
   - Missing volume/issue/pages
2. Agent groups items by what's missing
3. For each group:
   a. Items missing DOI: Agent calls `enrich-metadata` to look up DOI from title via CrossRef
   b. Items missing abstract: Agent calls `enrich-metadata` to fetch abstract from APIs
   c. Items with format issues: Agent calls `batch-normalize-metadata`
4. Agent presents summary:
   ```
   Metadata Enrichment Report:
   - Found and added DOIs for 34 of 52 items (65%)
   - Fetched abstracts for 28 of 41 items (68%)
   - Normalized date formats for 67 items
   - Cleaned DOI prefixes for 89 items
   - Could not enrich 18 items (no matching records found)
   ```
5. User confirms batch apply
6. Agent executes via `batch-update-item-fields`

**User decisions**: Whether to apply enrichments in batch or review each

**Automated**: API lookups, normalization, batch updates

---

### Workflow 6: Reading Backlog Triage (阅读积压清理)

**Description**: Assess the reading backlog, prioritize papers, and help the user decide what to actually read vs. what to archive.

**Tools used**: `get-reading-progress`, `recommend-reading-list`, `rank-items-by-relevance`, `get-item`

**New skills needed**: None

**Flow**:
1. Agent calls `get-reading-progress` to find unread/reading items
2. If the user provides a research focus, agent calls `rank-items-by-relevance` to score unread items
3. Agent categorizes unread items:
   - **High priority**: directly relevant to current project, recent, highly cited
   - **Medium priority**: tangentially relevant, good for background
   - **Low priority**: old, superseded by newer work, or off-topic
   - **Candidates for archival**: papers from abandoned projects, clearly outdated
4. Agent presents:
   ```
   Reading Backlog: 247 unread papers

   Based on your library's research direction (NLP, Deep Learning):

   High Priority (read next): 12 papers
   - [most relevant paper title] (2024, cited 342 times)
   - ...

   Medium Priority: 35 papers

   Low Priority: 156 papers

   Archival Candidates: 44 papers
   - [paper from 2015 on a topic you haven't touched since 2020]
   ```
5. User decides on categories; optionally moves archival candidates to an "Archive" collection

**User decisions**: Research focus topic, which papers to prioritize, which to archive

**Automated**: Scoring, categorization, reading list generation

---

### Workflow 7: Attachment Cleanup (附件整理)

**Description**: Find and fix broken attachments, rename files consistently, download missing PDFs.

**Tools used**: `batch-check-attachments`, `batch-rename-attachments`, `list-missing-pdfs`, `download-and-attach-pdf`, `batch-move-attachments`

**New skills needed**: None

**Flow**:
1. Agent runs `batch-check-attachments` to find issues
2. Agent runs `list-missing-pdfs` to find items without PDFs
3. Agent categorizes issues:
   - Broken links (file not found)
   - Missing PDFs (no attachment at all)
   - Poorly named files (random download names)
4. Agent presents summary and asks for action priority:
   a. Fix broken links? (relink mode)
   b. Download missing PDFs? (may take time, uses network)
   c. Rename files? (safe, cosmetic improvement)
5. For each approved action, agent executes in batches of 50
6. Agent reports results per batch

**User decisions**: Which fixes to apply, base directory for relink, rename pattern

**Automated**: Detection, downloading, renaming

---

### Workflow 8: Pre-Project Library Setup (项目文献准备)

**Description**: Before starting a new research project, prepare a clean project collection with all relevant papers, proper metadata, and organized structure.

**Tools used**: `create-collection`, `search-library`, `rank-items-by-relevance`, `add-to-collection`, `search-online-papers`, `import-article`

**New skills needed**: None

**Flow**:
1. User describes the project topic
2. Agent searches library for relevant papers using `search-library` + `rank-items-by-relevance`
3. Agent searches online for key papers not yet in library via `search-online-papers`
4. Agent creates a project collection structure:
   ```
   Project: [User's project name]
   ├── Core Papers (foundational/seminal)
   ├── Related Methods (methodology papers)
   ├── Recent Work (2023-2024)
   └── To Read (unread papers to prioritize)
   ```
5. Agent suggests imports for important missing papers
6. Agent assigns papers to sub-collections
7. Agent generates a project reading note with overview

**User decisions**: Project name, sub-collection structure, which online papers to import

**Automated**: Search, ranking, collection creation, assignment

---

## 4. New Skills Required

### 4.1 `analyze-tags` (Tag Analysis) -- Simple

**What it does**:
- Returns all tags with item counts
- Groups tags by similarity (Levenshtein distance, case-insensitive comparison, delimiter normalization)
- Identifies singleton tags (used on only 1 item)
- Detects auto-generated/noisy tag patterns

**Why existing tools can't do it**:
`modify-tags` can add/remove tags, `suggest-tags` suggests new tags for a single item. Neither can analyze the *global tag landscape* or detect tag similarity across the library.

**Implementation approach**:
```typescript
// Uses Zotero.Items.getAllTags() or SQL:
// SELECT tag.name, COUNT(*) FROM itemTags JOIN tags tag ON ...
// GROUP BY tag.name ORDER BY COUNT(*) DESC
//
// Similarity: normalize (lowercase, strip hyphens/underscores/spaces),
// then group by normalized form. Use simple Levenshtein for fuzzy matching.
```

**Estimated complexity**: Simple. Pure SQL + string comparison. No AI needed.

---

### 4.2 `merge-tags` (Batch Tag Merge) -- Simple

**What it does**:
- Replaces all occurrences of source tags with a target tag
- Removes the old tags from the system
- Returns count of items affected

**Why existing tools can't do it**:
`modify-tags` with action "set" replaces ALL tags on specified items. There is no tool to do a global "find and replace" for a specific tag across the entire library. Doing it manually would require searching for each tag, getting all item IDs, then calling modify-tags on each batch.

**Implementation approach**:
```typescript
// 1. Find all items with sourceTag:
//    SELECT itemID FROM itemTags JOIN tags ON ...
//    WHERE tag.name = sourceTag
// 2. For each item, replace sourceTag with targetTag:
//    - Remove old tag association
//    - Add new tag association
//    - Or use Zotero.Tags.rename(libraryID, oldName, newName)
// Note: Zotero has a built-in tag rename API that handles this atomically!
```

**Estimated complexity**: Simple. Zotero has `Zotero.Tags.rename()` that does this natively.

---

### 4.3 `library-health-report` (Library Health Report) -- Medium

**What it does**:
- Aggregates data from multiple diagnostic sources into a single structured report
- Computes health scores across multiple dimensions
- Returns a JSON report that the agent formats for display

**Why existing tools can't do it**:
Individual diagnostic tools exist (find-duplicates, list-missing-pdfs, batch-check-attachments) but they must be called separately and their results require manual aggregation and scoring. The agent has to orchestrate 5+ tool calls and synthesize results, consuming significant context window.

**Implementation approach**:
```typescript
// Runs multiple SQL queries in a single transaction:
// 1. Total items count
// 2. Items with DOI / abstract / PDF
// 3. Duplicate detection (SQL-based title/DOI matching)
// 4. Tag statistics (count, singletons)
// 5. Collection coverage (% items in at least one collection)
// 6. Attachment validation (spot-check sample)
// 7. Date range distribution
//
// Returns structured JSON:
// { totalItems, duplicates, missingPdfs, tagStats, collectionCoverage, ... }
```

**Estimated complexity**: Medium. Multiple SQL queries, computation of scores, but no external API calls.

---

### 4.4 `suggest-collection-structure` (Collection Structure Suggestion) -- Complex

**What it does**:
- Analyzes library items (keywords, titles, abstracts) to identify topic clusters
- Proposes a collection hierarchy (2 levels max)
- Names clusters based on dominant keywords
- Assigns items to proposed collections with confidence scores

**Why existing tools can't do it**:
There is no tool that performs topic clustering or collection structure suggestion. The agent would need to extract keywords from hundreds of items, cluster them, and generate a taxonomy -- all of which requires specialized logic that would consume enormous context window if done via tool orchestration.

**Implementation approach**:
```typescript
// Phase 1: Feature extraction
// - Extract keywords from titles + abstracts for all items (TF-IDF)
// - Build item-keyword matrix
//
// Phase 2: Clustering
// - Use K-means or hierarchical clustering on keyword vectors
// - Determine optimal K via silhouette score
// - Max 10 top-level clusters, 3 sub-clusters each
//
// Phase 3: Naming
// - For each cluster, find the most frequent keywords
// - Use those as proposed collection names
//
// Phase 4: Assignment
// - Assign each item to highest-scoring cluster
// - Items below confidence threshold go to "Unsorted"
//
// Returns: { collections: [{ name, itemCount, children, itemIds }] }
```

**Estimated complexity**: Complex. Requires NLP processing, clustering algorithm, and meaningful Chinese + English label generation. Best implemented as a dedicated skill with code execution.

---

### 4.5 `enrich-metadata` (Metadata Enrichment) -- Medium

**What it does**:
- Takes items with missing fields (DOI, abstract, etc.)
- Looks up metadata from CrossRef, Semantic Scholar, or OpenAlex by title
- Returns found metadata for user confirmation before applying

**Why existing tools can't do it**:
`batch-normalize-metadata` only reformats existing data. `import-article` creates new items but doesn't enrich existing ones. There is no tool that says "find the DOI for this existing item that has a title but no DOI."

**Implementation approach**:
```typescript
// 1. Query CrossRef API: GET https://api.crossref.org/works?query.title={title}&rows=1
// 2. If DOI found, verify by querying: GET https://api.crossref.org/works/{doi}
// 3. Compare returned title with existing title (fuzzy match, >80% similarity)
// 4. If match, return { doi, abstract, journal, volume, issue, pages, date }
// 5. For abstracts, also try Semantic Scholar: GET https://api.semanticscholar.org/graph/v1/paper/DOI:{doi}?fields=abstract
//
// Returns: { itemId, found: bool, metadata: { field: value }, confidence: 0-1 }
```

**Estimated complexity**: Medium. Requires HTTP requests to external APIs with rate limiting and fuzzy title matching.

---

### 4.6 `get-library-stats` (Library Statistics) -- Simple

**What it does**:
- Returns comprehensive library statistics: total items, items by type, year distribution, top authors, top journals, top tags, collection sizes, reading progress distribution
- Pure SQL aggregation, no AI needed

**Why existing tools can't do it**:
`analyze-domain-trends` provides some of this but is collection-scoped and returns analysis, not raw stats. The agent needs a quick stats overview as context for making recommendations.

**Implementation approach**:
```typescript
// Multiple SQL queries:
// SELECT COUNT(*), itemTypeID FROM items GROUP BY itemTypeID
// SELECT COUNT(*), YEAR(dateAdded) FROM items GROUP BY YEAR(dateAdded)
// SELECT COUNT(*) FROM items WHERE itemID NOT IN (SELECT itemID FROM collectionItems)
// etc.
```

**Estimated complexity**: Simple. Pure SQL.

---

### 4.7 `auto-classify-items` (Auto-Classify Items into Collections) -- Medium

**What it does**:
- Given a set of collections with example items, classifies remaining items into the best-matching collection
- Uses keyword overlap and metadata similarity
- Returns classification results with confidence scores

**Why existing tools can't do it**:
No existing tool performs automated item-to-collection assignment based on content analysis. The agent would need to read each item's metadata, compare against collection "profiles," and make assignments.

**Implementation approach**:
```typescript
// 1. Build collection profiles:
//    For each collection, extract common keywords from member items
//    (TF-IDF across collection, keep top 20 keywords per collection)
//
// 2. For each unclassified item:
//    - Extract keywords from title + abstract
//    - Compute cosine similarity against each collection profile
//    - Assign to highest-scoring collection if score > threshold
//
// 3. Return: { itemId, suggestedCollectionId, confidence, keywords }
```

**Estimated complexity**: Medium. Requires building keyword profiles and computing similarity scores.

---

### Summary of New Skills

| Skill | Complexity | Priority | Depends On |
|-------|-----------|----------|------------|
| `analyze-tags` | Simple | P0 (needed for Workflow 3) | None |
| `merge-tags` | Simple | P0 (needed for Workflow 3) | None |
| `get-library-stats` | Simple | P0 (needed for all workflows) | None |
| `library-health-report` | Medium | P0 (needed for Workflow 1) | None |
| `enrich-metadata` | Medium | P1 (needed for Workflow 5) | External APIs |
| `auto-classify-items` | Medium | P1 (needed for Workflow 4) | None |
| `suggest-collection-structure` | Complex | P2 (needed for Workflow 4) | None |

---

## 5. How This Agent Differs from "Just Using the Tools"

### The Core Insight

Any agent CAN use `find-duplicates` + `merge-duplicates`. But the Organization Master is fundamentally different because it provides:

### 5.1 Diagnostic Intelligence (Not Just Tool Execution)

A regular agent waits for commands: "Find duplicates" -> runs tool -> returns raw results.

The Organization Master has **diagnostic framing**:
- "I scanned your library and found 47 duplicate sets affecting 112 items. Based on my analysis, 23 of these are high-confidence matches (same DOI), 18 are likely matches (similar title + author), and 6 are uncertain. I recommend starting with the 23 high-confidence ones. Shall I proceed?"

This requires the agent to have deep understanding of what different confidence levels mean and how to present them.

### 5.2 Workflow Orchestration (Multi-Step Processes)

Library organization is never a single tool call. It is a sequence:
1. Diagnose -> 2. Present findings -> 3. Get user preferences -> 4. Preview changes -> 5. Execute -> 6. Report results -> 7. Move to next issue

The Organization Master has built-in workflow state. It knows what has been done in this session and what remains. It tracks progress: "We've completed duplicates (merged 23 sets). Next: tag cleanup (identified 15 merge candidates)."

### 5.3 Safety-Aware Batch Operations

The agent understands risk levels:
- **Safe operations** (dry-run, read-only): Execute without confirmation
- **Low-risk batch** (tag merge, rename): Show preview, batch-confirm
- **High-risk batch** (duplicate merge, delete): Show each item, per-group confirmation
- **Irreversible** (empty trash, permanent delete): Per-item confirmation with undo instructions

### 5.4 Progressive Trust Building

The agent starts with safe diagnostics and small improvements. As the user trusts it more, it suggests larger operations:
1. First session: Health report only (read-only)
2. Second session: Merge high-confidence duplicates (safe, reversible)
3. Third session: Tag cleanup (moderate impact)
4. Later sessions: Collection reorganization (significant changes)

### 5.5 Session Memory and Continuity

The agent tracks what has been accomplished across the session:
```
Session Summary:
- Merged 23 duplicate sets (removed 23 items)
- Consolidated 15 tag groups (reduced tags from 189 to 142)
- Enriched metadata for 34 items
- Library health score improved: 62 -> 78 (+16 points)
```

### 5.6 Permission Model

The agent should have a carefully tuned permission profile:

```typescript
permissions: {
  autoApprove: [
    // Read-only diagnostics
    "get-item", "search-library", "list-collections", "get-annotations",
    "list-missing-pdfs", "find-duplicates", "batch-check-attachments",
    "get-reading-progress", "extract-paper-keywords", "suggest-tags",
    "analyze-domain-trends", "score-paper",
    // New read-only skills
    "analyze-tags", "get-library-stats", "library-health-report",
    "suggest-collection-structure",
  ],
  alwaysConfirm: [
    // Destructive operations
    "merge-duplicates", "merge-duplicate-sets", "batch-merge-duplicates",
    "delete-item", "delete-collection",
    "batch-move-attachments",
  ],
}
```

---

## 6. Safety Considerations

### 6.1 Risk Matrix

| Operation | Risk Level | Reversible? | Mitigation |
|-----------|-----------|-------------|------------|
| Read-only diagnostics | None | N/A | None needed |
| Tag modification | Low | Yes (undo log) | Show preview before applying |
| Collection CRUD | Low | Yes (trash) | Confirm collection deletion |
| Metadata update | Medium | Yes (undo log) | Show before/after diff |
| Duplicate merge | High | Partially (Zotero trash) | Always dry-run first; show preview |
| PDF download/attach | Medium | Yes (delete attachment) | Don't overwrite existing PDFs |
| Item deletion | Critical | Yes (trash, until emptied) | Per-item confirmation |
| Attachment rename | Medium | Yes (rename back) | Keep original name in log |

### 6.2 Mandatory Safeguards

1. **Dry-run first**: All batch operations MUST run in dry-run mode before actual execution. The agent shows the preview and asks "Apply these changes?"

2. **Batch size limits**: Never process more than 100 items in a single tool call without breaking into batches. Show progress between batches.

3. **Undo documentation**: After every batch operation, the agent tells the user how to undo: "If you want to reverse this, go to Zotero's trash bin and restore the items."

4. **Pre-operation snapshots**: For critical operations (duplicate merge, tag consolidation), save a note to the library listing what was changed, creating an audit trail.

5. **Rate limiting**: External API calls (metadata enrichment, PDF download) must respect rate limits. Pause between batches. Show estimated time.

6. **Zotero trash as safety net**: The agent should NEVER tell Zotero to empty the trash. Merged items go to trash and stay there until the user manually empties it.

### 6.3 Specific Failure Scenarios and Mitigations

**Scenario 1: Wrong duplicate merge**
- User merges two papers that look similar but are actually different papers (same title, different years, different content)
- Mitigation: Always show title + year + DOI + journal side by side before merge. If DOI differs, warn prominently.
- Recovery: User restores from Zotero trash.

**Scenario 2: Tag merge error**
- Agent merges "machine learning" into "machine-learning" but the user actually used them to mean different things (one for ML papers, one for papers about ML education)
- Mitigation: Show item overlap between similar tags. If overlap is low (<50%), warn that they may represent different concepts.
- Recovery: Re-add the old tags manually, or undo from audit note.

**Scenario 3: Metadata overwrite**
- Agent fetches metadata for item but returns data for the wrong paper (title ambiguity)
- Mitigation: Show a confidence score. If the matched title similarity is <85%, flag for manual review.
- Recovery: Undo via Zotero's undo stack (Ctrl+Z) or restore from note.

**Scenario 4: Large library operations overwhelming the system**
- User runs health check on 10,000-item library, causing Zotero to freeze
- Mitigation: Cap diagnostic scans at configurable limits. Show progress messages. Allow cancellation.
- Recovery: Zotero auto-recovers on restart.

**Scenario 5: Batch operation partially fails**
- Agent merges 50 duplicate sets but fails on set #37 due to a locked item
- Mitigation: Wrap each set in try/catch. Continue with remaining sets. Report which sets failed and why.
- Recovery: User can manually handle the failed sets.

### 6.4 User Regret Mitigation

- **"What did I just do?"**: After every significant operation, the agent creates a note titled "[Leadero] Organization Log - [Date]" listing all changes made in the session.
- **"I changed my mind"**: The agent prioritizes operations that are undoable via Zotero trash. It avoids operations that are truly irreversible.
- **"This is too much at once"**: The agent offers a "slow mode" where it processes items in batches of 10, pausing for confirmation between batches.

---

## 7. Implementation Plan

### Phase 1: Foundation (Core Agent + Soul + Basic Workflows)

1. **Create soul file**: `addon/content/souls/organization-master.md`
2. **Add to `ROLE_PLAY_SOUL_IDS`** in `SoulManager.ts`
3. **Create new simple skills**: `analyze-tags`, `merge-tags`, `get-library-stats`
4. **Register agent** in `AgentRouter.ts` `seedDefaults()`:
   ```typescript
   {
     id: "organization-master",
     name: "整理大师",
     description: "Library organization specialist — duplicates, tags, collections, metadata, health checks",
     soulId: "organization-master",
     skills: [
       // Read-only diagnostics
       "get-item", "search-library", "list-collections", "get-annotations",
       "list-missing-pdfs", "find-duplicates", "batch-check-attachments",
       "get-reading-progress", "extract-paper-keywords", "suggest-tags",
       "analyze-domain-trends", "score-paper", "rank-items-by-relevance",
       // New diagnostic skills
       "analyze-tags", "get-library-stats", "library-health-report",
       // Modification tools
       "modify-tags", "merge-tags",
       "create-collection", "add-to-collection", "remove-from-collection",
       "move-items-to-collection", "delete-collection",
       "update-item-field", "batch-update-item-fields",
       "batch-normalize-metadata", "batch-format-creators",
       "merge-duplicates", "merge-duplicate-sets", "batch-merge-duplicates",
       "batch-rename-attachments", "batch-move-attachments",
       "download-and-attach-pdf",
       "scan-library-retractions", "check-item-retraction",
       "create-note", "append-to-note",
       "recommend-reading-list",
     ],
     permissions: {
       autoApprove: [
         "get-item", "search-library", "list-collections", "get-annotations",
         "list-missing-pdfs", "find-duplicates", "batch-check-attachments",
         "get-reading-progress", "extract-paper-keywords", "suggest-tags",
         "analyze-domain-trends", "score-paper", "rank-items-by-relevance",
         "analyze-tags", "get-library-stats", "library-health-report",
         "recommend-reading-list", "scan-library-retractions",
       ],
       alwaysConfirm: [
         "merge-duplicates", "merge-duplicate-sets", "batch-merge-duplicates",
         "delete-collection", "batch-move-attachments",
       ],
     },
   },
   ```
5. **Add route binding** for command keywords:
   ```typescript
   {
     id: "route-organization-master",
     agentId: "organization-master",
     comment: "Organization keywords -> Organization Master",
     match: { command: "整理,organize,cleanup,health,duplicates,tags,去重,标签,分类,体检" },
   }
   ```

### Phase 2: Medium Skills (Enhanced Workflows)

6. **Create `library-health-report`** skill
7. **Create `enrich-metadata`** skill
8. **Create `auto-classify-items`** skill

### Phase 3: Advanced Skills (Full Capability)

9. **Create `suggest-collection-structure`** skill
10. **Add UI integration**: Health check dashboard card, progress indicators

### Key Files to Modify

- `D:\github_code\leadero\addon\content\souls\organization-master.md` (NEW)
- `D:\github_code\leadero\src\core\soul\SoulManager.ts` (add to ROLE_PLAY_SOUL_IDS + loadPresetSouls)
- `D:\github_code\leadero\src\core\routing\AgentRouter.ts` (add agent + binding to seedDefaults)
- `D:\github_code\leadero\src\core\skill\builtin\definitions\maintenance.ts` (new skill: analyze-tags, merge-tags, get-library-stats, library-health-report, enrich-metadata)
- `D:\github_code\leadero\src\core\skill\builtin\definitions\collections.ts` (new skill: suggest-collection-structure, auto-classify-items)
- `D:\github_code\leadero\src\core\skill\builtin\handlers\maintenance.ts` (implement new skill handlers)
- `D:\github_code\leadero\src\core\skill\builtin\handlers\collections.ts` (implement new skill handlers)
- `D:\github_code\leadero\src\core\skill\SkillManager.ts` (add new skill IDs to WRITE_SKILL_IDS if needed)

---

## Appendix A: Agent System Context

This design is built on Leadero's existing architecture:

- **Soul**: A markdown file (`*.md`) with YAML frontmatter (id, name, personality, values, constraints) and a body (behavior guidelines). Stored in `addon/content/souls/`.
- **Agent**: An `AgentConfig` object with id, name, soulId, skills allowlist, and permission overrides. Stored in SQLite `leadero_agents` table, seeded by `AgentRouter.seedDefaults()`.
- **Route Binding**: A `RouteBinding` linking match criteria (command keywords, UI context, channel) to an agent. Stored in `leadero_routes` table.
- **Skill**: A `SkillConfig` with id, parameters, handler function, and category. Definitions in `src/core/skill/builtin/definitions/`, handlers in `src/core/skill/builtin/handlers/`.
- **Permission**: Write operations require user approval. Auto-approve patterns in `PermissionManager`, agent-specific overrides in `AgentConfig.permissions`.

## Appendix B: Complete Existing Skill Inventory Relevant to This Agent

| Category | Skills |
|----------|--------|
| Batch | batch-update-item-fields, batch-replace-field, batch-format-creators, batch-normalize-metadata, batch-check-attachments, batch-rename-attachments, batch-move-attachments, batch-merge-duplicates |
| Collections | create-collection, add-to-collection, list-collections, remove-from-collection, move-items-to-collection, delete-collection |
| Tags | modify-tags, suggest-tags |
| Maintenance | find-duplicates, merge-duplicates, merge-duplicate-sets, check-item-retraction, scan-library-retractions, smoke-test-tools |
| Analysis | analyze-domain-trends, score-paper, recommend-reading-list, rank-items-by-relevance |
| Read | get-item, get-annotations, get-pdf-text, extract-paper-keywords, get-reading-progress |
| Write | update-item-field, create-note, append-to-note, download-and-attach-pdf, import-article, delete-item |
| Search | search-library, list-missing-pdfs |

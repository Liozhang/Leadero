import type {
  SkillConfig,
  SkillExecutionResult,
  Skill,
} from "../../types/skill";
import undoStore from "../agent/UndoStore";
import type { AITool, AIToolCall } from "../../types/ai";
import { parseSkillMarkdown, parseSkillDoc, skillFromParsed } from "./SkillParser";

import { executeSkill, SKILL_FEATURE_MAP } from "./builtin/registry";
import { getPref, setPref } from "../../utils/prefs";
import { resolveHomeDir } from "../../utils/path";
import progressTracker from "../progress/ProgressTracker";
import ConfigManager from "../../utils/config/ConfigManager";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import type { AIFeature } from "../../types/config";
import { getString } from "../../utils/locale";
import toolResultCache from "../cache/ToolResultCache";
import {
  translateAndSummarize,
  deepLiteratureReview,
  citationChainAnalysis,
  batchAnnotate,
  paperGapAnalysis,
  autoTagging,
  draftPeerReview,
} from "./builtin/skills";

export class SkillManager {
  private skills: Map<string, SkillConfig> = new Map();
  private skills_docs: Map<string, Skill> = new Map();
  private initialized = false;

  /** Return raw markdown content of a builtin skill, or undefined if not builtin. */
  getBuiltinSkillContent(id: string): string | undefined {
    return SkillManager.BUILTIN_SKILLS.find(s => s.id === id)?.content;
  }

  // Builtin skill content (multi-step workflows)
  private static readonly BUILTIN_SKILLS: Array<{ id: string; content: string }> = [
    { id: "translate-and-summarize", content: translateAndSummarize },
    { id: "deep-literature-review", content: deepLiteratureReview },
    { id: "citation-chain-analysis", content: citationChainAnalysis },
    { id: "batch-annotate", content: batchAnnotate },
    { id: "paper-gap-analysis", content: paperGapAnalysis },
    { id: "auto-tagging", content: autoTagging },
    { id: "draft-peer-review", content: draftPeerReview },
  ];

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Preset skills (addon/content/skills/*.md) are deprecated.
    // They are superseded by builtin skills (registerBuiltinSkills) with identical IDs.
    // The preset markdown files have been moved to docs/skill-templates/ for reference.
    // await this.loadPresetSkills();

    // Register builtin skills (must be called explicitly now that loadPresetSkills is disabled)
    this.registerBuiltinSkills();

    // Load custom skills from user-configured directory
    let customDir = getPref("skills.customDir") as string;
    if (!customDir) {
      // Default to ~/.claude/skills/ if not configured
      customDir = resolveHomeDir() + "/.claude/skills";
      setPref("skills.customDir", customDir);
    }
    if (customDir) {
      await this.loadCustomSkills(resolveHomeDir(customDir));
    }

    // Load builtin skills (multi-step workflows)
    this.loadSkillDocs();

    this.initialized = true;
  }

  private async loadCustomSkills(dirPath: string): Promise<void> {
    try {
      const dir = Zotero.File.pathToFile(dirPath);
      if (!dir || !dir.isDirectory()) {
        return;
      }

      const entries = dir.directoryEntries;
      let count = 0;
      while (entries.hasMoreElements()) {
        const file = entries.getNext().QueryInterface(Components.interfaces.nsIFile) as any;
        if (file.isFile() && file.leafName.endsWith(".md")) {
          try {
            const filePath = file.path as string;
            const content = await Zotero.File.getContentsAsync(filePath);

            // Try parsing as a workflow skill (has allowed-tools) first
            if (content.includes("allowed-tools")) {
              try {
                const doc = parseSkillDoc(content as string, "custom");
                if (!this.skills_docs.has(doc.id)) {
                  this.skills_docs.set(doc.id, doc);
                }
                count++;
                continue;
              } catch {
                // Not a valid workflow skill — fall through to tool parsing
              }
            }

            // Parse as a tool (SkillConfig)
            const parsed = parseSkillMarkdown(content as string);
            if (parsed.frontmatter.id) {
              const skillId = parsed.frontmatter.id;

              // 【ID 冲突检测】禁止自定义技能 ID 与已存在的技能（内置/预设）冲突
              if (this.skills.has(skillId)) {
                Zotero.debug?.(`[Leadero] Custom skill ID "${skillId}" conflicts with existing skill, skipping`);
                continue;
              }

              const skill = skillFromParsed(parsed, false);
              // Mark as custom (not preset, not builtin)
              skill.isPreset = false;
              skill.category = parsed.frontmatter.category || "custom";
              this.skills.set(skill.id, skill);
              count++;
            }
          } catch (e) {
          }
        }
      }
    } catch (e) {
    }
  }

  // ── Skill（多步工作流）管理 ──

  private loadSkillDocs(): void {
    for (const entry of SkillManager.BUILTIN_SKILLS) {
      try {
        const doc = parseSkillDoc(entry.content, "builtin");
        this.skills_docs.set(doc.id, doc);
      } catch {
        // Malformed builtin skill — skip
      }
    }
  }

  getSkillDoc(id: string): Skill | undefined {
    return this.skills_docs.get(id);
  }

  /**
   * Generate skill descriptions for injection into the AI system prompt.
   */
  toSkillContext(): string {
    const docs = Array.from(this.skills_docs.values());
    if (docs.length === 0) return "";

    return docs
      .map((s) => {
        let section = `### ${s.id}\n${s.description}`;
        if (s.whenToUse) {
          section += `\n**When to use**: ${s.whenToUse}`;
        }
        if (s.arguments && s.arguments.length > 0) {
          const args = s.arguments
            .map((a) => `${a.name}${a.required ? " (required)" : " (optional)"}`)
            .join(", ");
          section += `\n**Arguments**: ${args}`;
        }
        section += `\n**Available tools**: ${s.allowedTools.join(", ")}`;
        section += `\n**Steps**:\n${s.body}`;
        return section;
      })
      .join("\n\n");
  }

  async reload(): Promise<void> {
    // One-time migration: rename old skill IDs in skills.disabled preference
    try {
      const raw = (getPref("skills.disabled") as string) || "[]";
      const old: string[] = JSON.parse(raw);
      const mapping: Record<string, string> = {
        "search-items": "search-library",
        "smart-summary": "summarize-paper",
        "smart-recommend": "recommend-papers",
        "list-items-without-pdf": "list-missing-pdfs",
        "sort-by-relevance": "sort-items-by-relevance",
      };
      const migrated = old.map((id) => mapping[id] || id);
      if (migrated.some((id, i) => id !== old[i])) {
        setPref("skills.disabled", JSON.stringify(migrated));
      }
    } catch {
      // Ignore parse errors — the preference will be reset on next write
    }

    this.skills.clear();
    this.skills_docs.clear();
    this.initialized = false;
    await this.initialize();
  }

  // Load all skills (used after importing from claude-code)
  async loadSkills(): Promise<void> {
    await this.reload();
  }

  isSkillEnabled(skillId: string): boolean {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    return !disabled.includes(skillId);
  }

  setSkillEnabled(skillId: string, enabled: boolean): void {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    if (enabled) {
      const idx = disabled.indexOf(skillId);
      if (idx >= 0) disabled.splice(idx, 1);
    } else {
      if (!disabled.includes(skillId)) disabled.push(skillId);
    }
    setPref("skills.disabled", JSON.stringify(disabled));
  }

  /**
   * @deprecated Preset skills are superseded by builtin skills.
   * The markdown files have been moved to docs/skill-templates/ for reference.
   * This method is no longer called during initialization.
   */
  private async loadPresetSkills(): Promise<void> {
    const presetFiles = [
      "search-library.md",
      "explain-text.md",
      "summarize-section.md",
      "cross-paper-qa.md",
      "compare-papers.md",
      "cluster-annotations.md",
      "synthesize-notes.md",
    ];

    for (const filename of presetFiles) {
      try {
        const url = `chrome://leadero/content/skills/${filename}`;
        const response = await Zotero.HTTP.request("GET", url, {
          responseType: "text",
        });
        const content = response.response as string;
        const parsed = parseSkillMarkdown(content);
        const skill = skillFromParsed(parsed, true);
        this.skills.set(skill.id, skill);
      } catch (e) {
      }
    }

    // Preset skills are deprecated; builtin skills are registered directly from initialize()
    // this.registerBuiltinSkills();
  }

  private registerBuiltinSkills(): void {
    const builtinSkills: SkillConfig[] = [
      // === Search and Retrieval ===
      {
        id: "search-library",
        name: "Search Library",
        description:
          "Search the LOCAL Zotero library for items matching a query. Returns item titles, authors, and IDs. Use this for library-internal search — for web search, use search-web instead.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search query string",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum number of results to return",
            required: false,
            default: 10,
          },
        ],
        handler: "searchLibrary",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "list-missing-pdfs",
        name: "List Missing PDFs",
        description:
          "List library items that do not have a PDF attachment. Supports filtering by collection, year range, and item type. Use before find-and-attach-pdf to identify papers needing PDF downloads.",
        category: "search",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to scope the search (omit for entire library)",
            required: false,
          },
          {
            name: "fromYear",
            type: "number",
            description: "Only include items from this year or later (e.g., 2020)",
            required: false,
          },
          {
            name: "toYear",
            type: "number",
            description: "Only include items from this year or earlier (e.g., 2024)",
            required: false,
          },
          {
            name: "itemType",
            type: "string",
            description: "Filter by Zotero item type (e.g., journalArticle, bookChapter)",
            required: false,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum items to return (default: 50)",
            required: false,
          },
        ],
        handler: "listMissingPdfs",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-item",
        name: "Get Item Details",
        description:
          "Get detailed information about a specific Zotero item by its ID.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
        ],
        handler: "getItem",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-notes",
        name: "Get Notes",
        description:
          "Get all notes associated with a specific item or the entire library.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID (optional, omit for all notes)",
            required: false,
          },
        ],
        handler: "getNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-annotations",
        name: "Get Annotations",
        description:
          "Get all annotations (highlights, notes) from a SINGLE item's PDF attachments. For cross-paper annotation search, use search-annotations.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
        ],
        handler: "getAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "create-note",
        name: "Create Note",
        description: "Create a new note in the Zotero library.",
        category: "write",
        parameters: [
          {
            name: "content",
            type: "string",
            description: "HTML content of the note",
            required: true,
          },
          {
            name: "parentItemId",
            type: "number",
            description:
              "Parent item ID to attach the note to (optional)",
            required: false,
          },
        ],
        handler: "createNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-pdf-text",
        name: "Get PDF Text",
        description:
          "Extract text content from a PDF attachment of a Zotero item.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
          {
            name: "maxPages",
            type: "number",
            description: "Maximum pages to extract",
            required: false,
            default: 20,
          },
          {
            name: "goal",
            type: "string",
            description: "Research goal to guide evidence extraction (e.g., 'find methodology', 'compare results')",
            required: false,
          },
        ],
        handler: "getPdfText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "parse-pdf-to-markdown",
        name: "Parse PDF to Markdown (MinerU)",
        description:
          "Convert a PDF to structured Markdown using MinerU, preserving tables, formulas, and images. Requires MinerU server configured in preferences.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
          {
            name: "startPage",
            type: "number",
            description: "Start page (0-indexed)",
            required: false,
          },
          {
            name: "endPage",
            type: "number",
            description: "End page (0-indexed)",
            required: false,
          },
        ],
        handler: "parsePdfToMarkdown",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Note Management (CRUD) ===
      {
        id: "update-note",
        name: "Update Note",
        description: "Update the content of an existing note.",
        category: "write",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to update",
            required: true,
          },
          {
            name: "content",
            type: "string",
            description: "New HTML content for the note",
            required: true,
          },
        ],
        handler: "updateNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-note",
        name: "Delete Note",
        description: "Delete a note by its ID.",
        category: "write",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to delete",
            required: true,
          },
        ],
        handler: "deleteNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-item",
        name: "Delete Item",
        description: "Permanently delete one or more items from the Zotero library. This action cannot be undone. Supports batch operation. IMPORTANT: You MUST confirm with the user before deleting.",
        category: "write",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to permanently delete (supports batch)",
            items: { type: "number" },
            required: true,
          },
        ],
        handler: "deleteItem",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "append-to-note",
        name: "Append to Note",
        description: "Append content to an existing note.",
        category: "write",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to append to",
            required: true,
          },
          {
            name: "content",
            type: "string",
            description: "HTML content to append",
            required: true,
          },
        ],
        handler: "appendToNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Tag Management ===
      {
        id: "update-tags",
        name: "Update Tags",
        description:
          "Add, remove, or replace tags on one or more items. Supports batch operation. 'add' appends tags, 'remove' deletes specified tags, 'set' replaces all existing tags.",
        category: "tags",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item ID(s) to update tags on (supports batch)",
            items: { type: "number" },
            required: true,
          },
          {
            name: "action",
            type: "string",
            description: "Tag operation: 'add' appends, 'remove' deletes, 'set' replaces all",
            required: true,
            enum: ["add", "remove", "set"],
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings",
            required: true,
          },
        ],
        handler: "updateTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Collection Management ===
      {
        id: "create-collection",
        name: "Create Collection",
        description: "Create a new collection in the library.",
        category: "collections",
        parameters: [
          {
            name: "name",
            type: "string",
            description: "Collection name",
            required: true,
          },
          {
            name: "parentCollectionId",
            type: "number",
            description: "Parent collection ID for nested collection (optional)",
            required: false,
          },
        ],
        handler: "createCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "add-to-collection",
        name: "Add to Collection",
        description: "Add one or more items to a collection. Supports batch operation to avoid multiple calls.",
        category: "collections",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to add (supports batch)",
            items: { type: "number" },
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to add items to",
            required: true,
          },
        ],
        handler: "addToCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-collections",
        name: "Get Collections",
        description: "List all collections in the library.",
        category: "collections",
        parameters: [
          {
            name: "includeItemCount",
            type: "boolean",
            description: "Whether to include item count for each collection",
            required: false,
            default: false,
          },
        ],
        handler: "getCollections",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      {
        id: "remove-from-collection",
        name: "Remove from Collection",
        description: "Remove one or more items from a collection. The items themselves are NOT deleted from the library. Supports batch operation. IMPORTANT: You MUST confirm with the user before executing this action.",
        category: "collections",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to remove (supports batch)",
            items: { type: "number" },
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to remove items from",
            required: true,
          },
        ],
        handler: "removeFromCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "move-to-collection",
        name: "Move to Collection",
        description: "Move items to a target collection. Optionally remove them from a source collection. Items are NOT deleted.",
        category: "collections",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Array of item IDs to move",
            required: true,
          },
          {
            name: "fromCollectionId",
            type: "number",
            description: "Source collection ID to remove items from (optional)",
            required: false,
          },
          {
            name: "toCollectionId",
            type: "number",
            description: "Target collection ID to add items to",
            required: true,
          },
        ],
        handler: "moveToCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-collection",
        name: "Delete Collection",
        description: "Delete a collection from the library. Items inside the collection are preserved — only the collection container is removed. IMPORTANT: You MUST confirm with the user before deleting — tell them the collection name and how many items it contains, then ask 'Are you sure?'",
        category: "collections",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to delete",
            required: true,
          },
        ],
        handler: "deleteCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Academic Search ===
      {
        id: "search-academic-literature",
        name: "Search Academic Literature",
        description:
          "Search across ALL academic databases (OpenAlex, Semantic Scholar, CrossRef, arXiv, bioRxiv, CORE, Europe PMC, Dimensions, PubMed) simultaneously. Results are deduplicated by DOI. Returns the most comprehensive set of papers with PDF/OA links when available. Use this for broad literature discovery.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords",
            required: true,
          },
          {
            name: "year",
            type: "string",
            description: "Year filter, e.g. '2023' or '2022-2024'",
            required: false,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results after deduplication (1-50)",
            required: false,
            default: 20,
          },
          {
            name: "sources",
            type: "array",
            description: "Which APIs to include. Omit for all.",
            required: false,
            enum: ["openalex", "semantic-scholar", "crossref", "arxiv", "biorxiv", "core", "europe-pmc", "dimensions", "pubmed"],
          },
          {
            name: "author",
            type: "string",
            description: "Filter by author name (CrossRef, OpenAlex, Semantic Scholar)",
            required: false,
          },
          {
            name: "journal",
            type: "string",
            description: "Filter by journal name (CrossRef, OpenAlex)",
            required: false,
          },
          {
            name: "sort",
            type: "string",
            description: "Sort order (OpenAlex, CrossRef)",
            required: false,
            enum: ["relevance", "published", "cited"],
            default: "relevance",
          },
        ],
        handler: "searchAcademicLiterature",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-web",
        name: "Search Web",
        description:
          "Search the web using a search engine. Providers: DuckDuckGo (free, no key), Serper.dev (Google results), SerpAPI (Google), Brave, Tavily, Google CSE, Perplexity (AI-powered search with synthesized answer), Exa.ai (semantic search), Bing, SearXNG (self-hosted), Wikipedia (encyclopedia, free), archive.org (web archive, free). Returns titles, URLs, and snippets.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search query",
            required: true,
          },
          {
            name: "provider",
            type: "string",
            description: "Search engine to use (default: configured in preferences)",
            required: false,
            enum: ["duckduckgo", "serper", "serpapi", "brave", "tavily", "google", "perplexity", "exa", "bing", "searxng", "wikipedia", "archive"],
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results (1-20)",
            required: false,
          },
        ],
        handler: "searchWeb",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "visit-webpage",
        name: "Visit Webpage",
        description:
          "Visit a webpage URL and extract its main text content. Returns the page title, extracted body text (boilerplate removed), word count, and section headings. Use this to read full articles found via search-web, rather than relying on snippets alone. Only static HTML is available — JavaScript-rendered content cannot be extracted.",
        category: "search",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "The URL to visit",
            required: true,
          },
          {
            name: "goal",
            type: "string",
            description: "Research goal to guide content extraction (optional)",
            required: false,
          },
          {
            name: "maxLength",
            type: "number",
            description: "Maximum characters of text to return (default: 8000)",
            required: false,
          },
        ],
        handler: "visitWebpage",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "import-article",
        name: "Import Article",
        description:
          "Import a research article or book into the Zotero library. Supports DOI, arXiv ID, PubMed ID, ISBN, URL, or title (searches CrossRef). Supports batch import via identifiers array. Creates new library items with full metadata. IMPORTANT: You MUST confirm with the user before importing.",
        category: "write",
        parameters: [
          {
            name: "identifiers",
            type: "array",
            description: "One or more identifiers (DOIs, arXiv IDs, PMIDs, ISBNs, or URLs). For single title import, use 'type: title' and put the title in identifiers[0].",
            items: { type: "string" },
            required: true,
          },
          {
            name: "type",
            type: "string",
            description: "Identifier type. Auto-detected if omitted. Options: 'doi', 'arxiv', 'pmid', 'isbn', 'url', 'title'",
            required: false,
            enum: ["doi", "arxiv", "pmid", "isbn", "url", "title"],
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional collection ID to add the imported items to",
            required: false,
          },
        ],
        handler: "importArticle",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Feed Management ===
      {
        id: "rss-subscribe",
        name: "Subscribe to RSS Feed",
        description:
          "Subscribe to a new RSS/Atom feed. New articles will be automatically added to your Zotero library.",
        category: "feeds",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "RSS/Atom feed URL (must start with http:// or https://)",
            required: true,
          },
          {
            name: "name",
            type: "string",
            description: "Display name for this feed (default: use URL)",
            required: false,
          },
          {
            name: "refreshHours",
            type: "number",
            description: "Update interval in hours (1-168, default: 24)",
            required: false,
            default: 24,
          },
        ],
        handler: "rssSubscribe",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-list-feeds",
        name: "List RSS Subscriptions",
        description: "List all RSS feed subscriptions with item counts and last update info.",
        category: "feeds",
        parameters: [],
        handler: "rssListFeeds",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-update-feed",
        name: "Update RSS Feed",
        description:
          "Manually update a specific RSS feed to fetch new articles immediately.",
        category: "feeds",
        parameters: [
          {
            name: "feedKey",
            type: "string",
            description: "Feed key (obtained from rss-list-feeds)",
            required: true,
          },
        ],
        handler: "rssUpdateFeed",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-list-items",
        name: "List RSS Feed Items",
        description:
          "List articles from RSS feeds. Can filter by unread status and limit results.",
        category: "feeds",
        parameters: [
          {
            name: "feedKey",
            type: "string",
            description: "Feed key (omit to list all feeds)",
            required: false,
          },
          {
            name: "unreadOnly",
            type: "boolean",
            description: "Only show unread items",
            required: false,
            default: false,
          },
          {
            name: "limit",
            type: "number",
            description: "Maximum number of items to return (default 50)",
            required: false,
            default: 50,
          },
        ],
        handler: "rssListItems",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-discover-from-url",
        name: "Discover RSS Feed from URL",
        description:
          "Discover RSS/Atom feed links from a webpage by parsing <link rel='alternate'> tags. " +
          "Use this when you know the website URL but not the exact feed URL.",
        category: "feeds",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "Webpage URL to scan for RSS/Atom feed links",
            required: true,
          },
        ],
        handler: "rssDiscoverFromUrl",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === PDF & Attachment Management ===
      {
        id: "find-and-attach-pdf",
        name: "Find and Attach PDF",
        description:
          "Automatically find and download an open-access PDF for library item(s). Queries Unpaywall, OpenAlex, Crossref, Semantic Scholar, arXiv, bioRxiv, PubMed Central, and Sci-Hub. Supports batch mode for collections.",
        category: "write",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID to find PDF for (single item mode)",
            required: false,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID — find PDFs for all items in the collection (batch mode)",
            required: false,
          },
          {
            name: "itemIds",
            type: "array",
            items: { type: "number" },
            description: "List of item IDs for batch processing",
            required: false,
          },
          {
            name: "force",
            type: "boolean",
            description: "Download even if a PDF already exists",
            required: false,
          },
          {
            name: "batchMode",
            type: "string",
            description: "Batch execution mode: 'sequential', 'smart' (concurrent, default), or 'parallel'",
            required: false,
          },
          {
            name: "concurrency",
            type: "number",
            description: "Max concurrent requests in smart mode (default: 2)",
            required: false,
          },
          {
            name: "includeSciHub",
            type: "boolean",
            description: "Include Sci-Hub in search sources (default: true)",
            required: false,
          },
        ],
        handler: "findAndAttachPDF",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "download-pdf-from-url",
        name: "Download PDF from URL",
        description:
          "Download a PDF file from a known URL and attach it to a Zotero item.",
        category: "write",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID to attach the PDF to",
            required: true,
          },
          {
            name: "url",
            type: "string",
            description: "Direct URL to the PDF file",
            required: true,
          },
          {
            name: "title",
            type: "string",
            description: "Title for the attachment (default: auto-generated from URL)",
            required: false,
          },
        ],
        handler: "downloadPdfFromUrl",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "attach-web-snapshot",
        name: "Attach Web Snapshot",
        description:
          "Save a web page snapshot (HTML) as an attachment to a Zotero item.",
        category: "write",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID to attach the snapshot to",
            required: true,
          },
          {
            name: "url",
            type: "string",
            description: "URL of the web page to snapshot",
            required: true,
          },
          {
            name: "title",
            type: "string",
            description: "Title for the attachment (default: auto-generated)",
            required: false,
          },
        ],
        handler: "attachWebSnapshot",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Research & Discovery ===
      {
        id: "get-citation-chain",
        name: "Get Citation Chain",
        description:
          "Trace the citation chain of a paper (both forward and backward): find which papers it references and which papers cite it. Uses Semantic Scholar API. Also checks which cited/related papers already exist in the Zotero library.",
        category: "search",
        parameters: [
          {
            name: "doi",
            type: "string",
            description: "DOI of the paper to trace citations for",
            required: false,
          },
          {
            name: "paperTitle",
            type: "string",
            description: "Title of the paper (used if DOI not provided)",
            required: false,
          },
          {
            name: "direction",
            type: "string",
            description: "Which direction to trace citations",
            required: false,
            enum: ["references", "citations", "both"],
            default: "both",
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum results per direction (1-50)",
            required: false,
            default: 20,
          },
        ],
        handler: "getCitationChain",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "sort-items-by-relevance",
        name: "Sort Items by Relevance",
        description:
          "Sort LOCAL library items in a collection (or given list) by relevance to a research question using embedding similarity. Returns ranked list with relevance scores.",
        category: "search",
        parameters: [
          {
            name: "question",
            type: "string",
            description: "The research question to rank items against",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to sort items from",
            required: false,
          },
          {
            name: "itemIds",
            type: "array",
            description: "Specific item IDs to sort (alternative to collectionId)",
            required: false,
          },
          {
            name: "topK",
            type: "number",
            description: "Max items to return",
            required: false,
            default: 20,
          },
        ],
        handler: "sortItemsByRelevance",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-annotations",
        name: "Search Annotations Across Papers",
        description:
          "Search through annotations/highlights ACROSS papers using semantic similarity. Find relevant passages even across different papers. For single-item annotations, use get-annotations.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "What to search for in annotations",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Limit search to a specific collection",
            required: false,
          },
          {
            name: "itemIds",
            type: "array",
            description: "Specific item IDs to search within",
            required: false,
          },
          {
            name: "topK",
            type: "number",
            description: "Max results to return",
            required: false,
            default: 15,
          },
        ],
        handler: "searchAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "draft-review",
        name: "Draft Literature Review",
        description:
          "Generate a literature review draft from papers in a collection. Provides structured data (papers, themes, timeline) for the AI to write a coherent review.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID containing the papers to review",
            required: true,
          },
          {
            name: "topic",
            type: "string",
            description: "Topic or focus area for the review",
            required: false,
          },
          {
            name: "structure",
            type: "string",
            description: "Organizational structure for the review",
            required: false,
            enum: ["chronological", "thematic", "methodological"],
            default: "chronological",
          },
          {
            name: "maxPapers",
            type: "number",
            description: "Max papers to include in the review",
            required: false,
            default: 50,
          },
        ],
        handler: "draftReview",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "find-research-gaps",
        name: "Find Research Gaps",
        description:
          "Analyze papers in a collection to identify under-explored research areas, methodological gaps, and opportunities for new research.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to analyze",
            required: true,
          },
          {
            name: "researchArea",
            type: "string",
            description: "Research area or domain context",
            required: false,
          },
          {
            name: "maxPapers",
            type: "number",
            description: "Max papers to analyze",
            required: false,
            default: 50,
          },
        ],
        handler: "findResearchGaps",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "generate-hypotheses",
        name: "Generate Research Hypotheses",
        description:
          "Generate testable research hypotheses based on existing literature in a collection. Identifies gaps and suggests experiments.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID with reference papers",
            required: true,
          },
          {
            name: "researchArea",
            type: "string",
            description: "Research area or domain context",
            required: false,
          },
          {
            name: "maxPapers",
            type: "number",
            description: "Max papers to consider",
            required: false,
            default: 30,
          },
        ],
        handler: "generateHypotheses",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Maintenance & Quality ===
      {
        id: "duplicates-find",
        name: "Find Duplicate Items",
        description:
          "Detect potential duplicate items in the library based on DOI, ISBN, title similarity, and author matches. Returns groups of duplicate candidates for review (read-only, no modifications).",
        category: "maintenance",
        parameters: [
          {
            name: "libraryID",
            type: "number",
            description: "Library ID (0 = personal library)",
            required: false,
            default: 0,
          },
          {
            name: "limit",
            type: "number",
            description: "Maximum number of duplicate sets to return",
            required: false,
            default: 50,
          },
        ],
        handler: "duplicatesFind",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "duplicates-merge",
        name: "Merge Duplicate Items",
        description:
          "Merge a PAIR of duplicate items: the primary item is kept; attachments, notes, tags, and collections from the secondary item are migrated. The secondary item is permanently deleted. Requires user confirmation.",
        category: "maintenance",
        parameters: [
          {
            name: "primaryItemID",
            type: "number",
            description: "Item ID to keep (the primary entry)",
            required: true,
          },
          {
            name: "secondaryItemID",
            type: "number",
            description: "Item ID to merge and delete (the duplicate)",
            required: true,
          },
          {
            name: "mergeAttachments",
            type: "boolean",
            description: "Migrate attachments from secondary to primary",
            required: false,
            default: true,
          },
          {
            name: "mergeNotes",
            type: "boolean",
            description: "Migrate notes from secondary to primary",
            required: false,
            default: true,
          },
          {
            name: "mergeTags",
            type: "boolean",
            description: "Merge tags from secondary to primary (deduplicated)",
            required: false,
            default: true,
          },
        ],
        handler: "duplicatesMerge",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "duplicates-merge-set",
        name: "Merge Duplicate Set",
        description:
          "Merge ONE primary item with MULTIPLE secondary items at once. Keeps the primaryItemID, migrates all attachments/notes/tags/collections from other items in the set, then deletes them. More efficient than calling duplicates-merge multiple times.",
        category: "maintenance",
        parameters: [
          {
            name: "primaryItemID",
            type: "number",
            description: "Item ID to keep (the best/most complete entry)",
            required: true,
          },
          {
            name: "secondaryItemIDs",
            type: "array",
            description: "Item IDs to merge into primary and delete",
            items: { type: "number" },
            required: true,
          },
        ],
        handler: "duplicatesMergeSet",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "retractions-check",
        name: "Check Item for Retraction",
        description:
          "Check if a specific item has been retracted by querying the Retraction Watch Database. Returns retraction status, reason, and source if applicable.",
        category: "maintenance",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID to check",
            required: true,
          },
        ],
        handler: "retractionsCheck",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "retractions-scan-library",
        name: "Scan Library for Retracted Items",
        description:
          "Scan the entire library (or a specific collection) for retracted papers. Reports all items that appear in the Retraction Watch Database. This is a long-running operation.",
        category: "maintenance",
        parameters: [
          {
            name: "libraryID",
            type: "number",
            description: "Library ID to scan (0 = personal)",
            required: false,
            default: 0,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional: limit scan to a specific collection",
            required: false,
          },
        ],
        handler: "retractionsScanLibrary",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Field Modification ===
      {
        id: "update-item-field",
        name: "Update Item Field",
        description: "Update a specific field on an item.",
        category: "write",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to update",
            required: true,
          },
          {
            name: "field",
            type: "string",
            description: "Field name to update (e.g., title, abstractNote, DOI, url, date, publicationTitle, etc.)",
            required: true,
            enum: ["title", "abstractNote", "DOI", "url", "accessDate", "date", "publicationTitle", "journalAbbreviation", "volume", "issue", "pages", "series", "seriesTitle", "place", "publisher"],
          },
          {
            name: "value",
            type: "string",
            description: "New value for the field",
            required: true,
          },
        ],
        handler: "updateItemField",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Batch Operations ===
      {
        id: "batch-update-item-fields",
        name: "Batch Update Item Fields",
        description: "Update fields on multiple items in a single operation. Each update specifies an itemId, field name, and new value. All updates execute atomically in one transaction.",
        category: "batch",
        parameters: [
          {
            name: "updates",
            type: "array",
            description: "Array of updates: [{itemId, field, value}, ...]",
            items: {
              type: "object",
              properties: {
                itemId: { type: "number" },
                field: { type: "string", description: "Field name (title, abstractNote, DOI, url, date, etc.)" },
                value: { type: "string" },
              },
              required: ["itemId", "field", "value"],
            },
            required: true,
          },
        ],
        handler: "batchUpdateItemFields",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "batch-replace-field",
        name: "Batch Replace Field Content",
        description: "Search and replace text within a specific field across multiple items. Performs partial string replacement (unlike batch-update-item-fields which replaces the entire field value).",
        category: "batch",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs to process", items: { type: "number" }, required: true },
          { name: "field", type: "string", description: "Field name (title, abstractNote, DOI, url, date, etc.)", required: true },
          { name: "search", type: "string", description: "Text to search for", required: true },
          { name: "replace", type: "string", description: "Replacement text", required: true },
          { name: "caseSensitive", type: "boolean", description: "Case sensitive search (default: false)", required: false },
        ],
        handler: "batchReplaceField",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "batch-format-creators",
        name: "Batch Format Creator Names",
        description: "Reformat author/editor names across multiple items. Supports switching between 'Last, First', 'First Last', and 'F. Last' formats. Cleans up orphaned creator entries after operation.",
        category: "batch",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs to process", items: { type: "number" }, required: true },
          { name: "format", type: "string", description: "Target format", required: true, enum: ["last-first", "first-last", "initial-last"] },
          { name: "creatorTypes", type: "array", description: "Creator types to affect (e.g. ['author', 'editor']). Omit for all types.", items: { type: "string" }, required: false },
        ],
        handler: "batchFormatCreators",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "batch-normalize-metadata",
        name: "Batch Normalize Metadata",
        description: "Normalize citation metadata across multiple items. Default rules: strip DOI URL prefix, normalize date format to YYYY-MM-DD, clean page ranges, trim whitespace. Custom rules can be specified.",
        category: "batch",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs to process", items: { type: "number" }, required: true },
          { name: "rules", type: "array", description: "Custom normalization rules (omit for defaults). Each: {field, operation, value?}. Operations: strip-doi-prefix, normalize-date, normalize-pages, trim-whitespace.", items: { type: "object" }, required: false },
        ],
        handler: "batchNormalizeMetadata",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "batch-check-attachments",
        name: "Batch Check Attachment Integrity",
        description: "Scan items for attachment issues: missing files, empty content types, invalid paths. Read-only diagnostic, does not modify any data.",
        category: "batch",
        parameters: [
          { name: "collectionId", type: "number", description: "Collection ID to scope scan (omit for entire library)", required: false },
          { name: "maxResults", type: "number", description: "Maximum items to scan (default: 200)", required: false },
        ],
        handler: "batchCheckAttachments",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "batch-rename-attachments",
        name: "Batch Rename Attachments",
        description: "Rename attachment files based on parent item metadata. Supports pattern with {author}, {year}, {title} placeholders. Default pattern: '{author}_{year}_{title}'.",
        category: "batch",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs whose attachments to rename", items: { type: "number" }, required: true },
          { name: "pattern", type: "string", description: "Filename pattern with {author}, {year}, {title} placeholders (default: '{author}_{year}_{title}')", required: false },
        ],
        handler: "batchRenameAttachments",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "batch-move-attachments",
        name: "Batch Move Attachment Storage",
        description: "Change attachment storage location. Modes: linked-to-embedded (import linked files into Zotero storage), embedded-to-linked (move stored files to linked location), relink (update linked file paths).",
        category: "batch",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs whose attachments to move", items: { type: "number" }, required: true },
          { name: "mode", type: "string", description: "Conversion mode", required: true, enum: ["linked-to-embedded", "embedded-to-linked", "relink"] },
          { name: "baseDir", type: "string", description: "Base directory for linked files (required for embedded-to-link and relink)", required: false },
        ],
        handler: "batchMoveAttachments",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "merge-all-duplicates",
        name: "Merge All Duplicate Items",
        description: "Automatically detect and merge ALL duplicate items in the library. Uses Zotero's duplicate detection algorithm. Defaults to dry-run mode (preview only). Set dryRun=false to actually merge.",
        category: "batch",
        parameters: [
          { name: "libraryID", type: "number", description: "Library ID (default: 0 for local)", required: false },
          { name: "dryRun", type: "boolean", description: "Preview mode, no actual changes (default: true)", required: false },
        ],
        handler: "mergeAllDuplicates",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Analysis & Recommendation ===
      {
        id: "suggest-tags",
        name: "Suggest Tags",
        description: "Suggest tags for an item based on keyword extraction and similar items' tags. Zero-cost, no AI required.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Item ID to suggest tags for", required: true },
          { name: "maxTags", type: "number", description: "Maximum tags to suggest (default: 10)", required: false },
          { name: "source", type: "string", description: "Tag source: keyword, fulltext, similar (default: keyword)", required: false, enum: ["keyword", "fulltext", "similar"] },
        ],
        handler: "suggestTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "find-backlinks",
        name: "Find Backlinks",
        description: "Find all items that have a relation pointing to the given item. Optionally include transitive (indirect) backlinks.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Item ID to find backlinks for", required: true },
          { name: "includeTransitive", type: "boolean", description: "Include indirect backlinks via BFS (default: false)", required: false },
        ],
        handler: "findBacklinks",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "research-trends",
        name: "Research Trends Analysis",
        description: "Analyze research trends in the library or a collection. Returns year distribution, publication type breakdown, top authors, and top tags. Pure SQL aggregation, no AI required.",
        category: "analysis",
        parameters: [
          { name: "collectionId", type: "number", description: "Collection ID (omit for entire library)", required: false },
          { name: "dimensions", type: "array", description: "Analysis dimensions: year, publicationType, creator, tag", items: { type: "string" }, required: false },
        ],
        handler: "researchTrends",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "recommend-papers",
        name: "Recommend Papers",
        description: "Recommend similar papers based on a SINGLE paper's content. Strategies: keyword matching, fulltext similarity, citation network, or hybrid. No AI required for recommendation.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Source item ID", required: true },
          { name: "strategy", type: "string", description: "Recommendation strategy", required: false, enum: ["keyword", "fulltext", "citation", "hybrid"] },
          { name: "maxResults", type: "number", description: "Maximum recommendations (default: 10)", required: false },
        ],
        handler: "recommendPapers",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "summarize-paper",
        name: "Summarize Paper",
        description: "Generate a summary for an ENTIRE paper. Extractive mode selects key sentences using TF-IDF scoring (no AI). Abstractive mode delegates to AI for generation. For section-level summary, use summarize-section.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Item ID to summarize", required: true },
          { name: "mode", type: "string", description: "Summary mode", required: false, enum: ["extractive", "abstractive"] },
          { name: "maxLength", type: "number", description: "Maximum summary length in characters (default: 500)", required: false },
        ],
        handler: "summarizePaper",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "build-relationship-graph",
        name: "Build Relationship Graph",
        description: "Build a relationship graph from seed items. Nodes include items, authors, tags, journals, and publishers. Edges represent relations, co-authorship, shared tags, and publication venues. No AI required.",
        category: "analysis",
        parameters: [
          { name: "seedItemIds", type: "array", description: "Seed item IDs to start graph from", items: { type: "number" }, required: false },
          { name: "depth", type: "number", description: "BFS depth (default: 1)", required: false },
          { name: "types", type: "array", description: "Edge types to include", items: { type: "string" }, required: false },
          { name: "maxNodes", type: "number", description: "Maximum nodes (default: 50)", required: false },
        ],
        handler: "buildRelationshipGraph",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "fulltext-qa",
        name: "Full-text Q&A",
        description: "Full-text retrieval + QA: search within PDF full-text index to find relevant passages for a question. Returns passages for AI to answer. Retrieval is local (no AI), answer generation uses AI.",
        category: "analysis",
        parameters: [
          { name: "question", type: "string", description: "Question to answer", required: true },
          { name: "itemId", type: "number", description: "Scope to a specific item's PDFs", required: false },
          { name: "collectionId", type: "number", description: "Scope to a collection", required: false },
          { name: "maxPassages", type: "number", description: "Maximum passages to return (default: 5)", required: false },
        ],
        handler: "fulltextQA",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Annotation Management ===
      {
        id: "sync-annotation-tags-to-parent",
        name: "Sync Annotation Tags to Parent",
        description: "Sync annotation tags to their parent item. Add mode: add new tags from annotations. Sync mode: add new and remove orphaned. Remove mode: remove tags only on annotations. No AI required.",
        category: "annotation",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs", items: { type: "number" }, required: true },
          { name: "mode", type: "string", description: "Sync mode", required: false, enum: ["add", "sync", "remove"] },
          { name: "filterTypes", type: "array", description: "Only process these annotation types", items: { type: "string" }, required: false },
        ],
        handler: "syncAnnotationTagsToParent",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-annotations-plain",
        name: "Export Plain Annotations",
        description: "Export annotation text and comments in plain format. No metadata by default. Supports markdown, txt, and json output.",
        category: "annotation",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs", items: { type: "number" }, required: true },
          { name: "includeMetadata", type: "boolean", description: "Include page/label/color metadata", required: false },
          { name: "separator", type: "string", description: "Separator between items (default: ---)", required: false },
          { name: "format", type: "string", description: "Output format", required: false, enum: ["markdown", "txt", "json"] },
        ],
        handler: "exportAnnotationsPlain",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-annotations-grouped",
        name: "Export Grouped Annotations",
        description: "Export annotations grouped by color, tag, type, or page. Supports markdown, json, and csv output.",
        category: "annotation",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs", items: { type: "number" }, required: true },
          { name: "groupBy", type: "string", description: "Grouping field", required: false, enum: ["color", "tag", "type", "page"] },
          { name: "format", type: "string", description: "Output format", required: false, enum: ["markdown", "json", "csv"] },
          { name: "filterTypes", type: "array", description: "Only include these annotation types", items: { type: "string" }, required: false },
        ],
        handler: "exportAnnotationsGrouped",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-annotations-structured",
        name: "Export Structured Annotations",
        description: "Export annotations in structured formats with custom columns. Supports markdown table, CSV (Excel-compatible with UTF-8 BOM), TSV, and JSON.",
        category: "annotation",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs", items: { type: "number" }, required: true },
          { name: "format", type: "string", description: "Output format", required: true, enum: ["markdown", "csv", "json", "tsv"] },
          { name: "columns", type: "array", description: "Columns to export", items: { type: "string" }, required: false },
          { name: "includeImageAnnotations", type: "boolean", description: "Include image annotations (default: false)", required: false },
        ],
        handler: "exportAnnotationsStructured",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-image-annotations",
        name: "Export Image Annotations to Notes",
        description: "Export image annotations as child notes with embedded images. Each image annotation becomes a child note of the parent item with the page info and comment.",
        category: "annotation",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs", items: { type: "number" }, required: true },
          { name: "noteTitle", type: "string", description: "Custom note title", required: false },
        ],
        handler: "exportImageAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "detect-external-annotations",
        name: "Detect External Annotations",
        description: "Detect annotations from external PDF readers (isExternal=1). Read-only diagnostic. Shows which items have external annotations and their author names.",
        category: "annotation",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs (omit for 50 most recent)", items: { type: "number" }, required: false },
        ],
        handler: "detectExternalAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Export Functions ===
      {
        id: "export-notes",
        name: "Export Notes",
        description: "Export notes in various formats.",
        category: "export",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to export notes from (optional, omit for all notes)",
            required: false,
          },
          {
            name: "format",
            type: "string",
            description: "Export format",
            required: false,
            enum: ["markdown", "json", "text"],
            default: "text",
          },
        ],
        handler: "exportNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-docx",
        name: "Export to DOCX",
        description:
          "Convert markdown content to a Word document (.docx) and save to file.",
        category: "export",
        parameters: [
          {
            name: "content",
            type: "string",
            description: "Markdown content to convert to DOCX",
            required: true,
          },
          {
            name: "filename",
            type: "string",
            description: "Output filename without extension",
            required: false,
          },
        ],
        handler: "exportDocx",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Reader Copilot ===
      {
        id: "explain-text",
        name: "Explain Text in Context",
        description:
          "Explain selected text in the context of its parent paper. Returns paper metadata and nearby annotations.",
        category: "reader",
        parameters: [
          { name: "text", type: "string", description: "The text to explain", required: true },
          { name: "itemId", type: "number", description: "Zotero item ID of the paper", required: true },
          { name: "pageLabel", type: "string", description: "Page label where text appears", required: false },
        ],
        handler: "explainText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "summarize-section",
        name: "Summarize Paper Section",
        description:
          "Summarize a specific section of a paper by extracting text from a PAGE RANGE, then using AI to generate a summary. For whole-paper summary, use summarize-paper.",
        category: "reader",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          { name: "startPage", type: "number", description: "Start page number", required: true },
          { name: "endPage", type: "number", description: "End page number (optional)", required: false },
        ],
        handler: "summarizeSection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Deep Paper Analysis ===
      {
        id: "analyze-paper-figures",
        name: "Analyze Paper Figures",
        description:
          "Extract and analyze all figures from a paper's PDF using vision AI. Returns each image with AI-generated descriptions, labels, and interpretations. Useful for understanding methodology and results visualizations.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID of the paper", required: true },
          {
            name: "maxImages",
            type: "number",
            description: "Maximum images to analyze (default: 10, for cost control)",
            required: false,
            default: 10,
          },
          {
            name: "includeCaptions",
            type: "boolean",
            description: "Also extract figure captions from text (default: true)",
            required: false,
            default: true,
          },
          {
            name: "visionModel",
            type: "string",
            description: "Vision model to use (default: configured AI provider)",
            required: false,
          },
        ],
        handler: "analyzePaperFigures",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-paper-images",
        name: "Extract Paper Images",
        description:
          "Extract all images from a paper's PDF attachment and return them as base64 data URLs. Use this before analyzing figures or when you need raw image data.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxImages",
            type: "number",
            description: "Maximum images to extract (default: 20)",
            required: false,
            default: 20,
          },
        ],
        handler: "extractPaperImages",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-paper-keywords",
        name: "Extract Paper Keywords",
        description:
          "Extract key terms and phrases from a paper's title, abstract, and text. Uses statistical n-gram analysis (zero-cost) or AI for enhanced extraction.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxKeywords",
            type: "number",
            description: "Maximum keywords to return (default: 8)",
            required: false,
            default: 8,
          },
          {
            name: "useAI",
            type: "boolean",
            description: "Use AI for keyword extraction (higher quality, costs API call)",
            required: false,
            default: false,
          },
        ],
        handler: "extractPaperKeywords",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-paper-references",
        name: "Extract Paper References",
        description:
          "Extract bibliography/references from a paper's reference section. Returns author, title, year, DOI where detectable.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "limit",
            type: "number",
            description: "Maximum references to return (default: 50)",
            required: false,
            default: 50,
          },
        ],
        handler: "extractPaperReferences",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "score-paper",
        name: "Score Paper Quality",
        description:
          "Evaluate a paper's quality, impact, and relevance using heuristic metrics (citation count, recency, venue) or AI assessment.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "dimensions",
            type: "array",
            description: "Which scoring dimensions to evaluate (default: all)",
            items: { type: "string", enum: ["overall", "quality", "impact", "novelty", "relevance"] },
            required: false,
          },
          {
            name: "useAI",
            type: "boolean",
            description: "Use AI for scoring (more accurate but costs API call)",
            required: false,
            default: false,
          },
          {
            name: "againstQuery",
            type: "string",
            description: "Optional: score relevance to a specific research question/topic",
            required: false,
          },
        ],
        handler: "scorePaper",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Cross-Paper Synthesis ===
      {
        id: "cross-paper-qa",
        name: "Cross-Paper Q&A",
        description:
          "Answer a question using multiple papers from a collection via semantic search.",
        category: "synthesis",
        parameters: [
          { name: "question", type: "string", description: "The question to answer", required: true },
          { name: "collectionId", type: "number", description: "Collection ID to search within", required: true },
          { name: "topK", type: "number", description: "Max passages to retrieve", required: false, default: 10 },
        ],
        handler: "crossPaperQA",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "compare-papers",
        name: "Compare Papers",
        description:
          "Compare two papers on a specific aspect (methods, conclusions, findings, overall).",
        category: "synthesis",
        parameters: [
          { name: "itemId1", type: "number", description: "First paper item ID", required: true },
          { name: "itemId2", type: "number", description: "Second paper item ID", required: true },
          {
            name: "aspect",
            type: "string",
            description: "What to compare",
            required: false,
            enum: ["methods", "conclusions", "findings", "methodology", "overall"],
          },
        ],
        handler: "comparePapers",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "cluster-annotations",
        name: "Cluster Annotations by Topic",
        description:
          "Group annotations from multiple papers into topic clusters using semantic similarity.",
        category: "synthesis",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs to get annotations from", required: true },
          { name: "similarityThreshold", type: "number", description: "Min similarity for same cluster (0-1)", required: false, default: 0.7 },
          { name: "maxClusters", type: "number", description: "Max number of clusters", required: false, default: 8 },
        ],
        handler: "clusterAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "synthesize-notes",
        name: "Synthesize Notes from Annotations",
        description:
          "Generate a structured note from clustered annotations in a collection.",
        category: "synthesis",
        parameters: [
          { name: "collectionId", type: "number", description: "Collection ID", required: true },
          { name: "noteTitle", type: "string", description: "Title for the generated note", required: false },
          { name: "includeComparison", type: "boolean", description: "Include comparison tables", required: false, default: false },
        ],
        handler: "synthesizeNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Task Management ===
      {
        id: "task-create",
        name: "Create Task",
        description: "Create a new task for tracking.",
        category: "tasks",
        parameters: [
          { name: "title", type: "string", description: "Task title", required: true },
          { name: "description", type: "string", description: "Detailed description", required: false },
          { name: "priority", type: "string", description: "Task priority", required: false, enum: ["low", "medium", "high", "urgent"] },
          { name: "tags", type: "array", description: "Tags for categorization", required: false },
          { name: "dueDate", type: "number", description: "Due date timestamp", required: false },
          { name: "estimatedMinutes", type: "number", description: "Estimated effort in minutes", required: false },
        ],
        handler: "taskCreate",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "task-list",
        name: "List Tasks",
        description: "List tasks with optional filtering by status, priority, tags, or search query.",
        category: "tasks",
        parameters: [
          { name: "status", type: "array", description: "Filter by status", required: false, enum: ["pending", "in_progress", "completed", "failed", "cancelled"] },
          { name: "priority", type: "array", description: "Filter by priority", required: false, enum: ["low", "medium", "high", "urgent"] },
          { name: "tags", type: "array", description: "Filter by tags", required: false },
          { name: "searchQuery", type: "string", description: "Search in title and description", required: false },
          { name: "includeCompleted", type: "boolean", description: "Include completed tasks", required: false, default: false },
          { name: "limit", type: "number", description: "Maximum results to return", required: false, default: 20 },
        ],
        handler: "taskList",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "task-get",
        name: "Get Task Details",
        description: "Get detailed information about a specific task.",
        category: "tasks",
        parameters: [
          { name: "taskId", type: "string", description: "Task ID", required: true },
        ],
        handler: "taskGet",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "task-update",
        name: "Update Task",
        description: "Update task properties including status, priority, tags, etc.",
        category: "tasks",
        parameters: [
          { name: "taskId", type: "string", description: "Task ID", required: true },
          { name: "title", type: "string", description: "New title", required: false },
          { name: "description", type: "string", description: "New description", required: false },
          { name: "status", type: "string", description: "New status", required: false, enum: ["pending", "in_progress", "completed", "failed", "cancelled"] },
          { name: "priority", type: "string", description: "New priority", required: false, enum: ["low", "medium", "high", "urgent"] },
          { name: "tags", type: "array", description: "New tags", required: false },
          { name: "dueDate", type: "number", description: "New due date", required: false },
          { name: "estimatedMinutes", type: "number", description: "Estimated minutes", required: false },
          { name: "actualMinutes", type: "number", description: "Actual minutes spent", required: false },
        ],
        handler: "taskUpdate",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "task-delete",
        name: "Delete Task",
        description: "Delete a task. This action cannot be undone.",
        category: "tasks",
        parameters: [
          { name: "taskId", type: "string", description: "Task ID to delete", required: true },
        ],
        handler: "taskDelete",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "task-stats",
        name: "Get Task Statistics",
        description: "Get statistics about tasks including counts by status, priority, and due dates.",
        category: "tasks",
        parameters: [],
        handler: "taskStats",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "task-search",
        name: "Search Tasks",
        description: "Search tasks by title and description.",
        category: "tasks",
        parameters: [
          { name: "query", type: "string", description: "Search query", required: true },
        ],
        handler: "taskSearch",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Utilities ===
      {
        id: "clipboard-read",
        name: "Read Clipboard",
        description: "Read text from the system clipboard.",
        category: "utility",
        parameters: [
          {
            name: "format",
            type: "string",
            description: "Clipboard format (plain or html)",
            required: false,
            enum: ["plain", "html"],
          },
        ],
        handler: "clipboardRead",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "translate-text",
        name: "Translate Text",
        description: "Translate text to a target language using AI. Supports independent model configuration.",
        category: "utility",
        parameters: [
          {
            name: "text",
            type: "string",
            description: "Text to translate",
            required: true,
          },
          {
            name: "targetLanguage",
            type: "string",
            description: "Target language code (e.g., zh-CN, en-US, ja-JP). Default: zh-CN",
            required: false,
          },
          {
            name: "sourceLanguage",
            type: "string",
            description: "Source language code (optional, auto-detect if omitted)",
            required: false,
          },
          {
            name: "model",
            type: "string",
            description: "Translation model name (optional, uses translate.defaultModel pref if not specified)",
            required: false,
          },
        ],
        handler: "translateText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "update-user-profile",
        name: "Update User Profile",
        description: "Record an observation about the user's preferences, interests, emotional state, comprehension level, or research ideas.",
        category: "memory",
        parameters: [
          {
            name: "dimension",
            type: "string",
            description: "One of: preferences, interests, emotions, comprehension, ideas",
            required: true,
            enum: ["preferences", "interests", "emotions", "comprehension", "ideas"],
          },
          {
            name: "observation",
            type: "string",
            description: "A single concise observation sentence",
            required: true,
          },
        ],
        handler: "updateUserProfile",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "remember-user-fact",
        name: "Remember User Fact",
        description: "Save a fact about the user to long-term memory. Use this to remember important user information like research field, institution, tool preferences, workflow habits, or any concrete factual detail the user shares.",
        category: "memory",
        parameters: [
          {
            name: "key",
            type: "string",
            description: "Short label for the fact (e.g., 'research_field', 'institution', 'preferred_language')",
            required: true,
          },
          {
            name: "content",
            type: "string",
            description: "The factual content to remember",
            required: true,
          },
        ],
        handler: "rememberUserFact",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-user-memory",
        name: "Get User Memory",
        description: "Retrieve all remembered facts and profile observations about the user. Use this to recall what you know about the user before responding.",
        category: "memory",
        parameters: [],
        handler: "getUserMemory",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-user-memory",
        name: "Search User Memory",
        description: "Search user memory by keywords or topic. Returns ranked facts and profile observations that match the query. Use this instead of get-user-memory when you only need information about a specific topic.",
        category: "memory",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords or topic (e.g., 'research field', 'language preference', 'citation style')",
            required: true,
          },
          {
            name: "limit",
            type: "number",
            description: "Maximum results to return (default: 10)",
            required: false,
          },
          {
            name: "dimension",
            type: "string",
            description: "Only search within a specific profile dimension: preferences, interests, emotions, comprehension, ideas",
            required: false,
            enum: ["preferences", "interests", "emotions", "comprehension", "ideas"],
          },
        ],
        handler: "searchUserMemory",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "forget-user-fact",
        name: "Forget User Fact",
        description: "Remove an outdated or incorrect fact about the user from memory.",
        category: "memory",
        parameters: [
          {
            name: "factId",
            type: "string",
            description: "The ID of the fact to remove (obtained from get-user-memory)",
            required: true,
          },
        ],
        handler: "forgetUserFact",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "format-citation",
        name: "Format Citation",
        description: "Format a citation for an item in a specific citation style",
        category: "export",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          { name: "style", type: "string", description: "Citation style ID (e.g., apa, gb7714-2015-numeric, ieee)", required: false },
        ],
        handler: "formatCitation",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "generate-bibliography",
        name: "Generate Bibliography",
        description: "Generate a formatted bibliography for multiple items",
        category: "export",
        parameters: [
          { name: "itemIds", type: "string", description: "Comma-separated Zotero item IDs", required: true },
          { name: "style", type: "string", description: "Citation style ID", required: false },
        ],
        handler: "generateBibliography",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === AI Generation ===
      {
        id: "generate-image",
        name: "Generate Image",
        description:
          "Generate an image from a text prompt using a text-to-image model (OpenAI-compatible API only, e.g. DALL-E, Flux, Stable Diffusion). The user must have an image-gen model configured in Preferences. The image will be displayed inline.",
        category: "write",
        parameters: [
          { name: "prompt", type: "string", description: "Text prompt describing the image to generate", required: true },
          { name: "size", type: "string", description: "Image size: 1024x1024, 1024x1792, or 1792x1024", required: false, default: "1024x1024" },
        ],
        handler: "generateImage",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Code Execution ===
      {
        id: "execute-code",
        name: "Execute Code",
        description:
          "Execute code in JavaScript, Python, Node.js, PowerShell, or Bash. User confirmation is required unless the command is whitelisted in preferences. Use for calculations, data processing, file operations, or any task requiring code execution.",
        category: "utility",
        parameters: [
          {
            name: "language",
            type: "string",
            description: "Programming language to execute",
            required: true,
            enum: ["javascript", "python", "node", "powershell", "bash"],
          },
          {
            name: "code",
            type: "string",
            description: "Source code to execute",
            required: true,
          },
          {
            name: "timeout",
            type: "number",
            description: "Timeout in milliseconds (default: 300000 = 5min, configurable in preferences)",
            required: false,
          },
        ],
        handler: "executeCode",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Skill Editing ===
      {
        id: "get-skill",
        name: "Get Skill",
        description:
          "Read the raw markdown content of an existing skill (builtin or custom). Use before editing a skill.",
        category: "tools",
        parameters: [
          { name: "skillId", type: "string", description: "Skill ID to read", required: true },
        ],
        handler: "getSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "edit-skill",
        name: "Edit Skill",
        description:
          "Update an existing custom skill by providing the complete new markdown content. Builtin skills cannot be edited.",
        category: "write",
        parameters: [
          { name: "skillId", type: "string", description: "Skill ID to edit", required: true },
          { name: "content", type: "string", description: "Complete new skill markdown content (frontmatter + body)", required: true },
        ],
        handler: "editSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-skill",
        name: "Delete Skill",
        description:
          "Delete a custom skill permanently. Builtin skills cannot be deleted.",
        category: "write",
        parameters: [
          { name: "skillId", type: "string", description: "Skill ID to delete", required: true },
        ],
        handler: "deleteSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Dynamic Skill Creation ===
      {
        id: "create-skill",
        name: "Create Skill",
        description:
          "Create a new custom skill or tool by writing a .md file. Immediately available after creation. Three modes: (1) Code-based tool: provide language + code; (2) Workflow skill: provide allowedTools + body with step-by-step instructions; (3) Plain tool: just id + name + description.",
        category: "utility",
        parameters: [
          { name: "id", type: "string", description: "Unique skill ID in kebab-case (e.g., my-analysis-skill)", required: true },
          { name: "name", type: "string", description: "Human-readable skill name", required: true },
          { name: "description", type: "string", description: "What the skill does — used as the AI tool description", required: true },
          { name: "category", type: "string", description: "Skill category (default: custom)", required: false },
          { name: "language", type: "string", description: "Programming language for code-based skills", required: false, enum: ["javascript", "python", "node", "powershell", "bash"] },
          { name: "code", type: "string", description: "Source code to execute when the skill is invoked", required: false },
          { name: "allowedTools", type: "array", description: "For workflow skills: list of tool IDs this skill may call (e.g., [search-library, get-item, create-note])", required: false, items: { type: "string" } },
          { name: "body", type: "string", description: "For workflow skills: markdown body with step-by-step instructions describing how to orchestrate tools", required: false },
          {
            name: "parameters",
            type: "array",
            description: "Skill parameters definition",
            required: false,
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                type: { type: "string" },
                description: { type: "string" },
                required: { type: "boolean" },
                enum: { type: "array", items: { type: "string" } },
                default: {},
              },
            },
          },
        ],
        handler: "createSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ];

    for (const skill of builtinSkills) {
      // Apply i18n: use localized name/desc with fallback to English originals
      skill.name = getString(`skill-${skill.id}-name` as any, { fallback: skill.name });
      skill.description = getString(`skill-${skill.id}-desc` as any, { fallback: skill.description });
      this.skills.set(skill.id, skill);
    }
  }

  getSkill(id: string): SkillConfig | undefined {
    return this.skills.get(id);
  }

  listSkills(): SkillConfig[] {
    return Array.from(this.skills.values());
  }

  listSkillsByCategory(category: string): SkillConfig[] {
    return Array.from(this.skills.values()).filter(
      (s) => s.category === category,
    );
  }

  private static readonly WRITE_SKILL_IDS = new Set([
    "update-note", "delete-note", "delete-item", "append-to-note",
    "update-tags",
    "create-collection", "delete-collection", "add-to-collection",
    "remove-from-collection", "move-to-collection",
    "update-item-field", "export-notes", "export-docx", "import-article",
    "find-and-attach-pdf", "download-pdf-from-url", "attach-web-snapshot",
    "synthesize-notes", "task-create", "task-update", "task-delete",
    "execute-code", "create-skill",
    "edit-skill", "delete-skill",
  ]);

  /**
   * Check if a skill is a write/modify operation.
   * Used to filter tools in chat mode (read-only).
   */
  static isWriteSkill(skillId: string): boolean {
    return SkillManager.WRITE_SKILL_IDS.has(skillId);
  }

  /**
   * Convert enabled skills to AI tool definitions for function calling.
   * Disabled skills are filtered out.
   */
  toAITools(): AITool[] {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    return Array.from(this.skills.values())
      .filter((s) => !disabled.includes(s.id))
      .map((skill) => {
        const schema = {
          type: "object" as const,
          properties: Object.fromEntries(
            skill.parameters.map((p) => [
              p.name,
              {
                type: p.type,
                description: p.description,
                ...(p.enum ? { enum: p.enum } : {}),
              },
            ]),
          ),
          required: skill.parameters.filter((p) => p.required).map((p) => p.name),
        };
        return {
          type: "function" as const,
          function: {
            name: skill.id,
            description: skill.description,
            parameters: schema,
            inputSchema: schema,
          },
        };
      });
  }

  /**
   * Convert enabled read-only skills to AI tool definitions.
   * Excludes all write/modify skills — safe for chat mode.
   */
  toReadOnlyTools(): AITool[] {
    const disabled: string[] = JSON.parse((getPref("skills.disabled") as string) || "[]");
    return Array.from(this.skills.values())
      .filter((s) => !disabled.includes(s.id) && !SkillManager.WRITE_SKILL_IDS.has(s.id))
      .map((skill) => {
        const schema = {
          type: "object" as const,
          properties: Object.fromEntries(
            skill.parameters.map((p) => [
              p.name,
              {
                type: p.type,
                description: p.description,
                ...(p.enum ? { enum: p.enum } : {}),
              },
            ]),
          ),
          required: skill.parameters.filter((p) => p.required).map((p) => p.name),
        };
        return {
          type: "function" as const,
          function: {
            name: skill.id,
            description: skill.description,
            parameters: schema,
            inputSchema: schema,
          },
        };
      });
  }

  /**
   * Execute a skill by tool call.
   *
   * Note: Progress tracking is handled at the AgentEngine level.
   * The progress for "executing skill X" is created by AgentEngine before
   * calling this method. If more granular progress is needed within a skill
   * (e.g., for multi-step operations), the skill handler can use ProgressTracker
   * directly to create sub-progress entries.
   *
   * Provider switching: This method temporarily switches the active AI provider
   * based on SKILL_FEATURE_MAP before executing the skill, then restores the
   * previous provider. This ensures each skill uses the correct provider without
   * modifying skill implementations.
   */
  async executeToolCall(
    toolCall: AIToolCall,
    sessionId?: string,
  ): Promise<SkillExecutionResult> {
    const toolName = toolCall.function.name;
    const toolArgs = toolCall.function.arguments;
    const isWrite = SkillManager.isWriteSkill(toolName);

    // 1. Check cache for non-write tools
    if (!isWrite) {
      const cached = toolResultCache.get(toolName, toolArgs);
      if (cached) return cached;
    }

    const skill = this.skills.get(toolName);
    if (!skill) {
      return {
        success: false,
        data: null,
        error: `Unknown skill: ${toolName}`,
      };
    }

    try {
      const args = JSON.parse(toolArgs);

      if (skill.handler && (executeSkill as any)[skill.handler]) {
        // === Feature-based provider switching ===
        // Determine which AI feature this skill belongs to
        const feature: AIFeature = SKILL_FEATURE_MAP[skill.id] || "chat";
        const modelId = ConfigManager.getModelForFeature(feature);
        const registry = AIProviderRegistry;
        const previousProviderId = registry.getActiveId();

        // Temporarily switch to the appropriate provider
        registry.setActiveProvider(modelId);

        try {
          // Capture pre-state BEFORE execution for undo support
          let preState: any = null;
          if (isWrite && sessionId && (executeSkill as any).capturePreState) {
            try {
              preState = await (executeSkill as any).capturePreState(toolName, args);
            } catch {
              // Pre-state capture failure should not break tool execution
            }
          }

          const result = await (executeSkill as any)[skill.handler].call(executeSkill, args);
          const executionResult: SkillExecutionResult = { success: true, data: result };

          // Record undo entry for successful write operations
          if (isWrite && sessionId && (executeSkill as any).captureUndo) {
            try {
              const undoEntry = await (executeSkill as any).captureUndo(toolName, args, result, preState);
              if (undoEntry) {
                undoStore.push(sessionId, {
                  toolCallId: toolCall.id || `tc-${Date.now()}`,
                  toolName,
                  description: undoEntry.description || toolName,
                  timestamp: Date.now(),
                  undoAction: undoEntry.revert,
                });
              }
            } catch {
              // Undo capture failure should not break tool execution
            }
          }

          // 2. Cache successful non-write results
          if (!isWrite) {
            toolResultCache.set(toolName, toolArgs, executionResult, false);
          }

          return executionResult;
        } finally {
          // Restore previous provider
          registry.setActiveProvider(previousProviderId);
        }
      }

      // === Code-based custom skill execution ===
      // If the skill has language + code but no registered handler,
      // execute via the code execution system (with permission check)
      if (!skill.handler && skill.language && skill.code) {
        const { executeCodeSkill } = await import("./builtin/atomic/code-executor");
        const result = await executeCodeSkill({
          language: skill.language,
          code: skill.code,
          inputArgs: args, // pass AI tool call arguments to the script
        });
        const executionResult: SkillExecutionResult = {
          success: result.success,
          data: result,
          error: result.success ? undefined : result.stderr,
        };
        return executionResult;
      }

      return {
        success: false,
        data: null,
        error: `No handler for skill: ${skill.id}`,
      };
    } catch (e: any) {
      return {
        success: false,
        data: null,
        error: `Execution error: ${e.message || String(e)}`,
      };
    }
  }
}

export default new SkillManager();

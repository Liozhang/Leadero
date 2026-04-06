import type {
  SkillConfig,
  SkillExecutionResult,
} from "../../types/skill";
import type { AITool, AIToolCall } from "../../types/ai";
import { parseSkillMarkdown, skillFromParsed } from "./SkillParser";

import { executeSkill } from "./builtin/registry";
import { getPref, setPref } from "../../utils/prefs";
import progressTracker from "../progress/ProgressTracker";

export class SkillManager {
  private skills: Map<string, SkillConfig> = new Map();
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await this.loadPresetSkills();

    // Load custom skills from user-configured directory
    const customDir = getPref("skills.customDir") as string;
    if (customDir) {
      await this.loadCustomSkills(customDir);
    }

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
            const parsed = parseSkillMarkdown(content as string);
            if (parsed.frontmatter.id) {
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

  async reload(): Promise<void> {
    this.skills.clear();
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

  private async loadPresetSkills(): Promise<void> {
    const presetFiles = [
      "search-items.md",
      "summarize-pdf.md",
      "generate-notes.md",
      "manage-citations.md",
      "analyze-paper.md",
      "explain-text.md",
      "summarize-section.md",
      "cross-paper-qa.md",
      "compare-papers.md",
      "cluster-annotations.md",
      "synthesize-notes.md",
    ];

    for (const filename of presetFiles) {
      try {
        const url = `chrome://zoteroclaw/content/skills/${filename}`;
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

    // Register builtin skills (those with handler functions)
    this.registerBuiltinSkills();
  }

  private registerBuiltinSkills(): void {
    const builtinSkills: SkillConfig[] = [
      // === Search and Retrieval ===
      {
        id: "search-items",
        name: "Search Items",
        description:
          "Search the Zotero library for items matching a query. Returns item titles, authors, and IDs.",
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
        handler: "searchItems",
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
          "Get all annotations (highlights, notes) from a specific item's PDF attachments.",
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
        ],
        handler: "getPdfText",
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
        id: "add-tags",
        name: "Add Tags",
        description: "Add one or more tags to an item.",
        category: "tags",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to add tags to",
            required: true,
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to add",
            required: true,
          },
        ],
        handler: "addTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "remove-tags",
        name: "Remove Tags",
        description: "Remove one or more tags from an item.",
        category: "tags",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to remove tags from",
            required: true,
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to remove",
            required: true,
          },
        ],
        handler: "removeTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "set-tags",
        name: "Set Tags",
        description: "Replace all tags on an item with new tags.",
        category: "tags",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to set tags on",
            required: true,
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to set (replaces existing)",
            required: true,
          },
        ],
        handler: "setTags",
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

      // === External Academic Search ===
      {
        id: "search-external-articles",
        name: "Search External Articles",
        description:
          "Search external academic databases (Semantic Scholar, CrossRef) for research articles by keyword. Returns titles, authors, abstracts, DOIs, and citation counts. Use this to discover new papers not yet in the library.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords or phrase",
            required: true,
          },
          {
            name: "source",
            type: "string",
            description: "Which academic database to search",
            required: false,
            enum: ["semantic-scholar", "crossref"],
            default: "semantic-scholar",
          },
          {
            name: "year",
            type: "string",
            description: "Year filter, e.g. '2023' or '2022-2024' (Semantic Scholar only)",
            required: false,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum number of results to return (1-20)",
            required: false,
            default: 10,
          },
          {
            name: "author",
            type: "string",
            description: "Filter by author name (CrossRef only)",
            required: false,
          },
          {
            name: "journal",
            type: "string",
            description: "Filter by journal name (CrossRef only)",
            required: false,
          },
          {
            name: "sort",
            type: "string",
            description: "Sort order",
            required: false,
            enum: ["relevance", "published", "cited"],
            default: "relevance",
          },
        ],
        handler: "searchExternalArticles",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-academic-literature",
        name: "Search Academic Literature",
        description:
          "Search across ALL academic databases (OpenAlex, Semantic Scholar, CrossRef, arXiv, bioRxiv, CORE, Europe PMC) simultaneously. Results are deduplicated by DOI. Returns the most comprehensive set of papers with PDF/OA links when available. Use this for broad literature discovery.",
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
            enum: ["openalex", "semantic-scholar", "crossref", "arxiv", "biorxiv", "core", "europe-pmc", "dimensions"],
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
        id: "search-openalex",
        name: "Search OpenAlex",
        description:
          "Search OpenAlex (250M+ works) for academic papers across all disciplines. Returns metadata, OA links, and citation counts. No API key required.",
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
            description: "Max results (1-25)",
            required: false,
            default: 10,
          },
          {
            name: "author",
            type: "string",
            description: "Filter by author name",
            required: false,
          },
          {
            name: "journal",
            type: "string",
            description: "Filter by journal name",
            required: false,
          },
          {
            name: "sort",
            type: "string",
            description: "Sort order",
            required: false,
            enum: ["relevance", "cited", "published"],
            default: "relevance",
          },
        ],
        handler: "searchOpenAlex",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-arxiv",
        name: "Search arXiv",
        description:
          "Search arXiv preprints. Returns metadata and PDF download links. Best for physics, math, CS, and related fields.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results (1-25)",
            required: false,
            default: 10,
          },
          {
            name: "author",
            type: "string",
            description: "Filter by author name",
            required: false,
          },
          {
            name: "sort",
            type: "string",
            description: "Sort order",
            required: false,
            enum: ["relevance", "submittedDate"],
            default: "relevance",
          },
        ],
        handler: "searchArxiv",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-biorxiv",
        name: "Search bioRxiv",
        description:
          "Search bioRxiv preprints in biology and life sciences. Returns metadata and PDF download links.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results (1-25)",
            required: false,
            default: 10,
          },
        ],
        handler: "searchBiorxiv",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-core",
        name: "Search CORE",
        description:
          "Search CORE for open access papers. Returns metadata and full-text download URLs when available.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results (1-20)",
            required: false,
            default: 10,
          },
        ],
        handler: "searchCORE",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-europe-pmc",
        name: "Search Europe PMC",
        description:
          "Search Europe PMC for biomedical and life science literature. Returns metadata, open access status, and full-text links.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords or MeSH terms",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results (1-25)",
            required: false,
            default: 10,
          },
        ],
        handler: "searchEuropePMC",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-web",
        name: "Search Web",
        description:
          "Search the web using a web search engine (DuckDuckGo, Brave, Tavily, SerpAPI/Google, Google Custom Search). Returns titles, URLs, and snippets. Use this for general web searches, finding non-academic resources, or getting current information.",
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
            enum: ["duckduckgo", "brave", "tavily", "serpapi", "google"],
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
        id: "search-dimensions",
        name: "Search Dimensions",
        description:
          "Search Dimensions database for academic publications, grants, patents, and clinical trials. Requires API key configured in preferences.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results (1-25)",
            required: false,
          },
        ],
        handler: "searchDimensions",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "import-article-by-doi",
        name: "Import Article by DOI",
        description:
          "Import one or more research articles into the Zotero library using their DOIs. Creates new library items with full metadata. Supports batch import. IMPORTANT: You MUST confirm with the user before importing.",
        category: "write",
        parameters: [
          {
            name: "dois",
            type: "array",
            description: "DOIs of the articles (e.g. ['10.1000/xyz123', '10.1000/abc456']). Supports batch.",
            items: { type: "string" },
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional collection ID to add the imported items to",
            required: false,
          },
        ],
        handler: "importArticleByDOI",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "import-article-by-arxiv",
        name: "Import Article by arXiv ID",
        description:
          "Import an arXiv preprint into the Zotero library using its arXiv ID. Creates a new library item with full metadata. Optionally add to a collection. IMPORTANT: You MUST confirm with the user before importing — tell them the article title and arXiv ID, then ask 'Import this article?'",
        category: "write",
        parameters: [
          {
            name: "arxivId",
            type: "string",
            description: "arXiv ID (e.g. '2301.00001' or full URL like 'https://arxiv.org/abs/2301.00001')",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional collection ID to add the imported item to",
            required: false,
          },
        ],
        handler: "importArticleByArXiv",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "import-article-by-title",
        name: "Import Article by Title",
        description:
          "Import a research article into the Zotero library by searching for its title. Searches CrossRef to find the DOI, then imports with full metadata. Best for known papers where you have the exact title. IMPORTANT: You MUST confirm with the user before importing — tell them the matched article title and DOI, then ask 'Import this article?'",
        category: "write",
        parameters: [
          {
            name: "title",
            type: "string",
            description: "Exact or approximate title of the article",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional collection ID to add the imported item to",
            required: false,
          },
        ],
        handler: "importArticleByTitle",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "import-article-by-url",
        name: "Import Article by URL",
        description:
          "Import a research article from a URL into the Zotero library. Uses Zotero's translator system to extract metadata from publisher pages, academic databases, etc. IMPORTANT: You MUST confirm with the user before importing — tell them the article title and source, then ask 'Import this article?'",
        category: "write",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "URL of the article page",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional collection ID to add the imported item to",
            required: false,
          },
        ],
        handler: "importArticleByUrl",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "import-article-by-isbn",
        name: "Import Book by ISBN",
        description:
          "Import a book into the Zotero library using its ISBN. Tries Google Books API first, falls back to WorldCat. Creates a new library item with full metadata. IMPORTANT: You MUST confirm with the user before importing — tell them the book title and ISBN, then ask 'Import this book?'",
        category: "write",
        parameters: [
          {
            name: "isbn",
            type: "string",
            description: "ISBN (10 or 13 digits)",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional collection ID to add the imported item to",
            required: false,
          },
        ],
        handler: "importArticleByISBN",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "import-article-by-pmid",
        name: "Import Article by PubMed ID",
        description:
          "Import a biomedical article into the Zotero library using its PubMed ID (PMID). Creates a new library item with full metadata. IMPORTANT: You MUST confirm with the user before importing — tell them the article title and PMID, then ask 'Import this article?'",
        category: "write",
        parameters: [
          {
            name: "pmid",
            type: "string",
            description: "PubMed ID (e.g. '12345678')",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional collection ID to add the imported item to",
            required: false,
          },
        ],
        handler: "importArticleByPMID",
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
          "Automatically find and download an open-access PDF for a library item. Queries Unpaywall, OpenAlex, Semantic Scholar, arXiv, bioRxiv, and Sci-Hub. Skips if the item already has a PDF attachment (unless force=true).",
        category: "write",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID to find PDF for",
            required: true,
          },
          {
            name: "force",
            type: "boolean",
            description: "Download even if a PDF already exists",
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
          "Trace the citation chain of a paper: find which papers it references and which papers cite it. Uses Semantic Scholar API. Also checks which cited/related papers already exist in the Zotero library.",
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
        id: "sort-by-relevance",
        name: "Sort Items by Relevance",
        description:
          "Sort items in a collection (or given list) by relevance to a research question using embedding similarity. Returns ranked list with relevance scores.",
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
        handler: "sortByRelevance",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-annotations",
        name: "Search Annotations Across Papers",
        description:
          "Search through annotations/highlights across papers using semantic similarity. Find relevant passages even across different papers.",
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
          "Find potential duplicate items in the library based on DOI, ISBN, title similarity, and author matches. Returns groups of duplicate candidates for review.",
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
          "Merge two duplicate items into one. The primary item is kept; attachments, notes, tags, and collections from the secondary item are migrated. The secondary item is permanently deleted.",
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
          "Merge an entire duplicate set into a single item. Keeps the primaryItemID, migrates all attachments/notes/tags/collections from other items in the set, then deletes them. Use this instead of calling duplicates-merge multiple times — one call handles the whole set.",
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
        id: "batch-update-tags",
        name: "Batch Update Tags",
        description: "Add or remove tags from multiple items at once.",
        category: "batch",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Array of item IDs to update",
            required: true,
          },
          {
            name: "action",
            type: "string",
            description: "Whether to add or remove tags",
            required: true,
            enum: ["add", "remove"],
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to add or remove",
            required: true,
          },
        ],
        handler: "batchUpdateTags",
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
          "Summarize a specific section of a paper by extracting text from a page range.",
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
      // === Subtask Execution ===
      {
        id: "dispatch_background_task",
        name: "Execute Subtask",
        description:
          "Execute a subtask synchronously with its own bounded tool loop. " +
          "The subtask runs independently (up to maxIterations steps) and returns the result directly. " +
          "Useful for multi-step operations like batch processing, multi-source search, or data analysis " +
          "where you want the AI to autonomously use tools before reporting back. " +
          "The result will be returned as this tool's output -- you will see it immediately.",
        category: "agent",
        parameters: [
          {
            name: "taskName",
            type: "string",
            description: "Short name for the subtask",
            required: true,
          },
          {
            name: "taskPrompt",
            type: "string",
            description: "Detailed instructions for the subtask. The subtask AI will use available tools to complete this.",
            required: true,
          },
          {
            name: "maxIterations",
            type: "number",
            description: "Maximum tool-loop iterations for the subtask (1-50, default 5)",
            required: false,
          },
        ],
        handler: "dispatchBackgroundTask",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ];

    for (const skill of builtinSkills) {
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
    "add-tags", "remove-tags", "set-tags", "batch-update-tags",
    "create-collection", "delete-collection", "add-to-collection",
    "remove-from-collection", "move-to-collection",
    "update-item-field", "export-notes", "import-article-by-doi",
    "import-article-by-arxiv", "import-article-by-title", "import-article-by-url",
    "import-article-by-isbn", "import-article-by-pmid",
    "find-and-attach-pdf", "download-pdf-from-url", "attach-web-snapshot",
    "synthesize-notes", "task-create", "task-update", "task-delete",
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
   */
  async executeToolCall(
    toolCall: AIToolCall,
  ): Promise<SkillExecutionResult> {
    const skill = this.skills.get(toolCall.function.name);
    if (!skill) {
      return {
        success: false,
        data: null,
        error: `Unknown skill: ${toolCall.function.name}`,
      };
    }

    try {
      const args = JSON.parse(toolCall.function.arguments);

      if (skill.handler && (executeSkill as any)[skill.handler]) {
        const result = await (executeSkill as any)[skill.handler](args);
        return { success: true, data: result };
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

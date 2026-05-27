/**
 * PromptTemplateManager - Load and manage user-configurable prompt templates.
 *
 * Prompt templates are NOT callable tools. They are instruction texts
 * injected into customInstructions so the AI knows HOW to approach a task
 * using the available atomic tools.
 *
 * Storage: .md files (builtin in chrome://leadero/content/prompts/,
 * custom from user-configured directory via prompts.customDir preference).
 */

import type { PromptTemplate } from "../../types/promptTemplate";
import { parseSkillMarkdown } from "../skill/SkillParser";
import { getPrefDynamic } from "../../utils/prefs";
import { getString } from "../../utils/locale";

const BUILTIN_FILES = [
  // Reading & Analysis
  "summarize-pdf.md",
  "analyze-paper.md",
  "generate-notes.md",
  "manage-citations.md",
  "cross-paper-compare.md",
  "annotation-synthesis.md",
  "grandma-explainer.md",
  // Research
  "literature-review.md",
  "research-gap.md",
  "methodology-critique.md",
  "hypothesis-generation.md",
  "systematic-review.md",
  "knowledge-graph.md",
  // Writing
  "writing-assistant.md",
  "polish-article.md",
  "format-review.md",
  // Workflow
  "new-paper-triage.md",
  "rss-review.md",
  "reading-progress.md",
  // Organization
  "collection-reorganize.md",
  // Maintenance
  "tag-cleanup.md",
  "attachment-management.md",
  // Export
  "export-bibliography.md",
];

class PromptTemplateManager {
  private templates: Map<string, PromptTemplate> = new Map();
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await this.loadBuiltinTemplates();

    const customDir = getPrefDynamic("prompts.customDir") as string;
    if (customDir) {
      await this.loadCustomTemplates(customDir);
    }

    this.initialized = true;
  }

  private async loadBuiltinTemplates(): Promise<void> {
    for (const filename of BUILTIN_FILES) {
      try {
        const url = `chrome://leadero/content/prompts/${filename}`;
        const response = await Zotero.HTTP.request("GET", url, {
          responseType: "text",
        });
        const content = response.response as string;
        const parsed = parseSkillMarkdown(content);
        if (parsed.frontmatter.id) {
          const id = parsed.frontmatter.id;
          // Apply i18n: localized name/desc with fallback to frontmatter (Chinese)
          const name = getString(`prompt-${id}-name` as any, { fallback: parsed.frontmatter.name });
          const description = getString(`prompt-${id}-desc` as any, { fallback: parsed.frontmatter.description });
          this.templates.set(id, {
            id,
            name,
            description,
            category: parsed.frontmatter.category || "general",
            content: parsed.body,
            source: "builtin",
          });
        }
      } catch (e) {
        // Silently skip unreadable files
      }
    }
  }

  private async loadCustomTemplates(dirPath: string): Promise<void> {
    try {
      const dir = Zotero.File.pathToFile(dirPath);
      if (!dir || !dir.isDirectory()) {
        return;
      }

      const entries = dir.directoryEntries;
      while (entries.hasMoreElements()) {
        const file = entries.getNext().QueryInterface(Components.interfaces.nsIFile) as any;
        if (file.isFile() && file.leafName.endsWith(".md")) {
          try {
            const filePath = file.path as string;
            const content = await Zotero.File.getContentsAsync(filePath);
            const parsed = parseSkillMarkdown(content as string);
            if (parsed.frontmatter.id) {
              // Custom templates override builtin with same id
              this.templates.set(parsed.frontmatter.id, {
                id: parsed.frontmatter.id,
                name: parsed.frontmatter.name,
                description: parsed.frontmatter.description,
                category: parsed.frontmatter.category || "custom",
                content: parsed.body,
                source: "custom",
                filePath: filePath,  // Store file path for external editing
              });
            }
          } catch (e) {
            // Silently skip unparseable files
          }
        }
      }
    } catch (e) {
      // Silently skip unreadable directory
    }
  }

  async reload(): Promise<void> {
    this.templates.clear();
    this.initialized = false;
    await this.initialize();
  }

  listTemplates(): PromptTemplate[] {
    return Array.from(this.templates.values());
  }

  getTemplate(id: string): PromptTemplate | undefined {
    return this.templates.get(id);
  }
}

const promptTemplateManager = new PromptTemplateManager();
export default promptTemplateManager;
export { PromptTemplateManager };

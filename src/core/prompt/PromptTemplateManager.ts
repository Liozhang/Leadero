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
  "methodology-critique.md",
  "hypothesis-generation.md",
  "systematic-review.md",
  "knowledge-graph.md",
  "research-clarification.md",
  "research-execution.md",
  "research-review.md",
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
  // Specialized
  "paper-structure.md",
  "smart-annotation.md",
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

  /**
   * Serialize frontmatter data + body to markdown format.
   */
  private static yamlQuote(value: string): string {
    if (/[":#>|'&!*?`@\n\r]/.test(value)) {
      return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    }
    return value;
  }

  private static serializeTemplateMarkdown(
    frontmatter: { id: string; name: string; description: string; category: string },
    body: string,
  ): string {
    let md = "---\n";
    md += `id: ${PromptTemplateManager.yamlQuote(frontmatter.id)}\n`;
    md += `name: ${PromptTemplateManager.yamlQuote(frontmatter.name)}\n`;
    md += `description: ${PromptTemplateManager.yamlQuote(frontmatter.description)}\n`;
    md += `category: ${PromptTemplateManager.yamlQuote(frontmatter.category)}\n`;
    md += "---\n\n";
    md += body;
    return md;
  }

  /**
   * Save a new custom template to the custom directory.
   * Throws if customDir is not configured.
   */
  async saveCustomTemplate(data: {
    id: string;
    name: string;
    description: string;
    category: string;
    content: string;
  }): Promise<string> {
    const customDir = getPrefDynamic("prompts.customDir") as string;
    if (!customDir) {
      throw new Error(getString("prefs-prompts-dir-required") || "Please set a custom templates directory first.");
    }

    const dir = Zotero.File.pathToFile(customDir);
    if (!dir) {
      throw new Error(getString("prefs-prompts-dir-required") || "Invalid custom templates directory path.");
    }
    if (!dir.isDirectory()) {
      dir.create(Components.interfaces.nsIFile.DIRECTORY_TYPE, 0o755);
    }

    // Sanitize id for filename
    const safeId = data.id.replace(/[\\/:*?"<>|]/g, "-");
    const destFile = dir.clone();
    destFile.append(`${safeId}.md`);

    const content = PromptTemplateManager.serializeTemplateMarkdown(
      { id: data.id, name: data.name, description: data.description, category: data.category },
      data.content,
    );
    await Zotero.File.putContentsAsync(destFile, content);
    await this.reload();
    return data.id;
  }

  /**
   * Update an existing custom template. Throws if template is builtin or has no filePath.
   */
  async updateCustomTemplate(id: string, updates: {
    name: string;
    description: string;
    category: string;
    content: string;
  }): Promise<void> {
    const existing = this.templates.get(id);
    if (!existing || existing.source !== "custom" || !existing.filePath) {
      throw new Error(getString("prefs-cannot-edit-builtin") || "Cannot edit: builtin template or unknown file path.");
    }

    const content = PromptTemplateManager.serializeTemplateMarkdown(
      { id, name: updates.name, description: updates.description, category: updates.category },
      updates.content,
    );

    const file = Zotero.File.pathToFile(existing.filePath);
    await Zotero.File.putContentsAsync(file, content);
    await this.reload();
  }
}

const promptTemplateManager = new PromptTemplateManager();
export default promptTemplateManager;
export { PromptTemplateManager };

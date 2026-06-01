/**
 * Format specification loader.
 *
 * Loads predefined format templates from chrome://leadero/content/format-templates/
 */

export interface TemplateInfo {
  id: string;
  name: string;
  description: string;
  cslStyleId: string;
}

const BUILTIN_TEMPLATES: TemplateInfo[] = [
  {
    id: "ieee",
    name: "IEEE",
    description: "IEEE conference/journal format",
    cslStyleId: "ieee",
  },
  {
    id: "apa",
    name: "APA 7th Edition",
    description: "APA 7th edition format",
    cslStyleId: "apa",
  },
  {
    id: "springer",
    name: "Springer Nature",
    description: "Springer Nature journal format",
    cslStyleId: "springer-basic-author-date",
  },
  {
    id: "elsevier",
    name: "Elsevier",
    description: "Elsevier journal format",
    cslStyleId: "elsevier-with-titles",
  },
  {
    id: "gb-t7714",
    name: "GB/T 7714-2015",
    description: "Chinese national bibliography standard",
    cslStyleId: "gb7714-2015-numeric",
  },
];

/**
 * Load a predefined format specification template.
 * @returns The spec text, or null if source is "custom" or "attachment".
 */
export async function loadFormatSpec(source: string): Promise<string | null> {
  if (source === "custom" || source === "attachment") return null;

  const template = BUILTIN_TEMPLATES.find((t) => t.id === source);
  if (!template) return null;

  try {
    const url = `chrome://leadero/content/format-templates/${source}.md`;
    const response = await Zotero.HTTP.request("GET", url, {
      responseType: "text",
    });
    return (response.response as string) || null;
  } catch {
    return null;
  }
}

/**
 * List available predefined format templates.
 */
export function listTemplates(): TemplateInfo[] {
  return [
    ...BUILTIN_TEMPLATES,
    {
      id: "attachment",
      name: "Attachment Document",
      description: "Use a PDF, LaTeX, or DOCX attachment from your Zotero library as format guide",
      cslStyleId: "",
    },
    {
      id: "custom",
      name: "Custom",
      description: "Provide your own format specification text",
      cslStyleId: "",
    },
  ];
}

/**
 * Get the CSL style ID for a predefined template.
 * Returns empty string for non-predefined sources.
 */
export function getCslStyleId(source: string): string {
  const template = BUILTIN_TEMPLATES.find((t) => t.id === source);
  return template?.cslStyleId ?? "";
}

// Re-export for backward compatibility
export { loadAttachmentSpec } from "./attachment-text-extractor";

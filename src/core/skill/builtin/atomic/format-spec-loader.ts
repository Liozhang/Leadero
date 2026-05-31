/**
 * Format specification loader.
 *
 * Loads predefined format templates from chrome://leadero/content/format-templates/
 * or extracts text from a Zotero attachment (PDF / LaTeX / DOCX) for use as a format guide.
 *
 * DOCX parsing uses Zotero's built-in nsIZipReader to decompress the ZIP archive
 * and extracts text from word/document.xml.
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
 * Extract text from a Zotero attachment (PDF / LaTeX / DOCX) for use as a format guide.
 *
 * Detection strategy:
 * 1. Check file extension of the attachment
 * 2. Route to the appropriate extractor
 * 3. Truncate result to MAX_CHARS characters
 */
export async function loadAttachmentSpec(attachmentItemId: number): Promise<string> {
  const item = await Zotero.Items.getAsync(attachmentItemId);
  if (!item) return "";

  // Resolve to file attachment
  const file = await item.getFilePathAsync?.();
  if (!file) return "";

  const ext = file.split(".").pop()?.toLowerCase() || "";

  let text = "";
  switch (ext) {
    case "pdf":
      text = await extractFromPdf(attachmentItemId);
      break;
    case "tex":
    case "latex":
    case "ltx":
      text = await extractFromLatex(file);
      break;
    case "docx":
      text = await extractFromDocx(file);
      break;
    case "doc":
      text = "[.doc format is not supported. Please convert the file to .docx and try again.]";
      break;
    default:
      text = "";
  }

  if (!text) return "";

  const MAX_CHARS = 8000;
  return text.length > MAX_CHARS
    ? text.slice(0, MAX_CHARS) + "\n\n[... specification truncated ...]"
    : text;
}

/**
 * @deprecated Use loadAttachmentSpec() instead.
 */
export async function loadPdfSpec(pdfItemId: number): Promise<string> {
  return loadAttachmentSpec(pdfItemId);
}

// ── Extractors ──────────────────────────────────────────────────

async function extractFromPdf(attachmentItemId: number): Promise<string> {
  const { getPdfFullText } = await import("../../../pdf/PdfTextProvider");
  const result = await getPdfFullText(attachmentItemId, 10);
  return result?.text || "";
}

async function extractFromLatex(filePath: string): Promise<string> {
  try {
    const content = await Zotero.File.getContentsAsync(filePath);
    return (content as string) || "";
  } catch {
    return "";
  }
}

/**
 * Extract text from a DOCX file using Zotero's built-in nsIZipReader.
 * DOCX is a ZIP archive; the main text is in word/document.xml.
 */
async function extractFromDocx(filePath: string): Promise<string> {
  try {
    const zipReader = Components.classes["@mozilla.org/libjar/zip-reader;1"]
      .createInstance(Components.interfaces.nsIZipReader) as any;

    const localFile = Zotero.File.pathToFile(filePath);
    zipReader.open(localFile);

    // Extract word/document.xml
    const entry = "word/document.xml";
    if (!zipReader.hasEntry(entry)) {
      zipReader.close();
      return "";
    }

    // Read entry into a string
    const inputStream = zipReader.getInputStream(entry);
    const scriptableStream = Components.classes["@mozilla.org/scriptableinputstream;1"]
      .createInstance(Components.interfaces.nsIScriptableInputStream) as any;
    scriptableStream.init(inputStream);

    let raw = "";
    while (true) {
      const chunk = scriptableStream.read(65536);
      if (!chunk) break;
      raw += chunk;
    }
    scriptableStream.close();
    inputStream.close();
    zipReader.close();

    // Parse XML and extract text content from <w:t> elements
    return parseDocxXml(raw);
  } catch {
    return "";
  }
}

/**
 * Extract text from DOCX document.xml by parsing <w:t> text nodes.
 * Uses DOMParser (available in Zotero's Gecko environment).
 */
function parseDocxXml(xml: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "application/xml");

    // Collect all <w:t> text nodes (Office Open XML text elements)
    const textNodes = doc.getElementsByTagName("w:t");
    const paragraphs: string[] = [];
    let currentPara: string[] = [];

    // Walk through <w:p> paragraphs
    const paraNodes = doc.getElementsByTagName("w:p");
    for (let i = 0; i < paraNodes.length; i++) {
      const tNodes = paraNodes[i].getElementsByTagName("w:t");
      currentPara = [];
      for (let j = 0; j < tNodes.length; j++) {
        const txt = tNodes[j].textContent || "";
        if (txt) currentPara.push(txt);
      }
      if (currentPara.length > 0) {
        paragraphs.push(currentPara.join(""));
      }
    }

    return paragraphs.join("\n");
  } catch {
    // Fallback: simple regex extraction
    return xml
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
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

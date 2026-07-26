/**
 * Attachment text extractor.
 *
 * Extracts text from a Zotero attachment (PDF / LaTeX / DOCX) for use as a format guide.
 *
 * DOCX parsing uses Zotero's built-in nsIZipReader to decompress the ZIP archive
 * and extracts text from word/document.xml.
 */

/**
 * Extract text from a Zotero attachment (PDF / LaTeX / DOCX) for use as a format guide.
 *
 * Detection strategy:
 * 1. Check file extension of the attachment
 * 2. Route to the appropriate extractor
 * 3. Truncate result to MAX_CHARS characters
 */
export async function loadAttachmentSpec(attachmentItemId: number, signal?: AbortSignal): Promise<string> {
  const item = await Zotero.Items.getAsync(attachmentItemId);
  if (!item) return "";

  // Resolve to file attachment
  const file = await item.getFilePathAsync?.();
  if (!file) return "";

  const ext = file.split(".").pop()?.toLowerCase() || "";

  let text: string;
  switch (ext) {
    case "pdf":
      text = await extractFromPdf(attachmentItemId, signal);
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

// ── Extractors ──────────────────────────────────────────────────

async function extractFromPdf(attachmentItemId: number, signal?: AbortSignal): Promise<string> {
  // Try OpenDataLoader first when enabled (cleaner structured text)
  try {
    const { getPref } = await import("../../../../utils/prefs");
    const { analyzePdf } = await import("../../../pdf/PdfAnalyzerPipeline");
    if (getPref("pdfParser.opendataloader.enabled") as boolean) {
      const analysis = await analyzePdf(attachmentItemId, {
        source: "opendataloader",
        maxPages: 10,
        signal,
      });
      if (analysis.filteredText && analysis.filteredText.trim().length > 0) {
        return analysis.filteredText;
      }
    }
  } catch {
    // Fall through to PdfTextProvider
  }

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
    const _textNodes = doc.getElementsByTagName("w:t");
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

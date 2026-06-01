/**
 * Web Content Fetcher — fetch and clean full-text from URLs
 *
 * Extracted from paper-scorer.ts for SRP.
 */

/**
 * Fetch full text from a URL using static HTTP + DOMParser extraction.
 * Reuses the core logic from academic-search.ts visitWebpage handler.
 */
export async function fetchFullText(url: string): Promise<string | null> {
  if (!url || !url.startsWith("http")) return null;

  try {
    const resp = await Zotero.HTTP.request("GET", url, {
      headers: {
        "X-Plugin-Name": "leadero",
        "X-Leadero-Version": "0.1.0",
        "X-Addon-ID": "leadero@leadero.dev",
      },
      responseType: "text",
      timeout: 15000,
      errorDelayMax: 0,
    } as any);

    const html = resp.responseText || "";
    if (resp.status >= 400 || !html) return null;

    // Pre-truncate to avoid DOMParser choking on huge pages
    const truncatedHtml = html.length > 500_000 ? html.substring(0, 500_000) : html;

    const parser = new DOMParser();
    const doc = parser.parseFromString(truncatedHtml, "text/html");

    // Remove boilerplate
    const removeSelectors = ["script", "style", "nav", "footer", "header", "aside", "iframe", "noscript", ".ad", ".sidebar", ".comment"];
    for (const sel of removeSelectors) {
      doc.querySelectorAll(sel).forEach((el: Element) => el.remove());
    }

    // Extract main content: article → main → largest div
    const articleEl = doc.querySelector("article");
    const mainEl = doc.querySelector("main");

    const contentEl = articleEl || mainEl || (() => {
      let maxLen = 0;
      let best: Element | null = null;
      const divs = doc.querySelectorAll("div, section");
      const limit = Math.min(divs.length, 200);
      for (let i = 0; i < limit; i++) {
        const len = (divs[i].textContent || "").length;
        if (len > maxLen) { maxLen = len; best = divs[i]; }
      }
      return best;
    })();

    if (!contentEl) return null;

    let text = (contentEl.textContent || "").replace(/\s+/g, " ").trim();
    if (text.length < 100) return null;

        text = postCleanContent(text);
    if (isGarbageContent(text)) return null;

    // Cap at 50000 chars to prevent memory bloat from huge pages
        // Consumers (scoring, AI eval) further truncate internally
    return text.length > 50_000 ? text.slice(0, 50_000) : text;
  } catch {
    return null;
  }
}

/**
 * Post-clean extracted text to remove residual noise.
 * Ported from academic content cleaning.
 */
function postCleanContent(text: string): string {
  // Remove CSS rule leakage (.cls-*, {fill:xxx}, @media, etc.)
  text = text.replace(/\.\w+-\d+\{[^}]*\}/g, "");
  text = text.replace(/\{[a-z-]+:[^}]*\}/g, "");
  text = text.replace(/@media[^{]*\{[^}]*\}/g, "");
  text = text.replace(/\.cls-\d+\{[^}]*\}/g, "");

  // Remove template variable residue
  text = text.replace(/\{\{[^}]*\}\}/g, "");
  text = text.replace(/\{\{[^}]*$/gm, "");

  // Remove lines that are pure CSS/JS (only special characters)
  const lines = text.split(/\n/);
  const cleanedLines: string[] = [];
  for (const line of lines) {
    const stripped = line.trim();
    if (!stripped) {
      cleanedLines.push("");
      continue;
    }
    // Filter pure CSS/JS lines
    if (/^[\.\#\@\{\}\;\:\-\s\(\)\dpxem%]+$/.test(stripped)) {
      continue;
    }
    cleanedLines.push(line);
  }

  return cleanedLines.join("\n").replace(/\n{4,}/g, "\n\n\n").trim();
}

/**
 * Detect whether content is garbage (CSS/JS-heavy, template variables).
 * Ported from academic content validation.
 */
function isGarbageContent(text: string): boolean {
  if (text.length < 100) return true;

  // CSS/JS code ratio too high (>30% non-natural-language characters)
  const codeChars = (text.match(/[{}();:@#.%<>\[\]]/g) || []).length;
  const totalChars = text.length;
  if (totalChars > 0 && codeChars / totalChars > 0.3) return true;

  // Pure template variable content
  const templateCount = (text.match(/\{\{/g) || []).length;
  const wordCount = text.split(/\s+/).length;
  if (templateCount > 5 && templateCount > wordCount / 10) return true;

  return false;
}

/**
 * PDF Finder - Multi-source PDF discovery and download
 *
 * Queries multiple open-access sources to find free PDFs for academic papers.
 * Sources: Unpaywall, OpenAlex, Semantic Scholar, arXiv, bioRxiv, Sci-Hub.
 */

import { getPrefDynamic } from "../../utils/prefs";

export interface PDFFinderResult {
  url: string;
  source: string;
}

export interface FindPDFOptions {
  doi?: string;
  arxivId?: string;
  title?: string;
  includeSciHub?: boolean; // default: true
}

const delay = (ms: number) => new Promise((r) => (globalThis as any).setTimeout(r, ms));

function resolveUrl(baseUrl: string, relative: string): string {
  if (relative.startsWith("http")) return relative;
  try {
    return new URL(relative, baseUrl).href;
  } catch {
    return relative;
  }
}

class PDFFinder {
  /**
   * Query Unpaywall for OA PDF.
   * Requires a real email — returns null if not configured.
   */
  async queryUnpaywall(doi: string): Promise<PDFFinderResult | null> {
    const email = getPrefDynamic("apis.unpaywall.email") as string;
    if (!email) return null;

    try {
      const resp = await Zotero.HTTP.request(
        "GET",
        `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(email)}`,
        { headers: { Accept: "application/json" }, timeout: 15000 } as any,
      );
      if (resp.status !== 200) return null;

      const data = JSON.parse(resp.responseText);
      const pdfUrl = data.best_oa_location?.url_for_pdf;
      if (pdfUrl) return { url: pdfUrl, source: "Unpaywall" };
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Query OpenAlex for OA PDF.
   * Most reliable source based on testing.
   */
  async queryOpenAlex(doi: string): Promise<PDFFinderResult | null> {
    try {
      const resp = await Zotero.HTTP.request(
        "GET",
        `https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=best_oa_location`,
        { headers: { Accept: "application/json" }, timeout: 15000 } as any,
      );
      if (resp.status !== 200) return null;

      const data = JSON.parse(resp.responseText);
      const pdfUrl = data.best_oa_location?.pdf_url;
      if (pdfUrl) return { url: pdfUrl, source: "OpenAlex" };
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Query Semantic Scholar for OA PDF.
   * Subject to rate limits (429) — uses retry with longer backoff.
   */
  async querySemanticScholar(doi: string): Promise<PDFFinderResult | null> {
    const maxRetries = 2;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const resp = await Zotero.HTTP.request(
          "GET",
          `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=openAccessPdf`,
          { headers: { Accept: "application/json" }, timeout: 15000 } as any,
        );

        if (resp.status === 429) {
          if (attempt < maxRetries) {
            await delay(5000 * (attempt + 1));
            continue;
          }
          return null;
        }

        if (resp.status !== 200) return null;

        const data = JSON.parse(resp.responseText);
        const pdfUrl = data.openAccessPdf?.url;
        if (pdfUrl) return { url: pdfUrl, source: "Semantic Scholar" };
        return null;
      } catch {
        if (attempt < maxRetries) {
          await delay(5000 * (attempt + 1));
          continue;
        }
        return null;
      }
    }
    return null;
  }

  /**
   * Verify a URL actually serves a PDF.
   * HEAD first, then GET with Range header as fallback (some servers reject HEAD).
   */
  private async verifyPdfUrl(url: string): Promise<boolean> {
    const headers: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (compatible; Zotero/7)",
      Range: "bytes=0-0",
    };

    // Try HEAD first
    try {
      const resp = await Zotero.HTTP.request("HEAD", url, {
        timeout: 10000,
        headers,
      } as any);
      const ct = resp.getResponseHeader?.("content-type") || "";
      if (resp.status === 200 || resp.status === 206) {
        return ct.includes("application/pdf") || ct.includes("application/octet-stream");
      }
    } catch {
      // HEAD failed, try GET with Range as fallback
    }

    // Fallback: GET with Range (only downloads first byte)
    try {
      const resp = await Zotero.HTTP.request("GET", url, {
        timeout: 15000,
        headers,
      } as any);
      const ct = resp.getResponseHeader?.("content-type") || "";
      if (resp.status === 200 || resp.status === 206) {
        return ct.includes("application/pdf") || ct.includes("application/octet-stream");
      }
    } catch {
    }

    return false;
  }

  /**
   * Construct arXiv PDF URL from arXiv ID and verify it exists.
   */
  async constructArxivUrl(arxivId: string): Promise<PDFFinderResult | null> {
    const cleanId = arxivId
      .replace(/^https?:\/\/arxiv\.org\/abs\//, "")
      .replace(/^https?:\/\/arxiv\.org\//, "")
      .replace(/v\d+$/, ""); // strip version suffix
    if (!cleanId.match(/^\d{4}\.\d{4,5}$/)) return null;
    const url = `https://arxiv.org/pdf/${cleanId}.pdf`;
    const valid = await this.verifyPdfUrl(url);
    if (!valid) return null;
    return { url, source: "arXiv" };
  }

  /**
   * Verify bioRxiv article exists and get the latest version via bioRxiv API.
   * Uses api.biorxiv.org (metadata API) instead of HEAD on PDF URL,
   * because the API domain is more accessible than the website.
   */
  async queryBiorxiv(doi: string): Promise<PDFFinderResult | null> {
    if (!doi.startsWith("10.1101/")) return null;

    try {
      const resp = await Zotero.HTTP.request(
        "GET",
        `https://api.biorxiv.org/details/biorxiv/${encodeURIComponent(doi)}/0/1`,
        { headers: { Accept: "application/json" }, timeout: 10000 } as any,
      );

      if (resp.status !== 200) return null;

      const data = JSON.parse(resp.responseText);
      const papers = data.collection || [];
      if (papers.length === 0) return null;

      const version = papers[0].version || "1";
      return {
        url: `https://www.biorxiv.org/content/${doi}v${version}.full.pdf`,
        source: "bioRxiv",
      };
    } catch {
      // API unreachable — fall back to URL construction without version
      return {
        url: `https://www.biorxiv.org/content/${doi}.full.pdf`,
        source: "bioRxiv",
      };
    }
  }

  /**
   * Try Sci-Hub mirrors for PDF.
   * Parses HTML for embed/iframe/download patterns.
   */
  async querySciHub(doi: string): Promise<PDFFinderResult | null> {
    // Default mirrors (priority order)
    const DEFAULT_MIRRORS = ["sci-hub.se", "sci-hub.st", "sci-hub.ru"];

    // Read user configuration (CSV → string[])
    const mirrorsStr = getPrefDynamic("scihub.mirrors") as string;
    let mirrors: string[];
    if (mirrorsStr.trim()) {
      mirrors = mirrorsStr.split(",")
                          .map(s => s.trim())
                          .map(s => s.replace(/^https?:\/\//, ""))  // strip protocol prefix
                          .filter(Boolean);
      // If user input resulted in empty list (e.g., only "https://"), fall back
      if (mirrors.length === 0) mirrors = DEFAULT_MIRRORS;
    } else {
      mirrors = DEFAULT_MIRRORS;
    }

    for (const mirror of mirrors) {
      try {
        const baseUrl = `https://${mirror}/${doi}`;
        const resp = await Zotero.HTTP.request("GET", baseUrl, {
          timeout: 10000,
        } as any);

        if (resp.status !== 200 || !resp.responseText) continue;

        const html = resp.responseText;

        // Pattern 1: <embed src="...pdf...">
        const embedMatch = html.match(/<embed[^>]+src=["']([^"']+)/i);
        if (embedMatch) {
          const url = resolveUrl(baseUrl, embedMatch[1]);
          if (url.includes(".pdf")) return { url, source: `Sci-Hub (${mirror})` };
        }

        // Pattern 2: <iframe src="...pdf...">
        const iframeMatch = html.match(/<iframe[^>]+src=["']([^"']+)/i);
        if (iframeMatch) {
          const url = resolveUrl(baseUrl, iframeMatch[1]);
          if (url.includes(".pdf")) return { url, source: `Sci-Hub (${mirror})` };
        }

        // Pattern 3: /downloads/... link
        const dlMatch = html.match(/href=["']([^"']*\/downloads\/[^"']+)/i);
        if (dlMatch) {
          const url = resolveUrl(baseUrl, dlMatch[1]);
          if (url.includes(".pdf")) return { url, source: `Sci-Hub (${mirror})` };
        }

        // Pattern 4: location.href = '...pdf...' in inline script
        const locMatch = html.match(/location\.href\s*=\s*["']([^"']+\.pdf[^"']*)/i);
        if (locMatch) {
          const url = resolveUrl(baseUrl, locMatch[1]);
          return { url, source: `Sci-Hub (${mirror})` };
        }

        // Pattern 5: src="...pdf..." in any tag (broad fallback)
        const anySrcMatch = html.match(/src=["']([^"']*\.pdf[^"']*)/i);
        if (anySrcMatch) {
          const url = resolveUrl(baseUrl, anySrcMatch[1]);
          return { url, source: `Sci-Hub (${mirror})` };
        }
      } catch {
        continue;
      }

      // Delay between mirrors
      await delay(500);
    }

    return null;
  }

  /**
   * Extract arXiv ID from a DOI or URL.
   * arXiv DOIs follow the pattern 10.48550/arXiv.XXXX.XXXXX.
   */
  extractArxivIdFromDoi(doi: string): string | null {
    const match = doi.match(/10\.48550\/arXiv\.(\d{4}\.\d{4,5})/i);
    return match ? match[1] : null;
  }

  /**
   * Extract arXiv ID from a URL.
   */
  extractArxivIdFromUrl(url: string): string | null {
    const match = url.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/i);
    return match ? match[1] : null;
  }

  /**
   * Check if an item already has a PDF attachment.
   */
  itemHasPDF(itemId: number): boolean {
    const item = Zotero.Items.get(itemId);
    if (!item) return false;
    const attachments = item.getAttachments();
    for (const attId of attachments) {
      const att = Zotero.Items.get(attId);
      if (att && att.isAttachment() && att.attachmentContentType === "application/pdf") {
        return true;
      }
    }
    return false;
  }

  /**
   * Find a PDF from multiple sources, ordered by reliability.
   * Returns the first successful result.
   */
  async findPDF(options: FindPDFOptions): Promise<PDFFinderResult | null> {
    const { doi, arxivId, includeSciHub = true } = options;

    // Derive arXiv ID from DOI or options
    let resolvedArxivId = arxivId;
    if (!resolvedArxivId && doi) {
      resolvedArxivId =
        this.extractArxivIdFromDoi(doi) ||
        (options.title ? null : null);
    }

    // 1. Try Unpaywall (needs configured email)
    if (doi) {
      const result = await this.queryUnpaywall(doi);
      if (result) return result;
      await delay(300);
    }

    // 2. Try OpenAlex (most reliable)
    if (doi) {
      const result = await this.queryOpenAlex(doi);
      if (result) return result;
      await delay(300);
    }

    // 3. Try Semantic Scholar (with retry for rate limits)
    if (doi) {
      const result = await this.querySemanticScholar(doi);
      if (result) return result;
      await delay(300);
    }

    // 4. Try arXiv (URL construction + HEAD verification)
    if (resolvedArxivId) {
      const result = await this.constructArxivUrl(resolvedArxivId);
      if (result) return result;
    }

    // 5. Try bioRxiv (API verification + URL construction)
    if (doi) {
      const result = await this.queryBiorxiv(doi);
      if (result) return result;
    }

    // 6. Try Sci-Hub
    if (doi && includeSciHub) {
      const result = await this.querySciHub(doi);
      if (result) return result;
    }

    return null;
  }
}

const pdfFinder = new PDFFinder();

export default pdfFinder;
export { PDFFinder };

/**
 * PDF Finder - Multi-source PDF discovery and download
 *
 * Queries multiple open-access sources to find free PDFs for academic papers.
 * Sources: Unpaywall, OpenAlex, Semantic Scholar, arXiv, bioRxiv, Sci-Hub.
 */

import { getPrefDynamic } from "../../utils/prefs";
import pdfCache from "./PDFCache";
import { queryPubMedCentral } from "./PubMedCentralClient";
import { queryCore, queryEuropePMC } from "./PDFFinderAdditionalSources";
import { tryPublisherDirect } from "./PDFFinderPublishers";
import { institutionalManager } from "./PDFFinderInstitutional";
import { queryCrossref } from "./CrossrefClient";
import { queryElsevierTDM } from "./ElsevierTDMClient";
import { queryWileyTDM } from "./WileyTDMClient";
import type { CustomPDFSource } from "../../types/pdf";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import { sleep } from "../../utils/sleep";
import type { PDFFinderResult, FindPDFOptions } from "./types";

/**
 * Verify a URL actually serves a PDF.
 * Exported as standalone function for reuse by other modules (e.g., PubMedCentralClient).
 */
export async function verifyPdfUrl(
  url: string,
  userContextId?: number,
): Promise<boolean> {
  const headers: Record<string, string> = {
    "User-Agent": "Mozilla/5.0 (compatible; Zotero/7)",
    Range: "bytes=0-4",
    ...LEADERO_HTTP_HEADERS,
  };

  const httpOptions = (extra: Record<string, unknown>) => {
    const o: Record<string, unknown> = { ...extra };
    if (userContextId !== undefined) o.userContextId = userContextId;
    return o;
  };

  // Phase 1: HEAD check — validate Content-Type header
  try {
    const resp = await Zotero.HTTP.request(
      "HEAD",
      url,
      httpOptions({ timeout: 10000, headers }) as any,
    );
    const ct = resp.getResponseHeader?.("content-type") || "";
    if (resp.status === 200 || resp.status === 206) {
      if (ct.includes("application/pdf")) return true;
      // application/octet-stream alone is too permissive — proceed to magic check
      if (ct.includes("application/octet-stream")) {
        // Fall through to GET magic number check below
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
    // HEAD failed, try GET as fallback
  }

  // Phase 2: GET with Range — validate magic number %PDF-
  try {
    const resp = await Zotero.HTTP.request(
      "GET",
      url,
      httpOptions({ timeout: 15000, headers, responseType: "arraybuffer" }) as any,
    );
    const ct = resp.getResponseHeader?.("content-type") || "";

    if (resp.status === 200 || resp.status === 206) {
      // Content-Type is sufficient
      if (ct.includes("application/pdf")) return true;

      // Magic number check: %PDF-
      const raw = resp.response;
      if (raw instanceof ArrayBuffer) {
        const bytes = new Uint8Array(raw.slice(0, 5));
        const magic = String.fromCharCode(...bytes);
        if (magic.startsWith("%PDF-")) return true;
      }
    }
  } catch (e) {
    Zotero.debug('[Leadero] PDFFinder: PDF URL verification failed: ' + e);
  }

  return false;
}

function resolveUrl(baseUrl: string, relative: string): string {
  if (relative.startsWith("http")) return relative;
  try {
    return new URL(relative, baseUrl).href;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
    return relative;
  }
}

class PDFFinder {
  /**
   * LEGACY (debug only): diagnostics from the most recent findPDF call.
   * Concurrent findPDF calls interleave on this field — callers must use
   * findPDFWithDiagnostics() which returns per-call diagnostics and is race-free.
   */
  lastDiagnostics: Array<{ source: string; reason: string }> = [];

  /**
   * Wrap a per-source query so its failure — a thrown error OR an empty/null
   * (soft-fail) result — is recorded into the PER-CALL diagnostics array
   * (race-free under concurrent batch workers). Never rejects, so it is safe
   * to use in Promise.all and as a drop-in replacement for `.catch(() => null)`.
   */
  private async _trace(
    diag: Array<{ source: string; reason: string }>,
    source: string,
    p: Promise<PDFFinderResult | null>,
    softReason = "no pdf found",
  ): Promise<PDFFinderResult | null> {
    try {
      const result = await p;
      if (!result) diag.push({ source, reason: softReason });
      return result;
    } catch (e: any) {
      diag.push({
        source,
        reason: (e && e.message) || "request failed",
      });
      return null;
    }
  }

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
        {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
          timeout: 15000,
        } as any,
      );
      if (resp.status !== 200) return null;

      const data = JSON.parse(resp.responseText ?? "");
      const pdfUrl = data.best_oa_location?.url_for_pdf;
      if (pdfUrl) return { url: pdfUrl, source: "Unpaywall" };
      return null;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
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
        {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
          timeout: 15000,
        } as any,
      );
      if (resp.status !== 200) return null;

      const data = JSON.parse(resp.responseText ?? "");
      const pdfUrl = data.best_oa_location?.pdf_url;
      if (pdfUrl) return { url: pdfUrl, source: "OpenAlex" };
      return null;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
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
          {
            headers: {
              Accept: "application/json",
              ...LEADERO_HTTP_HEADERS,
            },
            timeout: 15000,
          } as any,
        );

        if (resp.status === 429) {
          if (attempt < maxRetries) {
            await sleep(5000 * (attempt + 1));
            continue;
          }
          return null;
        }

        if (resp.status !== 200) return null;

        const data = JSON.parse(resp.responseText ?? "");
        const pdfUrl = data.openAccessPdf?.url;
        if (pdfUrl) return { url: pdfUrl, source: "Semantic Scholar" };
        return null;
      } catch (e) {
        Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
        if (attempt < maxRetries) {
          await sleep(5000 * (attempt + 1));
          continue;
        }
        return null;
      }
    }
    return null;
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
    const valid = await verifyPdfUrl(url);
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
        {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
          timeout: 10000,
        } as any,
      );

      if (resp.status !== 200) return null;

      const data = JSON.parse(resp.responseText ?? "");
      const papers = data.collection || [];
      if (papers.length === 0) return null;

      const version = papers[0].version || "1";
      return {
        url: `https://www.biorxiv.org/content/${doi}v${version}.full.pdf`,
        source: "bioRxiv",
      };
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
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
          headers: { ...LEADERO_HTTP_HEADERS },
          timeout: 10000,
        } as any);

        if (resp.status !== 200 || !resp.responseText) continue;

        const html = resp.responseText;

        // Structured patterns (ordered by specificity, precise → broad)
        const patterns: Array<{
          re: RegExp;
          extract?: (match: RegExpMatchArray) => string;
        }> = [
          // 1. <embed src="...pdf...">
          { re: /<embed[^>]+src=["']([^"']+\.pdf[^"']*)/i },
          // 2. <iframe src="...pdf...">
          { re: /<iframe[^>]+src=["']([^"']+\.pdf[^"']*)/i },
          // 3. href="/downloads/..."
          { re: /href=["']([^"']*\/downloads\/[^"']+)/i },
          // 4. location.href = '...pdf...'
          { re: /location\.href\s*=\s*["']([^"']+\.pdf[^"']*)/i },
          // 5. button onclick containing .pdf URL
          { re: /onclick=["'][^"']*\.pdf[^"']*["']/i,
            extract: (m) => (m[0].match(/https?:\/\/[^"']+\.pdf[^"']*/i) || [])[1] || "" },
          // 6. redirect()/open()/window.location function calls
          { re: /(?:redirect|open|window\.location)\s*\(\s*["']([^"']+\.pdf[^"']*)["']\s*\)/i },
          // 7. <meta refresh> redirect
          { re: /<meta[^>]+content=["']\d+;\s*url=([^"']+\.pdf[^"']*)["']/i },
          // 8. JS variable assignment var/let/const x = "...pdf..."
          { re: /(?:var|let|const)\s+\w+\s*=\s*["']([^"']+\.pdf[^"']*)["']/i },
          // 9. fallback href with .pdf (must contain download/pdf context to avoid nav links)
          { re: /href=["']([^"']+\.pdf[^"']*)["']/i },
        ];

        for (let i = 0; i < patterns.length; i++) {
          const { re, extract } = patterns[i];
          const match = html.match(re);
          if (!match) continue;

          let url: string;
          if (extract) {
            url = extract(match);
          } else {
            url = match[1];
          }
          if (!url) continue;

          url = resolveUrl(baseUrl, url);

          // Pattern 9 safety: verify surrounding context contains download/pdf keywords
          if (i === 8 && !/download|pdf/i.test(match[0])) continue;

          if (url.includes(".pdf") && (url.startsWith("http://") || url.startsWith("https://"))) {
            return { url, source: `Sci-Hub (${mirror})` };
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
        continue;
      }

      // Delay between mirrors
      await sleep(500);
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
   * Query user-defined custom PDF sources.
   * Replaces {doi} in URL template, then verifies the URL serves a PDF.
   */
  async queryCustomSources(doi: string): Promise<PDFFinderResult | null> {
    const sourcesStr = getPrefDynamic("pdfFinder.customSources") as string;
    if (!sourcesStr?.trim()) return null;

    let sources: CustomPDFSource[];
    try {
      sources = JSON.parse(sourcesStr);
      if (!Array.isArray(sources)) return null;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metadata\PDFFinder: " + e);
      return null;
    }

    const enabled = sources
      .filter((s: any) => s && typeof s === "object" && typeof s.urlTemplate === "string" && s.urlTemplate.includes("{doi}") && s.enabled)
      .filter((s) => s.enabled && s.urlTemplate.includes("{doi}"))
      .sort((a, b) => a.priority - b.priority);

    for (const source of enabled) {
      const url = source.urlTemplate.replace("{doi}", encodeURIComponent(doi));
      const valid = await verifyPdfUrl(url);
      if (valid) {
        return { url, source: `Custom (${source.name})` };
      }
    }

    return null;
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
      if (att && att.isPDFAttachment()) {
        return true;
      }
    }
    return false;
  }

  /**
   * Find a PDF from multiple sources, ordered by reliability.
   * Returns the first successful result.
   *
   * Two-phase architecture:
   * - Phase 1 (parallel): OpenAlex + arXiv + bioRxiv — no rate limits, no config deps
   * - Phase 2 (sequential): Unpaywall → Semantic Scholar → Sci-Hub — needs config or rate-limited
   */
  async findPDF(options: FindPDFOptions): Promise<PDFFinderResult | null> {
    const { result, diagnostics } = await this.findPDFWithDiagnostics(options);
    this.lastDiagnostics = diagnostics;
    return result;
  }

  /**
   * Race-free find: returns the result AND the diagnostics collected for THIS
   * call. Concurrent callers (batch download workers, agent tool + batch)
   * each get their own diagnostics — the legacy lastDiagnostics field
   * interleaves under concurrency and must not be read by callers.
   */
  async findPDFWithDiagnostics(options: FindPDFOptions): Promise<{
    result: PDFFinderResult | null;
    diagnostics: Array<{ source: string; reason: string }>;
  }> {
    const { doi, arxivId, includeSciHub = true } = options;
    const diag: Array<{ source: string; reason: string }> = [];

    // Derive arXiv ID from DOI or options
    let resolvedArxivId = arxivId;
    if (!resolvedArxivId && doi) {
      resolvedArxivId = this.extractArxivIdFromDoi(doi) ?? undefined;
    }

    // Check cache
    const cacheKey = doi || arxivId;
    if (cacheKey) {
      const cached = pdfCache.get(cacheKey);
      if (cached) return { result: cached, diagnostics: diag };
    }

    // ========== Phase 1: Parallel (no rate limits, no config) ==========
    const parallelTasks: Promise<PDFFinderResult | null>[] = [];

    if (doi) {
      parallelTasks.push(this._trace(diag, "OpenAlex", this.queryOpenAlex(doi)));
    }

    if (resolvedArxivId) {
      parallelTasks.push(this._trace(diag, "arXiv", this.constructArxivUrl(resolvedArxivId)));
    }

    if (doi && doi.startsWith("10.1101/")) {
      parallelTasks.push(this._trace(diag, "bioRxiv", this.queryBiorxiv(doi)));
    }

    // PubMed Central (free, no rate limit)
    if (doi) {
      parallelTasks.push(this._trace(diag, "PubMed Central", queryPubMedCentral(doi)));
    }

    // CORE + EuropePMC (open-access aggregators, free)
    if (doi) {
      parallelTasks.push(this._trace(diag, "CORE", queryCore(doi)));
      parallelTasks.push(this._trace(diag, "EuropePMC", queryEuropePMC(doi)));
    }

    if (parallelTasks.length > 0) {
      const results = await Promise.all(parallelTasks);
      const firstSuccess = results.find(r => r !== null);
      if (firstSuccess) {
        if (cacheKey) pdfCache.set(cacheKey, firstSuccess);
        return { result: firstSuccess, diagnostics: diag };
      }
      // Delay between phases to avoid triggering rate limits
      await sleep(300);
    }

    // ========== Phase 2: Sequential (needs config or rate-limited) ==========
    // Custom sources (user-defined, verified)
    if (doi) {
      const result = await this._trace(diag, "Custom", this.queryCustomSources(doi));
      if (result) {
        if (cacheKey) pdfCache.set(cacheKey, result);
        return { result: result, diagnostics: diag };
      }
    }

    // Phase 3: Publisher Direct Links（cookie 注入桥 —— P0-B InstitutionalLoginManager）
    // 已登录机构账号时 getCookieContextId() 返回 userContextId，cookie jar 自动共享到
    // tryPublisherDirect → verifyPdfUrl → HTTP.request（http.js:299-302 setOriginAttributes）。
    // 未登录返回 undefined = 匿名（仅 oa_only 出版商 + OA 子集有效）。
    if (doi) {
      const publisherResult = await this._trace(diag, "Publisher Direct", tryPublisherDirect(doi, {
        userContextId: institutionalManager.getCookieContextId(),
      }));
      if (publisherResult) {
        if (cacheKey) pdfCache.set(cacheKey, publisherResult);
        return { result: publisherResult, diagnostics: diag };
      }
    }

    // TDM APIs (publisher-authorized, parallel)
    if (doi) {
      const tdmResults = await Promise.all([
        this._trace(diag, "Elsevier TDM", queryElsevierTDM(doi)),
        this._trace(diag, "Wiley TDM", queryWileyTDM(doi)),
      ]);
      const tdmSuccess = tdmResults.find(r => r !== null);
      if (tdmSuccess) {
        if (cacheKey) pdfCache.set(cacheKey, tdmSuccess);
        return { result: tdmSuccess, diagnostics: diag };
      }
      await sleep(500);
    }

    // Unpaywall (needs configured email)
    if (doi) {
      const result = await this._trace(diag, "Unpaywall", this.queryUnpaywall(doi), "not configured or no pdf");
      if (result) {
        if (cacheKey) pdfCache.set(cacheKey, result);
        return { result: result, diagnostics: diag };
      }
      await sleep(300);
    }

    // Crossref (publisher links, polite pool)
    if (doi) {
      const result = await this._trace(diag, "Crossref", queryCrossref(doi));
      if (result) {
        if (cacheKey) pdfCache.set(cacheKey, result);
        return { result: result, diagnostics: diag };
      }
      await sleep(300);
    }

    // Semantic Scholar (429 rate limit, has retry logic)
    if (doi) {
      const result = await this._trace(diag, "Semantic Scholar", this.querySemanticScholar(doi), "rate limited or no pdf");
      if (result) {
        if (cacheKey) pdfCache.set(cacheKey, result);
        return { result: result, diagnostics: diag };
      }
      await sleep(300);
    }

    // Sci-Hub (last resort, multi-mirror rotation)
    if (doi && includeSciHub) {
      const result = await this._trace(diag, "Sci-Hub", this.querySciHub(doi));
      if (result) {
        if (cacheKey) pdfCache.set(cacheKey, result);
        return { result: result, diagnostics: diag };
      }
    }

    // Whole cascade failed — log a diagnostics summary for bug reports.
    if (diag.length > 0) {
      Zotero.debug(
        '[Leadero] PDFFinder: find failed — ' +
          diag.map((d) => `${d.source}: ${d.reason}`).join(' | '),
      );
    }

    return { result: null, diagnostics: diag };
  }
}

const pdfFinder = new PDFFinder();

export default pdfFinder;
export { PDFFinder, type PDFFinderResult, type FindPDFOptions };

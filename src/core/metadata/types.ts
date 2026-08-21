/**
 * Shared types and utilities for the metadata subsystem.
 *
 * Extracted from PDFFinder.ts to break circular imports between PDFFinder
 * and its downstream clients (Crossref, Elsevier, PubMed, Wiley, PDFCache,
 * PDFFinderPublishers, PDFFinderAdditionalSources).
 */

/**
 * Result of a successful PDF lookup.
 */
export interface PDFFinderResult {
  url: string;
  source: string;
  headers?: Record<string, string>;
}

/**
 * Options accepted by PDFFinder.findPDF().
 */
export interface FindPDFOptions {
  doi?: string;
  arxivId?: string;
  title?: string;
  includeSciHub?: boolean; // default: true
}

import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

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
    if (!ct.includes("application/pdf")) {
      return false;
    }

    // Phase 2: Range check — verify server supports partial content
    try {
      const rangeResp = await Zotero.HTTP.request(
        "GET",
        url,
        httpOptions({ timeout: 10000, headers }) as any,
      );
      const status = rangeResp.status;
      if (status === 206 || status === 200) {
        // Also check first 4 bytes for %PDF- magic
        const buffer = (rangeResp.responseText as string) || "";
        if (buffer.startsWith("%PDF-")) {
          return true;
        }
        // Some servers return 200 without Range even for valid PDFs
        if (status === 200 && buffer.length > 0) {
          return true;
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metadata\types: " + e);
      // Range check failed, but HEAD passed — could still be a valid PDF
      return true;
    }

    return false;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\types: " + e);
    return false;
  }
}

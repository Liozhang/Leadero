/**
 * PDFFinder Additional Sources
 *
 * Free, no-API-key open-access sources queried in parallel during Phase 1.
 * Each function follows the PubMedCentralClient pattern:
 *   try { HTTP.request → JSON.parse → extract pdfURL → verifyPdfUrl } catch { return null }
 */

import { verifyPdfUrl, type PDFFinderResult } from "./PDFFinder";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

/**
 * Europe PMC — free OA discovery API (no API key required).
 * Looks up article metadata by DOI and extracts pdfURL (OA full-text).
 */
export async function queryEuropePMC(
  doi: string,
): Promise<PDFFinderResult | null> {
  try {
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:${encodeURIComponent(doi)}&resultType=core&format=json`;
    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json", ...LEADERO_HTTP_HEADERS },
      timeout: 10000,
    } as any);

    if (resp.status !== 200 || !resp.responseText) return null;

    const data = JSON.parse(resp.responseText);
    const hit = data?.resultList?.result?.[0];
    if (!hit || !hit.pdfURL) return null;

    // Verify the URL actually serves a PDF (anonymous, no userContextId)
    const valid = await verifyPdfUrl(hit.pdfURL as string);
    if (!valid) return null;

    return { url: hit.pdfURL as string, source: "Europe PMC" };
  } catch {
    return null;
  }
}

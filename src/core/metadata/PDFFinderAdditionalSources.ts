/**
 * PDFFinder Additional Sources
 *
 * Free, no-API-key open-access sources queried in parallel during Phase 1.
 * Each function follows the PubMedCentralClient pattern:
 *   try { HTTP.request → JSON.parse → extract pdfURL → verifyPdfUrl } catch (e) {    Zotero.debug("[Leadero] src\core\metadata\PDFFinderAdditionalSources: " + e);  return null }
 */

import { verifyPdfUrl, type PDFFinderResult } from "./types";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import { getPrefDynamic } from "../../utils/prefs";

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
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PDFFinderAdditionalSources: " + e);
    return null;
  }
}

/**
 * CORE — OA 论文库聚合 API（需 API key，在设置面板 apis.core.apiKey）。
 * 无 key 直接返回 null（不请求）。
 */
export async function queryCore(
  doi: string,
): Promise<PDFFinderResult | null> {
  try {
    const key = getPrefDynamic("apis.core.apiKey") as string;
    if (!key) return null;
    const url = `https://core.ac.uk/api-v2/articles/search/${encodeURIComponent(doi)}?apiKey=${encodeURIComponent(key)}`;
    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json", ...LEADERO_HTTP_HEADERS },
      timeout: 10000,
    } as any);

    if (resp.status !== 200 || !resp.responseText) return null;

    const data = JSON.parse(resp.responseText);
    const hit = Array.isArray(data) ? data[0] : data?.data?.[0];
    if (!hit) return null;

    const pdfUrl: string | undefined = hit.downloadUrl ?? hit.fullTextUrl;
    if (!pdfUrl) return null;

    const valid = await verifyPdfUrl(pdfUrl);
    if (!valid) return null;

    return { url: pdfUrl, source: "CORE" };
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PDFFinderAdditionalSources: " + e);
    return null;
  }
}

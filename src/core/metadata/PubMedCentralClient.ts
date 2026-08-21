/**
 * PubMed Central PDF Finder
 *
 * Looks up DOIs in PMC's free full-text archive.
 * 3-step flow: esearch (DOI → PMC ID) → construct PDF URL.
 */

import type { PDFFinderResult } from "./types";
import { verifyPdfUrl } from "./types";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

/**
 * Query PubMed Central for an open-access PDF.
 * Returns null if not found in PMC.
 */
export async function queryPubMedCentral(doi: string): Promise<PDFFinderResult | null> {
  try {
    // Step 1: Search PMC by DOI
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pmc&term=${encodeURIComponent(doi)}&rettype=json`;
    const searchResp = await Zotero.HTTP.request("GET", searchUrl, {
      headers: {
        Accept: "application/json",
        ...LEADERO_HTTP_HEADERS,
      },
      timeout: 10000,
    } as any);

    if (searchResp.status !== 200 || !searchResp.responseText) return null;

    const searchData = JSON.parse(searchResp.responseText);
    const idList = searchData?.esearchresult?.idlist;
    if (!idList || idList.length === 0) return null;

    const pmcId = idList[0]; // e.g. "PMC1234567"
    const pdfUrl = `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcId}/pdf/`;

    // Verify the PDF actually exists (not all PMC articles have PDFs)
    const valid = await verifyPdfUrl(pdfUrl);
    if (!valid) return null;

    return { url: pdfUrl, source: "PubMed Central" };
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PubMedCentralClient: " + e);
    return null;
  }
}

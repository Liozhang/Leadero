/**
 * Crossref PDF Finder
 *
 * Queries Crossref for publisher-hosted PDF links.
 * Uses polite pool (mailto parameter) to respect rate limits.
 */

import { getPrefDynamic } from "../../utils/prefs";
import type { PDFFinderResult } from "./types";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

/**
 * Query Crossref for a PDF link associated with a DOI.
 * Checks the `link` array for PDF/fulltext URLs.
 */
export async function queryCrossref(doi: string): Promise<PDFFinderResult | null> {
  try {
    const email = getPrefDynamic("apis.unpaywall.email") as string;
    let url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
    if (email) {
      url += `?mailto=${encodeURIComponent(email)}`;
    }

    const resp = await Zotero.HTTP.request("GET", url, {
      headers: {
        Accept: "application/json",
        ...LEADERO_HTTP_HEADERS,
      },
      timeout: 15000,
    } as any);

    if (resp.status !== 200 || !resp.responseText) return null;

    const data = JSON.parse(resp.responseText);
    const message = data?.message;
    if (!message) return null;

    // Check link array for PDF or fulltext links
    const links: Array<{ URL?: string; "content-type"?: string; type?: string }> = message.link || [];
    for (const link of links) {
      const contentType = link["content-type"] || "";
      const linkType = link.type || "";
      const linkUrl = link.URL;

      if (!linkUrl) continue;

      // Prefer links that are explicitly PDF or fulltext
      if (
        contentType.includes("pdf") ||
        linkType === "fulltext" ||
        linkUrl.includes(".pdf")
      ) {
        return { url: linkUrl, source: "Crossref" };
      }
    }

    return null;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\CrossrefClient: " + e);
    return null;
  }
}

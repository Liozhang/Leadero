/**
 * Elsevier TDM API Client
 *
 * Constructs an authenticated URL for Elsevier's Text and Data Mining API.
 * Requires an API Key configured in preferences (apis.elsevier.apiKey).
 * https://dev.elsevier.com/
 */

import { getPrefDynamic } from "../../utils/prefs";
import type { PDFFinderResult } from "./PDFFinder";

export async function queryElsevierTDM(doi: string): Promise<PDFFinderResult | null> {
  const key = getPrefDynamic("apis.elsevier.apiKey") as string;
  if (!key) return null;

  const url = `https://api.elsevier.com/content/article/doi/${encodeURIComponent(doi)}`;

  return {
    url,
    source: "Elsevier TDM",
    headers: {
      "X-ELS-APIKey": key,
      Accept: "application/pdf",
    },
  };
}

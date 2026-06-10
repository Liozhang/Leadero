/**
 * Wiley TDM API Client
 *
 * Constructs an authenticated URL for Wiley's Text and Data Mining API.
 * Requires a TDM Client Token configured in preferences (apis.wiley.tdmToken).
 * https://onlinelibrary.wiley.com/tdm
 */

import { getPrefDynamic } from "../../utils/prefs";
import type { PDFFinderResult } from "./PDFFinder";

export async function queryWileyTDM(doi: string): Promise<PDFFinderResult | null> {
  const token = getPrefDynamic("apis.wiley.tdmToken") as string;
  if (!token) return null;

  const url = `https://api.wiley.com/onlinelibrary/tdm/v1/articles/${encodeURIComponent(doi)}`;

  return {
    url,
    source: "Wiley TDM",
    headers: {
      "Wiley-TDM-Client-Token": token,
    },
  };
}

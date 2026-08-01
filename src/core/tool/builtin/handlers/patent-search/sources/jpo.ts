/** Per-provider patent search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import type { PatentSearchParams, SourceResult } from "../utils";
import { firstText, parseDateRange } from "../utils";

export async function searchJpo(
  _args: PatentSearchParams,
): Promise<SourceResult> {
  const key = getPrefDynamic("apis.jpo.apiKey") as string;
  if (!key) {
    return {
      patents: [],
      error:
        "JPO has no public search API. For JP patents use EPO OPS or Lens.org (both cover JP). The apis.jpo.apiKey field is reserved pending any future JPO public API.",
    };
  }
  return {
    patents: [],
    error:
      "JPO search not implemented — no public REST search endpoint exists as of 2026-06. Use EPO OPS or Lens.org for JP patent coverage.",
  };
}

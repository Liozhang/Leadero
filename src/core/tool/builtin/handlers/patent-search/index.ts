/** Patent search skill handlers — barrel entry.
 *
 * Splits a 1245-line monolith into focused modules:
 *   - utils.ts     — shared types + pure helpers (epoDocId, parseDateRange, firstText)
 *   - sources.ts   — per-source search handlers + response mappers (USPTO/EPO/Lens/PQAI/JPO/KIPRIS)
 *   - details.ts   — getPatentDetails / getPatentFamily / getPatentLegalStatus
 *   - citations.ts — citation tracing + patent↔scholarly linkage
 *   - index.ts     — searchPatents entry + resolveSources + callPatentAPI dispatcher
 *
 * The default export is a flat handlers object identical to the original
 * patent-search.ts, so consumers (registry.ts) keep the same import path
 * `./handlers/patent-search`.
 */

import { getPrefDynamic } from "../../../../../utils/prefs";
import { deduplicatePatents } from "../../../../patent/PatentDeduplicator";
import { isEpoConfigured } from "../../../../patent/EpoOAuthClient";
import type {
  PatentArticle,
  PatentSource,
} from "../../../../patent/PatentArticle";

import type { PatentSearchParams, SourceResult } from "./utils";
import { epoDocId, parseDateRange, firstText } from "./utils";
import {
  searchUspto,
  mapUsptoToPatentArticle,
  searchEpo,
  parseEpoXmlResponse,
  mapEpoDocToPatentArticle,
  collectEpoNames,
  collectEpoClass,
  searchLens,
  mapLensToPatentArticle,
  searchPqai,
  mapPqaiToPatentArticle,
  searchJpo,
  searchKipris,
  parseKiprisXmlResponse,
  mapKiprisToPatentArticle,
} from "./sources";
import {
  getPatentDetails,
  getEpoPatentDetails,
  getPatentFamily,
  getPatentLegalStatus,
  parseEpoLegalStatusXml,
} from "./details";
import {
  tracePatentCitations,
  tracePatentCitationsLens,
  tracePatentCitationsEpo,
  extractEpoReferences,
  linkPatentsToPapers,
  patentToScholarly,
  paperToPatents,
  checkScholarlyInLibrary,
} from "./citations";

// Re-export shared types and all per-module handlers so consumers of
// `./handlers/patent-search` see the same surface as the original file.
export type { PatentSearchParams, SourceResult } from "./utils";
export {
  // sources
  searchUspto,
  mapUsptoToPatentArticle,
  searchEpo,
  parseEpoXmlResponse,
  mapEpoDocToPatentArticle,
  collectEpoNames,
  collectEpoClass,
  searchLens,
  mapLensToPatentArticle,
  searchPqai,
  mapPqaiToPatentArticle,
  searchJpo,
  searchKipris,
  parseKiprisXmlResponse,
  mapKiprisToPatentArticle,
} from "./sources";
export {
  // details
  getPatentDetails,
  getEpoPatentDetails,
  getPatentFamily,
  getPatentLegalStatus,
  parseEpoLegalStatusXml,
} from "./details";
export {
  // citations
  tracePatentCitations,
  tracePatentCitationsLens,
  tracePatentCitationsEpo,
  extractEpoReferences,
  linkPatentsToPapers,
  patentToScholarly,
  paperToPatents,
  checkScholarlyInLibrary,
} from "./citations";
export { epoDocId, parseDateRange, firstText } from "./utils";

const handlers = {
  /**
   * Multi-source patent search with patentNumber-based deduplication.
   * Dispatches to per-source handlers, merges, deduplicates, slices to max.
   */
  async searchPatents(args: PatentSearchParams): Promise<any> {
    const sources = this.resolveSources(args.sources);
    const max = Math.min(args.maxResults || 20, 50);

    if (sources.length === 0) {
      return {
        total: 0,
        returned: 0,
        sourcesQueried: [],
        patents: [],
        error:
          "No patent sources configured. As of 2026-06, all major patent APIs require credentials. Configure at least one in Preferences → API Keys → Patent Search: USPTO ODP (key from https://data.uspto.gov/apis/getting-started), EPO OPS (https://developers.epo.org), Lens.org (https://www.lens.org), or PQAI (free academic token: sam@projectpq.ai).",
      };
    }

    // Over-fetch per source so dedup can drop duplicates while still filling max.
    const perSource = Math.min(max + 10, 50);

    const tasks = sources.map((src) =>
      this.callPatentAPI(src, { ...args, maxResults: perSource }),
    );
    const settled = await Promise.allSettled(tasks);

    const allPatents: PatentArticle[] = [];
    const errors: string[] = [];
    settled.forEach((r, i) => {
      if (r.status === "fulfilled") {
        if (r.value.error) {
          errors.push(`${sources[i]}: ${r.value.error}`);
        } else {
          allPatents.push(...r.value.patents);
        }
      } else {
        errors.push(
          `${sources[i]}: ${(r.reason as Error)?.message || "rejected"}`,
        );
      }
    });

    const deduped = deduplicatePatents(allPatents).slice(0, max);

    return {
      total: deduped.length,
      returned: deduped.length,
      sourcesQueried: sources,
      ...(errors.length ? { errors } : {}),
      patents: deduped,
    };
  },

  resolveSources(requested?: PatentSource[]): PatentSource[] {
    if (requested && requested.length) return requested;
    // Default: every source that has its credentials configured.
    // As of 2026-06, all major patent APIs require credentials (no anonymous tier).
    // If none configured, returns empty array; caller surfaces a unified hint.
    const sources: PatentSource[] = [];
    if (getPrefDynamic("apis.uspto.apiKey")) sources.push("uspto-odp");
    if (isEpoConfigured()) sources.push("epo-ops");
    if (getPrefDynamic("apis.lens.token")) sources.push("lens");
    if (getPrefDynamic("apis.pqai.token")) sources.push("pqai");
    // KIPRIS implemented 2026-06 (KR patents via KIPRIS Plus Open API).
    if (getPrefDynamic("apis.kipris.apiKey")) sources.push("kipris");
    // JPO has no public REST search API; apis.jpo.apiKey is reserved.
    return sources;
  },

  async callPatentAPI(
    source: string,
    args: PatentSearchParams,
  ): Promise<SourceResult> {
    switch (source) {
      case "uspto-odp":
        return searchUspto(args);
      case "epo-ops":
        return searchEpo(args);
      case "lens":
        return searchLens(args);
      case "pqai":
        return searchPqai(args);
      case "jpo":
        return searchJpo(args);
      case "kipris":
        return searchKipris(args);
      default:
        return { patents: [], error: `Unknown source: ${source}` };
    }
  },

  // Re-exposed so consumers using `handlers.searchUspto(...)` (method form)
  // continue to work. These delegate to the module-level functions.
  searchUspto,
  mapUsptoToPatentArticle,
  searchEpo,
  parseEpoXmlResponse,
  mapEpoDocToPatentArticle,
  firstText,
  collectEpoNames,
  collectEpoClass,
  searchLens,
  mapLensToPatentArticle,
  searchPqai,
  mapPqaiToPatentArticle,
  searchJpo,
  searchKipris,
  parseKiprisXmlResponse,
  mapKiprisToPatentArticle,
  getPatentDetails,
  getEpoPatentDetails,
  getPatentFamily,
  getPatentLegalStatus,
  parseEpoLegalStatusXml,
  tracePatentCitations,
  tracePatentCitationsLens,
  tracePatentCitationsEpo,
  extractEpoReferences,
  linkPatentsToPapers,
  patentToScholarly,
  paperToPatents,
  checkScholarlyInLibrary,
  epoDocId,
  parseDateRange,
};

export default handlers;

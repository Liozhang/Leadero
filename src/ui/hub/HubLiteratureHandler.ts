/**
 * HubLiteratureHandler — literature.* + journal.* + chat.open RPC handlers extracted from HubWindowBridge.
 */

import type { HubWindowBridge } from "./HubWindowBridge";
import { buildLeaderoAPI } from "../../bridge/LeaderoAPI";
import { toErrorMessage } from "../../utils/error";
import type { ImportResult } from "../../types/literatureSearch";
import academicSearch from "../../core/tool/builtin/handlers/academic-search/index";

const {
  callSearchAPI,
  deduplicateArticles,
  importArticle: doImportArticle,
} = academicSearch;

export async function handleLiteratureRequest(
  bridge: HubWindowBridge,
  method: string,
  payload: any,
  id: string | number,
  source: Window,
): Promise<void> {
  let result: any = null;
  let error: string | null = null;

  try {
    switch (method) {
      case "literature.search": {
        if (!payload?.query) {
          error = "literature.search: missing query";
          break;
        }

        const maxResults = payload.maxResults ?? 20;
        const sources = payload.sources || [
          "openalex",
          "semantic-scholar",
          "crossref",
          "arxiv",
          "biorxiv",
          "core",
          "europe-pmc",
          "pubmed",
        ];

        bridge._searchAbortSignal ??= new Map();
        const searchId = ++bridge._searchIdCounter;
        const signal: { aborted: boolean } = { aborted: false };
        bridge._searchAbortSignal.set(searchId, signal);

        const allArticles: any[] = [];
        try {
          for (const src of sources) {
            if (signal.aborted) break;
            try {
              const resp = await callSearchAPI(
                src,
                payload.query,
                payload.year,
                maxResults,
                {
                  author: payload.author,
                  journal: payload.journal,
                  sort: payload.sort || "relevance",
                },
              );
              if (resp?.articles) {
                allArticles.push(...resp.articles);
              }
            } catch (e) {
              Zotero.debug("[Leadero] " + e);
              /* skip failed source */
            }
          }

          if (signal.aborted) {
            result = { aborted: true };
            break;
          }

          const deduped = deduplicateArticles(allArticles);
          result = deduped.slice(0, maxResults).map((a: any) => ({
            title: a.title || "",
            authors: a.authors || "",
            journal: a.journal || "",
            year: a.year ?? "",
            doi: a.doi || "",
            citationCount: a.citationCount ?? a.citations ?? 0,
            pdfUrl: a.pdfUrl || a.pdf_url || "",
            isOpenAccess: a.isOpenAccess || a.openAccess || false,
            abstract: a.abstract || "",
            source: a.source || "",
          }));
        } finally {
          bridge._searchAbortSignal.delete(searchId);
        }
        break;
      }

      case "literature.searchCancel": {
        if (bridge._searchAbortSignal) {
          for (const s of bridge._searchAbortSignal.values()) {
            s.aborted = true;
          }
          bridge._searchAbortSignal.clear();
        }
        result = { cancelled: true };
        break;
      }

      case "literature.import": {
        if (
          !payload?.identifiers ||
          !Array.isArray(payload.identifiers) ||
          payload.identifiers.length === 0
        ) {
          error = "literature.import: missing identifiers array";
          break;
        }

        const identifiers: string[] = payload.identifiers.map((id: unknown) =>
          String(id),
        );
        const importResults: ImportResult[] = [];

        let collectionId: number | undefined;
        try {
          const pane = Zotero.getActiveZoteroPane?.();
          const selected = pane?.getSelectedCollectionID?.();
          if (typeof selected === "number" && selected > 0) {
            collectionId = selected;
          }
        } catch (e) {
          Zotero.debug("[Leadero] " + e);
          /* pane not ready — fall back to My Library root */
        }

        try {
          const r = await doImportArticle({
            identifiers,
            type: payload.type,
            collectionId,
          });
          for (const itemResult of r.results ?? []) {
            importResults.push({
              success: itemResult?.success || false,
              itemId: itemResult?.itemId,
              title: itemResult?.title || itemResult?.identifier || "",
              error: itemResult?.error,
              imported: itemResult?.imported || false,
            });
          }
        } catch (e: any) {
          for (const id of identifiers) {
            importResults.push({
              success: false,
              title: id,
              error: toErrorMessage(e),
              imported: false,
            });
          }
        }
        result = importResults;
        break;
      }

      case "literature.translate": {
        if (!payload?.text || typeof payload.text !== "string") {
          error = "literature.translate: missing text";
          break;
        }
        try {
          const api = buildLeaderoAPI();
          result = await api.translate.translateText({
            text: payload.text,
            targetLanguage:
              payload.targetLanguage || Zotero.locale || "zh-CN",
            sourceLanguage: payload.sourceLanguage,
          });
        } catch (e: any) {
          result = { success: false, error: toErrorMessage(e) };
        }
        break;
      }

      case "journal.search": {
        if (
          !payload?.mode ||
          !["metric", "discover", "library"].includes(payload.mode)
        ) {
          error = "journal.search: invalid mode";
          break;
        }
        const { default: JournalSearchService } =
          await import("../../core/search/JournalSearchService");
        try {
          result = await JournalSearchService.search({
            mode: payload.mode,
            query: payload.query,
            limit: payload.limit,
            sortBy: payload.sortBy,
          });
        } catch (e: any) {
          error = toErrorMessage(e);
        }
        break;
      }

      case "chat.open": {
        const chatWindowManager = (await import("../chat/ChatWindowManager"))
          .default;
        const chatOpts: { initialPrompt?: string; soulId?: string } = {};
        if (typeof payload?.initialPrompt === "string" && payload.initialPrompt.trim()) {
          chatOpts.initialPrompt = payload.initialPrompt.trim();
        }
        if (typeof payload?.soulId === "string" && payload.soulId.trim()) {
          chatOpts.soulId = payload.soulId.trim();
        }
        chatWindowManager.openChat(chatOpts);
        result = { opened: true };
        break;
      }
    }
  } catch (e: any) {
    error = toErrorMessage(e);
  }

  bridge.respond(id, result, error, source);
}

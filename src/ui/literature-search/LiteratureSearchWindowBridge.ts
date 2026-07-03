/**
 * LiteratureSearchWindowBridge — Communication bridge for Literature Search iframe.
 *
 * Handles academic search (via callSearchAPI) and article import (via importArticle).
 *
 * @module ui/literature-search/LiteratureSearchWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';
import type { ImportResult } from '../../types/literatureSearch';

// Academic search functions — imported as default export, then destructured
import academicSearch from '../../core/tool/builtin/handlers/academic-search/index';
const { callSearchAPI, deduplicateArticles, importArticle: doImportArticle } = academicSearch;

export class LiteratureSearchWindowBridge extends BaseWindowBridge {
  // Simple abort signal (AbortController may not exist in XUL context).
  // Mirrors UsageWindowBridge._profileAbortController pattern.
  private _searchAbortSignal: { aborted: boolean } | null = null;

  initialize(win: Window): void {
    super.initialize(win, 'literatureSearchBridge');
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'literature.search': {
          if (!payload?.query) { error = 'literature.search: missing query'; break; }

          const maxResults = payload.maxResults ?? 20;

          // Search each requested source (or all if none specified)
          const sources = payload.sources || [
            'openalex', 'semantic-scholar', 'crossref', 'arxiv',
            'biorxiv', 'core', 'europe-pmc', 'pubmed'
          ];

          // Per-request abort signal so literature.searchCancel can break
          // the source loop early. Captured into `signal` so a cancel
          // handler setting this._searchAbortSignal.aborted = true is
          // observed even if a new search overwrites the field.
          this._searchAbortSignal = { aborted: false };
          const signal = this._searchAbortSignal;

          const allArticles: any[] = [];
          for (const src of sources) {
            if (signal.aborted) break;
            try {
              const resp = await callSearchAPI(src, payload.query, payload.year, maxResults, {
                author: payload.author,
                journal: payload.journal,
                sort: payload.sort || 'relevance',
              });
              if (resp?.articles) {
                allArticles.push(...resp.articles);
              }
            } catch { /* skip failed source */ }
          }

          this._searchAbortSignal = null;

          if (signal.aborted) {
            result = { aborted: true };
            break;
          }

          // Deduplicate by DOI, then title
          const deduped = deduplicateArticles(allArticles);

          // Map to UI-friendly format
          result = deduped.slice(0, maxResults).map((a: any) => ({
            title: a.title || '',
            authors: a.authors || '',
            journal: a.journal || '',
            year: a.year || '',
            doi: a.doi || '',
            citationCount: a.citationCount ?? a.citations ?? 0,
            pdfUrl: a.pdfUrl || a.pdf_url || '',
            isOpenAccess: a.isOpenAccess || a.openAccess || false,
            abstract: a.abstract || '',
            source: a.source || '',
          }));
          break;
        }
        case 'literature.searchCancel': {
          if (this._searchAbortSignal) {
            this._searchAbortSignal.aborted = true;
            this._searchAbortSignal = null;
          }
          result = { cancelled: true };
          break;
        }

        case 'literature.import': {
          if (!payload?.identifiers || !Array.isArray(payload.identifiers) || payload.identifiers.length === 0) {
            error = 'literature.import: missing identifiers array'; break;
          }

          // Single batched call: doImportArticle already iterates identifiers
          // internally and returns { total, succeeded, failed, results } in
          // the same order as the input. The previous per-identifier loop
          // caused N redundant round-trips. We map results back to
          // ImportResult[] to preserve the UI's positional mapping contract.
          //
          // Note: do NOT filter empty identifiers here — that would shorten
          // the input array, misalign result indices, and cause the UI to
          // map ImportResults to the wrong articles. doImportArticle already
          // emits a per-identifier failure entry for empty ids.
          const identifiers: string[] = payload.identifiers.map((id: unknown) => String(id));
          const importResults: ImportResult[] = [];

          // Resolve the user's currently selected collection so imported
          // items land there instead of My Library root. Zotero pane may be
          // null (window not active, startup); fall back to root in that case.
          let collectionId: number | undefined;
          try {
            const pane = Zotero.getActiveZoteroPane?.();
            const selected = pane?.getSelectedCollectionID?.();
            if (typeof selected === 'number' && selected > 0) {
              collectionId = selected;
            }
          } catch { /* pane not ready — fall back to My Library root */ }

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
                title: itemResult?.title || itemResult?.identifier || '',
                error: itemResult?.error,
                imported: itemResult?.imported || false,
              });
            }
          } catch (e: any) {
            // Whole-batch failure: mark each identifier as failed so the UI's
            // positional forEach still gets one ImportResult per identifier.
            for (const id of identifiers) {
              importResults.push({
                success: false,
                title: id,
                error: e.message || String(e),
                imported: false,
              });
            }
          }
          result = importResults;
          break;
        }

        case 'literature.translate': {
          // Reuse LeaderoAPI.translate.translateText (same instance used for
          // locale.getString). Provider routing, maxChars, model config inherited.
          if (!payload?.text || typeof payload.text !== 'string') {
            error = 'literature.translate: missing text';
            break;
          }
          try {
            const api = buildLeaderoAPI();
            result = await api.translate.translateText({
              text: payload.text,
              targetLanguage: payload.targetLanguage || Zotero.locale || 'zh-CN',
              sourceLanguage: payload.sourceLanguage,
            });
          } catch (e: any) {
            result = { success: false, error: e.message || String(e) };
          }
          break;
        }

        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }

        default:
          error = `Unknown literature method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }

  destroy(): void {
    if (this._searchAbortSignal) {
      this._searchAbortSignal.aborted = true;
      this._searchAbortSignal = null;
    }
    super.destroy();
  }
}

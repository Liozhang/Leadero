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
import { getString } from '../../utils/locale';
import type { FluentMessageId } from '../../../typings/i10n';

// Academic search functions — imported as default export, then destructured
import academicSearch from '../../core/tool/builtin/handlers/academic-search/index';
const { callSearchAPI, deduplicateArticles, importArticle: doImportArticle } = academicSearch;

export interface ArticleResult {
  title: string;
  authors: string;
  journal: string;
  year: string;
  doi: string;
  citationCount?: number;
  pdfUrl?: string;
  isOpenAccess: boolean;
  abstract?: string;
  source: string;
}

export interface ImportResult {
  success: boolean;
  itemId?: number;
  title: string;
  error?: string;
  imported: boolean;
}

export class LiteratureSearchWindowBridge extends BaseWindowBridge {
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

          const allArticles: any[] = [];
          for (const src of sources) {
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

        case 'literature.import': {
          if (!payload?.identifiers || !Array.isArray(payload.identifiers) || payload.identifiers.length === 0) {
            error = 'literature.import: missing identifiers array'; break;
          }

          const importResults: ImportResult[] = [];
          for (const rawId of payload.identifiers) {
            const id = String(rawId).trim();
            if (!id) {
              importResults.push({ success: false, title: rawId, error: 'Empty identifier', imported: false });
              continue;
            }
            try {
              const r = await doImportArticle({ identifiers: [id], type: payload.type });
              const itemResult = r.results?.[0];
              importResults.push({
                success: itemResult?.success || false,
                itemId: itemResult?.itemId,
                title: itemResult?.title || id,
                error: itemResult?.error,
                imported: itemResult?.imported || false,
              });
            } catch (e: any) {
              importResults.push({ success: false, title: id, error: e.message || String(e), imported: false });
            }
          }
          result = importResults;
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
}

/**
 * OpenAlexAuthorClient — 查询 OpenAlex author/institution 的 works 列表
 * 以及单篇论文详情（用于元数据补全）。
 *
 * 复用 sources.ts 中已有的 httpJsonGet + OpenAlex 配置。
 *
 * @module core/entityTracking/OpenAlexAuthorClient
 */

import {
  searchOpenAlexByAuthor,
  searchOpenAlexWorksByInstitution,
  searchOpenAlexWorksBySource,
  searchOpenAlexByDoi,
} from '../tool/builtin/handlers/academic-search/sources';

export interface EnrichedPaper {
  title: string;
  doi?: string;
  year?: number;
  journalName?: string;
  citationCount?: number;
  url?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  issn?: string;
  publicationType?: string;
  /** Publication date "YYYY-MM-DD" (or "YYYY-12-31" derived from year when exact
   *  date is unavailable). Used as the incremental cursor by tracking backends. */
  publicationDate?: string;
}

export class OpenAlexAuthorClient {
  /**
   * Fetch works by OpenAlex author ID, optionally filtered by date.
   */
  async fetchWorksByAuthor(authorId: string, since?: Date): Promise<EnrichedPaper[]> {
    const result = await searchOpenAlexByAuthor({ authorId, since });
    // (2026-08 audit): surface HTTP/exception failures so the tracking
    // backend's catch → return null path fires, instead of silently treating
    // an outage as "no new papers".
    if (result.error) {
      throw new Error(`OpenAlex author fetch failed: ${result.error}`);
    }
    return result.articles.map((a: any) => this.toEnrichedPaper(a));
  }

  /**
   * Fetch works by OpenAlex institution ID.
   */
  async fetchWorksByInstitution(institutionId: string, since?: Date): Promise<EnrichedPaper[]> {
    const result = await searchOpenAlexWorksByInstitution({ institutionId, since });
    if ((result as any).error) {
      throw new Error(`OpenAlex institution fetch failed: ${(result as any).error}`);
    }
    return result.articles.map((a: any) => this.toEnrichedPaper(a));
  }

  /**
   * Fetch works by OpenAlex source (journal/proceedings) ID — the venue
   * tracking leg ("new articles in this journal").
   */
  async fetchWorksBySource(sourceId: string, since?: Date): Promise<EnrichedPaper[]> {
    const result = await searchOpenAlexWorksBySource({ sourceId, since });
    if ((result as any).error) {
      throw new Error(`OpenAlex source fetch failed: ${(result as any).error}`);
    }
    return result.articles.map((a: any) => this.toEnrichedPaper(a));
  }

  /**
   * Enrich a paper with full metadata by DOI.
   * Returns null if DOI not found on OpenAlex.
   */
  async enrichByDoi(doi: string): Promise<EnrichedPaper | null> {
    if (!doi) return null;
    const work = await searchOpenAlexByDoi({ doi });
    if (!work) return null;
    return this.toEnrichedPaper(work);
  }

  /**
   * Convert OpenAlex work format to EnrichedPaper.
   * Receives flattened output from mapOpenAlexWork (volume, issue, pages, etc. are top-level).
   */
  private toEnrichedPaper(work: any): EnrichedPaper {
    const year = work.year ? parseInt(work.year, 10) ?? undefined : undefined;
    return {
      title: work.title || '',
      doi: work.doi || undefined,
      year,
      // mapOpenAlexWork only exposes publication_year, not publication_date.
      // Derive a year-precision cursor so the incremental backend can advance.
      publicationDate: year ? `${year}-12-31` : undefined,
      journalName: work.journalName || work.containerTitle || undefined,
      citationCount: work.citationCount ?? undefined,
      url: work.url || undefined,
      volume: work.volume || undefined,
      issue: work.issue || undefined,
      pages: work.pages || undefined,
      issn: work.issn || undefined,
      publicationType: work.publicationType || undefined,
    };
  }
}

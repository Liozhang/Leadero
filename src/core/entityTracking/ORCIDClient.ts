/**
 * ORCIDClient — 调用 ORCID Public API 获取作者 works 列表。
 *
 * 公开层（无 token）：10,000 请求/天
 * Member API（有 token）：更高限额 + 更多字段
 *
 * @module core/entityTracking/ORCIDClient
 */

// 内联 headers 以避免在测试环境（__buildVersion__ 未定义）中报错。
// 正式构建时 __buildVersion__ 会被 esbuild define 替换为版本字符串。
const LEADERO_HTTP_HEADERS: Record<string, string> = {
  "X-Plugin-Name": "leadero",
  "X-Leadero-Version": typeof __buildVersion__ !== 'undefined' ? __buildVersion__ : '',
  "X-Addon-ID": "leadero@leadero.dev",
};

export interface OrcidWork {
  doi?: string;
  title: string;
  publicationDate: string;   // "YYYY-MM-DD"
  path: string;               // "/work/12345678"
}

export class ORCIDClient {
  private static BASE_URL = 'https://api.orcid.org/v3.0';

  /**
   * Fetch works for an ORCID iD.
   * @param orcid - ORCID iD (e.g. "0000-0001-2345-6789")
   * @param _since - Optional date for incremental sync (not yet implemented)
   * @param accessToken - Optional Member API token
   * @returns Array of works, sorted by publication date descending
   */
  static async fetchWorks(orcid: string, _since?: Date, accessToken?: string): Promise<OrcidWork[]> {
    const url = `${ORCIDClient.BASE_URL}/${encodeURIComponent(orcid)}/works`;

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...LEADERO_HTTP_HEADERS,
    };
    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    try {
      const response = await Zotero.HTTP.request("GET", url, {
        headers,
        timeout: 15000,
        errorDelayMax: 0,
      } as any);

      if (response.status !== 200 || !response.responseText) {
        return [];
      }

      const data = JSON.parse(response.responseText);
      const groups = data?.group || [];

      const works: OrcidWork[] = [];
      for (const group of groups) {
        const summaries = group['work-summary'] || [];
        for (const summary of summaries) {
          const title = summary?.title?.title || '';
          if (!title) continue;

          const pubDate = ORCIDClient.parsePublicationDate(summary?.['publication-date']);
          const doi = ORCIDClient.extractDoi(summary?.['external-ids']?.['external-id']);

          works.push({
            title,
            publicationDate: pubDate,
            doi,
            path: summary?.path || '',
          });
        }
      }

      // Sort by publication date descending
      works.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
      return works;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\entityTracking\ORCIDClient: " + e);
      return [];
    }
  }

  /**
   * Parse ORCID publication-date object to ISO date string "YYYY-MM-DD".
   * Falls back: no day → month-01, no month → year-01-01
   */
  private static parsePublicationDate(dateObj: any): string {
    if (!dateObj) return '0000-01-01';

    const year = dateObj?.year?.value || '0000';
    const month = dateObj?.month?.value || '01';
    const day = dateObj?.day?.value || '01';

    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  /**
   * Extract DOI from ORCID external-ids array.
   */
  private static extractDoi(externalIds: any[]): string | undefined {
    if (!Array.isArray(externalIds)) return undefined;
    const doiEntry = externalIds.find(
      (e: any) => e?.['external-id-type'] === 'doi'
    );
    return doiEntry?.['external-id-value'] || undefined;
  }
}

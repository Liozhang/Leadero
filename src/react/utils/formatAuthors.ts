/**
 * formatAuthors — 共享的作者字段格式化工具。
 *
 * 作者字段在数据源中可能为 string 或 string[]：
 *   - string：直接返回
 *   - string[]：≤3 全列；>3 仅保留首作者 + et al.
 *
 * 调用方：
 *   - SearchResultDisplay（学术搜索结果卡片）
 *   - ReviewCard（文献检索复核卡片）
 */
import { getString } from './locale';

export function formatAuthors(authors: unknown): string {
  if (!authors) return '';
  if (typeof authors === 'string') return authors;
  if (Array.isArray(authors)) {
    if (authors.length <= 3) return authors.join(', ');
    return `${authors[0]}${getString('search-result-et-al')}`;
  }
  return String(authors);
}

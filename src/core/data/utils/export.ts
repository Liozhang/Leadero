/**
 * Generic table export for datasource stores — JSON or CSV string.
 *
 * Extracted from JCRStore / CASSStore / WarningListStore, whose exportData
 * methods were byte-identical modulo the table name and year column. Pure
 * helper (no class hierarchy) — callers pass their own tableName / yearColumn.
 *
 * @module core/data/utils/export
 */

import { queryPlain } from "../queryPlain";
import { csvEscape } from "./normalize";

export async function exportTable(opts: {
  tableName: string;
  /** Column used when building a `col = N` where clause from opts.year. */
  yearColumn?: string;
  year?: number;
  format?: 'json' | 'csv';
  whereClause?: string;
}): Promise<{
  format: 'json' | 'csv';
  year?: number;
  count: number;
  content: string;
  columns: string[];
}> {
  const format = opts.format ?? 'json';
  const where = opts.whereClause
    ?? (opts.year !== undefined && opts.yearColumn
      ? `${opts.yearColumn} = ${opts.year}`
      : '');
  const sql = where
    ? `SELECT * FROM ${opts.tableName} WHERE ${where}`
    : `SELECT * FROM ${opts.tableName}`;
  const rows = await queryPlain(sql);

  if (format === 'json') {
    return {
      format: 'json',
      year: opts.year,
      count: rows.length,
      content: JSON.stringify({ year: opts.year, data: rows }),
      columns: Object.keys(rows[0] ?? {}),
    };
  }
  // CSV
  const columns = Object.keys(rows[0] ?? {});
  const header = columns.join(',');
  const lines = rows.map((r) => columns.map((c) => csvEscape(r[c])).join(','));
  return {
    format: 'csv',
    year: opts.year,
    count: rows.length,
    content: [header, ...lines].join('\n'),
    columns,
  };
}

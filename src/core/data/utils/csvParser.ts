/**
 * Lightweight CSV parser.
 *
 * Ported from scripts/import-bealls.cjs:24-77 with enhancements:
 *   - UTF-8 BOM stripping
 *   - Auto delimiter detection (, ; \t |)
 *   - maxRows truncation flag
 *   - Multi-line quoted fields (newlines preserved, RFC 4180 compliant)
 *
 * NOT externally dependent — no papaparse or other libs.
 *
 * @module core/data/utils/csvParser
 */

export interface CsvParseResult {
  headers: string[];
  rows: Array<Record<string, string>>;
  totalRows: number;
  truncated: boolean;
}

const BOM = '\uFEFF';

function detectDelimiter(firstLine: string): ',' | ';' | '\t' | '|' {
  const candidates: Array<[',' | ';' | '\t' | '|', number]> = [
    [',', (firstLine.match(/,/g) ?? []).length],
    [';', (firstLine.match(/;/g) ?? []).length],
    ['\t', (firstLine.match(/\t/g) ?? []).length],
    ['|', (firstLine.match(/\|/g) ?? []).length],
  ];
  candidates.sort((a, b) => b[1] - a[1]);
  return candidates[0][1] > 0 ? candidates[0][0] : ',';
}

function parseLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        // Escaped quote ("")
        current += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === delimiter && !inQ) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function parseCsvString(
  raw: string,
  opts?: { delimiter?: ',' | ';' | '\t' | '|' | 'auto'; maxRows?: number },
): CsvParseResult {
  // Strip BOM
  if (raw.startsWith(BOM)) raw = raw.slice(1);

  // Merge multi-line quoted fields (newlines inside quotes are preserved per
  // RFC 4180; bare record separators are \n outside quotes).
  const mergedLines: string[] = [];
  let buffer = '';
  let inQuotes = false;
  for (const ch of raw) {
    if (ch === '"') {
      inQuotes = !inQuotes;
      buffer += ch;
    } else if (ch === '\n' && inQuotes) {
      buffer += '\n';
    } else if (ch === '\r' && inQuotes) {
      /* skip */
    } else if (ch === '\n' && !inQuotes) {
      if (buffer.trim()) mergedLines.push(buffer);
      buffer = '';
    } else if (ch === '\r' && !inQuotes) {
      /* skip */
    } else {
      buffer += ch;
    }
  }
  if (buffer.trim()) mergedLines.push(buffer);

  if (mergedLines.length < 1) {
    return { headers: [], rows: [], totalRows: 0, truncated: false };
  }

  // Determine delimiter
  const delimiter = opts?.delimiter && opts.delimiter !== 'auto'
    ? opts.delimiter
    : detectDelimiter(mergedLines[0]);

  const headers = parseLine(mergedLines[0], delimiter);
  const maxRows = opts?.maxRows ?? Number.MAX_SAFE_INTEGER;
  const rows: Array<Record<string, string>> = [];
  let totalRows = 0;
  let truncated = false;

  for (let i = 1; i < mergedLines.length; i++) {
    totalRows += 1;
    if (rows.length >= maxRows) {
      truncated = true;
      continue;
    }
    const fields = parseLine(mergedLines[i], delimiter);
    if (fields.length < headers.length) continue; // skip malformed
    const row: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = fields[j] ?? '';
    }
    rows.push(row);
  }

  return { headers, rows, totalRows, truncated };
}

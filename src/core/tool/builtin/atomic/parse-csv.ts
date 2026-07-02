/**
 * parse-csv atomic tool — parse CSV file into structured rows.
 *
 * Wraps read-file (path + size + xlsx checks) then runs parseCsvString.
 */

import { readFile } from "./read-file";
import { parseCsvString } from "../../../data/utils/csvParser";

export interface ParseCsvArgs {
  path: string;
  delimiter?: ',' | ';' | '\t' | '|' | 'auto';
  hasHeader?: boolean; // default true; false → headers = ['col0', 'col1', ...]
  maxRows?: number;
}

export interface ParseCsvResult {
  success: boolean;
  headers?: string[];
  rows?: Array<Record<string, string>>;
  totalRows?: number;
  truncated?: boolean;
  error?: string;
  message?: string;
}

export async function parseCsvFile(args: ParseCsvArgs): Promise<ParseCsvResult> {
  // Read up to 5MB (CSV larger than that is unusual and risky)
  const fileResult = await readFile({ path: args.path, maxBytes: 5 * 1024 * 1024 });
  if (!fileResult.success || !fileResult.content) {
    return {
      success: false,
      error: fileResult.error,
      message: fileResult.message,
    };
  }
  if (fileResult.truncated) {
    return {
      success: false,
      error: 'FILE_TOO_LARGE',
      message: `CSV exceeds 5MB; please split or filter`,
    };
  }

  try {
    const parsed = parseCsvString(fileResult.content, {
      delimiter: args.delimiter ?? 'auto',
      maxRows: args.maxRows ?? 50000,
    });

    let headers = parsed.headers;
    if (args.hasHeader === false && headers.length > 0) {
      headers = headers.map((_, i) => `col${i}`);
      // Re-build rows with synthetic headers
      const originalHeaders = parsed.headers;
      const rebuiltRows = parsed.rows.map((r) => {
        const newR: Record<string, string> = {};
        headers.forEach((h, i) => { newR[h] = r[originalHeaders[i]] ?? ''; });
        return newR;
      });
      return {
        success: true,
        headers,
        rows: rebuiltRows,
        totalRows: parsed.totalRows,
        truncated: parsed.truncated,
      };
    }

    return {
      success: true,
      headers: parsed.headers,
      rows: parsed.rows,
      totalRows: parsed.totalRows,
      truncated: parsed.truncated,
    };
  } catch (e: any) {
    return {
      success: false,
      error: 'PARSE_FAILED',
      message: String(e?.message ?? e),
    };
  }
}

/**
 * parse-json atomic tool — parse JSON file with optional RFC 6901 jsonPointer.
 */

import { readFile } from "./read-file";

export interface ParseJsonArgs {
  path: string;
  jsonPointer?: string; // e.g. '/data' extracts data field
}

export interface ParseJsonResult {
  success: boolean;
  summary?: {
    type: 'array' | 'object' | 'number' | 'string' | 'boolean' | 'null';
    length?: number; // for arrays
    keys?: string[]; // for objects (first N)
  };
  data?: unknown;
  error?: string;
  message?: string;
}

export async function parseJsonFile(args: ParseJsonArgs): Promise<ParseJsonResult> {
  const fileResult = await readFile({ path: args.path, maxBytes: 5 * 1024 * 1024 });
  if (!fileResult.success || !fileResult.content) {
    return { success: false, error: fileResult.error, message: fileResult.message };
  }
  if (fileResult.truncated) {
    return { success: false, error: 'FILE_TOO_LARGE', message: 'JSON exceeds 5MB' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fileResult.content);
  } catch (e: any) {
    return { success: false, error: 'PARSE_FAILED', message: String(e?.message ?? e) };
  }

  // Apply jsonPointer (RFC 6901)
  if (args.jsonPointer) {
    const target = applyJsonPointer(parsed, args.jsonPointer);
    if (target === undefined) {
      return {
        success: false,
        error: 'POINTER_NOT_FOUND',
        message: `jsonPointer '${args.jsonPointer}' not found`,
      };
    }
    parsed = target;
  }

  const summary = buildSummary(parsed);
  return { success: true, summary, data: parsed };
}

function applyJsonPointer(value: unknown, pointer: string): unknown {
  if (!pointer.startsWith('/')) return undefined;
  const parts = pointer.slice(1).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  let current: unknown = value;
  for (const p of parts) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const idx = parseInt(p, 10);
      if (isNaN(idx)) return undefined;
      current = current[idx];
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[p];
    } else {
      return undefined;
    }
  }
  return current;
}

function buildSummary(data: unknown): ParseJsonResult['summary'] {
  if (Array.isArray(data)) {
    return { type: 'array', length: data.length };
  }
  if (data === null) return { type: 'null' };
  const t = typeof data;
  if (t === 'object') {
    const keys = Object.keys(data as object).slice(0, 10);
    return { type: 'object', keys };
  }
  return { type: t as any };
}

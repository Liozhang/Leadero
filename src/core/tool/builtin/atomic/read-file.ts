/**
 * read-file atomic tool — read text content from absolute file path.
 *
 * Constraints:
 *   - Path must be absolute (rejects relative paths).
 *   - .xlsx rejected with explicit error (guide user to CSV).
 *   - UTF-8 BOM auto-stripped.
 *   - maxBytes default 1MB, hard cap 5MB.
 *   - Returns structured error objects (not throws).
 */

export interface ReadFileArgs {
  path: string;
  maxBytes?: number;
}

export interface ReadFileResult {
  success: boolean;
  content?: string;
  size?: number;
  truncated?: boolean;
  error?: string;
  message?: string;
}

const HARD_MAX = 5 * 1024 * 1024; // 5MB
const DEFAULT_MAX = 1024 * 1024; // 1MB

function isAbsolutePath(p: string): boolean {
  // Windows: drive-letter prefix; Unix: leading /
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("/");
}

export async function readFile(args: ReadFileArgs): Promise<ReadFileResult> {
  const { path } = args;
  if (!path) {
    return {
      success: false,
      error: "PATH_REQUIRED",
      message: "path is required",
    };
  }
  if (!isAbsolutePath(path)) {
    return {
      success: false,
      error: "PATH_NOT_ABSOLUTE",
      message: `Path must be absolute: ${path}`,
    };
  }

  // Reject xlsx explicitly
  const lower = path.toLowerCase();
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    return {
      success: false,
      error: "XLSX_NOT_SUPPORTED",
      message: "Excel files are not supported. Please save as CSV and retry.",
    };
  }

  const maxBytes = Math.min(args.maxBytes ?? DEFAULT_MAX, HARD_MAX);

  const exists = await IOUtils.exists(path).catch(() => false);
  if (!exists) {
    return {
      success: false,
      error: "FILE_NOT_FOUND",
      message: `File not found: ${path}`,
    };
  }

  try {
    // Read as bytes to allow BOM stripping and size check
    const bytes = await IOUtils.read(path);
    if (bytes.length > maxBytes) {
      // Truncate
      const truncatedBytes = bytes.subarray(0, maxBytes);
      let text = new TextDecoder("utf-8", { fatal: false }).decode(
        truncatedBytes,
      );
      text = stripBom(text);
      return {
        success: true,
        content: text,
        size: bytes.length,
        truncated: true,
      };
    }
    let text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    text = stripBom(text);
    return {
      success: true,
      content: text,
      size: bytes.length,
      truncated: false,
    };
  } catch (e: any) {
    return {
      success: false,
      error: "READ_FAILED",
      message: String(e?.message ?? e),
    };
  }
}

function stripBom(s: string): string {
  return s.startsWith("\uFEFF") ? s.slice(1) : s;
}

/**
 * Diff Preview - Line-level diff algorithm
 *
 * LCS-based diff for comparing original and rewritten text.
 * Pure TypeScript, no external dependencies.
 */

export interface DiffLine {
  type: "add" | "remove" | "unchanged";
  content: string;
}

/**
 * Compute line-level diff between two text strings.
 */
export function computeDiff(original: string, rewritten: string): DiffLine[] {
  const origLines = normalizeLines(original);
  const newLines = normalizeLines(rewritten);

  const lcs = longestCommonSubsequence(origLines, newLines);
  return buildDiff(origLines, newLines, lcs);
}

/**
 * Render diff lines to HTML.
 */
export function diffToHtml(diff: DiffLine[]): string {
  return diff.map(line => {
    const escaped = escapeHtml(line.content);
    switch (line.type) {
      case "add":
        return `<div class="diff-line diff-add">+ ${escaped}</div>`;
      case "remove":
        return `<div class="diff-line diff-remove">- ${escaped}</div>`;
      default:
        return `<div class="diff-line diff-unchanged">  ${escaped}</div>`;
    }
  }).join("");
}

function normalizeLines(text: string): string[] {
  return text.replace(/\r\n/g, "\n").split("\n");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * LCS with prefix/suffix pruning optimization.
 */
function longestCommonSubsequence(a: string[], b: string[]): string[][] {
  const m = a.length;
  const n = b.length;

  // Skip common prefix
  let prefixLen = 0;
  while (prefixLen < m && prefixLen < n && a[prefixLen] === b[prefixLen]) prefixLen++;

  // Skip common suffix
  let suffixLen = 0;
  while (suffixLen < m - prefixLen && suffixLen < n - prefixLen &&
         a[m - 1 - suffixLen] === b[n - 1 - suffixLen]) suffixLen++;

  const trimmedA = a.slice(prefixLen, m - suffixLen);
  const trimmedB = b.slice(prefixLen, n - suffixLen);
  const tm = trimmedA.length;
  const tn = trimmedB.length;

  // DP table
  const dp: number[][] = Array.from({ length: tm + 1 }, () => new Array(tn + 1).fill(0));
  for (let i = 1; i <= tm; i++) {
    for (let j = 1; j <= tn; j++) {
      if (trimmedA[i - 1] === trimmedB[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack to find LCS
  const lcs: string[] = [];
  let i = tm, j = tn;
  while (i > 0 && j > 0) {
    if (trimmedA[i - 1] === trimmedB[j - 1]) {
      lcs.unshift(trimmedA[i - 1]);
      i--;
      j--;
    } else if (dp[i - 1][j] > dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  // Rebuild full LCS with prefix/suffix
  const result: string[][] = [];
  for (let k = 0; k < prefixLen; k++) result.push([a[k]]);
  for (const line of lcs) result.push([line]);
  for (let k = 0; k < suffixLen; k++) result.push([a[m - suffixLen + k]]);

  return result;
}

function buildDiff(origLines: string[], newLines: string[], lcs: string[][]): DiffLine[] {
  const diff: DiffLine[] = [];
  let oi = 0, ni = 0, li = 0;

  while (li < lcs.length || oi < origLines.length || ni < newLines.length) {
    if (li < lcs.length) {
      // Add removed lines before this LCS match
      while (oi < origLines.length && origLines[oi] !== lcs[li][0]) {
        diff.push({ type: "remove", content: origLines[oi] });
        oi++;
      }
      // Add added lines before this LCS match
      while (ni < newLines.length && newLines[ni] !== lcs[li][0]) {
        diff.push({ type: "add", content: newLines[ni] });
        ni++;
      }
      // The common line
      diff.push({ type: "unchanged", content: lcs[li][0] });
      oi++;
      ni++;
      li++;
    } else {
      // Remaining lines
      while (oi < origLines.length) {
        diff.push({ type: "remove", content: origLines[oi] });
        oi++;
      }
      while (ni < newLines.length) {
        diff.push({ type: "add", content: newLines[ni] });
        ni++;
      }
    }
  }

  return diff;
}

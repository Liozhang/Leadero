/**
 * Lightweight diff utility for computing line-level differences
 * between two text strings. Used for edit preview in chat messages.
 */

export interface DiffLine {
  type: "add" | "remove" | "unchanged";
  content: string;
}

/**
 * Compute a line-level diff between two strings.
 * Returns an array of DiffLine objects indicating additions, removals,
 * and unchanged lines.
 */
export function computeDiff(original: string, modified: string): DiffLine[] {
  const oldLines = original.replace(/\r\n/g, "\n").split("\n");
  const newLines = modified.replace(/\r\n/g, "\n").split("\n");

  const result: DiffLine[] = [];
  let i = 0,
    j = 0;

  while (i < oldLines.length && j < newLines.length) {
    if (oldLines[i] === newLines[j]) {
      result.push({ type: "unchanged", content: oldLines[i] });
      i++;
      j++;
    } else {
      // Check if this line appears later in newLines (insertion before)
      const newIdx = newLines.indexOf(oldLines[i], j);
      // Check if this new line appears later in oldLines (deletion before)
      const oldIdx = oldLines.indexOf(newLines[j], i);

      if (oldIdx === -1 || (newIdx !== -1 && newIdx <= oldIdx)) {
        // Line was removed
        result.push({ type: "remove", content: oldLines[i] });
        i++;
      } else {
        // Line was added
        result.push({ type: "add", content: newLines[j] });
        j++;
      }
    }
  }

  // Remaining old lines are removals
  while (i < oldLines.length) {
    result.push({ type: "remove", content: oldLines[i] });
    i++;
  }

  // Remaining new lines are additions
  while (j < newLines.length) {
    result.push({ type: "add", content: newLines[j] });
    j++;
  }

  return result;
}

/**
 * Render diff lines as HTML with syntax highlighting classes.
 * Escapes HTML entities in content to prevent XSS.
 */
export function diffToHtml(diff: DiffLine[]): string {
  if (diff.length === 0) return "";

  return diff
    .map((line) => {
      const escaped = line.content
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      switch (line.type) {
        case "add":
          return `<div class="diff-add">+ ${escaped}</div>`;
        case "remove":
          return `<div class="diff-remove">- ${escaped}</div>`;
        case "unchanged":
          return `<div class="diff-unchanged">  ${escaped}</div>`;
      }
    })
    .join("\n");
}

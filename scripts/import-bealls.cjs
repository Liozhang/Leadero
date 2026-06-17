/**
 * Import Beall's List data from stop-predatory-journals CSV files to TypeScript data module.
 *
 * Source: https://github.com/stop-predatory-journals/stop-predatory-journals.github.io
 * Files: _data/{journals,publishers,hijacked,metrics}.csv
 *
 * Usage: node scripts/import-bealls.cjs
 * Output: src/core/data/bealls-data.ts
 *
 * Categories:
 *   - standalone: predatory standalone journals (~1,317)
 *   - publisher: predatory publishers (~1,176)
 *   - hijacked: hijacked journals (~114)
 *   - metrics: misleading metric services (~52)
 */

const fs = require("fs");
const path = require("path");

const DATA_DIR = process.platform === "win32"
  ? process.env.TEMP || "C:\\Users\\ZHHlo\\AppData\\Local\\Temp"
  : "/tmp";

function parseCSV(filePath) {
  const raw = fs.readFileSync(filePath, "utf-8");
  // Merge lines that are inside quotes (handle multi-line CSV fields)
  const mergedLines = [];
  let buffer = "";
  let inQuotes = false;
  for (const ch of raw) {
    if (ch === '"') { inQuotes = !inQuotes; buffer += ch; }
    else if (ch === "\n" && inQuotes) { buffer += " "; }  // collapse newlines in quoted fields
    else if (ch === "\r" && inQuotes) { /* skip */ }
    else if (ch === "\n" && !inQuotes) {
      if (buffer.trim()) mergedLines.push(buffer);
      buffer = "";
    }
    else if (ch === "\r" && !inQuotes) { /* skip */ }
    else { buffer += ch; }
  }
  if (buffer.trim()) mergedLines.push(buffer);

  if (mergedLines.length < 2) return { headers: [], rows: [] };

  function parseLine(line) {
    const fields = [];
    let current = "";
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQ = !inQ;
      } else if (ch === "," && !inQ) {
        fields.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    fields.push(current.trim());
    return fields;
  }

  const headers = parseLine(mergedLines[0]);
  const rows = [];
  for (let i = 1; i < mergedLines.length; i++) {
    const fields = parseLine(mergedLines[i]);
    if (fields.length >= headers.length) {
      const row = {};
      for (let j = 0; j < headers.length; j++) {
        row[headers[j]] = fields[j] || "";
      }
      rows.push(row);
    }
  }
  return { headers, rows };
}

function normalizeJournalName(name) {
  if (!name) return null;
  return String(name).trim().replace(/\s+/g, " ").toUpperCase();
}

function normalizeUrl(url) {
  if (!url) return null;
  const u = String(url).trim().toLowerCase();
  if (!u.startsWith("http")) return null;
  // Remove trailing slash
  return u.replace(/\/+$/, "");
}

function escTsStr(val) {
  if (val == null || val === "") return "null";
  const s = String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\r/g, "");
  return `'${s}'`;
}

// --- Parse all 4 CSV files ---

const journals = parseCSV(path.join(DATA_DIR, "bealls_journals.csv"));
const publishers = parseCSV(path.join(DATA_DIR, "bealls_publishers.csv"));
const hijacked = parseCSV(path.join(DATA_DIR, "bealls_hijacked.csv"));
const metrics = parseCSV(path.join(DATA_DIR, "bealls_metrics.csv"));

console.log(`Journals: ${journals.rows.length} rows`);
console.log(`Publishers: ${publishers.rows.length} rows`);
console.log(`Hijacked: ${hijacked.rows.length} rows`);
console.log(`Metrics: ${metrics.rows.length} rows`);

// --- Build standalone journals data ---
// Columns: name, url, abbr
const standaloneRows = [];
const standaloneSeen = new Set();
for (const row of journals.rows) {
  const name = normalizeJournalName(row.name);
  const url = normalizeUrl(row.url);
  if (!name && !url) continue;
  const key = name || url;
  if (standaloneSeen.has(key)) continue;
  standaloneSeen.add(key);
  standaloneRows.push({ name, url, abbr: row.abbr || null });
}
console.log(`Standalone journals (deduped): ${standaloneRows.length}`);

// --- Build publishers data ---
// Columns: name, url, abbr
const publisherRows = [];
const publisherSeen = new Set();
for (const row of publishers.rows) {
  const name = normalizeJournalName(row.name);
  const url = normalizeUrl(row.url);
  if (!name && !url) continue;
  const key = name || url;
  if (publisherSeen.has(key)) continue;
  publisherSeen.add(key);
  publisherRows.push({ name, url, abbr: row.abbr || null });
}
console.log(`Publishers (deduped): ${publisherRows.length}`);

// --- Build hijacked journals data ---
// Columns: hijacked_name, hijacked_url, authentic_name, authentic_url
const hijackedRows = [];
const hijackedSeen = new Set();
for (const row of hijacked.rows) {
  const hName = normalizeJournalName(row.hijacked);
  const hUrl = normalizeUrl(row.hijackedurl);
  if (!hName && !hUrl) continue;
  const key = hName || hUrl;
  if (hijackedSeen.has(key)) continue;
  hijackedSeen.add(key);
  hijackedRows.push({
    name: hName,
    url: hUrl,
    authenticName: normalizeJournalName(row.authentic) || null,
    authenticUrl: normalizeUrl(row.authenticurl) || null,
  });
}
console.log(`Hijacked journals (deduped): ${hijackedRows.length}`);

// --- Build misleading metrics data ---
// Columns: name, url
const metricsRows = [];
const metricsSeen = new Set();
for (const row of metrics.rows) {
  const name = normalizeJournalName(row.name);
  const url = normalizeUrl(row.url);
  if (!name && !url) continue;
  const key = name || url;
  if (metricsSeen.has(key)) continue;
  metricsSeen.add(key);
  metricsRows.push({ name, url });
}
console.log(`Misleading metrics (deduped): ${metricsRows.length}`);

// --- Generate TypeScript data module ---

// Tuple layouts:
// standalone: [name, url, abbr]           — journal name exact match
// publisher:  [name, url, abbr]           — publisher name exact match
// hijacked:   [name, url, authName, authUrl] — hijacked journal name
// metrics:    [name, url]                 — misleading metric service name

function generateTupleArray(rows, columns) {
  return rows.map(row => {
    const vals = columns.map(col => escTsStr(row[col] ?? null));
    return `  [${vals.join(", ")}],`;
  }).join("\n");
}

const totalRows = standaloneRows.length + publisherRows.length + hijackedRows.length + metricsRows.length;

const content = `// Generated by scripts/import-bealls.cjs — DO NOT EDIT
// Source: stop-predatory-journals/stop-predatory-journals.github.io (_data/*.csv)
// Standalone journals: ${standaloneRows.length}
// Publishers: ${publisherRows.length}
// Hijacked journals: ${hijackedRows.length}
// Misleading metrics: ${metricsRows.length}
// Total entries: ${totalRows}
// Generated at: ${new Date().toISOString()}

export const BEALLS_STANDALONE_JOURNALS: (string | null)[][] = [
${generateTupleArray(standaloneRows, ["name", "url", "abbr"])}
];

export const BEALLS_PUBLISHERS: (string | null)[][] = [
${generateTupleArray(publisherRows, ["name", "url", "abbr"])}
];

export const BEALLS_HIJACKED_JOURNALS: (string | null)[][] = [
${generateTupleArray(hijackedRows, ["name", "url", "authenticName", "authenticUrl"])}
];

export const BEALLS_MISLEADING_METRICS: (string | null)[][] = [
${generateTupleArray(metricsRows, ["name", "url"])}
];

/** Total count of all entries */
export const BEALLS_TOTAL_COUNT = ${totalRows};
`;

// Write output
const outputPath = path.resolve("src/core/data/bealls-data.ts");
const outputDir = path.dirname(outputPath);
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(outputPath, content, "utf-8");
console.log(`\nWrote ${totalRows} total entries to ${outputPath}`);
const fileSize = fs.statSync(outputPath).size;
console.log(`Output file size: ${(fileSize / 1024).toFixed(2)} KB`);

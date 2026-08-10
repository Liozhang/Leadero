/**
 * Import Beall's List data from stop-predatory-journals CSV files to JSON resource.
 *
 * Source: https://github.com/stop-predatory-journals/stop-predatory-journals.github.io
 * Files: _data/{journals,publishers,hijacked,metrics}.csv
 *
 * Usage: node scripts/import-bealls.cjs
 * Output: addon/data/bealls.json (consumed at runtime by DataLoader.ts)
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

// --- Generate JSON resource ---

// Tuple layouts:
// standalone: [name, url, abbr]           — journal name exact match
// publisher:  [name, url, abbr]           — publisher name exact match
// hijacked:   [name, url, authName, authUrl] — hijacked journal name
// metrics:    [name, url]                 — misleading metric service name

function buildTupleArray(rows, columns) {
  return rows.map(row => columns.map(col => row[col] ?? null));
}

const totalRows = standaloneRows.length + publisherRows.length + hijackedRows.length + metricsRows.length;

const payload = {
  // Header metadata kept in console output only; JSON carries pure data.
  standalone: buildTupleArray(standaloneRows, ["name", "url", "abbr"]),
  publishers: buildTupleArray(publisherRows, ["name", "url", "abbr"]),
  hijacked: buildTupleArray(hijackedRows, ["name", "url", "authenticName", "authenticUrl"]),
  misleading: buildTupleArray(metricsRows, ["name", "url"]),
};

// Write JSON consumed at runtime by DataLoader.ts
const jsonOutPath = path.resolve("addon/data/bealls.json");
fs.mkdirSync(path.dirname(jsonOutPath), { recursive: true });
fs.writeFileSync(jsonOutPath, JSON.stringify(payload), "utf-8");
console.log(`\nWrote ${totalRows} total entries to ${jsonOutPath}`);
console.log(`  standalone: ${standaloneRows.length}`);
console.log(`  publishers: ${publisherRows.length}`);
console.log(`  hijacked:   ${hijackedRows.length}`);
console.log(`  metrics:    ${metricsRows.length}`);
const fileSize = fs.statSync(jsonOutPath).size;
console.log(`JSON size: ${(fileSize / 1024).toFixed(2)} KB`);

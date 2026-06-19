/**
 * Import JCR Impact Factor data from Excel to JSON resource.
 *
 * Usage: node scripts/import-jcr.cjs <input.xlsx> [output.json]
 *
 * Reads xlsx → deduplicates → normalizes ISSN → writes
 * addon/data/jcr-<year>.json consumed at runtime by DataLoader.ts.
 * Default output: addon/data/jcr-<year>.json. The optional second positional
 * argument is kept for backwards compatibility (older docs passed a .ts path;
 * the extension is ignored — JSON is always written).
 */

const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");

const inputFile = process.argv[2];
const outputFile = process.argv[3];

if (!inputFile) {
  console.error("Usage: node scripts/import-jcr.cjs <input.xlsx> [output.json]");
  process.exit(1);
}

console.log(`Reading ${inputFile}...`);
const workbook = XLSX.readFile(inputFile);
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const data = XLSX.utils.sheet_to_json(sheet);

console.log(`Total rows: ${data.length}`);

// --- Deduplication ---
// Primary: by ISSN (same journal in multiple categories = identical rows)
// Fallback for NULL ISSN: by journal_name
const seenISSN = new Set();
const seenName = new Set();
const unique = [];

for (const row of data) {
  const issn = row["ISSN"] ? String(row["ISSN"]).trim() : null;
  const name = row["Journal Name"] ? String(row["Journal Name"]).trim() : null;

  if (issn) {
    if (seenISSN.has(issn)) continue;
    seenISSN.add(issn);
  } else if (name) {
    if (seenName.has(name)) continue;
    seenName.add(name);
  }

  unique.push(row);
}

console.log(`After dedup: ${unique.length} unique journals`);

// --- Detect JCR year from data ---
const jcrYear = data[0]?.["JCR Year"] ?? new Date().getFullYear();
console.log(`JCR Year: ${jcrYear}`);

// --- Normalize ISSN helper ---
function normalizeISSN(raw) {
  if (!raw) return null;
  return String(raw).trim().replace(/[-\s]/g, "").toUpperCase();
}

// --- Parse numeric helpers ---
function parseFloatSafe(val) {
  if (val == null || val === "") return null;
  const n = parseFloat(val);
  return isNaN(n) ? null : n;
}

function parseIntSafe(val) {
  if (val == null || val === "") return null;
  // Handle "1/326" rank format → extract first number
  const str = String(val).trim();
  const num = parseInt(str.split("/")[0], 10);
  return isNaN(num) ? null : num;
}

// --- Column mapping (tuple order) ---
// 0: jcr_year, 1: journal_name, 2: abbreviated_name, 3: publisher,
// 4: issn, 5: eissn, 6: total_cites, 7: total_articles, 8: citable_items,
// 9: cited_half_life, 10: citing_half_life, 11: jif, 12: five_year_jif,
// 13: jif_without_self, 14: jci, 15: jif_quartile, 16: jif_rank

const tuples = [];

for (const row of unique) {
  const issn = normalizeISSN(row["ISSN"]);
  const eissn = normalizeISSN(row["eISSN"]);
  const jifRank = parseIntSafe(row["JIF Rank"]);

  tuples.push([
    jcrYear,
    row["Journal Name"] ?? null,
    row["Abbreviated Journal"] ?? null,
    row["Publisher"] ?? null,
    issn,
    eissn,
    parseFloatSafe(row["Total Cites"]),
    parseFloatSafe(row["Total Articles"]),
    parseFloatSafe(row["Citable Items"]),
    parseFloatSafe(row["Cited Half-Life"]),
    parseFloatSafe(row["Citing Half-Life"]),
    parseFloatSafe(row["JIF 2024"]),
    parseFloatSafe(row["5-Year JIF"]),
    parseFloatSafe(row["JIF Without Self-Cites"]),
    parseFloatSafe(row["JCI"]),
    row["JIF Quartile"] ?? null,
    jifRank,
  ]);
}

// --- Write JSON (runtime resource) ---
const jsonOutPath = path.resolve(`addon/data/jcr-${jcrYear}.json`);
fs.mkdirSync(path.dirname(jsonOutPath), { recursive: true });
fs.writeFileSync(jsonOutPath, JSON.stringify({ year: jcrYear, data: tuples }), "utf-8");
console.log(`Wrote ${unique.length} data rows to ${jsonOutPath}`);

const jsonSize = fs.statSync(jsonOutPath).size;
console.log(`JSON size: ${(jsonSize / 1024 / 1024).toFixed(2)} MB`);

// Optional legacy <output> argument (informational — JSON path is fixed).
if (outputFile) {
  console.log(`(legacy output arg "${outputFile}" ignored — JSON written to ${jsonOutPath})`);
}

// --- SQL escaping for verification dump ---
function escSqlStr(val) {
  if (val == null) return "NULL";
  const s = String(val).replace(/'/g, "''");
  return `'${s}'`;
}

// Also generate SQL for verification
const sqlLines = [];
sqlLines.push(`-- JCR Impact Factor data (year ${jcrYear})`);
sqlLines.push(`-- Source: ${path.basename(inputFile)}`);
sqlLines.push(`-- Rows: ${unique.length}`);
sqlLines.push(`-- Generated: ${new Date().toISOString()}`);
sqlLines.push("");

for (const row of unique) {
  const issn = normalizeISSN(row["ISSN"]);
  const eissn = normalizeISSN(row["eISSN"]);
  const vals = [
    jcrYear,
    escSqlStr(row["Journal Name"]),
    escSqlStr(row["Abbreviated Journal"]),
    escSqlStr(row["Publisher"]),
    issn ? `'${issn}'` : "NULL",
    eissn ? `'${eissn}'` : "NULL",
    parseFloatSafe(row["Total Cites"]) ?? "NULL",
    parseFloatSafe(row["Total Articles"]) ?? "NULL",
    parseFloatSafe(row["Citable Items"]) ?? "NULL",
    parseFloatSafe(row["Cited Half-Life"]) ?? "NULL",
    parseFloatSafe(row["Citing Half-Life"]) ?? "NULL",
    parseFloatSafe(row["JIF 2024"]) ?? "NULL",
    parseFloatSafe(row["5-Year JIF"]) ?? "NULL",
    parseFloatSafe(row["JIF Without Self-Cites"]) ?? "NULL",
    parseFloatSafe(row["JCI"]) ?? "NULL",
    escSqlStr(row["JIF Quartile"]),
    parseIntSafe(row["JIF Rank"]) ?? "NULL",
  ].join(", ");

  sqlLines.push(
    `INSERT OR IGNORE INTO leadero_impact_factors (jcr_year, journal_name, abbreviated_name, publisher, issn, eissn, total_cites, total_articles, citable_items, cited_half_life, citing_half_life, jif, five_year_jif, jif_without_self, jci, jif_quartile, jif_rank) VALUES (${vals});`
  );
}

const sqlDir = path.resolve("tmp");
if (!fs.existsSync(sqlDir)) fs.mkdirSync(sqlDir, { recursive: true });
const sqlPath = path.join(sqlDir, `jcr-${jcrYear}.sql`);
fs.writeFileSync(sqlPath, sqlLines.join("\n"), "utf-8");
console.log(`Wrote ${unique.length} SQL statements to ${sqlPath}`);

/**
 * Import international journal warning list data from Excel to JSON resource.
 *
 * Usage: node scripts/import-warning.cjs <input.xlsx> [output.json]
 *
 * Reads all sheets (2020-2025) → merges → normalizes → translates to English →
 * writes addon/data/warning.json consumed at runtime by DataLoader.ts.
 *
 * Default output: addon/data/warning.json. The optional second positional
 * argument is kept for backwards compatibility (older docs passed an .ts path;
 * the extension is ignored — JSON is always written).
 */

const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");

const inputFile = process.argv[2];
const outputFileArg = process.argv[3];

if (!inputFile) {
  console.error("Usage: node scripts/import-warning.cjs <input.xlsx> [output.json]");
  process.exit(1);
}

console.log(`Reading ${inputFile}...`);
const workbook = XLSX.readFile(inputFile);

// --- Translation maps ---
const LEVEL_EN = {
  "高": "High",
  "中": "Medium",
  "低": "Low",
};

const REASON_EN = {
  "论文工厂": "Paper Mill",
  "引用操纵": "Citation Manipulation",
};

function translateLevel(level) {
  if (!level) return null;
  return LEVEL_EN[String(level).trim()] || null;
}

function translateReason(reason) {
  if (!reason) return null;
  // Handle compound reasons like "引用操纵、论文工厂"
  const parts = String(reason).split(/[、,，]/);
  const translated = parts
    .map(p => REASON_EN[p.trim()] || p.trim())
    .join(", ");
  return translated || null;
}

function normalizeJournalName(name) {
  if (!name) return null;
  return String(name).trim().replace(/\s+/g, " ").toUpperCase();
}

// --- Read all sheets ---
const allRecords = [];

for (const sheetName of workbook.SheetNames) {
  const ws = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json(ws);
  if (data.length === 0) continue;

  // Parse year from sheet name: "预警名单2025" → 2025
  const yearMatch = sheetName.match(/(\d{4})/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
  if (!year) {
    console.warn(`Skipping sheet "${sheetName}": cannot parse year`);
    continue;
  }

  // Detect column names
  const firstRow = data[0];
  const levelKey = Object.keys(firstRow).find(k => k.includes("预警等级"));
  const reasonKey = Object.keys(firstRow).find(k => k.includes("预警原因"));
  const journalKey = Object.keys(firstRow).find(k => k.includes("Journal") || k.includes("期刊"));

  if (!journalKey) {
    console.warn(`Skipping sheet "${sheetName}": cannot find journal column`);
    continue;
  }

  console.log(`Sheet "${sheetName}": year=${year}, ${data.length} rows, levelKey="${levelKey}", reasonKey="${reasonKey}"`);

  for (const row of data) {
    const journal = normalizeJournalName(row[journalKey]);
    if (!journal) continue;

    const level = levelKey ? String(row[levelKey] || "").trim() : null;
    const levelEn = translateLevel(level);
    const reason = reasonKey ? String(row[reasonKey] || "").trim() : null;
    const reasonEn = translateReason(reason);

    allRecords.push({ journal, year, level, levelEn, reason, reasonEn });
  }
}

console.log(`Total records across all sheets: ${allRecords.length}`);

// --- Deduplication by (journal_name, warning_year) ---
const seen = new Set();
const unique = [];

for (const rec of allRecords) {
  const key = `${rec.journal}::${rec.year}`;
  if (seen.has(key)) continue;
  seen.add(key);
  unique.push(rec);
}

console.log(`After dedup: ${unique.length} unique records`);

// --- Build data tuples ---
// 0: journal_name, 1: warning_year, 2: warning_level, 3: warning_level_en,
// 4: warning_reason, 5: warning_reason_en

const data = unique.map(rec => [
  rec.journal,
  rec.year,
  rec.level,
  rec.levelEn,
  rec.reason,
  rec.reasonEn,
]);

// --- Write JSON (runtime resource) ---
const jsonOutPath = path.resolve("addon/data/warning.json");
fs.mkdirSync(path.dirname(jsonOutPath), { recursive: true });
fs.writeFileSync(jsonOutPath, JSON.stringify({ data }), "utf-8");
console.log(`Wrote ${unique.length} records to ${jsonOutPath}`);
const jsonSize = fs.statSync(jsonOutPath).size;
console.log(`JSON size: ${(jsonSize / 1024).toFixed(2)} KB`);

// Optional: honor legacy <output> argument (informational only — JSON path is fixed).
if (outputFileArg) {
  console.log(`(legacy output arg "${outputFileArg}" ignored — JSON written to ${jsonOutPath})`);
}

// --- Also generate SQL for verification ---
function escSqlStr(val) {
  if (val == null) return "NULL";
  const s = String(val).replace(/'/g, "''");
  return `'${s}'`;
}

const sqlDir = path.resolve("tmp");
if (!fs.existsSync(sqlDir)) fs.mkdirSync(sqlDir, { recursive: true });
const sqlPath = path.join(sqlDir, "warning-data.sql");
const sqlLines = [
  `-- Journal warning list data`,
  `-- Source: ${path.basename(inputFile)}`,
  `-- Rows: ${unique.length}`,
  `-- Generated: ${new Date().toISOString()}`,
  "",
];
for (const rec of unique) {
  sqlLines.push(
    `INSERT OR IGNORE INTO leadero_journal_warnings (journal_name, warning_year, warning_level, warning_level_en, warning_reason, warning_reason_en) VALUES (${escSqlStr(rec.journal)}, ${rec.year}, ${escSqlStr(rec.level)}, ${escSqlStr(rec.levelEn)}, ${escSqlStr(rec.reason)}, ${escSqlStr(rec.reasonEn)});`
  );
}
fs.writeFileSync(sqlPath, sqlLines.join("\n"), "utf-8");
console.log(`Wrote ${unique.length} SQL statements to ${sqlPath}`);

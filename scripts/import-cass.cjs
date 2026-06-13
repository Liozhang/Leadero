/**
 * Import CAS (Chinese Academy of Sciences) journal quartile data from Excel to TypeScript data module.
 *
 * Usage: node scripts/import-cass.cjs <input.xlsx> <output.ts>
 *
 * Reads xlsx → splits merged ISSN/EISSN → parses quartile strings →
 * generates a .ts module with parameterized tuple arrays for efficient bundle import.
 */

const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");

const inputFile = process.argv[2];
const outputFile = process.argv[3];

if (!inputFile || !outputFile) {
  console.error("Usage: node scripts/import-cass.cjs <input.xlsx> <output.ts>");
  process.exit(1);
}

console.log(`Reading ${inputFile}...`);
const workbook = XLSX.readFile(inputFile);
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const data = XLSX.utils.sheet_to_json(sheet);

console.log(`Total rows: ${data.length}`);

// --- English mapping for major categories ---
const MAJOR_CATEGORY_EN = {
  "数学": "Mathematics",
  "物理与天体物理": "Physics & Astrophysics",
  "化学": "Chemistry",
  "地球科学": "Earth Science",
  "生物学": "Biology",
  "农林科学": "Agricultural Sciences",
  "医学": "Medicine",
  "工程技术": "Engineering & Technology",
  "材料科学": "Materials Science",
  "计算机科学": "Computer Science",
  "环境科学与生态学": "Environmental Science & Ecology",
  "管理学": "Management",
  "经济学": "Economics",
  "教育学": "Education",
  "心理学": "Psychology",
  "历史学": "History",
  "文学": "Literature",
  "哲学": "Philosophy",
  "社会学": "Sociology",
  "综合性期刊": "Multidisciplinary",
  "艺术学": "Arts",
};

// --- Helpers ---
function normalizeISSN(raw) {
  if (!raw) return null;
  return String(raw).trim().replace(/[-\s]/g, "").toUpperCase();
}

function normalizeJournalName(name) {
  if (!name) return null;
  return String(name).trim().replace(/\s+/g, " ").toUpperCase();
}

function parseFloatSafe(val) {
  if (val == null || val === "") return null;
  const n = parseFloat(val);
  return isNaN(n) ? null : n;
}

function parseIntSafe(val) {
  if (val == null || val === "") return null;
  const n = parseInt(val, 10);
  return isNaN(n) ? null : n;
}

function escTsStr(val) {
  if (val == null || val === "") return "null";
  const s = String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\r/g, "");
  return `'${s}'`;
}

function escTsJSON(val) {
  if (val == null || val === "") return "null";
  return `'${val.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/**
 * Parse quartile string "1 [10/904]" or "2" into {q, r, t}.
 */
function parseQuartile(str) {
  if (str == null || str === "") return { q: null, r: null, t: null };
  str = String(str).trim();
  const match = str.match(/^(\d+)\s*\[(\d+)\/(\d+)\]$/);
  if (match) {
    return { q: parseInt(match[1], 10), r: parseInt(match[2], 10), t: parseInt(match[3], 10) };
  }
  const num = parseInt(str, 10);
  if (!isNaN(num) && num >= 1 && num <= 4) {
    return { q: num, r: null, t: null };
  }
  return { q: null, r: null, t: null };
}

/**
 * Parse minor category string "ENTOMOLOGY 昆虫学" into {n, nc}.
 */
function parseMinorCategory(str) {
  if (!str || typeof str !== "string") return null;
  str = str.trim();
  // Format: "ENGLISH 中文"
  const spaceIdx = str.indexOf(" ");
  if (spaceIdx === -1) {
    return { n: str, nc: str };
  }
  return { n: str.substring(0, spaceIdx), nc: str.substring(spaceIdx + 1) };
}

/**
 * Split merged ISSN/EISSN column "0066-4170/1545-4487" into [issn, eissn].
 */
function splitISSN(merged) {
  if (!merged || typeof merged !== "string") return [null, null];
  merged = merged.trim();
  const slashIdx = merged.indexOf("/");
  if (slashIdx === -1) {
    return [normalizeISSN(merged), null];
  }
  const issn = normalizeISSN(merged.substring(0, slashIdx));
  const eissn = normalizeISSN(merged.substring(slashIdx + 1));
  return [issn || null, eissn || null];
}

// --- Deduplication ---
const seenISSN = new Set();
const seenName = new Set();
const unique = [];

for (const row of data) {
  const merged = row["ISSN/EISSN"] || "";
  const [issn, eissn] = splitISSN(merged);
  const name = normalizeJournalName(row["Journal"]);

  const dedupKey = issn || name;
  if (!dedupKey) continue;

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

// --- Tuple generation ---
// 0: cass_year, 1: journal_name, 2: issn, 3: eissn,
// 4: is_review, 5: is_oa, 6: wos_category,
// 7: major_category, 8: major_category_en,
// 9: major_quartile, 10: major_rank, 11: major_total,
// 12: is_top, 13: minor_categories (JSON)

const CASS_YEAR = 2025;
const lines = [];

for (const row of unique) {
  const [issn, eissn] = splitISSN(row["ISSN/EISSN"] || "");
  const majorCat = String(row["大类"] || "").trim();
  const majorCatEn = MAJOR_CATEGORY_EN[majorCat] || null;
  const majorQ = parseQuartile(row["大类分区"]);
  const isTop = row["Top"] === "是" ? 1 : 0;
  const isReview = row["Review"] === "是" ? 1 : 0;
  const isOA = row["Open Access"] === "是" ? 1 : 0;
  const wosCat = row["Web of Science"] || null;

  // Build minor categories JSON: [{n,nc,q,r,t}, ...]
  const minors = [];
  for (let i = 1; i <= 6; i++) {
    const minorName = row[`小类${i}`];
    const minorQ = row[`小类${i}分区`];
    if (!minorName && !minorQ) break;

    const parsed = parseMinorCategory(minorName);
    const q = parseQuartile(minorQ);
    if (parsed && q.q !== null) {
      minors.push({ n: parsed.n, nc: parsed.nc, q: q.q, r: q.r, t: q.t });
    }
  }
  const minorsJSON = JSON.stringify(minors);

  const tuple = [
    CASS_YEAR,
    escTsStr(normalizeJournalName(row["Journal"])),
    issn ? `'${issn}'` : "null",
    eissn ? `'${eissn}'` : "null",
    isReview,
    isOA,
    escTsStr(wosCat),
    escTsStr(majorCat),
    escTsStr(majorCatEn),
    majorQ.q ?? 0,
    majorQ.r,
    majorQ.t,
    isTop,
    escTsJSON(minorsJSON),
  ];

  lines.push(`  [${tuple.join(", ")}],`);
}

lines.push("];");

const content = `// Generated by scripts/import-cass.cjs — DO NOT EDIT\n// Source: ${path.basename(inputFile)}\n// Rows: ${unique.length}\n// Generated at: ${new Date().toISOString()}\n\nexport const CASS_IMPORT_YEAR = ${CASS_YEAR};\n\nexport const CASS_IMPORT_DATA: (string | number | null)[][] = [\n${lines.join("\n")}\n`;

// Write outputs
const outputPath = path.resolve(outputFile);
const outputDir = path.dirname(outputPath);
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(outputPath, content, "utf-8");
console.log(`Wrote ${unique.length} data rows to ${outputPath}`);

// Stats
const fileSize = fs.statSync(outputPath).size;
console.log(`Output file size: ${(fileSize / 1024 / 1024).toFixed(2)} MB`);

// Also generate SQL for verification
const sqlDir = path.resolve("tmp");
if (!fs.existsSync(sqlDir)) fs.mkdirSync(sqlDir, { recursive: true });
const sqlPath = path.join(sqlDir, `cass-${CASS_YEAR}.sql`);
const sqlLines = [
  `-- CASS quartile data (year ${CASS_YEAR})`,
  `-- Source: ${path.basename(inputFile)}`,
  `-- Rows: ${unique.length}`,
  `-- Generated: ${new Date().toISOString()}`,
  "",
];
for (const row of unique) {
  const [issn, eissn] = splitISSN(row["ISSN/EISSN"] || "");
  const majorCat = String(row["大类"] || "").trim();
  const majorCatEn = MAJOR_CATEGORY_EN[majorCat] || null;
  const majorQ = parseQuartile(row["大类分区"]);
  const isTop = row["Top"] === "是" ? 1 : 0;
  const isReview = row["Review"] === "是" ? 1 : 0;
  const isOA = row["Open Access"] === "是" ? 1 : 0;

  const minors = [];
  for (let i = 1; i <= 6; i++) {
    const minorName = row[`小类${i}`];
    const minorQ = row[`小类${i}分区`];
    if (!minorName && !minorQ) break;
    const parsed = parseMinorCategory(minorName);
    const q = parseQuartile(minorQ);
    if (parsed && q.q !== null) {
      minors.push({ n: parsed.n, nc: parsed.nc, q: q.q, r: q.r, t: q.t });
    }
  }

  sqlLines.push(
    `INSERT OR IGNORE INTO leadero_cass_quartiles (cass_year, journal_name, issn, eissn, is_review, is_oa, wos_category, major_category, major_category_en, major_quartile, major_rank, major_total, is_top, minor_categories) VALUES (${CASS_YEAR}, ${escTsStr(normalizeJournalName(row["Journal"]))}, ${issn ? `'${issn}'` : "NULL"}, ${eissn ? `'${eissn}'` : "NULL"}, ${isReview}, ${isOA}, ${escTsStr(row["Web of Science"] || null)}, ${escTsStr(majorCat)}, ${escTsStr(majorCatEn)}, ${majorQ.q ?? 0}, ${majorQ.r ?? "NULL"}, ${majorQ.t ?? "NULL"}, ${isTop}, ${escTsJSON(JSON.stringify(minors))});`
  );
}
fs.writeFileSync(sqlPath, sqlLines.join("\n"), "utf-8");
console.log(`Wrote ${unique.length} SQL statements to ${sqlPath}`);

/**
 * Runtime validation of OpenDataLoaderJsonAdapter against real OpenDataLoader output.
 *
 * Pre-requisite: run the JAR once to produce test/odl-out/a.json
 *   "D:/IGV_2.17.3/jdk-17/bin/java.exe" -Djava.awt.headless=true \
 *     -jar src/core/pdf/lib/opendataloader-pdf-cli.jar \
 *     --format json --output-dir test/odl-out \
 *     --reading-order xycut --table-method default \
 *     test/fixtures/a.pdf
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const JSON_PATH = join(__dirname, "odl-out", "a.json");

const raw = readFileSync(JSON_PATH, "utf-8");
const root = JSON.parse(raw);

const result = adaptOpenDataLoaderJson(root);

const checks: Array<[string, boolean]> = [
  ["source === tier2-opendataloader-pdf", result.source === "tier2-opendataloader-pdf"],
  ["totalPages === 1", result.totalPages === 1],
  ["pages array non-empty", result.pages.length === 1],
  ["page 1 textBlocks > 0", result.pages[0].textBlocks.length > 0],
  ["page 1 regions > 0", result.pages[0].regions.length > 0],
  ["filteredText non-empty", result.filteredText.length > 0],
  ["filteredMarkdown non-empty", result.filteredMarkdown.length > 0],
  ["confidence in (0,1]", result.confidence > 0 && result.confidence <= 1],
  ["hasRawItems === false", result.hasRawItems === false],
  ["processingMs >= 0", result.processingMs >= 0],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}: ${label}`);
  if (!ok) failed++;
}

console.log("\n--- filteredMarkdown preview ---");
console.log(result.filteredMarkdown.slice(0, 1000));

console.log("\n--- first 5 textBlocks ---");
for (const b of result.pages[0].textBlocks.slice(0, 5)) {
  console.log(
    `[${b.bbox.x.toFixed(1)},${b.bbox.y.toFixed(1)} ${b.fontSize.toFixed(1)}pt] ${b.text.slice(0, 80)}`,
  );
}

console.log("\n--- first 5 regions ---");
for (const r of result.pages[0].regions.slice(0, 5)) {
  console.log(`${r.role} @ [${r.bbox.x.toFixed(1)},${r.bbox.y.toFixed(1)}]`);
}

console.log("\n--- tables ---");
console.log(`allTables: ${result.allTables.length}`);
if (result.allTables.length > 0) {
  console.log("first table rows:", result.allTables[0].rows.length);
}

process.exit(failed > 0 ? 1 : 0);

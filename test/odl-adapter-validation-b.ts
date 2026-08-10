import { readFileSync } from "node:fs";
import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

const root = JSON.parse(readFileSync("test/odl-out/b.json", "utf-8"));
const result = adaptOpenDataLoaderJson(root);

console.log("source:", result.source);
console.log("totalPages:", result.totalPages, "(expected 73)");
console.log("pages:", result.pages.length);
console.log("allTables:", result.allTables.length);
console.log("allFormulas:", result.allFormulas.length);
console.log("allChartAreas:", result.allChartAreas.length);
console.log("filteredText length:", result.filteredText.length);
console.log("filteredMarkdown length:", result.filteredMarkdown.length);
console.log("confidence:", result.confidence);

const pageTextBlocks = result.pages.map((p) => p.textBlocks.length);
console.log("textBlocks per page (first 10):", pageTextBlocks.slice(0, 10));
console.log("textBlocks per page (last 5):", pageTextBlocks.slice(-5));

const page1 = result.pages[0];
const headings = page1.textBlocks.filter((b) => /^#+ /.test(b.text));
console.log("page1 headings:", headings.length);
console.log("sample heading:", headings[0]?.text.slice(0, 80));

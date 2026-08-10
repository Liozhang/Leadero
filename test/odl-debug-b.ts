import { readFileSync } from "node:fs";
import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

const root = JSON.parse(readFileSync("test/odl-out/b.json", "utf-8"));
const result = adaptOpenDataLoaderJson(root);

const page1 = result.pages[0];
console.log("page1 textBlocks:", page1.textBlocks.length);
for (const b of page1.textBlocks.slice(0, 5)) {
  console.log(b.text.slice(0, 80));
}
console.log("---");
console.log("filteredMarkdown first 500 chars:");
console.log(result.filteredMarkdown.slice(0, 500));

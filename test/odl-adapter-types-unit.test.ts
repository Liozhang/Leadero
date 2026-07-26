/**
 * Unit test: verify OpenDataLoaderJsonAdapter maps ODL formula/citation/chart types.
 *
 * Run: npx tsx test/odl-adapter-types-unit.test.ts
 */

import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

const syntheticRoot = {
  "file name": "test.pdf",
  "number of pages": 1,
  author: null,
  title: null,
  "creation date": null,
  "modification date": null,
  kids: [
    {
      type: "formula",
      id: 1,
      "page number": 1,
      "bounding box": [100, 500, 200, 550],
      latex: "E = mc^2",
      text: "E = mc^2",
      isDisplay: true,
    },
    {
      type: "formula",
      id: 2,
      "page number": 1,
      "bounding box": [100, 400, 150, 420],
      text: "x_{n+1}",
      isDisplay: false,
    },
    {
      type: "chart",
      id: 3,
      "page number": 1,
      "bounding box": [300, 300, 500, 450],
      chartType: "bar",
    },
    {
      type: "chart",
      id: 4,
      "page number": 1,
      "bounding box": [300, 100, 500, 250],
      chartType: "pie",
    },
    {
      type: "citation",
      id: 5,
      "page number": 1,
      "bounding box": [400, 50, 500, 70],
      font: "CMR10",
      "font size": 10,
      "text color": "[0.0]",
      content: "(Smith et al., 2020)",
      doi: "10.1234/example",
    },
    {
      type: "heading",
      id: 6,
      "page number": 1,
      "bounding box": [72, 700, 300, 720],
      "heading level": 1,
      font: "CMR17",
      "font size": 17,
      "text color": "[0.0]",
      content: "Results",
    },
    {
      type: "paragraph",
      id: 7,
      "page number": 1,
      "bounding box": [72, 650, 400, 690],
      font: "CMR12",
      "font size": 12,
      "text color": "[0.0]",
      content: "We found that...",
    },
  ],
};

const result = adaptOpenDataLoaderJson(syntheticRoot);

const checks: Array<[string, boolean]> = [
  // Formulas
  ["allFormulas length === 2", result.allFormulas.length === 2],
  ["formula[0] latex === E=mc^2", result.allFormulas[0]?.textRepresentation === "E = mc^2"],
  ["formula[0] isDisplay === true", result.allFormulas[0]?.isDisplay === true],
  ["formula[1] isDisplay === false", result.allFormulas[1]?.isDisplay === false],
  ["formula[0] bbox preserved", result.allFormulas[0]?.bbox.x === 100 && result.allFormulas[0]?.bbox.y === 500],

  // Charts
  ["allChartAreas length === 2", result.allChartAreas.length === 2],
  ["chart[0] detectedType === bar-chart", result.allChartAreas[0]?.detectedType === "bar-chart"],
  ["chart[1] detectedType === pie-chart", result.allChartAreas[1]?.detectedType === "pie-chart"],
  ["chart[0] hasAxes === true", result.allChartAreas[0]?.hasAxes === true],
  ["chart[1] hasLegend === true", result.allChartAreas[1]?.hasLegend === true],

  // Citations
  ["allCitations length === 1", result.allCitations.length === 1],
  ["citation text === (Smith et al., 2020)", result.allCitations[0]?.text === "(Smith et al., 2020)"],
  ["citation doi === 10.1234/example", result.allCitations[0]?.doi === "10.1234/example"],
  ["citation style === unknown", result.allCitations[0]?.style === "unknown"],

  // Basic structure
  ["totalPages === 1", result.totalPages === 1],
  ["pages[0] textBlocks includes heading + paragraph", result.pages[0]?.textBlocks.length === 3],
  ["filteredMarkdown contains # Results", result.filteredMarkdown.includes("# Results")],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}: ${label}`);
  if (!ok) failed++;
}

if (failed > 0) {
  console.log("\n--- Debug ---");
  console.log("allFormulas:", JSON.stringify(result.allFormulas, null, 2));
  console.log("allChartAreas:", JSON.stringify(result.allChartAreas, null, 2));
  console.log("allCitations:", JSON.stringify(result.allCitations, null, 2));
  console.log("pages[0] textBlocks:", JSON.stringify(result.pages[0]?.textBlocks.map(b => b.text), null, 2));
}

process.exit(failed > 0 ? 1 : 0);

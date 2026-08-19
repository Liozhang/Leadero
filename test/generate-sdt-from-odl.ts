/**
 * generate-sdt-from-odl.ts — Create a synthetic SDT JSON from ODL JSON for the SAME PDF.
 *
 * For merge testing, we need SDT + ODL from the same PDF. Since we can't run
 * Zotero's PDF processor in this environment, we synthesize an SDT structure
 * from the ODL JSON (which IS from the real PDF). This gives us same-PDF
 * inputs to test the merge logic.
 *
 * Run: npx tsx test/generate-sdt-from-odl.ts
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const ODL_PATH = "D:/github_code/leadero/test/odl-out/b.json";
const SDT_OUT = "D:/github_code/leadero/test/sdt-out/b-synthetic.json";

const odl = JSON.parse(readFileSync(ODL_PATH, "utf8"));

// MD5 hash of a.pdf (pre-computed)
const PDF_HASH = "5c06b9fa706356a7f4bf5433b444b41d";

interface SdtBlock {
  type: string;
  content?: string | SdtBlock[];
  anchor?: { textMap?: string };
  pageNumber?: number;
  boundingBox?: number[];
  headingLevel?: number;
  kids?: SdtBlock[];
  rows?: any[];
  style?: string;
  target?: string;
  refs?: number[];
  backRefs?: number[];
}

interface SdtCatalog {
  pages: { contentRange: [number[], number[]] }[];
  outline: SdtOutlineItem[];
}

interface SdtOutlineItem {
  title: string;
  ref: number[];
  children?: SdtOutlineItem[];
}

interface SdtStructure {
  schemaVersion: string;
  metadata: {
    processor: { type: string; version: number };
    dateCreated: string;
    source: { contentType: string; hash: string; properties: Record<string, any> };
  };
  catalog: SdtCatalog;
  content: SdtBlock[];
}

function odlToSdtBlock(kid: any, index: number): SdtBlock {
  const page = kid["page number"] || 1;
  const bbox = kid["bounding box"] || [0, 0, 0, 0];

  switch (kid.type) {
    case "heading": {
      const text = kid.content || "";
      // Split text into characters with fake positions for textMap
      const chars: number[] = [];
      let x = bbox[0];
      const avgCharWidth = (bbox[2] - bbox[0]) / Math.max(1, text.length);
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        chars.push(code, page, Math.round(x * 100), Math.round(bbox[1] * 100), Math.round((x + avgCharWidth) * 100), Math.round(bbox[3] * 100), Math.round(avgCharWidth * 100));
        x += avgCharWidth;
      }
      return {
        type: "heading",
        content: text,
        anchor: { textMap: JSON.stringify(chars) },
        pageNumber: page,
        boundingBox: bbox,
        headingLevel: kid["heading level"],
      };
    }

    case "paragraph":
    case "textBlock": {
      const text = kid.content || "";
      const chars: number[] = [];
      let x = bbox[0];
      const avgCharWidth = (bbox[2] - bbox[0]) / Math.max(1, text.length);
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        chars.push(code, page, Math.round(x * 100), Math.round(bbox[1] * 100), Math.round((x + avgCharWidth) * 100), Math.round(bbox[3] * 100), Math.round(avgCharWidth * 100));
        x += avgCharWidth;
      }
      return {
        type: "paragraph",
        content: text,
        anchor: { textMap: JSON.stringify(chars) },
        pageNumber: page,
        boundingBox: bbox,
      };
    }

    case "list": {
      const items: SdtBlock[] = (kid["list items"] || []).map((item: any, i: number) => {
        const text = item.content || "";
        const itemBbox = item["bounding box"] || bbox;
        const chars: number[] = [];
        let x = itemBbox[0];
        const avgCharWidth = (itemBbox[2] - itemBbox[0]) / Math.max(1, text.length);
        for (let c = 0; c < text.length; c++) {
          const code = text.charCodeAt(c);
          chars.push(code, page, Math.round(x * 100), Math.round(itemBbox[1] * 100), Math.round((x + avgCharWidth) * 100), Math.round(itemBbox[3] * 100), Math.round(avgCharWidth * 100));
          x += avgCharWidth;
        }
        return {
          type: "listitem",
          content: text,
          anchor: { textMap: JSON.stringify(chars) },
          pageNumber: page,
          boundingBox: itemBbox,
        };
      });
      return { type: "list", content: items };
    }

    case "table": {
      // SDT tables don't have rows from PDF processor v1
      return {
        type: "table",
        boundingBox: bbox,
        pageNumber: page,
        kids: [],
      };
    }

    case "image": {
      return {
        type: "image",
        boundingBox: bbox,
        pageNumber: page,
      };
    }

    case "formula": {
      const text = kid.text || kid.latex || "";
      const chars: number[] = [];
      let x = bbox[0];
      const avgCharWidth = (bbox[2] - bbox[0]) / Math.max(1, text.length);
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        chars.push(code, page, Math.round(x * 100), Math.round(bbox[1] * 100), Math.round((x + avgCharWidth) * 100), Math.round(bbox[3] * 100), Math.round(avgCharWidth * 100));
        x += avgCharWidth;
      }
      return {
        type: "preformatted",
        content: text,
        anchor: { textMap: JSON.stringify(chars) },
        pageNumber: page,
        boundingBox: bbox,
      };
    }

    default:
      return {
        type: "paragraph",
        content: kid.content || "",
        anchor: { textMap: "[]" },
        pageNumber: page,
        boundingBox: bbox,
      };
  }
}

function buildSdtFromOdl(odl: any): SdtStructure {
  const content: SdtBlock[] = [];
  const outlineItems: SdtOutlineItem[] = [];

  for (let i = 0; i < odl.kids.length; i++) {
    const kid = odl.kids[i];
    content.push(odlToSdtBlock(kid, i));

    // Build outline from headings
    if (kid.type === "heading") {
      outlineItems.push({
        title: kid.content,
        ref: [i],
      });
    }
  }

  const structure: SdtStructure = {
    schemaVersion: "1.0.0",
    metadata: {
      processor: { type: "pdf", version: 1 },
      dateCreated: new Date().toISOString(),
      source: {
        contentType: "application/pdf",
        hash: PDF_HASH,
        properties: {},
      },
    },
    catalog: {
      pages: [{ contentRange: [[0], [content.length]] }],
      outline: outlineItems,
    },
    content,
  };

  return structure;
}

const sdt = buildSdtFromOdl(odl);

mkdirSync("D:/github_code/leadero/test/sdt-out", { recursive: true });
writeFileSync(SDT_OUT, JSON.stringify(sdt, null, 2));

console.log(`Synthetic SDT written to ${SDT_OUT}`);
console.log(`  schemaVersion: ${sdt.schemaVersion}`);
console.log(`  content blocks: ${sdt.content.length}`);
console.log(`  outline items: ${sdt.catalog.outline.length}`);
console.log(`  pages: ${sdt.catalog.pages.length}`);
for (const item of sdt.catalog.outline) {
  console.log(`    - ${item.title} (ref=${item.startRef})`);
}
for (let i = 0; i < sdt.content.length; i++) {
  const b = sdt.content[i];
  const label = b.type === "list" ? `list(${(b.content as any[])?.length || 0} items)` :
                b.type === "table" ? "table" :
                b.type === "image" ? "image" :
                b.type === "preformatted" ? "formula" :
                typeof b.content === "string" ? (b.content as string).slice(0, 40) + "..." : b.type;
  console.log(`  block[${i}]: ${label}`);
}

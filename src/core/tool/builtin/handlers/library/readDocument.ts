/**
 * `read-document` handler — unified paper-content access.
 * Absorbs get-pdf-text (mode=text) / read-section (mode=section) /
 * parse-pdf-to-markdown (mode=markdown). Pure delegation to the retained
 * internal handlers; the SectionTreeCache dependency of the section mode is
 * untouched (the reader sidebar populates it, not the tool).
 */

import itemsHandlers from "../items";

const handlers = {
  async readDocument(args: {
    itemId: number;
    mode?: "text" | "section" | "markdown";
    maxPages?: number;
    goal?: string;
    sectionHeading?: string;
    startPage?: number;
    endPage?: number;
  }): Promise<any> {
    if (!args.itemId) throw new Error("itemId is required");
    switch (args.mode ?? "text") {
      case "text":
        return (itemsHandlers as any).getPdfText({
          itemId: args.itemId,
          maxPages: args.maxPages,
          goal: args.goal,
        });
      case "section": {
        if (!args.sectionHeading) {
          throw new Error("sectionHeading is required for mode=section");
        }
        return (itemsHandlers as any).readSection({
          itemId: args.itemId,
          sectionHeading: args.sectionHeading,
        });
      }
      case "markdown":
        return (itemsHandlers as any).parsePdfToMarkdown({
          itemId: args.itemId,
          startPage: args.startPage,
          endPage: args.endPage,
        });
      default:
        throw new Error(`Unknown mode "${args.mode}". Use one of: text, section, markdown.`);
    }
  },
};

export default handlers;

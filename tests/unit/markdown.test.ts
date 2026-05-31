/**
 * Markdown converter — unit tests.
 *
 * Tests markdownToHtml and noteMarkdownToHtml.
 * Depends on `marked` npm package (works in Node.js).
 */

import "../setup";
import { expect } from "chai";
import { markdownToHtml, noteMarkdownToHtml } from "../../src/utils/markdown";

describe("markdownToHtml", () => {
  it("should render bold as span.md-bold", () => {
    const html = markdownToHtml("**bold text**");
    expect(html).to.include("md-bold");
    expect(html).to.include("bold text");
  });

  it("should render italic as span.md-italic", () => {
    const html = markdownToHtml("*italic text*");
    expect(html).to.include("md-italic");
    expect(html).to.include("italic text");
  });

  it("should render strikethrough as span.md-strike", () => {
    const html = markdownToHtml("~~deleted~~");
    expect(html).to.include("md-strike");
    expect(html).to.include("deleted");
  });

  it("should escape raw HTML to prevent XSS", () => {
    const html = markdownToHtml('<script>alert("xss")</script>');
    expect(html).to.not.include("<script>");
    expect(html).to.include("&lt;script");
  });

  it("should convert [[itemId:123]] to citation-link span", () => {
    const html = markdownToHtml("See [[itemId:123]] for details");
    expect(html).to.include("citation-link");
    expect(html).to.include('data-item-id="123"');
  });

  it("should strip malformed [[itemId:非数字]] to plain text", () => {
    const html = markdownToHtml("Check [[itemId:事实]] here");
    expect(html).to.include("事实");
    expect(html).to.not.include("citation-link");
  });

  it("should convert (Author, Year) to citation-author-year span", () => {
    const html = markdownToHtml("As shown in (Smith, 2023)");
    expect(html).to.include("citation-author-year");
    expect(html).to.include('data-author="Smith"');
    expect(html).to.include('data-year="2023"');
  });

  it("should handle (Author et al., Year) pattern", () => {
    const html = markdownToHtml("(Brown et al., 2021) proposed");
    expect(html).to.include("citation-author-year");
    expect(html).to.include("Brown et al.");
  });

  it("should render paper card from ```card block", () => {
    const md = '```card\n{"type":"paper","title":"Deep Learning","authors":["LeCun"],"year":2015}\n```';
    const html = markdownToHtml(md);
    expect(html).to.include("paper-card");
    expect(html).to.include("Deep Learning");
  });

  it("should render progress card", () => {
    const md = '```card\n{"type":"progress","title":"Step 1","percent":50}\n```';
    const html = markdownToHtml(md);
    expect(html).to.include("progress-card");
    expect(html).to.include("width:50%");
  });

  it("should render code card", () => {
    const md = '```card\n{"type":"code","language":"python","code":"print(1)"}\n```';
    const html = markdownToHtml(md);
    expect(html).to.include("code-card");
    expect(html).to.include("python");
  });

  it("should render error card", () => {
    const md = '```card\n{"type":"error","title":"Failed","message":"Timeout"}\n```';
    const html = markdownToHtml(md);
    expect(html).to.include("error-card");
    expect(html).to.include("Timeout");
  });

  it("should handle invalid card JSON gracefully", () => {
    const md = "```card\n{invalid json}\n```";
    const html = markdownToHtml(md);
    // Should not throw, should contain the raw block
    expect(html).to.include("language-card");
  });

  it("should handle empty input", () => {
    const html = markdownToHtml("");
    expect(html).to.be.a("string");
  });
});

describe("noteMarkdownToHtml", () => {
  beforeEach(() => {
    // Mock Zotero.Items.get for citation processing
    (globalThis as any).Zotero.Items.get = (id: number) => ({
      id,
      getField: (field: string) => `Test ${field}`,
    });
    // Mock Zotero.Utilities for citation processing
    (globalThis as any).Zotero.Utilities = {
      Item: {
        itemToCSLJSON: (item: any) => ({ id: item.id, title: "Test Paper", type: "article" }),
      },
    };
    // Mock Zotero.URI for citation processing
    (globalThis as any).Zotero.URI = {
      getItemURI: () => "https://zotero.org/users/local/items/test",
    };
  });

  it("should produce standard <strong> tags (not span)", () => {
    const html = noteMarkdownToHtml("**bold**");
    expect(html).to.include("<strong>");
    expect(html).to.not.include("md-bold");
  });

  it("should produce standard <em> tags", () => {
    const html = noteMarkdownToHtml("*italic*");
    expect(html).to.include("<em>");
  });

  it("should convert [[itemId:123]] to zotero:// link", () => {
    const html = noteMarkdownToHtml("See [[itemId:123]]");
    // Citation is processed: should contain citation span (not raw [123])
    expect(html).to.include("citation");
    expect(html).to.not.include("[[itemId:123]]");
  });

  it("should convert [[42]] to zotero:// note link", () => {
    const html = noteMarkdownToHtml("See [[42]]");
    expect(html).to.include('href="zotero://select?noteId=42"');
  });

  it("should escape raw HTML in notes", () => {
    const html = noteMarkdownToHtml('<img src=x onerror="alert(1)">');
    expect(html).to.not.include("<img");
    expect(html).to.include("&lt;img");
  });

  it("should render GFM tables", () => {
    const md = "| A | B |\n|---|---|\n| 1 | 2 |";
    const html = noteMarkdownToHtml(md);
    expect(html).to.include("<table>");
    expect(html).to.include("<td>");
  });

  it("should strip malformed [[itemId:非数字]] in note context", () => {
    const html = noteMarkdownToHtml("[[itemId:测试]]");
    expect(html).to.include("测试");
    expect(html).to.not.include("zotero://");
  });
});

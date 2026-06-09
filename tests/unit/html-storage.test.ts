import { expect } from "chai";
import { wrapNoteHtml, wrapSnapshotHtml } from "../../src/core/skill/builtin/atomic/html-storage";

// ─── wrapNoteHtml ──────────────────────────────────────────────────

describe("wrapNoteHtml", () => {
  it("should wrap HTML in zotero-note div", () => {
    const result = wrapNoteHtml("<p>Hello</p>");
    expect(result).to.equal('<div class="zotero-note znv1"><p>Hello</p></div>');
  });

  it("should wrap plain text", () => {
    const result = wrapNoteHtml("Some text");
    expect(result).to.equal('<div class="zotero-note znv1">Some text</div>');
  });

  it("should handle empty HTML", () => {
    const result = wrapNoteHtml("");
    expect(result).to.equal('<div class="zotero-note znv1"></div>');
  });
});

// ─── wrapSnapshotHtml ─────────────────────────────────────────────

describe("wrapSnapshotHtml", () => {
  it("should produce full HTML document with title", () => {
    const result = wrapSnapshotHtml("<p>Content</p>", "Test Title");
    expect(result).to.include("<!DOCTYPE html>");
    expect(result).to.include("<html>");
    expect(result).to.include("<head>");
    expect(result).to.include("<title>Test Title</title>");
    expect(result).to.include("<body>");
    expect(result).to.include("<p>Content</p>");
  });

  it("should escape HTML special characters in title", () => {
    const result = wrapSnapshotHtml("<p>content</p>", "Title <with> & \"quotes\"");
    expect(result).to.include("<title>Title &lt;with&gt; &amp; &quot;quotes&quot;</title>");
  });

  it("should include body content unchanged", () => {
    const html = "<div><h1>Heading</h1><p>Paragraph</p></div>";
    const result = wrapSnapshotHtml(html, "Test");
    expect(result).to.include(html);
  });
});

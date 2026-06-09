/**
 * Unit tests for sanitizeSvgHtml — removeUnsafe logic
 *
 * removeUnsafe is exported from src/utils/sanitizeSvgHtml.ts.
 * We construct MockNode trees (matching the Element interface that
 * removeUnsafe expects) and run the real function on them.
 */

import { expect } from "chai";
import { removeUnsafe } from "../../src/utils/sanitizeSvgHtml";

// ── Lightweight DOM tree simulation ──────────────────────────────────

interface MockAttr {
  name: string;
  value: string;
}

interface MockNode {
  tagName: string;
  attributes: MockAttr[];
  children: MockNode[];
  textContent?: string;
  parentNode?: MockNode | null;
  remove(): void;
  removeAttribute(name: string): void;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  getElementsByTagName(tag: string): MockNode[];
  querySelector(selector: string): MockNode | null;
}

function createNode(tagName: string, attrs: MockAttr[] = []): MockNode {
  const node: MockNode = {
    tagName: tagName.toUpperCase(),
    attributes: [...attrs],
    children: [],
    parentNode: null,
    remove() {
      if (this.parentNode) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
      }
    },
    removeAttribute(name: string) {
      this.attributes = this.attributes.filter((a) => a.name !== name);
    },
    getAttribute(name: string) {
      const a = this.attributes.find((a) => a.name === name);
      return a ? a.value : null;
    },
    setAttribute(name: string, value: string) {
      this.attributes = this.attributes.filter((a) => a.name !== name);
      this.attributes.push({ name, value });
    },
    getElementsByTagName(tag: string) {
      const upper = tag.toUpperCase();
      const results: MockNode[] = [];
      const walk = (n: MockNode) => {
        if (n.tagName === upper) results.push(n);
        for (const child of n.children) walk(child);
      };
      walk(this);
      return results;
    },
    querySelector(selector: string) {
      if (selector === "parsererror") {
        return this.children.find(
          (c) => c.tagName === "PARSERERROR",
        ) || null;
      }
      return null;
    },
  };
  (node as any).appendChild = (child: MockNode) => {
    child.parentNode = node;
    node.children.push(child);
  };
  return node;
}

// ── Simple HTML → MockNode parser ────────────────────────────────────

function parseHTML(html: string): MockNode {
  const root = createNode("svg", [{ name: "xmlns", value: "http://www.w3.org/2000/svg" }]);
  const tagRe = /<(\/?)(\w[\w-]*)([^>]*)>/g;
  const stack: MockNode[] = [root];
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(html)) !== null) {
    const isClosing = match[1] === "/";
    const tagName = match[2];
    const attrStr = match[3];

    if (isClosing) {
      stack.pop();
      continue;
    }

    const attrs: MockAttr[] = [];
    const attrRe = /([\w:@-]+)=(?:"([^"]*)"|'([^']*)')/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRe.exec(attrStr)) !== null) {
      attrs.push({ name: attrMatch[1], value: attrMatch[2] ?? attrMatch[3] ?? "" });
    }

    const node = createNode(tagName, attrs);
    if (stack.length > 0) {
      (stack[stack.length - 1] as any).appendChild(node);
    }
    stack.push(node);
  }

  return root;
}

// ── Serialization helper ──────────────────────────────────────────────

function nodeToAttrs(node: MockNode): string {
  return node.attributes.map((a) => `${a.name}="${a.value}"`).join(" ");
}

function serializeNode(node: MockNode, indent = 0): string {
  const pad = "  ".repeat(indent);
  const attrs = nodeToAttrs(node);
  const attrStr = attrs ? ` ${attrs}` : "";
  if (node.children.length === 0) {
    return `${pad}<${node.tagName}${attrStr}/>`;
  }
  const inner = node.children.map((c) => serializeNode(c, indent + 1)).join("\n");
  return `${pad}<${node.tagName}${attrStr}>\n${inner}\n${pad}</${node.tagName}>`;
}

// ── Helper: parse + sanitize + serialize ─────────────────────────────

function sanitize(html: string): string {
  const root = parseHTML(html);
  removeUnsafe(root);
  return serializeNode(root);
}

// ── Tests ──────────────────────────────────────────────────────────────

describe("sanitizeSvgHtml (via removeUnsafe)", () => {
  describe("script removal", () => {
    it("should remove <script> elements from SVG", () => {
      const input = `<svg><circle cx="10" cy="10"/><script>alert('xss')</script></svg>`;
      const result = sanitize(input);
      expect(result.toLowerCase()).to.not.include("<script");
      expect(result.toLowerCase()).to.include("<circle");
    });

    it("should remove <foreignObject> elements", () => {
      const input = `<svg><rect width="10"/><foreignObject><body onload="hack"/></foreignObject></svg>`;
      const result = sanitize(input);
      expect(result.toLowerCase()).to.not.include("foreignobject");
      expect(result.toLowerCase()).to.include("<rect");
    });

    it("should remove <animate> elements", () => {
      const input = `<svg><circle><animate attributeName="x"/></circle></svg>`;
      const result = sanitize(input);
      expect(result.toLowerCase()).to.not.include("<animate");
    });

    it("should remove <set> elements", () => {
      const input = `<svg><rect><set attributeName="fill"/></rect></svg>`;
      const result = sanitize(input);
      expect(result.toLowerCase()).to.not.include("<set ");
    });
  });

  describe("event handler stripping", () => {
    it("should remove onclick attribute", () => {
      const input = `<svg><rect onclick="alert(1)" width="10"/></svg>`;
      const result = sanitize(input);
      expect(result).to.not.include("onclick");
    });

    it("should remove onload attribute", () => {
      const input = `<svg onload="hack()"><circle r="5"/></svg>`;
      const result = sanitize(input);
      expect(result).to.not.include("onload");
    });

    it("should remove onmouseover attribute", () => {
      const input = `<svg><rect onmouseover="steal()" width="10"/></svg>`;
      const result = sanitize(input);
      expect(result).to.not.include("onmouseover");
    });

    it("should remove all on* event attributes (any case)", () => {
      const input = `<svg><rect ONCLICK="x" OnFocus="y" onAnyThing="z" width="10"/></svg>`;
      const result = sanitize(input).toLowerCase();
      expect(result).to.not.include("onclick");
      expect(result).to.not.include("onfocus");
      expect(result).to.not.include("onanything");
    });

    it("should preserve non-event attributes like class, id, fill", () => {
      const input = `<svg><rect class="box" id="r1" fill="red" width="10" stroke="blue"/></svg>`;
      const result = sanitize(input);
      expect(result).to.include("class");
      expect(result).to.include("fill");
      expect(result).to.include("id");
      expect(result).to.include("stroke");
    });
  });

  describe("dangerous href removal", () => {
    it("should remove javascript: href", () => {
      const input = `<svg><a href="javascript:alert(1)"><text>click</text></a></svg>`;
      const result = sanitize(input);
      expect(result).to.not.include("javascript:");
    });

    it("should remove data: href", () => {
      const input = `<svg><a href="data:text/html,<script>alert(1)</script>"><text>click</text></a></svg>`;
      const result = sanitize(input);
      expect(result).to.not.include("data:");
    });

    it("should remove vbscript: href", () => {
      const input = `<svg><a href="vbscript:msgbox"><text>click</text></a></svg>`;
      const result = sanitize(input);
      expect(result).to.not.include("vbscript:");
    });

    it("should preserve normal http: href", () => {
      const input = `<svg><a href="https://example.com"><text>link</text></a></svg>`;
      const result = sanitize(input);
      expect(result).to.include("https://example.com");
    });
  });

  describe("safe content preservation", () => {
    it("should preserve safe SVG elements like rect, circle, text, path", () => {
      const input = `<svg><rect width="10" height="10"/><circle cx="5" cy="5" r="3"/><text>Hello</text><path d="M0 0 L10 10"/></svg>`;
      const result = sanitize(input).toLowerCase();
      expect(result).to.include("<rect");
      expect(result).to.include("<circle");
      expect(result).to.include("<text");
      expect(result).to.include("<path");
    });

    it("should preserve safe attributes like width, height, cx, cy, r", () => {
      const input = `<svg><rect width="10" height="20" x="5" y="5"/></svg>`;
      const result = sanitize(input);
      expect(result).to.include("width");
      expect(result).to.include("height");
    });
  });

  describe("edge cases", () => {
    it("should handle empty input", () => {
      const result = sanitize(`<svg></svg>`);
      expect(result.toLowerCase()).to.include("<svg");
    });

    it("should handle deeply nested dangerous elements", () => {
      const input = `<svg><g><g><script>evil()</script></g></g></svg>`;
      const result = sanitize(input);
      expect(result.toLowerCase()).to.not.include("<script");
      expect(result.toLowerCase()).to.include("<g>");
    });

    it("should handle multiple dangerous elements of same type", () => {
      const input = `<svg><script>a()</script><circle/><script>b()</script></svg>`;
      const result = sanitize(input);
      expect(result.toLowerCase()).to.not.include("<script");
      expect(result.toLowerCase()).to.include("<circle");
    });

    it("should remove xlink:href with javascript: protocol", () => {
      const input = `<svg><a xlink:href="javascript:alert(1)"><text>click</text></a></svg>`;
      const result = sanitize(input);
      expect(result).to.not.include("xlink:href");
    });
  });
});

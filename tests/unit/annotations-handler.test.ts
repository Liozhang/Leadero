/**
 * Unit tests for annotations skill handlers.
 *
 * Covers: createAnnotation, updateAnnotation, deleteAnnotation,
 *         exportAnnotationsPlain, exportAnnotationsGrouped, summarizeAnnotations,
 *         detectExternalAnnotations.
 * Uses createMockItem/createMockAnnotation from handler-mock-factory.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/tool/builtin/handlers/annotations";
import {
  createMockItem,
  createMockAnnotation,
  setupHandlerTest,
} from "../helpers/handler-mock-factory";

/**
 * Helper: create a mock item that can pass isPDFAttachment() check.
 * createMockItem with isPDF: true adds isPDFAttachment, but we also need
 * items that explicitly do NOT pass the check (return false or undefined).
 */
function createMockRegularItem(config: Parameters<typeof createMockItem>[0]): any {
  const item = createMockItem(config);
  // Provide isPDFAttachment that returns false (not undefined/function)
  item.isPDFAttachment = () => false;
  // Provide isAnnotation that returns false so handler validation runs correctly
  item.isAnnotation = () => false;
  return item;
}

describe("annotations handler", () => {
  let sandbox: sinon.SinonSandbox;
  let mockItems: Map<number, any>;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    const setup = setupHandlerTest(sandbox);
    mockItems = setup.mockItems;

    // Mock Zotero.Annotations.saveFromJSON
    (globalThis as any).Zotero.Annotations = {
      saveFromJSON: sandbox.stub().resolves(),
    };

    // Mock Zotero.DataObjectUtilities
    (globalThis as any).Zotero.DataObjectUtilities = {
      generateKey: sandbox.stub().returns("ABCDEFGHI"),
    };
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── createAnnotation ──────────────────────────────────────────

  describe("createAnnotation", () => {
    it("should return error when attachment not found", async () => {
      const result = await handlers.createAnnotation({
        attachmentId: 999,
        type: "highlight",
        pageIndex: 0,
        rects: [[100, 200, 300, 400]],
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("not found");
    });

    it("should return error when item is not a PDF attachment", async () => {
      // createMockRegularItem does NOT have isPDFAttachment
      const item = createMockRegularItem({ id: 10, itemType: "journalArticle" });
      mockItems.set(10, item);

      const result = await handlers.createAnnotation({
        attachmentId: 10,
        type: "highlight",
        pageIndex: 0,
        rects: [[100, 200, 300, 400]],
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("not a PDF attachment");
    });

    it("should return error when saveFromJSON not available", async () => {
      (globalThis as any).Zotero.Annotations = {};

      const item = createMockItem({ id: 10, itemType: "attachment", isPDF: true });
      mockItems.set(10, item);

      const result = await handlers.createAnnotation({
        attachmentId: 10,
        type: "highlight",
        pageIndex: 0,
        rects: [[100, 200, 300, 400]],
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("saveFromJSON is not available");
    });

    it("should call saveFromJSON with correct annotation data", async () => {
      const saveStub = sandbox.stub().resolves();
      (globalThis as any).Zotero.Annotations = { saveFromJSON: saveStub };

      const item = createMockItem({ id: 10, itemType: "attachment", isPDF: true });
      mockItems.set(10, item);

      const result = await handlers.createAnnotation({
        attachmentId: 10,
        type: "highlight",
        pageIndex: 2,
        rects: [[100, 300, 200, 400]],
        text: "Selected text",
        comment: "A comment",
        color: "#ff0000",
        tags: ["important", "review"],
      });

      expect(result.success).to.be.true;
      expect(result.key).to.equal("ABCDEFGHI");
      expect(saveStub.calledOnce).to.be.true;

      const callArgs = saveStub.firstCall.args;
      expect(callArgs[0]).to.equal(item);

      const jsonData = callArgs[1];
      expect(jsonData.type).to.equal("highlight");
      expect(jsonData.text).to.equal("Selected text");
      expect(jsonData.comment).to.equal("A comment");
      expect(jsonData.color).to.equal("#ff0000");
      expect(jsonData.tags).to.deep.equal([{ name: "important" }, { name: "review" }]);
    });
  });

  // ── updateAnnotation ──────────────────────────────────────────

  describe("updateAnnotation", () => {
    it("should return error when annotation not found", async () => {
      const result = await handlers.updateAnnotation({
        annotationId: 999,
        color: "#ff0000",
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("not found");
    });

    it("should return error when item is not an annotation", async () => {
      // createMockRegularItem does not have isAnnotation()
      const item = createMockRegularItem({ id: 10, itemType: "journalArticle" });
      mockItems.set(10, item);

      const result = await handlers.updateAnnotation({
        annotationId: 10,
        color: "#ff0000",
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("not an annotation");
    });

    it("should update color and comment", async () => {
      const item: any = createMockAnnotation({ id: 10 });
      item.isAnnotation = () => true;
      item.isNote = () => false;
      item.isAttachment = () => false;
      item.key = "ANNKEY01";
      item.annotationColor = "#ffd400";
      item.annotationComment = "";
      item.annotationText = "original";
      item.saveTx = sandbox.stub().resolves(); // Add missing saveTx
      mockItems.set(10, item);

      const result = await handlers.updateAnnotation({
        annotationId: 10,
        color: "#00ff00",
        comment: "New comment",
      });

      expect(result.success).to.be.true;
      expect(result.key).to.equal("ANNKEY01");
      expect(result.updated).to.include("color");
      expect(result.updated).to.include("comment");
      expect(item.annotationColor).to.equal("#00ff00");
      expect(item.annotationComment).to.equal("New comment");
    });

    it("should return no fields to update when nothing specified", async () => {
      const item: any = createMockAnnotation({ id: 10 });
      item.isAnnotation = () => true;
      item.isNote = () => false;
      item.isAttachment = () => false;
      item.key = "ANNKEY02";
      mockItems.set(10, item);

      const result = await handlers.updateAnnotation({
        annotationId: 10,
      });

      expect(result.success).to.be.true;
      expect(result.updated).to.deep.equal([]);
      expect(result.message).to.include("No fields to update");
    });
  });

  // ── deleteAnnotation ───────────────────────────────────────────

  describe("deleteAnnotation", () => {
    it("should delete valid annotations", async () => {
      const ann: any = createMockAnnotation({ id: 10 });
      ann.isAnnotation = () => true;
      ann.isNote = () => false;
      ann.isAttachment = () => false;
      ann.key = "ANNDEL01";
      ann.deleted = false;
      ann.saveTx = sandbox.stub().resolves();
      mockItems.set(10, ann);

      const result = await handlers.deleteAnnotation({
        annotationIds: [10],
      });

      expect(result.success).to.be.true;
      expect(result.deleted).to.equal(1);
      expect(result.total).to.equal(1);
    });

    it("should handle mix of found and not-found annotations", async () => {
      const ann: any = createMockAnnotation({ id: 10 });
      ann.isAnnotation = () => true;
      ann.isNote = () => false;
      ann.isAttachment = () => false;
      ann.deleted = false;
      ann.saveTx = sandbox.stub().resolves();
      mockItems.set(10, ann);
      // 999 is not in mockItems

      const result = await handlers.deleteAnnotation({
        annotationIds: [10, 999],
      });

      expect(result.deleted).to.equal(1);
      expect(result.total).to.equal(2);
      expect(result.results[1].success).to.be.false;
    });

    it("should return not-an-annotation for non-annotation items", async () => {
      const item = createMockRegularItem({ id: 10, itemType: "journalArticle" });
      mockItems.set(10, item);

      const result = await handlers.deleteAnnotation({
        annotationIds: [10],
      });

      expect(result.deleted).to.equal(0);
      expect(result.results[0].success).to.be.false;
      expect(result.results[0].error).to.include("Not an annotation");
    });
  });

  // ── exportAnnotationsPlain ────────────────────────────────────

  describe("exportAnnotationsPlain", () => {
    it("should export annotations in markdown format", async () => {
      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({
        id: 30, type: "highlight", text: "Important finding", comment: "Review this",
      });
      ann1.annotationType = 1;
      ann1.annotationColor = "#ffd400";
      ann1.annotationPageLabel = "3";
      att.getAnnotations = () => [30];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);
      mockItems.set(30, ann1);

      const result = await handlers.exportAnnotationsPlain({
        itemIds: [10],
        format: "markdown",
      });

      expect(result.format).to.equal("markdown");
      expect(result.content).to.include("Important finding");
    });

    it("should export annotations in json format", async () => {
      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({
        id: 30, type: "highlight", text: "Key result",
      });
      ann1.annotationType = 1;
      ann1.annotationColor = "#ffd400";
      att.getAnnotations = () => [30];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);
      mockItems.set(30, ann1);

      const result = await handlers.exportAnnotationsPlain({
        itemIds: [10],
        format: "json",
      });

      expect(result.format).to.equal("json");
      expect(result.content).to.include("Key result");
    });

    it("should return empty content for items with no annotations", async () => {
      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      att.getAnnotations = () => [];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);

      const result = await handlers.exportAnnotationsPlain({
        itemIds: [10],
      });

      expect(result.content).to.equal("");
    });
  });

  // ── exportAnnotationsGrouped ─────────────────────────────────

  describe("exportAnnotationsGrouped", () => {
    it("should group annotations by color in markdown", async () => {
      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({ id: 30, type: "highlight", text: "Red finding", color: "#ff6666" });
      const ann2: any = createMockAnnotation({ id: 31, type: "highlight", text: "Red detail", color: "#ff6666" });
      ann1.annotationType = 1;
      ann2.annotationType = 1;
      ann1.annotationColor = "#ff6666";
      ann2.annotationColor = "#ff6666";
      att.getAnnotations = () => [30, 31];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);
      mockItems.set(30, ann1);
      mockItems.set(31, ann2);

      const result = await handlers.exportAnnotationsGrouped({
        itemIds: [10],
        groupBy: "color",
        format: "markdown",
      });

      expect(result.total).to.equal(2);
      expect(result.content).to.include("Grouped Annotations");
    });

    it("should group annotations by type in json", async () => {
      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({ id: 30, type: "highlight", text: "A" });
      ann1.annotationType = 1;
      ann1.annotationColor = "#ffd400";
      att.getAnnotations = () => [30];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);
      mockItems.set(30, ann1);

      const result = await handlers.exportAnnotationsGrouped({
        itemIds: [10],
        groupBy: "type",
        format: "json",
      });

      expect(result.total).to.equal(1);
      expect(result.groups).to.have.property("highlight");
    });

    it("should export as csv", async () => {
      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({ id: 30, type: "highlight", text: "CSV test" });
      ann1.annotationType = 1;
      ann1.annotationColor = "#ffd400";
      att.getAnnotations = () => [30];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);
      mockItems.set(30, ann1);

      const result = await handlers.exportAnnotationsGrouped({
        itemIds: [10],
        groupBy: "color",
        format: "csv",
      });

      expect(result.content).to.include("CSV test");
    });
  });

  // ── exportAnnotationsStructured ───────────────────────────────

  describe("exportAnnotationsStructured", () => {
    it("should export structured CSV with columns", async () => {
      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann: any = createMockAnnotation({ id: 30, type: "highlight", text: "Structured" });
      ann.annotationType = 1;
      ann.annotationColor = "#ffd400";
      att.getAnnotations = () => [30];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);
      mockItems.set(30, ann);

      const result = await handlers.exportAnnotationsStructured({
        itemIds: [10],
        format: "csv",
        columns: ["annotationType", "text", "comment"],
      });

      expect(result.total).to.equal(1);
      expect(result.content).to.include("Structured");
    });

    it("should export as json", async () => {
      const parentItem = createMockItem({ id: 10, title: "Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann: any = createMockAnnotation({ id: 30, type: "highlight", text: "JSON" });
      ann.annotationType = 1;
      ann.annotationColor = "#ffd400";
      att.getAnnotations = () => [30];
      parentItem.getAttachments = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, att);
      mockItems.set(30, ann);

      const result = await handlers.exportAnnotationsStructured({
        itemIds: [10],
        format: "json",
      });

      expect(result.total).to.equal(1);
      expect(result.data).to.be.an("array");
    });
  });

  // ── summarizeAnnotations ──────────────────────────────────────

  describe("summarizeAnnotations", () => {
    it("should return error when no highlights found", async () => {
      const item = createMockItem({ id: 10, title: "Paper" });
      item.getAttachments = () => [];
      mockItems.set(10, item);

      const result = await handlers.summarizeAnnotations({
        itemIds: [10],
      });

      expect(result.error).to.include("No highlights found");
    });

    it("should group highlights by section (default)", async () => {
      const item = createMockItem({ id: 10, title: "Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({ id: 30, type: "highlight", text: "This is a finding about deep learning" });
      ann1.annotationType = 1;
      ann1.annotationColor = "#ffd400";
      att.getAnnotations = () => [30];
      item.getAttachments = () => [20];
      mockItems.set(10, item);
      mockItems.set(20, att);
      mockItems.set(30, ann1);

      const result = await handlers.summarizeAnnotations({
        itemIds: [10],
        groupBy: "section",
      });

      expect(result.totalHighlights).to.equal(1);
      expect(result.groupBy).to.equal("section");
      expect(result.sections).to.be.an("array");
    });

    it("should group highlights by color", async () => {
      const item = createMockItem({ id: 10, title: "Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({ id: 30, type: "highlight", text: "Red finding", color: "#ff6666" });
      ann1.annotationType = 1;
      ann1.annotationColor = "#ff6666";
      att.getAnnotations = () => [30];
      item.getAttachments = () => [20];
      mockItems.set(10, item);
      mockItems.set(20, att);
      mockItems.set(30, ann1);

      const result = await handlers.summarizeAnnotations({
        itemIds: [10],
        groupBy: "color",
      });

      expect(result.totalHighlights).to.equal(1);
      expect(result.sections[0].label).to.equal("#ff6666");
    });

    it("should skip highlights shorter than 10 chars", async () => {
      const item = createMockItem({ id: 10, title: "Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann1: any = createMockAnnotation({ id: 30, type: "highlight", text: "short" });
      ann1.annotationType = 1;
      ann1.annotationColor = "#ffd400";
      att.getAnnotations = () => [30];
      item.getAttachments = () => [20];
      mockItems.set(10, item);
      mockItems.set(20, att);
      mockItems.set(30, ann1);

      const result = await handlers.summarizeAnnotations({
        itemIds: [10],
      });

      expect(result.error).to.include("No highlights found");
    });
  });

  // ── detectExternalAnnotations ─────────────────────────────────

  describe("detectExternalAnnotations", () => {
    it("should return items with external annotations", async () => {
      const item = createMockItem({ id: 10, title: "Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann: any = createMockAnnotation({ id: 30, type: "highlight" });
      ann.annotationIsExternal = 1;
      ann.annotationAuthorName = "Alice";
      att.getAnnotations = () => [30];
      item.getAttachments = () => [20];
      mockItems.set(10, item);
      mockItems.set(20, att);
      mockItems.set(30, ann);

      const result = await handlers.detectExternalAnnotations({
        itemIds: [10],
      });

      expect(result.items).to.be.an("array");
      expect(result.items.length).to.equal(1);
      expect(result.items[0].itemId).to.equal(10);
      expect(result.items[0].authorName).to.equal("Alice");
    });

    it("should return empty when no external annotations", async () => {
      const item = createMockItem({ id: 10, title: "Paper" });
      const att = createMockItem({ id: 20, itemType: "attachment", isPDF: true });
      const ann: any = createMockAnnotation({ id: 30, type: "highlight" });
      ann.annotationIsExternal = 0;
      att.getAnnotations = () => [30];
      item.getAttachments = () => [20];
      mockItems.set(10, item);
      mockItems.set(20, att);
      mockItems.set(30, ann);

      const result = await handlers.detectExternalAnnotations({
        itemIds: [10],
      });

      expect(result.total).to.equal(0);
      expect(result.items).to.deep.equal([]);
    });
  });
});

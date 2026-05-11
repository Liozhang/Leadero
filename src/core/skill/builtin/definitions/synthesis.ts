import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "draft-review",
        name: "Draft Literature Review",
        description:
          "Generate a literature review draft from papers in a collection. Returns structured data (papers, themes, timeline) that you should use to write a coherent review. Use draft-review when you need a comprehensive, multi-paper synthesis; use compare-papers for a focused two-paper comparison. Best results with 10-30 papers in the collection.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID containing the papers to review",
            required: true,
          },
          {
            name: "topic",
            type: "string",
            description: "Topic or focus area for the review",
            required: false,
          },
          {
            name: "structure",
            type: "string",
            description: "Organizational structure for the review",
            required: false,
            enum: ["chronological", "thematic", "methodological"],
            default: "chronological",
          },
          {
            name: "maxPapers",
            type: "number",
            description: "Max papers to include in the review",
            required: false,
            minimum: 1,
            maximum: 30,
            default: 50,
          },
        ],
        handler: "draftReview",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "find-research-gaps",
        name: "Find Research Gaps",
        description:
          "Identify under-explored areas, methodological gaps, and new research opportunities from papers in a collection. Requires AI and works best with a focused collection of 5-20 papers on a coherent topic. Complements analyze-domain-trends which shows publication patterns; this tool goes deeper into conceptual gaps.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to analyze",
            required: true,
          },
          {
            name: "researchArea",
            type: "string",
            description: "Research area or domain context",
            required: false,
          },
          {
            name: "maxPapers",
            type: "number",
            description: "Max papers to analyze",
            required: false,
            minimum: 1,
            maximum: 30,
            default: 50,
          },
        ],
        handler: "findResearchGaps",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "generate-hypotheses",
        name: "Generate Research Hypotheses",
        description:
          "Propose testable research hypotheses based on existing literature. Identifies gaps and suggests experimental approaches. Requires AI and a collection with sufficient domain coverage. Use after find-research-gaps to turn identified gaps into concrete hypotheses. Hypotheses are generated, not validated — they require the user's expert judgment.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID with reference papers",
            required: true,
          },
          {
            name: "researchArea",
            type: "string",
            description: "Research area or domain context",
            required: false,
          },
          {
            name: "maxPapers",
            type: "number",
            description: "Max papers to consider",
            required: false,
            minimum: 1,
            maximum: 30,
            default: 30,
          },
        ],
        handler: "generateHypotheses",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "qa-cross-papers",
        name: "Cross-Paper Q&A",
        description:
          "Answer a question by semantically searching across multiple papers in a collection. Returns relevant passages and a synthesized answer. Use qa-cross-papers when a question spans multiple papers; use qa-paper-fulltext for a single paper. Requires indexed full-text for best results.",
        category: "synthesis",
        parameters: [
          { name: "question", type: "string", description: "The question to answer", required: true },
          { name: "collectionId", type: "number", description: "Collection ID to search within", required: true },
          { name: "topK", type: "number", description: "Max passages to retrieve", required: false, default: 10, minimum: 1, maximum: 20 },
        ],
        handler: "crossPaperQA",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "compare-papers",
        name: "Compare Papers",
        description:
          "Compare two papers on a specific aspect: methods, conclusions, findings, or overall. Both items must exist in the library. Use compare-papers for a structured, aspect-focused comparison; use draft-review for a broader multi-paper synthesis. Best when both papers share a common topic or methodology.",
        category: "synthesis",
        parameters: [
          { name: "itemId1", type: "number", description: "First paper item ID", required: true },
          { name: "itemId2", type: "number", description: "Second paper item ID", required: true },
          {
            name: "aspect",
            type: "string",
            description: "What to compare",
            required: false,
            enum: ["conclusions", "findings", "methodology", "overall"],
          },
        ],
        handler: "comparePapers",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "cluster-annotations",
        name: "Cluster Annotations by Topic",
        description:
          "Group annotations from multiple papers into thematic clusters using semantic similarity. Useful for finding recurring themes across readings. Use cluster-annotations as a precursor to synthesize-notes which turns clusters into a structured note. Requires items with existing annotations.",
        category: "synthesis",
        parameters: [
          { name: "itemIds", type: "array", description: "Item IDs to get annotations from", required: true },
          { name: "similarityThreshold", type: "number", description: "Min similarity for same cluster (0-1)", required: false, default: 0.7 },
          { name: "maxClusters", type: "number", description: "Max number of clusters", required: false, default: 8 },
        ],
        handler: "clusterAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "cross-analyze-papers",
        name: "Cross-Analyze Papers",
        description:
          "Analyze multiple papers (3-10) on specific dimensions. Supports three modes: abstracts-only (metadata + abstract), section-level (extract specific sections from each paper), and full-text (budgeted excerpts). Use cross-analyze-papers for structured multi-paper comparison; use compare-papers for focused two-paper comparison. Section-level mode provides the most targeted analysis by extracting comparable sections (e.g., Methods from all papers).",
        category: "synthesis",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to analyze (3-10 items)",
            required: false,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Alternative: collection ID to analyze all child items",
            required: false,
          },
          {
            name: "dimensions",
            type: "array",
            description: "Analysis dimensions (e.g., methodology, findings, conclusions, limitations)",
            required: false,
          },
          {
            name: "aspect",
            type: "string",
            description: "Overall analysis focus",
            required: false,
          },
          {
            name: "mode",
            type: "string",
            description: "Context extraction mode",
            required: false,
            enum: ["abstracts-only", "section-level", "full-text"],
            default: "abstracts-only",
          },
          {
            name: "sections",
            type: "array",
            description: "Section IDs to extract (for section-level mode): abstract, introduction, methods, results, discussion, conclusion",
            required: false,
          },
        ],
        handler: "crossAnalyzePapers",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "synthesize-notes",
        name: "Synthesize Notes from Annotations",
        description:
          "Generate a structured note from annotations in a collection. Combines clustered annotations into a coherent synthesis. Use synthesize-notes after cluster-annotations to produce a final, readable note. The note is saved as a Zotero note item in the specified collection.",
        category: "synthesis",
        parameters: [
          { name: "collectionId", type: "number", description: "Collection ID", required: true },
          { name: "noteTitle", type: "string", description: "Title for the generated note", required: false },
          { name: "includeComparison", type: "boolean", description: "Include comparison tables", required: false, default: false },
        ],
        handler: "synthesizeNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;

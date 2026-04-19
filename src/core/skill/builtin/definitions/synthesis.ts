import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "draft-review",
        name: "Draft Literature Review",
        description:
          "Generate a literature review draft from papers in a collection. Provides structured data (papers, themes, timeline) for the AI to write a coherent review.",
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
          "Analyze papers in a collection to identify under-explored research areas, methodological gaps, and opportunities for new research.",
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
          "Generate testable research hypotheses based on existing literature in a collection. Identifies gaps and suggests experiments.",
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
            default: 30,
          },
        ],
        handler: "generateHypotheses",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "cross-paper-qa",
        name: "Cross-Paper Q&A",
        description:
          "Answer a question using multiple papers from a collection via semantic search.",
        category: "synthesis",
        parameters: [
          { name: "question", type: "string", description: "The question to answer", required: true },
          { name: "collectionId", type: "number", description: "Collection ID to search within", required: true },
          { name: "topK", type: "number", description: "Max passages to retrieve", required: false, default: 10 },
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
          "Compare two papers on a specific aspect (methods, conclusions, findings, overall).",
        category: "synthesis",
        parameters: [
          { name: "itemId1", type: "number", description: "First paper item ID", required: true },
          { name: "itemId2", type: "number", description: "Second paper item ID", required: true },
          {
            name: "aspect",
            type: "string",
            description: "What to compare",
            required: false,
            enum: ["methods", "conclusions", "findings", "methodology", "overall"],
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
          "Group annotations from multiple papers into topic clusters using semantic similarity.",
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
        id: "synthesize-notes",
        name: "Synthesize Notes from Annotations",
        description:
          "Generate a structured note from clustered annotations in a collection.",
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

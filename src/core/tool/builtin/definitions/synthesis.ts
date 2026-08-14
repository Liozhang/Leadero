import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "draft-review",
        name: "Draft Literature Review",
        description:
          "Generate a literature review draft from papers in a collection. Returns structured data (papers, themes, timeline) that you should use to write a coherent review. Use draft-review when you need a comprehensive, multi-paper synthesis; for focused two-paper comparison, call get-item on both papers and compare manually. Best results with 10-30 papers in the collection. Use manage-collections (action=list) first to obtain the collectionId.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID containing the papers to review",
            required: false,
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
            default: 30,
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
          "Identify under-explored areas and research opportunities from papers in a collection via deterministic tag-frequency analysis (no AI): tags shared by 3+ papers are marked well-covered; single-occurrence tags are marked under-explored. The tool returns the statistics plus an instruction — the AI generates the conceptual gap analysis from that data. Works best with a focused collection of 5-20 papers on a coherent topic. Complements analyze-domain-trends which shows publication patterns. Use manage-collections (action=list) first to obtain the collectionId.",
        category: "synthesis",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to analyze",
            required: false,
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
            default: 30,
          },
        ],
        handler: "findResearchGaps",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "qa-cross-papers",
        name: "Cross-Paper Q&A",
        description:
          "Retrieve passages relevant to a question from multiple papers in a collection. Returns ranked passages grouped by paper — it does NOT synthesize an answer itself; the AI composes the answer from the returned passages. Semantic mode scores items via metadata-level embeddings (title+abstract+authors+tags); keyword fallback matches title/abstract text. Use qa-cross-papers when a question spans multiple papers; use qa-paper-fulltext for single-paper full-text QA. Use manage-collections (action=list) first to obtain the collectionId.",
        category: "synthesis",
        parameters: [
          { name: "question", type: "string", description: "The question to answer", required: true },
          { name: "collectionId", type: "number", description: "Collection ID to search within", required: false },
          { name: "topK", type: "number", description: "Max passages to retrieve", required: false, default: 10, minimum: 1, maximum: 20 },
        ],
        handler: "crossPaperQA",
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
          "Analyze multiple papers (2-10) on specific dimensions. Supports three modes: abstracts-only (metadata + abstract), section-level (extract specific sections from each paper), and full-text (budgeted excerpts). Use cross-analyze-papers for structured multi-paper comparison; for focused two-paper comparison, call get-item on both papers and compare manually. Section-level mode provides the most targeted analysis by extracting comparable sections (e.g., Methods from all papers). At least one of itemIds or collectionId must be provided.",
        category: "synthesis",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to analyze (2-10 items)",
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
          "Generate structured synthesis data from annotations in a collection. Returns clustered themes with annotations grouped by paper — this is NOT saved as a note automatically. The AI should use this structured data to generate a coherent HTML note, then save it via write-note (action=create for a new note, or action=append to add to an existing one). Use synthesize-notes after cluster-annotations to organize annotations into thematic groups ready for writing. Use manage-collections (action=list) first to obtain the collectionId.",
        category: "synthesis",
        parameters: [
          { name: "collectionId", type: "number", description: "Collection ID", required: false },
          { name: "noteTitle", type: "string", description: "Title for the generated note", required: false },
        ],
        handler: "synthesizeNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;

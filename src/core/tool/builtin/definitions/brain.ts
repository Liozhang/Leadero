import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
  {
    id: "brain-extract-concepts",
    name: "Extract Concepts",
    description:
      "Extract key concepts from papers or a collection and add them to the brain knowledge base. Processes paper metadata, abstracts, and full-text to identify concepts, their relationships, and domain associations. Use this to build and enrich the brain's understanding of the user's research library. Pass skipProcessed=true to make the run incremental (skip already-indexed items); without it every item is reprocessed unless forceReindex=true forces re-extraction anyway. Use maxItems to cap the batch size on large collections. For manually recording a single concept discussed in conversation, use record-knowledge instead. At least one of itemIds or collectionId must be provided.",
    category: "brain",
    parameters: [
      {
        name: "itemIds",
        type: "array",
        description: "Specific item IDs to extract concepts from",
        items: { type: "number" },
        required: false,
      },
      {
        name: "collectionId",
        type: "number",
        description: "Collection ID to extract concepts from all child items",
        required: false,
      },
      {
        name: "maxItems",
        type: "number",
        description: "Maximum items to process in one call (omit for all)",
        required: false,
      },
      {
        name: "skipProcessed",
        type: "boolean",
        description: "Skip items already indexed in the brain (incremental run; default false)",
        required: false,
        default: false,
      },
      {
        name: "forceReindex",
        type: "boolean",
        description: "Re-extract concepts even for previously indexed items (default: false)",
        required: false,
        default: false,
      },
    ],
    handler: "brainExtractConcepts",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-search-concepts",
    name: "Search Brain Concepts",
    description:
      "Search the brain knowledge base for concepts matching a query. Returns matching concepts with descriptions, relationships, source papers, and relevance scores. Supports filtering by abstraction level and domain. Use this to retrieve conceptual knowledge before explaining topics or identifying connections between ideas. For searching manually recorded concepts (via record-knowledge), use search-recorded-knowledge instead.",
    category: "brain",
    parameters: [
      {
        name: "query",
        type: "string",
        description: "Search query — concept name, keyword, or natural language description",
        required: true,
      },
      {
        name: "level",
        type: "string",
        description: "Filter by concept abstraction level",
        required: false,
        enum: ["L1", "L2", "L3", "L4", "L5"],
      },
      {
        name: "knowledgeType",
        type: "string",
        description: "Filter by knowledge type",
        required: false,
        enum: ["method", "theory", "fact", "metric", "problem", "tool"],
      },
      {
        name: "domain",
        type: "string",
        description: "Filter by research domain (e.g., 'machine learning', 'neuroscience')",
        required: false,
      },
      {
        name: "limit",
        type: "number",
        description: "Maximum results to return (default: 20)",
        required: false,
        default: 20,
      },
    ],
    handler: "brainSearchConcepts",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-get-network",
    name: "Get Concept Network",
    description:
      "Retrieve a concept network graph centered on seed concepts. Expands outward via concept relationships up to the specified depth. Returns nodes (concepts) and edges (relationships) suitable for visualization or analysis. Use this to explore how ideas connect, discover indirect relationships, or map the conceptual landscape around a topic.",
    category: "brain",
    parameters: [
      {
        name: "seedConcepts",
        type: "array",
        description: "Concept names to start the network from",
        items: { type: "string" },
        required: true,
      },
      {
        name: "depth",
        type: "number",
        description: "BFS expansion depth from seed concepts (default: 2)",
        required: false,
        default: 2,
      },
      {
        name: "maxNodes",
        type: "number",
        description: "Maximum nodes in the resulting network (default: 30)",
        required: false,
        default: 30,
      },
    ],
    handler: "brainGetNetwork",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-extract-from-conversation",
    name: "Extract Concepts from Conversation",
    description:
      "Extract concepts from the current or recent conversation context and add them to the brain knowledge base. Useful for capturing insights discussed in chat that are not yet in the user's library. Use this when the conversation introduces new terminology, frameworks, or research ideas worth preserving.",
    category: "brain",
    parameters: [
      {
        name: "context",
        type: "string",
        description: "The conversation text or a summary of the discussion to extract from",
        required: true,
      },
      {
        name: "focus",
        type: "string",
        description: "Optional focus area to guide extraction (e.g., 'methodology', 'theoretical framework')",
        required: false,
      },
    ],
    handler: "brainExtractFromConversation",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-explain-concept",
    name: "Explain Concept with Brain",
    description:
      "Retrieve a concept's stored brain record — definition, abstraction level, domain, confidence, keywords, and (at standard/comprehensive depth) related concepts with relation types — as grounding context for writing a personalized, literature-anchored explanation. The tool itself does NOT generate explanation text; synthesize the explanation from the returned record. Fails if the concept has not been extracted into the brain yet (run brain-extract-concepts first).",
    category: "brain",
    parameters: [
      {
        name: "concept",
        type: "string",
        description: "The concept name to explain",
        required: true,
      },
      {
        name: "depth",
        type: "string",
        description: "Explanation depth: brief (1-2 sentences), standard (paragraph), comprehensive (detailed with examples)",
        required: false,
        enum: ["brief", "standard", "comprehensive"],
        default: "standard",
      },
    ],
    handler: "brainExplainConcept",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-forget-concept",
    name: "Forget Concept",
    description:
      "Remove one or more concepts from the brain knowledge base. Supports single conceptId, batch conceptIds array, or deleteAll to clear the entire knowledge base. Optionally adds removed concepts to an exclusion list to prevent re-extraction. Use this when concepts were incorrectly extracted, are too generic, or are no longer relevant. Concept IDs must come from prior brain-search-concepts or brain-get-network results.",
    category: "brain",
    parameters: [
      {
        name: "conceptId",
        type: "number",
        description: "A single concept ID to remove (obtained from brain-search-concepts)",
        required: false,
      },
      {
        name: "conceptIds",
        type: "array",
        description: "Array of concept IDs to remove in batch (obtained from brain-search-concepts)",
        items: { type: "number" },
        required: false,
      },
      {
        name: "deleteAll",
        type: "boolean",
        description: "When true, delete ALL concepts from the knowledge base (default: false)",
        required: false,
        default: false,
      },
      {
        name: "addToExclusionList",
        type: "boolean",
        description: "Also add removed concepts to exclusion list to prevent future re-extraction (default: true)",
        required: false,
        default: true,
      },
    ],
    handler: "brainForgetConcept",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-find-gaps",
    name: "Find Knowledge Gaps",
    description:
      "Identify gaps in the brain's knowledge base for a given domain or collection. Compares the user's extracted concepts against expected domain concepts to find under-explored areas. Returns missing concepts, weak connections, and suggestions for papers to read. Use this to guide reading strategy and ensure comprehensive coverage of a research area.",
    category: "brain",
    parameters: [
      {
        name: "domain",
        type: "string",
        description: "Research domain to check for gaps (e.g., 'natural language processing', 'climate science')",
        required: false,
      },
    ],
    handler: "brainFindGaps",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-generate-digest",
    name: "Generate Brain Digest",
    description:
      "Generate a structured digest from the brain knowledge base. Supports four digest types: weekly summary of recent extractions, domain overview of a research area, concept map of related ideas, and reading guide based on knowledge gaps. Use this to periodically review what the brain has learned or to create reading plans.",
    category: "brain",
    parameters: [
      {
        name: "type",
        type: "string",
        description: "Digest type: weekly (recent activity summary), domain_overview (domain landscape), concept_map (relationship visualization data), reading_guide (guided reading suggestions)",
        required: false,
        enum: ["weekly", "domain_overview", "concept_map", "reading_guide"],
        default: "weekly",
      },
      {
        name: "domain",
        type: "string",
        description: "Domain to focus on (used by weekly and reading_guide types to scope results; domain_overview treats it as an optional filter; concept_map always uses global top concepts)",
        required: false,
      },
      {
        name: "since",
        type: "string",
        description: "ISO date string to scope digest to activity since that date (e.g., '2026-05-18' for the past week)",
        required: false,
      },
    ],
    handler: "brainGenerateDigest",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-get-coverage-matrix",
    name: "Get Coverage Matrix",
    description:
      "Return a domain × level coverage matrix of the brain's active concepts — the data behind the metacognitive heatmap. Each cell records concept count and average confidence for that domain (research area) at that abstraction level (L1 instance → L5 meta-paradigm). Sparse/zero cells reveal knowledge boundaries ('what you don't know you don't know'). Use this to visualize research breadth vs. depth, or to find under-explored intersections. No parameters — covers the whole knowledge base.",
    category: "brain",
    parameters: [],
    handler: "brainGetCoverageMatrix",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "reset-data",
    name: "Reset Data",
    description:
      "Reset Leadero data stores. Supports scoped reset: 'all' clears everything (brain knowledge, token usage, research sessions, orphan concepts), 'brain'/'knowledge' resets academic brain data including processed papers count, 'token'/'usage' clears token usage records, 'research'/'sessions' clears deep research sessions, 'orphans' removes orphan concepts only. This is a destructive operation — always confirm with the user before executing.",
    category: "maintenance",
    parameters: [
      {
        name: "scope",
        type: "string",
        description: "Cleanup scope: all (everything), brain/knowledge (concepts, relations, logs — resets processed papers), token/usage (token records), research/sessions (deep research sessions), orphans (orphan concepts only)",
        required: true,
        enum: ["all", "brain", "knowledge", "token", "usage", "research", "sessions", "orphans"],
      },
    ],
    handler: "resetData",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  // ── Paper Anatomy: Argument / PMR / Uncertainty tools ───────────

  {
    id: "brain-extract-arguments",
    name: "Analyze Papers",
    description:
      "Extract paper anatomy (PMR structure + Toulmin arguments + uncertainty signals) from one or more papers. Reads the full paper, splits into context-window-sized chunks (no truncation), and stores all extracted data for later querying. Use this to deeply analyze how papers prove their claims.",
    category: "brain",
    parameters: [
      {
        name: "itemIds",
        type: "array",
        description: "Item IDs to extract arguments from",
        items: { type: "number" },
        required: true,
      },
    ],
    handler: "brainExtractArguments",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-get-arguments",
    name: "Get Arguments",
    description:
      "Retrieve Toulmin arguments from the brain. Query by claim ID (to see all arguments for a specific claim), or by item ID (to see all arguments extracted from a paper). Returns the full six-tuple structure with modality and confidence.",
    category: "brain",
    parameters: [
      {
        name: "claimId",
        type: "string",
        description: "Claim ID to look up arguments for",
        required: false,
      },
      {
        name: "itemId",
        type: "number",
        description: "Item ID to look up arguments from",
        required: false,
      },
    ],
    handler: "brainGetArguments",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-get-paper-structure",
    name: "Get Paper Structure",
    description:
      "Retrieve the PMR (Problem-Method-Result-Limitation) four-tuple for a paper. Returns the research question, methodology, key findings with metrics, and acknowledged limitations. Includes domain-specific overlays (PICO for clinical, hyperparams for ML, etc.) and reproducibility info.",
    category: "brain",
    parameters: [
      {
        name: "itemId",
        type: "number",
        description: "Item ID to get the paper structure for",
        required: true,
      },
    ],
    handler: "brainGetPaperStructure",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-compare-methods",
    name: "Compare Methods Across Papers",
    description:
      "Compare the methodology and a specific metric across multiple papers. Returns a side-by-side comparison of method types and the specified metric values. Use this to identify methodological similarities, differences, and performance comparisons.",
    category: "brain",
    parameters: [
      {
        name: "itemIds",
        type: "array",
        description: "Item IDs to compare",
        items: { type: "number" },
        required: true,
      },
      {
        name: "metricName",
        type: "string",
        description: "Metric name to compare (e.g., 'accuracy', 'F1', 'error rate')",
        required: false,
      },
    ],
    handler: "brainCompareMethods",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-get-uncertainty",
    name: "Get Uncertainty Signals",
    description:
      "Retrieve uncertainty signals for a claim or concept. Returns hedging language, sample size concerns, conflicts, bias indicators, and reproducibility issues. Use this to assess how confident the evidence base is for a given claim or concept.",
    category: "brain",
    parameters: [
      {
        name: "claimId",
        type: "string",
        description: "Claim ID to check uncertainty for",
        required: false,
      },
      {
        name: "conceptId",
        type: "number",
        description: "Concept ID to check uncertainty for",
        required: false,
      },
    ],
    handler: "brainGetUncertainty",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-get-argument-chain",
    name: "Get Full Argument Chain",
    description:
      "Given a claim ID, return the complete Toulmin argument chain: the strongest argument with its six-tuple, related claims, evidence strength score, and all uncertainty signals. Use this for deep-dive analysis of a single claim's full epistemic profile.",
    category: "brain",
    parameters: [
      {
        name: "claimId",
        type: "string",
        description: "Claim ID to analyze",
        required: true,
      },
    ],
    handler: "brainGetArgumentChain",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  // ── Evidence governance: claim-evidence, contradictions, source tier ──
  {
    id: "brain-get-claim-evidence",
    name: "Get Claim Evidence",
    description:
      "Query what evidence supports, contradicts, or qualifies a claim. Provide either a claimId (hash) or the claim text. Returns linked evidence items with their relation and strength. Use this before making assertions to verify the evidence base.",
    category: "brain",
    parameters: [
      { name: "claimId", type: "string", description: "Claim ID (hash)", required: false },
      { name: "claimText", type: "string", description: "Claim text (will be hashed to find matching claimId)", required: false },
    ],
    handler: "brainGetClaimEvidence",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-get-contradictions",
    name: "Get Contradictions",
    description:
      "Query detected contradictions in the brain. Returns contradiction records with type, severity, stance A/B, status, and detection time. Use this to check if your claims conflict with existing knowledge before asserting them.",
    category: "brain",
    parameters: [
      { name: "inquiryId", type: "number", description: "Scope to one domain-lens inquiry's contradictions plus global ones (omit for all global contradictions)", required: false },
    ],
    handler: "brainGetContradictions",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "brain-check-source",
    name: "Check Source Quality",
    description:
      "Classify a Zotero item's source tier (primary/secondary/tertiary) and check retraction status. Returns the source tier, retracted flag, and retraction reason if retracted. Use this before citing a source to assess its epistemic value.",
    category: "brain",
    parameters: [
      { name: "itemId", type: "number", description: "Zotero item ID to check", required: true },
    ],
    handler: "brainCheckSource",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;

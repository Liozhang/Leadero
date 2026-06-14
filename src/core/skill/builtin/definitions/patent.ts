import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
  {
    id: "search-patents",
    name: "Search Patents",
    description:
      "Search across patent databases (USPTO ODP, EPO OPS). Results are deduplicated by patent number. Best for prior art search, IP landscape analysis, technology transfer research, novelty assessment. Returns patent number, title, abstract, assignee/applicant, inventors, CPC/IPC classification, legal status, filing/publication dates, PDF link when available. For academic papers, use search-online-papers instead.",
    category: "search",
    parameters: [
      {
        name: "query",
        type: "string",
        description: "Search keywords (technology name, method, application domain)",
        required: true,
      },
      {
        name: "assignee",
        type: "string",
        description: "Filter by assignee/applicant name (e.g., 'Google', 'Moderna', 'Huawei')",
        required: false,
      },
      {
        name: "inventor",
        type: "string",
        description: "Filter by inventor name",
        required: false,
      },
      {
        name: "cpcClass",
        type: "string",
        description: "Filter by CPC classification prefix (e.g., 'G06N3' for neural networks, 'A61K' for pharmaceuticals)",
        required: false,
      },
      {
        name: "dateRange",
        type: "string",
        description: "Filing/publication date range, e.g. '2020' or '2020-2024'",
        required: false,
      },
      {
        name: "maxResults",
        type: "number",
        description: "Max results after deduplication (1-50)",
        required: false,
        default: 20,
        minimum: 1,
        maximum: 50,
      },
      {
        name: "sources",
        type: "array",
        description: "Which patent APIs to search. Omit for default set.",
        required: false,
        enum: ["uspto-odp", "epo-ops", "lens", "pqai", "jpo", "kipris"],
      },
    ],
    handler: "searchPatents",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "get-patent-details",
    name: "Get Patent Details",
    description:
      "Get full metadata for a single patent by patent number. Returns complete information: title, abstract, inventors, assignee/applicant, IPC/CPC classification, legal status, priority/filing/publication/grant dates, country, authority, PDF link. Use after search-patents to drill into a specific patent, or when user provides a patent number directly.",
    category: "search",
    parameters: [
      {
        name: "patentNumber",
        type: "string",
        description: "Patent number (e.g., 'US9999999B2', 'US-9999999-B2', 'EP1234567A1'). Country code prefix required.",
        required: true,
      },
    ],
    handler: "getPatentDetails",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "get-patent-family",
    name: "Get Patent Family",
    description:
      "Trace a patent's family — all jurisdiction members (US/EP/JP/CN/WO...) of the same invention. Uses EPO OPS family API. Returns family size and member list with per-jurisdiction publication numbers. Requires EPO OPS credentials. Use for international IP coverage analysis.",
    category: "search",
    parameters: [
      {
        name: "patentNumber",
        type: "string",
        description: "Patent number (any jurisdiction)",
        required: true,
      },
    ],
    handler: "getPatentFamily",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "get-patent-legal-status",
    name: "Get Patent Legal Status",
    description:
      "Get legal status event history for a patent (grants, lapses, renewals, transfers, withdrawals). Uses EPO OPS legal-status API. Requires EPO OPS credentials. Use to check if a patent is still in force before FTO analysis.",
    category: "search",
    parameters: [
      {
        name: "patentNumber",
        type: "string",
        description: "Patent number (any jurisdiction)",
        required: true,
      },
    ],
    handler: "getPatentLegalStatus",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "trace-patent-citations",
    name: "Trace Patent Citations",
    description:
      "Trace forward (who cites this patent) and backward (what this patent cites) citation chains. Forward uses Lens.org; backward uses EPO bibliography. Requires Lens token (preferred) or EPO credentials. Analogue of trace-citation-chain for patents.",
    category: "search",
    parameters: [
      {
        name: "patentNumber",
        type: "string",
        description: "Patent number to trace citations for",
        required: true,
      },
      {
        name: "direction",
        type: "string",
        description: "Which direction to trace",
        required: false,
        enum: ["forward", "backward", "both"],
        default: "both",
      },
      {
        name: "maxResults",
        type: "number",
        description: "Max results per direction (1-50)",
        required: false,
        default: 20,
        minimum: 1,
        maximum: 50,
      },
    ],
    handler: "tracePatentCitations",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "link-patents-to-papers",
    name: "Link Patents to Papers",
    description:
      "Bridge patents and scholarly literature via Lens.org (exclusive data). Direction 1: given a patent number, find scholarly papers it cites, marking which are already in your Zotero library. Direction 2: given a paper DOI, find patents that cite it. Requires Lens.org token. This is leadero's unique value — no other free API provides patent↔scholarly mapping.",
    category: "search",
    parameters: [
      {
        name: "patentNumber",
        type: "string",
        description: "Patent number (to find papers this patent cites)",
        required: false,
      },
      {
        name: "doi",
        type: "string",
        description: "Paper DOI (to find patents citing this paper)",
        required: false,
      },
      {
        name: "maxResults",
        type: "number",
        description: "Max results (1-50)",
        required: false,
        default: 20,
        minimum: 1,
        maximum: 50,
      },
    ],
    handler: "linkPatentsToPapers",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;

import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
  {
    id: "crosslink-search-brain",
    name: "Search Brain Knowledge",
    description:
      "Search the Academic Brain knowledge base for concepts in a specific domain. Use this to understand what conceptual knowledge already exists before exploring a research area or starting a deep research session. Returns concepts with descriptions, abstraction levels, confidence scores, and inter-concept relationships.",
    category: "crosslink",
    parameters: [
      {
        name: "query",
        type: "string",
        description: "Search query — concept name, keyword, or natural language description",
        required: true,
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
        description: "Maximum results to return (default: 10)",
        required: false,
        default: 10,
      },
    ],
    handler: "crosslinkSearchBrain",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;

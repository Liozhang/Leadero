import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      // === Skill Editing ===
      {
        id: "get-skill",
        name: "Get Skill",
        description:
          "Read the raw markdown content of an existing skill (builtin or custom). Use this before editing a skill to see its current content, or to inspect how a builtin skill is structured. Returns the full markdown source including frontmatter, parameters, and handler code. Custom skills are stored as .md files in the user's skill directory. For creating new skills, use create-skill instead.",
        category: "tools",
        parameters: [
          { name: "skillId", type: "string", description: "Skill ID to read", required: true },
        ],
        handler: "getSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Dynamic Skill Creation ===
      {
        id: "create-skill",
        name: "Create Skill",
        description:
          "Create a new custom skill or tool by writing a .md file. Immediately available after creation. Three modes: (1) Code-based tool: provide language + code; (2) Workflow skill: provide allowedTools + body with step-by-step instructions; (3) Plain tool: just id + name + description.",
        category: "utility",
        parameters: [
          { name: "id", type: "string", description: "Unique skill ID in kebab-case (e.g., my-analysis-skill)", required: true },
          { name: "name", type: "string", description: "Human-readable skill name", required: true },
          { name: "description", type: "string", description: "What the skill does — used as the AI tool description", required: true },
          { name: "category", type: "string", description: "Skill category (default: custom)", required: false },
          { name: "language", type: "string", description: "Programming language for code-based skills", required: false, enum: ["javascript", "python", "node", "powershell", "bash"] },
          { name: "code", type: "string", description: "Source code to execute when the skill is invoked", required: false },
          { name: "allowedTools", type: "array", description: "For workflow skills: list of tool IDs this skill may call (e.g., [search-library, get-item, create-note])", required: false, items: { type: "string" } },
          { name: "body", type: "string", description: "For workflow skills: markdown body with step-by-step instructions describing how to orchestrate tools", required: false },
          {
            name: "parameters",
            type: "array",
            description: "Skill parameters definition",
            required: false,
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                type: { type: "string" },
                description: { type: "string" },
                required: { type: "boolean" },
                enum: { type: "array", items: { type: "string" } },
                default: {},
              },
            },
          },
        ],
        handler: "createSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Dynamic Skill Mutation ===
      {
        id: "replace-skill-content",
        name: "Replace Skill Content",
        description:
          "Replace the entire markdown content of an existing custom skill. Builtin skills cannot be edited.",
        category: "tools",
        parameters: [
          { name: "skillId", type: "string", description: "Skill ID to edit", required: true },
          { name: "content", type: "string", description: "Complete new skill markdown content (frontmatter + body)", required: true },
        ],
        handler: "editSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-skill",
        name: "Delete Skill",
        description:
          "Delete a custom skill permanently. Builtin skills cannot be deleted.",
        category: "tools",
        parameters: [
          { name: "skillId", type: "string", description: "Skill ID to delete", required: true },
        ],
        handler: "deleteSkill",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;

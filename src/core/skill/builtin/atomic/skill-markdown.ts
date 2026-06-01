/**
 * Skill markdown builders — shared between skill-creator and any future consumers.
 *
 * Two builders:
 *   - `buildSkillMarkdown`       — plain / code-based tools
 *   - `buildWorkflowSkillMarkdown` — workflow skills (allowed-tools + body)
 */

export interface CreateSkillArgs {
  id: string;
  name: string;
  description: string;
  category?: string;
  language?: string;
  code?: string;
  /** Workflow skill: list of tool IDs this skill may call */
  allowedTools?: string[];
  /** Workflow skill: markdown body with step-by-step instructions */
  body?: string;
  parameters?: Array<{
    name: string;
    type: string;
    description: string;
    required?: boolean;
    enum?: string[];
    default?: any;
  }>;
}

export function buildSkillMarkdown(args: CreateSkillArgs): string {
  let fm = `---\nid: ${args.id}\nname: ${args.name}\ndescription: ${args.description}\n`;

  if (args.category) {
    fm += `category: ${args.category}\n`;
  }

  if (args.language) {
    fm += `language: ${args.language}\n`;
  }

  if (args.parameters && args.parameters.length > 0) {
    fm += `parameters:\n`;
    for (const p of args.parameters) {
      fm += `  - name: ${p.name}, type: ${p.type}, description: "${p.description}"`;
      if (p.required) fm += `, required: true`;
      if (p.enum) fm += `, enum: [${p.enum.map((e) => `"${e}"`).join(", ")}]`;
      if (p.default !== undefined) fm += `, default: ${JSON.stringify(p.default)}`;
      fm += `\n`;
    }
  }

  fm += `---\n`;

  // Body: description as context, then code block if code-based
  let body = `## ${args.name}\n\n${args.description}\n`;

  if (args.code) {
    body += `\n\`\`\`${args.language || "text"}\n${args.code}\n\`\`\`\n`;
  }

  return fm + body;
}

export function buildWorkflowSkillMarkdown(args: CreateSkillArgs): string {
  let fm = `---\nid: ${args.id}\nname: ${args.name}\ndescription: ${args.description}\n`;
  fm += `allowed-tools: [${(args.allowedTools || []).join(", ")}]\n`;

  if (args.body && args.body.includes("when_to_use")) {
    // Extract when_to_use from body if present (rare)
  } else {
    fm += `when_to_use: ${args.description}\n`;
  }

  if (args.parameters && args.parameters.length > 0) {
    fm += `arguments:\n`;
    for (const p of args.parameters) {
      fm += `  - name: ${p.name}, description: "${p.description}"`;
      if (p.required) fm += `, required: true`;
      if (p.type) fm += `, type: ${p.type}`;
      fm += `\n`;
    }
  }

  if (args.category === "fork" || args.body?.includes("context: fork")) {
    fm += `context: fork\n`;
  } else {
    fm += `context: inline\n`;
  }

  fm += `---\n\n${args.body || ""}`;
  return fm;
}

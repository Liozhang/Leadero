/**
 * create-skill handler.
 *
 * Writes a .md file to the custom skills directory and reloads
 * the appropriate manager so the new skill/tool is immediately available.
 *
 * Three modes:
 *   - code-based tool: language + code → SkillManager (tool layer)
 *   - workflow skill:  allowedTools + body → workflow SkillManager
 *   - plain tool:      (neither) → SkillManager (tool layer)
 */

import { resolveHomeDir } from "../../../../utils/path";
import { getPref, setPref } from "../../../../utils/prefs";
import SkillManager from "../../SkillManager";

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

export async function createSkill(
  args: CreateSkillArgs,
): Promise<{ success: boolean; skillId: string; filePath?: string; error?: string }> {
  // 1. Validate required fields
  if (!args.id || !args.name || !args.description) {
    return {
      success: false,
      skillId: args.id || "",
      error: "id, name, and description are required",
    };
  }

  // 2. Validate ID format (kebab-case)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(args.id)) {
    return {
      success: false,
      skillId: args.id,
      error: "Skill ID must be kebab-case (e.g., my-analysis-skill)",
    };
  }

  // 3. Resolve custom skills directory
  let customDir = getPref("skills.customDir") as string;
  if (!customDir) {
    customDir = resolveHomeDir() + "/.claude/skills";
    setPref("skills.customDir", customDir);
  }
  customDir = resolveHomeDir(customDir);

  // 4. Ensure directory exists
  try {
    const Cc = Components.classes as any;
    const Ci = Components.interfaces as any;
    const dir = Cc["@mozilla.org/file/local;1"]
      .createInstance(Ci.nsIFile);
    dir.initWithPath(customDir);
    if (!dir.exists()) {
      dir.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
    }
  } catch (e: any) {
    return {
      success: false,
      skillId: args.id,
      error: `Failed to create skills directory: ${e.message}`,
    };
  }

  // 5. Determine if this is a workflow skill
  const isWorkflowSkill = !!(args.allowedTools && args.allowedTools.length > 0 && args.body);

  // 6. Build markdown content
  const content = isWorkflowSkill
    ? buildWorkflowSkillMarkdown(args)
    : buildSkillMarkdown(args);

  // 7. Write file
  const filePath = customDir + "/" + args.id + ".md";
  try {
    const Cc = Components.classes as any;
    const Ci = Components.interfaces as any;
    const file = Cc["@mozilla.org/file/local;1"]
      .createInstance(Ci.nsIFile);
    file.initWithPath(filePath);

    const stream = Cc["@mozilla.org/network/file-output-stream;1"]
      .createInstance(Ci.nsIFileOutputStream);
    stream.init(file, -1, -1, 0);

    const converter = Cc["@mozilla.org/intl/converter-output-stream;1"]
      .createInstance(Ci.nsIConverterOutputStream);
    converter.init(stream, "UTF-8", 0, 0);
    converter.writeString(content);
    converter.close();
  } catch (e: any) {
    return {
      success: false,
      skillId: args.id,
      error: `Failed to write skill file: ${e.message}`,
    };
  }

  // 8. Reload skill manager (reloads both tools and skills)
  try {
    await SkillManager.reload();
  } catch {
    // Non-fatal: file exists but may not be loaded yet
  }

  return {
    success: true,
    skillId: args.id,
    filePath,
  };
}

function buildSkillMarkdown(args: CreateSkillArgs): string {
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

function buildWorkflowSkillMarkdown(args: CreateSkillArgs): string {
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

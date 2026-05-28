/**
 * Claude Skill Executor
 *
 * Executes Claude Code compatible prompt skills.
 * Flow: arg substitution → env vars → shell execution → AI invocation → return text.
 *
 * Reference implementations:
 * - getPromptForCommand(): claude-code src/skills/loadSkillsDir.ts:344-399
 * - substituteArguments(): claude-code src/utils/argumentSubstitution.ts
 * - executeShellCommandsInPrompt(): claude-code src/utils/promptShellExecution.ts
 */

import type { SkillConfig } from "../../types/skill";
import type { AIRequest } from "../../types/ai";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import { getString } from "../../utils/locale";
import PermissionManager from "../security/PermissionManager";

// ── Argument substitution (ported from argumentSubstitution.ts) ──

/**
 * Substitute argument placeholders in prompt text.
 * Supports: $ARGUMENTS, $ARGUMENTS[0], $0, $name (named args).
 */
function substituteArguments(
  text: string,
  args: Record<string, any>,
  argNames: string[],
): string {
  const query = typeof args.query === "string" ? args.query : "";

  // $ARGUMENTS or $ARGUMENTS[0] → full query
  text = text.replace(/\$ARGUMENTS(?:\[0\])?/g, query);

  // $0 → first positional argument (same as $ARGUMENTS in single-arg context)
  text = text.replace(/\$0/g, query);

  // $name → named argument from args
  if (argNames.length > 0) {
    for (const name of argNames) {
      const regex = new RegExp(`\\$${escapeRegex(name)}`, "g");
      const value = args[name] !== undefined ? String(args[name]) : "";
      text = text.replace(regex, value);
    }
  }

  return text;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── Shell command execution (ported from promptShellExecution.ts) ──

/** Inline shell pattern: !`command` */
const INLINE_SHELL_RE = /(?<=^|\s)!\`([^`]+)\`/gm;

/** Block shell pattern: ```! command ``` */
const BLOCK_SHELL_RE = /```\s*!\s*\n([\s\S]*?)\n```/g;

interface ShellMatch {
  fullMatch: string;
  command: string;
  index: number;
}

/**
 * Execute shell commands embedded in prompt text.
 * Processes block patterns (```!cmd```) first, then inline (!`cmd`).
 * Each command is checked against whitelist/session cache before execution.
 */
async function executeShellCommands(
  text: string,
  skill: SkillConfig,
): Promise<string> {
  // Collect all block matches
  const blockMatches: ShellMatch[] = [];
  const blockRe = new RegExp(BLOCK_SHELL_RE.source, BLOCK_SHELL_RE.flags);
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(text)) !== null) {
    blockMatches.push({
      fullMatch: m[0],
      command: m[1].trim(),
      index: m.index,
    });
  }

  // Collect all inline matches
  const inlineMatches: ShellMatch[] = [];
  const inlineRe = new RegExp(INLINE_SHELL_RE.source, INLINE_SHELL_RE.flags);
  while ((m = inlineRe.exec(text)) !== null) {
    inlineMatches.push({
      fullMatch: m[0],
      command: m[1].trim(),
      index: m.index,
    });
  }

  if (blockMatches.length === 0 && inlineMatches.length === 0) {
    return text;
  }

  const shellLang = skill.shell === "powershell" ? "powershell" : "bash";

  // Execute all commands and build replacements
  // Process blocks first (they are larger, so replacing them first avoids offset issues)
  const allMatches = [...blockMatches, ...inlineMatches];

  // Execute commands and build replacement map
  const replacements: Array<{ original: string; output: string }> = [];
  for (const match of allMatches) {
    const output = await executeSingleCommand(match.command, shellLang, skill);
    replacements.push({ original: match.fullMatch, output });
  }

  // Apply replacements (blocks first, then inline — order matters for correct offset)
  let result = text;
  for (const { original, output } of replacements) {
    // Replace only the first occurrence to avoid double-replacing
    result = result.replace(original, output);
  }

  return result;
}

/**
 * Execute a single shell command with permission check.
 * Returns command output or error message.
 */
async function executeSingleCommand(
  cmd: string,
  shellLang: string,
  skill: SkillConfig,
): Promise<string> {
  // Permission check: whitelist + session cache (no dialog)
  if (!PermissionManager.isWhitelisted(shellLang, cmd) &&
      !PermissionManager.isSessionAllowed(shellLang, cmd)) {
    return `[${getString("skill-shell-blocked", { fallback: "Shell command blocked: not in whitelist or session cache" })}]`;
  }

  try {
    const { executeCodeSkill } = await import("./builtin/atomic/code-executor");
    const result = await executeCodeSkill({
      language: shellLang,
      code: cmd,
      timeout: 30000, // 30s hard limit for prompt skill shell commands
    });

    if (result.success) {
      return result.stdout || "";
    }
    return `[${getString("skill-shell-error", { fallback: `Shell error: ${result.stderr || "unknown error"}` })}]`;
  } catch (e: any) {
    return `[${getString("skill-shell-failed", { fallback: `Shell execution failed: ${e.message || String(e)}` })}]`;
  }
}

// ── Main executor ──

export interface ClaudeSkillResult {
  success: boolean;
  data: string;
  error?: string;
}

/**
 * Execute a Claude Code compatible prompt skill.
 *
 * 1. Substitute $ARGUMENTS / $0 / $name placeholders
 * 2. Execute embedded shell commands (!`cmd`, ```!cmd```)
 * 3. Call AI with the expanded prompt (no tools — read-only)
 * 4. Return AI text response
 */
export async function executeClaudeSkill(
  skill: SkillConfig,
  args: Record<string, any>,
): Promise<ClaudeSkillResult> {
  try {
    // 1. Build prompt from skill body
    let prompt = skill.promptBody || "";

    // 2. Argument substitution
    prompt = substituteArguments(prompt, args, skill.argNames || []);

    // 3. Shell command execution
    prompt = await executeShellCommands(prompt, skill);

    // 4. Call AI provider
    const query = typeof args.query === "string" ? args.query : "";
    const provider = AIProviderRegistry.getProviderForFeature("chat");
    if (!provider) {
      return {
        success: false,
        data: "",
        error: getString("skill-no-provider", { fallback: "No AI provider configured" }),
      };
    }

    const request: AIRequest = {
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: query },
      ],
      // No tools — prompt skills are read-only, no recursive tool calling
      temperature: 0,
    };

    // Model override if specified
    if (skill.model && skill.model !== "inherit") {
      request.model = skill.model;
    }

    const response = await provider.execute(request);

    if (response.content) {
      return { success: true, data: response.content };
    }

    return {
      success: false,
      data: "",
      error: getString("skill-empty-response", { fallback: "AI returned empty response" }),
    };
  } catch (e: any) {
    return {
      success: false,
      data: "",
      error: getString("skill-exec-failed", { fallback: `Prompt skill execution failed: ${e.message || String(e)}` }),
    };
  }
}

/**
 * MethodologyManager — loads methodology fragments from chrome:// content,
 * resolves the set bound to an agent, and produces the injectable text block.
 *
 * Loading model mirrors SoulManager.loadPresetSouls (chrome GET per file,
 * single-file failure only logs, never blocks). Resolution is a pure function
 * (resolveConfigs) so it can be unit-tested without Zotero globals.
 */

import tokenBudgetEstimator from "../agent/TokenBudgetEstimator";
import type { MethodologyConfig } from "./types";

// ── Fragment registry (phase 1: hardcoded list, mirrors SoulManager presetFiles) ──
// Adding a methodology = drop the .md under addon/content/methodology/ and list it here.
const PRESET_FRAGMENTS = [
  "writing-drafting.md",
  "polishing-core.md",
  "response-rebuttal.md",
  "review-core.md",
  "_shared/overclaim-checklist.md",
  "_shared/terminology-ledger.md",
];

// Fixed preamble injected before any fragment body. Establishes that per-task
// instructions (customInstructions, dynamic block) override methodology (stable block).
// LLMs do not guarantee "later in prompt = higher priority", so state it explicitly.
const METHODOLOGY_PREAMBLE =
  "The following methodology describes general principles for this agent. " +
  "When per-task instructions (customInstructions below) conflict with these principles, " +
  "follow the per-task instructions — they describe what the user wants this time.";

// ── Frontmatter parsing (lightweight YAML, no external dep) ──
// Pattern follows ToolParser.parseRawYaml: supports key:value, booleans, quoted strings,
// and simple arrays (- item). Does NOT handle nested objects (axes is reserved/unused in phase 1).

function parseFrontmatterRaw(raw: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  let currentArrayKey: string | null = null;
  let currentArray: unknown[] = [];

  const flushArray = () => {
    if (currentArrayKey) {
      result[currentArrayKey] = currentArray;
      currentArrayKey = null;
      currentArray = [];
    }
  };

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (trimmed.startsWith("- ") && currentArrayKey) {
      let item: string = trimmed.slice(2).trim();
      if (
        (item.startsWith('"') && item.endsWith('"')) ||
        (item.startsWith("'") && item.endsWith("'"))
      ) {
        item = item.slice(1, -1);
      }
      currentArray.push(item);
      continue;
    }

    flushArray();

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) continue;

    const key = trimmed.slice(0, colonIndex).trim();
    let value: unknown = trimmed.slice(colonIndex + 1).trim();

    if (
      typeof value === "string" &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    if (value === "true") value = true;
    else if (value === "false") value = false;

    if (value === "" || value === undefined) {
      // value-less key → start collecting array items
      currentArrayKey = key;
      currentArray = [];
    } else {
      result[key] = value;
    }
  }
  flushArray();
  return result;
}

export function parseMethodologyMarkdown(content: string): MethodologyConfig | null {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) return null;

  const fm = parseFrontmatterRaw(match[1]);
  const body = match[2].trim();

  const id = typeof fm.id === "string" ? fm.id.trim() : "";
  const name = typeof fm.name === "string" ? fm.name.trim() : "";
  if (!id || !name) return null;

  // Coerce appliesTo: array | single-string → string[]
  let appliesTo: string[] | undefined;
  if (Array.isArray(fm.appliesTo)) {
    appliesTo = fm.appliesTo.filter((x): x is string => typeof x === "string");
  } else if (typeof fm.appliesTo === "string" && fm.appliesTo.trim()) {
    appliesTo = [fm.appliesTo.trim()];
  }

  // Coerce priority: number | numeric-string → number
  let priority: number | undefined;
  if (typeof fm.priority === "number") {
    priority = fm.priority;
  } else if (typeof fm.priority === "string" && fm.priority.trim()) {
    const n = Number(fm.priority);
    if (!Number.isNaN(n)) priority = n;
  }

  return {
    id,
    name,
    description: typeof fm.description === "string" ? fm.description : undefined,
    whenToUse: typeof fm.whenToUse === "string" ? fm.whenToUse : undefined,
    appliesTo,
    shared: typeof fm.shared === "boolean" ? fm.shared : undefined,
    priority,
    content: body,
  };
}

// ── Resolution (pure, unit-testable) ──

export interface ResolveResult {
  text: string;
  warnings: string[];
}

// Token budget for the merged methodology segment. Soft cap drops low-priority
// non-shared fragments; hard cap stops accumulation beyond the system prompt reserve.
const SOFT_TOKEN_CAP = 2000;
const HARD_TOKEN_CAP = 3500;

export function resolveConfigs(
  configs: Map<string, MethodologyConfig>,
  ids: string[],
): ResolveResult {
  const warnings: string[] = [];
  if (!ids || ids.length === 0) return { text: "", warnings };

  const uniqueIds = [...new Set(ids)];
  const fragments: MethodologyConfig[] = [];
  for (const id of uniqueIds) {
    const f = configs.get(id);
    if (!f) {
      warnings.push(`methodology "${id}" not found, skipped`);
      continue;
    }
    fragments.push(f);
  }
  if (fragments.length === 0) return { text: "", warnings };

  // Sort: shared first, then priority ascending, then declaration order tiebreak.
  const sorted = [...fragments].sort((a, b) => {
    const as = a.shared ? 1 : 0;
    const bs = b.shared ? 1 : 0;
    if (as !== bs) return bs - as;
    const pa = a.priority ?? 100;
    const pb = b.priority ?? 100;
    if (pa !== pb) return pa - pb;
    return ids.indexOf(a.id) - ids.indexOf(b.id);
  });

  let acc = "";
  for (const f of sorted) {
    const piece = `<!-- methodology: ${f.id} -->\n${f.content}\n\n`;
    const newTokens = tokenBudgetEstimator.estimate((acc + piece).length);
    if (newTokens > HARD_TOKEN_CAP && acc) {
      warnings.push(`hard token cap (${HARD_TOKEN_CAP}) hit, dropped "${f.id}" and the rest`);
      break;
    }
    if (newTokens > SOFT_TOKEN_CAP && acc && !f.shared) {
      warnings.push(`soft token cap (${SOFT_TOKEN_CAP}) hit, dropped low-priority "${f.id}"`);
      continue;
    }
    acc += piece;
  }

  return { text: acc.trim(), warnings };
}

// ── Manager (singleton, Zotero-runtime) ──

class MethodologyManager {
  private configs: Map<string, MethodologyConfig> = new Map();
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    for (const rel of PRESET_FRAGMENTS) {
      try {
        const url = `chrome://leadero/content/methodology/${rel}`;
        const response = await Zotero.HTTP.request("GET", url, { responseType: "text" });
        const config = parseMethodologyMarkdown(String(response.response));
        if (!config) {
          Zotero.debug(
            `[Leadero] methodology "${rel}" invalid (missing frontmatter or id/name), skipped`,
          );
          continue;
        }
        if (this.configs.has(config.id)) {
          Zotero.debug(
            `[Leadero] methodology duplicate id "${config.id}" (from ${rel}), overwritten`,
          );
        }
        this.configs.set(config.id, config);
      } catch (e) {
        // Single-file failure must not block other fragments or the rest of init
        // (mirrors SoulManager.loadPresetSouls tolerance).
        Zotero.debug(`[Leadero] methodology load error (${rel}): ${e}`);
      }
    }

    this.initialized = true;
    Zotero.debug(
      `[Leadero] MethodologyManager initialized: ${this.configs.size} fragments loaded`,
    );
  }

  /**
   * Resolve the methodology text block for an agent. Returns "" when the agent
   * has no methodologyIds or none resolve — ContextBuilder then omits the segment
   * entirely (graceful degradation).
   */
  resolveForAgent(agent?: { methodologyIds?: string[] } | null): string {
    if (!agent?.methodologyIds || agent.methodologyIds.length === 0) return "";
    const { text, warnings } = resolveConfigs(this.configs, agent.methodologyIds);
    for (const w of warnings) Zotero.debug(`[Leadero] methodology resolve: ${w}`);
    if (!text) return "";
    return `${METHODOLOGY_PREAMBLE}\n\n${text}`;
  }

  list(): MethodologyConfig[] {
    return [...this.configs.values()];
  }

  get(id: string): MethodologyConfig | undefined {
    return this.configs.get(id);
  }
}

export default new MethodologyManager();

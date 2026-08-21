/**
 * Tool usage extractor — pure-code quantification over chat message
 * metadata.toolCalls (bounded scan of recent assistant messages) and
 * leadero_token_usage (SQL-aggregated).
 *
 * The message scan selects only the metadata column (never content) and is
 * capped at SCAN_MESSAGE_LIMIT most recent assistant messages, so cost
 * stays bounded on large histories.
 */

import type { ToolUsageFeatures } from "../../../../types/memory";

const SCAN_MESSAGE_LIMIT = 2000;
const TOP_TOOLS = 8;
const TOP_FEATURES = 6;
const TOP_MODELS = 3;

export interface ToolUsageInput {
  scannedMessages: number;
  toolCalls: Array<{ name: string; success: boolean | null }>;
  /** One row per (feature, model) pair with its call count. */
  usageRows: Array<{ feature: string; model: string; calls: number }>;
  aiCallCount: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function topN<T>(rows: T[], n: number, key: (t: T) => number): T[] {
  return [...rows].sort((a, b) => key(b) - key(a)).slice(0, n);
}

export function computeToolUsage(input: ToolUsageInput): ToolUsageFeatures {
  const byName = new Map<string, { calls: number; ok: number; known: number }>();
  for (const call of input.toolCalls) {
    const entry = byName.get(call.name) ?? { calls: 0, ok: 0, known: 0 };
    entry.calls += 1;
    if (typeof call.success === "boolean") {
      entry.known += 1;
      if (call.success) entry.ok += 1;
    }
    byName.set(call.name, entry);
  }

  const topTools = topN(
    [...byName.entries()].map(([name, e]) => ({
      name,
      calls: e.calls,
      successRate: e.known > 0 ? round2(e.ok / e.known) : 0,
    })),
    TOP_TOOLS,
    t => t.calls,
  );

  const featureTotals = new Map<string, number>();
  const modelTotals = new Map<string, number>();
  for (const row of input.usageRows) {
    featureTotals.set(row.feature, (featureTotals.get(row.feature) ?? 0) + row.calls);
    modelTotals.set(row.model, (modelTotals.get(row.model) ?? 0) + row.calls);
  }

  return {
    sampleSize: input.scannedMessages,
    totalToolCalls: input.toolCalls.length,
    topTools,
    aiCallCount: input.aiCallCount,
    byFeature: topN(
      [...featureTotals.entries()].map(([feature, calls]) => ({ feature, calls })),
      TOP_FEATURES,
      r => r.calls,
    ),
    topModels: topN(
      [...modelTotals.entries()].map(([model, calls]) => ({ model, calls })),
      TOP_MODELS,
      r => r.calls,
    ),
  };
}

interface ToolCallRow { name?: unknown; success?: unknown }

/** SQL adapter — safe when chat/token tables are absent or empty. */
export async function collectToolUsageInput(): Promise<ToolUsageInput> {
  const input: ToolUsageInput = {
    scannedMessages: 0,
    toolCalls: [],
    usageRows: [],
    aiCallCount: 0,
  };

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT metadata FROM leadero_chat_messages
       WHERE role = 'assistant' AND metadata IS NOT NULL
       ORDER BY timestamp DESC LIMIT ${SCAN_MESSAGE_LIMIT}`,
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.scannedMessages += 1;
      try {
        const meta = JSON.parse(String(r.metadata)) as { toolCalls?: ToolCallRow[] };
        if (!Array.isArray(meta.toolCalls)) continue;
        for (const tc of meta.toolCalls) {
          input.toolCalls.push({
            name: String(tc?.name ?? "unknown"),
            success: typeof tc?.success === "boolean" ? tc.success : null,
          });
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\memory\profile\extractors\toolUsage: " + e);
        // Corrupt metadata row — skip it, keep scanning.
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\toolUsage: " + e);
    // Chat table absent.
  }

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT feature, model_id, COUNT(*) AS calls
       FROM leadero_token_usage GROUP BY feature, model_id`,
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.usageRows.push({
        feature: String(r.feature),
        model: String(r.model_id),
        calls: Number(r.calls) || 0,
      });
    }
    input.aiCallCount = input.usageRows.reduce((sum, r) => sum + r.calls, 0);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\toolUsage: " + e);
    // Token usage table absent — AI features zeroed.
  }

  return input;
}

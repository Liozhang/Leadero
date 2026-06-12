/**
 * contextInfo — Build a snapshot of the current AI context composition
 * for the /context slash command. No AI call needed.
 *
 * Reports: system prompt, conversation history, tool definitions,
 * context window, actual usage (from CostTracker), and remaining budget.
 */

import contextBuilder from './ContextBuilder';
import tokenBudgetEstimator from './TokenBudgetEstimator';
import costTracker from '../ai/CostTracker';
import AIProviderRegistry from '../ai/AIProviderRegistry';
import chatHistoryStore from '../memory/ChatHistoryStore';
import skillManager from '../skill/SkillManager';
import { getPref } from '../../utils/prefs';

interface ContextSection {
  label: string;
  chars: number;
  tokens: number;
}

interface ContextInfo {
  model: string;
  provider: string;
  contextWindow: number | null;
  sections: ContextSection[];
  totalEstimated: number;
  actualInputTokens: number;
  actualOutputTokens: number;
  remaining: number | null;
  usagePercent: number | null;
}

/**
 * Build context info for a session. Called by ChatWindowBridge on /context.
 */
export async function buildContextInfo(
  sessionId: string,
  soulId: string,
): Promise<ContextInfo> {
  const active = AIProviderRegistry.getActive();
  const contextWindow = active?.getContextWindow?.() ?? null;
  const modelId = active ? (active as any).modelId || '' : '';
  const providerId = active ? (active as any).providerId || '' : '';

  // 1. System prompt
  const systemPrompt = await contextBuilder.buildSystemPrompt(soulId, 'agent');
  const systemChars = systemPrompt.length;

  // 2. Tool definitions
  const disabled: string[] = JSON.parse((getPref('skills.disabled') as string) || '[]');
  const skills = skillManager.listSkills().filter(s => !disabled.includes(s.id));
  const toolDefsJson = skills.map(s => JSON.stringify(s)).join('\n');
  const toolChars = toolDefsJson.length;

  // 3. Conversation history (from DB)
  const messages = await chatHistoryStore.getMessages(sessionId, 200);
  const historyChars = messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);
  const messageCount = messages.length;

  // Estimate tokens
  const systemTokens = tokenBudgetEstimator.estimate(systemChars);
  const toolTokens = tokenBudgetEstimator.estimate(toolChars);
  const historyTokens = tokenBudgetEstimator.estimate(historyChars);
  const totalEstimated = systemTokens + toolTokens + historyTokens;

  // Actual usage from CostTracker (cumulative across API calls)
  const usage = costTracker.getTotal(sessionId);
  const actualInput = usage?.inputTokens || 0;
  const actualOutput = usage?.outputTokens || 0;

  // Remaining & usagePercent require known contextWindow
  const remaining = contextWindow != null
    ? Math.max(0, contextWindow - Math.max(totalEstimated, actualInput) - actualOutput)
    : null;
  const usagePercent = contextWindow != null
    ? Math.min(100, Math.round(((Math.max(totalEstimated, actualInput) + actualOutput) / contextWindow) * 100))
    : null;

  const sections: ContextSection[] = [
    { label: 'System Prompt', chars: systemChars, tokens: systemTokens },
    { label: `Conversation (${messageCount} msgs)`, chars: historyChars, tokens: historyTokens },
    { label: `Tool Definitions (${skills.length})`, chars: toolChars, tokens: toolTokens },
  ];

  return {
    model: modelId,
    provider: providerId,
    contextWindow,
    sections,
    totalEstimated,
    actualInputTokens: actualInput,
    actualOutputTokens: actualOutput,
    remaining,
    usagePercent,
  };
}

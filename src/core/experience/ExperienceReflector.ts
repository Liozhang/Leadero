/**
 * ExperienceReflector — analyzes ExperienceStore data to produce reflection insights.
 *
 * Basic version: pure statistical analysis (no AI call).
 * Produces insights about tool efficiency, failure patterns, and session history.
 * Called at the end of triggerSessionReflection in AgentEngine.
 */

export interface ReflectionInsight {
  category: 'success_trend' | 'failure_pattern' | 'tool_efficiency' | 'session_summary';
  title: string;
  description: string;
  value?: number;
  timestamp: number;
}

/**
 * Analyze experience data to produce reflection insights.
 * Basic version: pure statistical analysis, no AI call.
 */
export async function reflect(options?: {
  sessionId?: string;
  timeRange?: [number, number];
}): Promise<ReflectionInsight[]> {
  const insights: ReflectionInsight[] = [];

  try {
    const { default: experienceStore } = await import('./ExperienceStore');
    const { default: toolMetrics } = await import('./ToolMetricsManager');

    // 1. Session count summary
    const sessionCount = await experienceStore.count();
    if (sessionCount > 0) {
      insights.push({
        category: 'session_summary',
        title: `Total experience entries: ${sessionCount}`,
        description: `Accumulated ${sessionCount} entries for pattern analysis.`,
        value: sessionCount,
        timestamp: Date.now(),
      });
    }

    // 2. Tool efficiency — top tools by success rate
    try {
      await toolMetrics.initialize();
      const topTools = await toolMetrics.getTopTools(5);
      if (topTools.length > 0) {
        const summary = topTools
          .map(t => {
            const rate = Math.round(t.successRate * 100);
            return `${t.toolId}: ${t.totalCalls} calls (${rate}% success)`;
          })
          .join('; ');
        insights.push({
          category: 'tool_efficiency',
          title: 'Top tools by usage',
          description: summary,
          timestamp: Date.now(),
        });
      }
    } catch { /* skip tool metrics */ }

    // 3. Failure pattern — recent failures grouped by tool
    try {
      const since = options?.timeRange?.[0] ?? (Date.now() - 7 * 24 * 60 * 60 * 1000);
      const recentEntries = await experienceStore.query({
        limit: 50,
        since,
      });
      const failures = (recentEntries || []).filter(e => e.success === false);
      if (failures.length > 0) {
        const failureByTool = new Map<string, number>();
        for (const f of failures) {
          const tool = f.toolId || 'unknown';
          failureByTool.set(tool, (failureByTool.get(tool) || 0) + 1);
        }
        const topFailureTools = [...failureByTool.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3);

        const failSummary = topFailureTools
          .map(([tool, count]) => `${tool}: ${count} failures`)
          .join('; ');

        insights.push({
          category: 'failure_pattern',
          title: `Recent failures: ${failures.length} in last 7 days`,
          description: failSummary,
          value: failures.length,
          timestamp: Date.now(),
        });
      }
    } catch { /* skip query failure */ }
  } catch (err) {
    Zotero.debug(`[Leadero] ExperienceReflector: reflection failed: ${err}`);
  }

  return insights;
}

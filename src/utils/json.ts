/**
 * Safe JSON parse with fallback. Never throws.
 *
 * Returns `fallback` for null/undefined/empty input or unparseable JSON.
 * Centralizes the per-module definitions previously duplicated across stores,
 * version stores, prefs utils, and chat types.
 */
export function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return fallback;
  }
}

/**
 * Parse JSON from LLM response content. Never throws.
 *
 * Three-step fallback: markdown code block → direct JSON.parse → regex extract
 * of the first {...} object or [...] array. Returns null if all fail.
 *
 * Shared by SearchLearning / SearchPipeline / DiscoveryEngine. AcademicQueryAdapter
 * intentionally keeps a separate implementation that only matches objects
 * (Record<string,string>), not arrays.
 */
export function parseJsonFromMarkdown(content: string): any {
  if (!content) return null;
  const codeBlockMatch = content.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    try {
      return JSON.parse(codeBlockMatch[1].trim());
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      // fall through
    }
  }
  try {
    return JSON.parse(content.trim());
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    const jsonMatch = content.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[1]);
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        return null;
      }
    }
  }
  return null;
}

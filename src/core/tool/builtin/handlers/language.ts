/**
 * Language name lookup handler.
 *
 * Used by handlers/utilities.ts → translateText to build human-readable
 * source/target language descriptions for the translation prompt.
 *
 * utilities.ts calls `executeTool.getLanguageName(code)` via the flat
 * `executeTool` object (re-exported from registry.ts), so this handler
 * MUST be spread into executeTool (any property name works since it is
 * keyed by method name, not by tool-id).
 *
 * Returns the input code unchanged if no friendly name is known — callers
 * rely on this fallback behaviour (the locale key `language-<code>` may
 * still be resolved downstream via getString).
 */

const LANGUAGE_NAMES: Record<string, string> = {
  "zh-CN": "Simplified Chinese",
  "zh-TW": "Traditional Chinese",
  "en-US": "English",
  "ja-JP": "Japanese",
  "ko-KR": "Korean",
  "fr-FR": "French",
  "de-DE": "German",
  "es-ES": "Spanish",
  "ru-RU": "Russian",
};

const handlers = {
  getLanguageName(code: string): string {
    return LANGUAGE_NAMES[code] || code;
  },
};

export default handlers;

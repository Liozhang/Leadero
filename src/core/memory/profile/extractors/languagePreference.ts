/**
 * Language preference extractor — script-share statistics over sampled
 * user chat messages plus the UI locale.
 *
 * Script classification counts only recognized letters (CJK ideographs,
 * kana, hangul vs Latin letters); digits, punctuation, whitespace and
 * emoji are excluded from the denominator so URLs and code blocks don't
 * distort the mix.
 */

import type { LanguagePreferenceFeatures } from "../../../../types/memory";

const SAMPLE_MESSAGE_LIMIT = 400;
const PER_MESSAGE_CHARS = 500;

export interface LanguagePreferenceInput {
  /** Pre-sliced user message texts. */
  samples: string[];
  uiLocale: string | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isCjkChar(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (
    (code >= 0x3400 && code <= 0x4dbf)   // CJK Extension A
    || (code >= 0x4e00 && code <= 0x9fff) // CJK Unified Ideographs
    || (code >= 0x3040 && code <= 0x30ff) // Hiragana + Katakana
    || (code >= 0xac00 && code <= 0xd7af) // Hangul Syllables
    || (code >= 0xf900 && code <= 0xfaff) // CJK Compatibility Ideographs
  );
}

function isLatinChar(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (
    (code >= 0x41 && code <= 0x5a)         // A-Z
    || (code >= 0x61 && code <= 0x7a)      // a-z
    || (code >= 0xc0 && code <= 0x24f)     // Latin-1 Supplement + Extended
  );
}

export function computeLanguagePreference(
  input: LanguagePreferenceInput,
): LanguagePreferenceFeatures {
  let cjk = 0;
  let latin = 0;
  let other = 0;
  for (const sample of input.samples) {
    for (const ch of sample) {
      if (isCjkChar(ch)) cjk += 1;
      else if (isLatinChar(ch)) latin += 1;
      else if (/\p{L}/u.test(ch)) other += 1; // other script letters only
    }
  }
  const counted = cjk + latin + other;

  let primaryScript: LanguagePreferenceFeatures["primaryScript"] = null;
  if (counted > 0) {
    if (cjk >= latin && cjk >= other && cjk > 0) primaryScript = "cjk";
    else if (latin >= cjk && latin >= other && latin > 0) primaryScript = "latin";
    else primaryScript = "other";
  }

  return {
    sampleSize: input.samples.length,
    scriptShares: {
      cjk: counted > 0 ? round2(cjk / counted) : 0,
      latin: counted > 0 ? round2(latin / counted) : 0,
      other: counted > 0 ? round2(other / counted) : 0,
    },
    primaryScript,
    uiLocale: input.uiLocale,
  };
}

/** Adapter — bounded content scan of recent user messages + locale read. */
export async function collectLanguagePreferenceInput(): Promise<LanguagePreferenceInput> {
  const samples: string[] = [];

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT content FROM leadero_chat_messages
       WHERE role = 'user'
       ORDER BY timestamp DESC LIMIT ${SAMPLE_MESSAGE_LIMIT}`,
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      const text = String(r.content ?? "");
      if (text) samples.push(text.slice(0, PER_MESSAGE_CHARS));
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\languagePreference: " + e);
    // Chat table absent.
  }

  let uiLocale: string | null = null;
  try {
    uiLocale = (Zotero as any).Locale?.currentLocale
      ?? (Zotero as any).Prefs?.get("intl.locale.requested", true)
      ?? null;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\languagePreference: " + e);
    // Locale unreadable — reported as null.
  }

  return { samples, uiLocale };
}

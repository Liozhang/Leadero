/**
 * defaults-consistency — enforces the single-source-of-truth contract between
 * src/utils/defaults.ts (DEFAULT_PREFS) and addon/prefs.js.
 *
 * Both directions are checked:
 *  1. Every DEFAULT_PREFS key is registered in prefs.js with an identical
 *     value (otherwise fresh installs get a different default than code
 *     fallbacks assume — the embedding-model drift bug this test guards
 *     against had 4 conflicting literals).
 *  2. Every prefs.js key exists in DEFAULT_PREFS (otherwise the "single
 *     source" silently stops being one).
 *
 * prefs.js values are JSON scalars ("{}", "[]", numbers, booleans, strings),
 * so JSON.parse covers every entry.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS,
  DEFAULT_EMBEDDING_LOCAL_MODEL,
  DEFAULT_TRANSLATE_ENGINE_TYPE,
  DEFAULT_PDF_PARSER_BACKEND,
  DEFAULT_EMBEDDING_MODE,
  DEFAULT_SEARCH_PROVIDER,
} from "../../src/utils/defaults";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const prefsJsPath = path.join(repoRoot, "addon", "prefs.js");

/** Parse every `pref("key", value);` line from addon/prefs.js. */
function parsePrefsJs(source: string): Map<string, unknown> {
  const map = new Map<string, unknown>();
  const re = /^\s*pref\(\s*"([^"]+)"\s*,\s*(.+?)\s*\)\s*;/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    map.set(m[1], JSON.parse(m[2]));
  }
  return map;
}

describe("defaults consistency (DEFAULT_PREFS ↔ addon/prefs.js)", () => {
  const prefsJs = parsePrefsJs(readFileSync(prefsJsPath, "utf-8"));

  it("prefs.js parses to a non-trivial set of entries", () => {
    expect(prefsJs.size).toBeGreaterThan(100);
  });

  it("every DEFAULT_PREFS key is registered in prefs.js with the same value", () => {
    const problems: string[] = [];
    for (const [key, value] of Object.entries(DEFAULT_PREFS)) {
      if (!prefsJs.has(key)) {
        problems.push(`missing in prefs.js: ${key}`);
      } else if (prefsJs.get(key) !== value) {
        problems.push(
          `value mismatch for ${key}: defaults.ts=${JSON.stringify(value)} prefs.js=${JSON.stringify(prefsJs.get(key))}`,
        );
      }
    }
    expect(problems).toEqual([]);
  });

  it("every prefs.js key is mirrored in DEFAULT_PREFS", () => {
    const extra = [...prefsJs.keys()].filter((k) => !(k in DEFAULT_PREFS));
    expect(extra).toEqual([]);
  });

  it("named constants compose into DEFAULT_PREFS entries", () => {
    expect(DEFAULT_PREFS["embedding.local.model"]).toBe(DEFAULT_EMBEDDING_LOCAL_MODEL);
    expect(DEFAULT_PREFS["translate.engineType"]).toBe(DEFAULT_TRANSLATE_ENGINE_TYPE);
    expect(DEFAULT_PREFS["pdfParser.backend"]).toBe(DEFAULT_PDF_PARSER_BACKEND);
    expect(DEFAULT_PREFS["embedding.mode"]).toBe(DEFAULT_EMBEDDING_MODE);
    expect(DEFAULT_PREFS["search.web.defaultProvider"]).toBe(DEFAULT_SEARCH_PROVIDER);
  });
});

/**
 * translationEngines — Unified translation engine dispatcher.
 *
 * Supports five engine types:
 *   - "ai"      → Leadero's configured AI model (default, preserves formula tokens)
 *   - "google"  → Google Translate HTTP API (free endpoint or Cloud Translation)
 *   - "bing"    → Azure Cognitive Services Translator
 *   - "deepl"   → DeepL API
 *   - "custom"  → OpenAI-compatible chat completions endpoint
 *
 * All engines return the same signature as LeaderoAPI.translate.translateText:
 *   { success: true, translatedText: string } or { success: false, error: string }
 *
 * Formula placeholder preservation ({v0}, {v1}, …) is guaranteed ONLY for the AI
 * engine, because it receives an explicit system prompt. Traditional MT APIs have
 * no prompt mechanism, so callers that need formula safety must stay on "ai".
 */

import type { ParagraphTranslator } from "../pdf/translation/translateParagraphs";
import { getPrefDynamic } from "../../utils/prefs";

// ─── Types ───────────────────────────────────────────────────────────

export type TranslationEngineType = "ai" | "google" | "bing" | "deepl" | "custom" | "zotero-pdf-translate";

export interface GoogleTranslateOptions {
  apiKey?: string;
}

export interface BingTranslateOptions {
  apiKey: string;
  region: string;
}

export interface DeepLTranslateOptions {
  apiKey: string;
  useFreeEndpoint?: boolean;
}

export interface CustomTranslateOptions {
  apiUrl: string;
  apiKey?: string;
  model?: string;
}

// ─── Language code mapping ───────────────────────────────────────────

/**
 * Map Zotero locale codes to ISO-639-1 codes used by translation APIs.
 */
function toApiSourceLang(code?: string): string {
  if (!code) return "auto";
  // Zotero uses zh-CN / zh-TW / en-US etc. Strip region for most APIs.
  const base = code.split("-")[0];
  if (base === "zh") return code; // keep zh-CN vs zh-TW distinction
  return base;
}

function toApiTargetLang(code: string): string {
  const base = code.split("-")[0];
  if (code.startsWith("zh")) return code; // keep zh-CN / zh-TW
  if (code.startsWith("pt")) return code; // pt-BR / pt-PT
  return base;
}

/**
 * DeepL-specific target language mapping.
 * DeepL expects uppercase without region for zh-CN (ZH), but keeps zh-TW.
 */
function toDeepLTargetLang(code: string): string {
  if (code === "zh-CN") return "ZH";
  if (code === "zh-TW") return "ZH-TW";
  return toApiTargetLang(code).toUpperCase();
}

// ─── HTTP helpers ────────────────────────────────────────────────────

async function httpPost(url: string, headers: Record<string, string>, body: string): Promise<Response> {
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body,
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text || resp.statusText}`);
  }
  return resp;
}

async function httpPostForm(url: string, headers: Record<string, string>, body: URLSearchParams): Promise<Response> {
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: body.toString(),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text || resp.statusText}`);
  }
  return resp;
}

async function httpGet(url: string): Promise<Response> {
  const resp = await fetch(url);
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text || resp.statusText}`);
  }
  return resp;
}

// ─── Engine implementations ──────────────────────────────────────────

/**
 * Google Translate.
 *
 * If apiKey is provided, uses Cloud Translation API v2:
 *   POST https://translation.googleapis.com/language/translate/v2
 *
 * Otherwise falls back to the undocumented free endpoint:
 *   GET https://translate.googleapis.com/translate_a/single?client=gtx&...
 *
 * The free endpoint has rate limits (~5k chars/day) and may break without notice,
 * but requires zero configuration and is useful as a quick fallback.
 */
async function translateWithGoogle(
  text: string,
  targetLanguage: string,
  sourceLanguage?: string,
  opts: GoogleTranslateOptions = {},
): Promise<{ success: boolean; translatedText?: string; error?: string }> {
  const src = toApiSourceLang(sourceLanguage);
  const tgt = toApiTargetLang(targetLanguage);

  try {
    if (opts.apiKey) {
      // Cloud Translation API v2 (paid, requires API key)
      const body = JSON.stringify({
        q: text,
        source: src === "auto" ? undefined : src,
        target: tgt,
        format: "text",
      });
      const resp = await httpPost(
        `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(opts.apiKey)}`,
        {},
        body,
      );
      const data = await resp.json() as any;
      const translated = data?.data?.translations?.[0]?.translatedText;
      if (!translated) throw new Error("Google 翻译返回空结果");
      return { success: true, translatedText: translated };
    } else {
      // Free undocumented endpoint (no key required)
      const url =
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=` +
        encodeURIComponent(src) +
        `&tl=` +
        encodeURIComponent(tgt) +
        `&dt=t&q=` +
        encodeURIComponent(text);
      const resp = await httpGet(url);
      const data = await resp.json() as any;
      // Response shape: [[["translated","original",...]],null,"srcLang"]
      const sentences = data?.[0] ?? [];
      const translated = sentences.map((s: any) => s?.[0] ?? "").join("");
      if (!translated) throw new Error("Google 翻译返回空结果");
      return { success: true, translatedText: translated };
    }
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * Bing / Azure Cognitive Services Translator.
 *
 * Requires apiKey (Azure subscription key) and region (e.g. "global", "eastasia").
 * Docs: https://learn.microsoft.com/en-us/azure/cognitive-services/translator/
 */
async function translateWithBing(
  text: string,
  targetLanguage: string,
  sourceLanguage?: string,
  opts: BingTranslateOptions = { apiKey: "", region: "global" },
): Promise<{ success: boolean; translatedText?: string; error?: string }> {
  const src = toApiSourceLang(sourceLanguage);
  const tgt = toApiTargetLang(targetLanguage);

  try {
    const body = JSON.stringify([{ Text: text }]);
    const url =
      `https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=` +
      encodeURIComponent(src === "auto" ? "" : src) +
      `&to=` +
      encodeURIComponent(tgt);
    const resp = await httpPost(url, {
      "Ocp-Apim-Subscription-Key": opts.apiKey,
      "Ocp-Apim-Subscription-Region": opts.region,
    }, body);
    const data = await resp.json() as any;
    const translated = data?.[0]?.translations?.[0]?.text;
    if (!translated) throw new Error("Bing 翻译返回空结果");
    return { success: true, translatedText: translated };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * DeepL API.
 *
 * Requires apiKey (Auth Key from DeepL Pro/Free plan).
 * - Free tier: https://api-free.deepl.com/v2/translate
 * - Pro tier:   https://api.deepl.com/v2/translate
 *
 * Docs: https://developers.deepl.com/docs
 */
async function translateWithDeepL(
  text: string,
  targetLanguage: string,
  sourceLanguage?: string,
  opts: DeepLTranslateOptions = { apiKey: "" },
): Promise<{ success: boolean; translatedText?: string; error?: string }> {
  const src = toApiSourceLang(sourceLanguage);
  const tgt = toDeepLTargetLang(targetLanguage);

  try {
    const host = opts.useFreeEndpoint ? "api-free.deepl.com" : "api.deepl.com";
    const params = new URLSearchParams();
    params.set("target_lang", tgt);
    if (src !== "auto") params.set("source_lang", toApiTargetLang(src).toUpperCase());
    params.set("text", text);

    const resp = await httpPostForm(
      `https://${host}/v2/translate`,
      { Authorization: `DeepL-Auth-Key ${opts.apiKey}` },
      params,
    );
    const data = await resp.json() as any;
    const translated = data?.translations?.[0]?.text;
    if (!translated) throw new Error("DeepL 翻译返回空结果");
    return { success: true, translatedText: translated };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * Custom OpenAI-compatible endpoint.
 *
 * Sends a chat completion request asking the model to translate.
 * Useful for self-hosted models (Ollama, LM Studio, vLLM, etc.)
 * or any OpenAI-compatible API.
 */
async function translateWithCustom(
  text: string,
  targetLanguage: string,
  sourceLanguage?: string,
  opts: CustomTranslateOptions = { apiUrl: "", apiKey: "", model: "gpt-3.5-turbo" },
): Promise<{ success: boolean; translatedText?: string; error?: string }> {
  const src = sourceLanguage ? toApiSourceLang(sourceLanguage) : "auto-detect";
  const tgt = targetLanguage;

  try {
    const systemPrompt =
      `You are a professional translator. Translate the following text from ${src} to ${tgt}.\n` +
      `Output ONLY the translated text, no explanations.`;

    const body = JSON.stringify({
      model: opts.model || "gpt-3.5-turbo",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text },
      ],
      temperature: 0.3,
      max_tokens: Math.min(text.length * 2, 4000),
    });

    // Ensure URL doesn't end with /v1/chat/completions already
    let baseUrl = opts.apiUrl.replace(/\/+$/, "");
    if (!baseUrl.endsWith("/chat/completions")) {
      baseUrl = baseUrl.replace(/\/v1\/?$/, "") + "/v1/chat/completions";
    }

    const resp = await httpPost(baseUrl, {
      Authorization: `Bearer ${opts.apiKey}`,
    }, body);
    const data = await resp.json() as any;
    const translated = data?.choices?.[0]?.message?.content;
    if (!translated) throw new Error("自定义 API 返回空结果");
    return { success: true, translatedText: translated.trim() };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * Zotero PDF Translate plugin bridge.
 *
 * Delegates translation to the external zotero-pdf-translate plugin via its
 * public API: `Zotero.PDFTranslate.api.translate(raw, options)`.
 * The call returns a TranslateTask whose `result` is already populated
 * because the API awaits `runTranslationTask` internally.
 */
async function translateWithZoteroPdfTranslate(
  text: string,
  targetLanguage: string,
  sourceLanguage?: string,
): Promise<{ success: boolean; translatedText?: string; error?: string }> {
  try {
    const api = (Zotero as any)?.PDFTranslate?.api;
    if (!api?.translate) {
      return {
        success: false,
        error: "zotero-pdf-translate 插件未安装或未启用，请在 Zotero 插件管理器中安装并启用它",
      };
    }

    const task = await api.translate(text, {
      pluginID: "leadero@zotero.org",
      langfrom: sourceLanguage,
      langto: targetLanguage,
    });

    if (task.status === "success" && task.result) {
      return { success: true, translatedText: task.result };
    }

    return {
      success: false,
      error: task.result || "zotero-pdf-translate 翻译失败",
    };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

// ─── Engine dispatcher ───────────────────────────────────────────────

export interface EngineConfig {
  engineType: TranslationEngineType;
  googleApiKey?: string;
  bingApiKey?: string;
  bingRegion?: string;
  deeplApiKey?: string;
  deeplUseFree?: boolean;
  customApiUrl?: string;
  customApiKey?: string;
  customModel?: string;
}

/**
 * Read the current engine config from Zotero dynamic prefs.
 */
export function getEngineConfig(): EngineConfig {
  const get = (key: string, fallback?: string) => {
    const v = getPrefDynamic(key);
    return v !== undefined && v !== null ? String(v) : fallback;
  };

  return {
    engineType: (get("translate.engineType") as TranslationEngineType) || "ai",
    googleApiKey: get("translate.google.apiKey") || undefined,
    bingApiKey: get("translate.bing.apiKey") || undefined,
    bingRegion: get("translate.bing.region") || "global",
    deeplApiKey: get("translate.deepl.apiKey") || undefined,
    deeplUseFree: get("translate.deepl.useFree") === "true",
    customApiUrl: get("translate.custom.apiUrl") || undefined,
    customApiKey: get("translate.custom.apiKey") || undefined,
    customModel: get("translate.custom.model") || "gpt-3.5-turbo",
  };
}

/**
 * Create a ParagraphTranslator based on the current prefs.
 *
 * For "ai" engine, delegates to the existing modelRouter path so all
 * formula-preserving prompts and model assignment remain intact.
 */
export function createTranslator(
  targetLanguage: string,
  sourceLanguage?: string,
): ParagraphTranslator {
  const cfg = getEngineConfig();

  switch (cfg.engineType) {
    case "ai":
      return createAITranslator(targetLanguage, sourceLanguage);
    case "google":
      return async (text: string) => {
        const result = await translateWithGoogle(text, targetLanguage, sourceLanguage, {
          apiKey: cfg.googleApiKey,
        });
        if (!result.success) throw new Error(result.error || "Google 翻译失败");
        return result.translatedText!;
      };
    case "bing":
      return async (text: string) => {
        if (!cfg.bingApiKey) throw new Error("Bing 翻译未配置 API Key");
        const result = await translateWithBing(text, targetLanguage, sourceLanguage, {
          apiKey: cfg.bingApiKey,
          region: cfg.bingRegion || "global",
        });
        if (!result.success) throw new Error(result.error || "Bing 翻译失败");
        return result.translatedText!;
      };
    case "deepl":
      return async (text: string) => {
        if (!cfg.deeplApiKey) throw new Error("DeepL 翻译未配置 API Key");
        const result = await translateWithDeepL(text, targetLanguage, sourceLanguage, {
          apiKey: cfg.deeplApiKey,
          useFreeEndpoint: cfg.deeplUseFree,
        });
        if (!result.success) throw new Error(result.error || "DeepL 翻译失败");
        return result.translatedText || "";
      };
    case "custom":
      return async (text: string) => {
        if (!cfg.customApiUrl) throw new Error("自定义翻译 API 地址未配置");
        const result = await translateWithCustom(text, targetLanguage, sourceLanguage, {
          apiUrl: cfg.customApiUrl,
          apiKey: cfg.customApiKey,
          model: cfg.customModel,
        });
        if (!result.success) throw new Error(result.error || "自定义 API 翻译失败");
        return result.translatedText || "";
      };
    case "zotero-pdf-translate":
      return async (text: string) => {
        const result = await translateWithZoteroPdfTranslate(text, targetLanguage, sourceLanguage);
        if (!result.success) throw new Error(result.error || "zotero-pdf-translate 翻译失败");
        return result.translatedText || "";
      };
    default:
      return createAITranslator(targetLanguage, sourceLanguage);
  }
}

/**
 * AI engine — reuses modelRouter + formula-preserving prompt.
 */
function createAITranslator(
  targetLanguage: string,
  sourceLanguage?: string,
): ParagraphTranslator {
  return async (text: string, _tgt: string, _src?: string) => {
    const { default: modelRouter } = await import("../ai/ModelRouter");
    const { formulaPreservingPrompt } = await import("../pdf/translation/translateParagraphs");

    const provider = modelRouter.resolve("translate.reader");
    if (!provider) {
      throw new Error("翻译未配置（请在 Leadero 设置里配置 AI 模型的翻译功能）");
    }

    const LANG_NAMES: Record<string, string> = {
      "zh-CN": "Simplified Chinese",
      "zh-TW": "Traditional Chinese",
      "en-US": "English",
      "ja-JP": "Japanese",
      "ko-KR": "Korean",
      "fr-FR": "French",
      "de-DE": "German",
      "es-ES": "Spanish",
    };

    const targetDesc = LANG_NAMES[targetLanguage] || targetLanguage;
    const sourceDesc = sourceLanguage
      ? LANG_NAMES[sourceLanguage] || sourceLanguage
      : "auto-detect";
    const systemPrompt = formulaPreservingPrompt(targetDesc, sourceDesc);
    const model = modelRouter.resolveModelId?.("translate.reader") || "";

    const result = await provider.execute({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text },
      ],
      model,
      maxTokens: Math.min(text.length * 2, 4000),
    });

    if (!result || !result.content) {
      throw new Error("翻译返回空结果");
    }
    return result.content;
  };
}

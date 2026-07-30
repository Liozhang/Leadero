/**
 * translation-chain — 真实翻译链路单测（不走 Zotero）
 *
 * 覆盖：
 *  - createTranslator("ai") 真的把译文请求发给了 provider
 *  - createTranslator 按 engineType 分发到 google/bing/deepl/custom
 *  - translateParagraphs 的并发、重试、公式占位符保护、失败回退
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ---------------------------------------------------------------------------
// 待测模块
// ---------------------------------------------------------------------------
import { createTranslator } from "../src/core/translation/translationEngines";
import { translateParagraphs } from "../src/core/pdf/translation/translateParagraphs";
import type { ParagraphTranslator } from "../src/core/pdf/translation/translateParagraphs";
import modelRouter from "../src/core/ai/ModelRouter";
import * as prefs from "../src/utils/prefs";

// ---------------------------------------------------------------------------
// 共享 fake provider
// ---------------------------------------------------------------------------
function fakeProvider(result: string) {
  return {
    execute: vi.fn().mockResolvedValue({ content: result }),
  };
}

// ---------------------------------------------------------------------------
// 默认 pref：ai 引擎，目标语言 zh-CN
// ---------------------------------------------------------------------------
function defaultPrefs(overrides: Record<string, any> = {}) {
  const map: Record<string, any> = {
    "translate.engineType": "ai",
    "translation.targetLanguage": "zh-CN",
    "translate.google.apiKey": "",
    "translate.bing.apiKey": "",
    "translate.bing.region": "global",
    "translate.deepl.apiKey": "",
    "translate.deepl.useFree": "false",
    "translate.custom.apiUrl": "",
    "translate.custom.apiKey": "",
    "translate.custom.model": "gpt-3.5-turbo",
    ...overrides,
  };
  prefs.getPrefDynamic.mockImplementation((key: string) => map[key]);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(prefs, "getPrefDynamic").mockImplementation((_key: string) => undefined);
  vi.spyOn(modelRouter, "resolve").mockReturnValue(null);
  vi.spyOn(modelRouter, "resolveModelId").mockReturnValue("");
});

// ===========================================================================
// 1. AI 引擎
// ===========================================================================
describe("createTranslator / AI 引擎", () => {
  it("调用 provider.execute 并返回译文", async () => {
    const provider = fakeProvider("该结果由 {v0} 给出");
    modelRouter.resolve.mockReturnValue(provider);
    modelRouter.resolveModelId.mockReturnValue("translate-model");

    const translate = createTranslator("zh-CN", "en-US");
    const out = await translate("The result {v0} is given by {v1}.", "zh-CN", "en-US");

    expect(out).toBe("该结果由 {v0} 给出");
    expect(provider.execute).toHaveBeenCalledTimes(1);
    const req = provider.execute.mock.calls[0][0];
    expect(req.messages[0].role).toBe("system");
    expect(req.messages[1].role).toBe("user");
    expect(req.messages[1].content).toBe("The result {v0} is given by {v1}.");
    expect(req.model).toBe("translate-model");
  });

  it("未配置 AI provider 时抛出友好错误", async () => {
    modelRouter.resolve.mockReturnValue(null);
    const translate = createTranslator("zh-CN");
    await expect(translate("hello", "zh-CN")).rejects.toThrow("翻译未配置");
  });

  it("sourceLanguage 为 undefined 时按 auto-detect 处理", async () => {
    const provider = fakeProvider("结果");
    modelRouter.resolve.mockReturnValue(provider);

    const translate = createTranslator("zh-CN");
    await translate("result", "zh-CN");

    const prompt = provider.execute.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain("auto-detect");
    expect(prompt).toContain("Simplified Chinese");
  });

  it("源语言/目标语言描述映射到 prompt", async () => {
    const provider = fakeProvider("結果");
    modelRouter.resolve.mockReturnValue(provider);

    const translate = createTranslator("zh-TW", "ja-JP");
    await translate("結果", "zh-TW", "ja-JP");

    const prompt = provider.execute.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain("Traditional Chinese");
    expect(prompt).toContain("Japanese");
  });
});

// ===========================================================================
// 2. 各引擎分发
// ===========================================================================
describe("createTranslator / 引擎分发", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("engineType=google 走 Google 端点（无 key 走免费接口）", async () => {
    defaultPrefs({ "translate.engineType": "google", "translation.targetLanguage": "zh-CN" });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([[["结果", "result", null, null, 1]], null, "en"]),
    } as any);

    const translate = createTranslator("zh-CN", "en");
    const out = await translate("result", "zh-CN", "en");
    expect(out).toBe("结果");

    const url = (globalThis.fetch as any).mock.calls[0][0] as string;
    expect(url).toContain("translate.googleapis.com/translate_a/single");
    expect(url).toContain("tl=zh-CN");
  });

  it("engineType=bing 走 Azure Translator 端点", async () => {
    defaultPrefs({
      "translate.engineType": "bing",
      "translate.bing.apiKey": "fake-key",
      "translate.bing.region": "eastasia",
      "translation.targetLanguage": "zh-CN",
    });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([{ translations: [{ text: "結果" }] }]),
    } as any);

    const translate = createTranslator("zh-TW", "en");
    const out = await translate("result", "zh-TW", "en");
    expect(out).toBe("結果");

    const url = (globalThis.fetch as any).mock.calls[0][0] as string;
    expect(url).toContain("api.cognitive.microsofttranslator.com");
    expect(url).toContain("to=zh-TW");
    const init = (globalThis.fetch as any).mock.calls[0][1] as Record<string, any>;
    expect(init.headers["Ocp-Apim-Subscription-Key"]).toBe("fake-key");
  });

  it("engineType=deepl 走 DeepL 端点", async () => {
    defaultPrefs({
      "translate.engineType": "deepl",
      "translate.deepl.apiKey": "fake-key",
      "translate.deepl.useFree": "false",
      "translation.targetLanguage": "zh-CN",
    });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ translations: [{ text: "结果" }] }),
    } as any);

    const translate = createTranslator("zh-CN", "en");
    const out = await translate("result", "zh-CN", "en");
    expect(out).toBe("结果");

    const url = (globalThis.fetch as any).mock.calls[0][0] as string;
    expect(url).toContain("api.deepl.com/v2/translate");
    const body = new URLSearchParams((globalThis.fetch as any).mock.calls[0][1].body);
    expect(body.get("target_lang")).toBe("ZH");
  });

  it("engineType=custom 走 OpenAI 兼容端点", async () => {
    defaultPrefs({
      "translate.engineType": "custom",
      "translate.custom.apiUrl": "https://my-llm.example.com",
      "translate.custom.apiKey": "custom-key",
      "translate.custom.model": "my-model",
      "translation.targetLanguage": "zh-CN",
    });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ choices: [{ message: { content: "结果" } }] }),
    } as any);

    const translate = createTranslator("zh-CN", "en");
    const out = await translate("result", "zh-CN", "en");
    expect(out).toBe("结果");

    const url = (globalThis.fetch as any).mock.calls[0][0] as string;
    expect(url).toBe("https://my-llm.example.com/v1/chat/completions");
    const body = JSON.parse((globalThis.fetch as any).mock.calls[0][1].body);
    expect(body.model).toBe("my-model");
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[1].role).toBe("user");
  });

  it("未配置 API Key 时抛出错误", async () => {
    defaultPrefs({ "translate.engineType": "bing" });
    const translate = createTranslator("zh-CN");
    await expect(translate("x", "zh-CN")).rejects.toThrow("Bing 翻译未配置 API Key");
  });
});

// ===========================================================================
// 3. translateParagraphs
// ===========================================================================
describe("translateParagraphs", () => {
  it("逐段调用 translator，并发度=4", async () => {
    const translator = vi.fn().mockImplementation((text: string) =>
      Promise.resolve(text.split("").reverse().join("")),
    );

    const { results } = await translateParagraphs(
      ["abc", "de", "fghij", "kl", "mno"],
      translator as ParagraphTranslator,
      "zh-CN",
    );

    expect(results).toEqual(["cba", "ed", "jihgf", "lk", "onm"]);
    expect(translator).toHaveBeenCalledTimes(5);
  });

  it("跳过纯公式段落 {v0}，不调用 translator", async () => {
    const translator = vi.fn().mockResolvedValue("x");

    const { results, status } = await translateParagraphs(
      ["hello", "{v0}", "world"],
      translator as ParagraphTranslator,
      "zh-CN",
    );

    expect(results).toEqual(["x", "{v0}", "x"]);
    expect(translator).toHaveBeenCalledTimes(2);
    expect(status[1].skippedFormula).toBe(true);
  });

  it("翻译失败时回退到原文（重试 1 次后仍失败）", async () => {
    const translator = vi.fn().mockRejectedValue(new Error("network"));

    const { results, status } = await translateParagraphs(
      ["only"],
      translator as ParagraphTranslator,
      "zh-CN",
    );

    expect(results).toEqual(["only"]);
    expect(status[0].failed).toBe(true);
    expect(status[0].translated).toBe("only");
    expect(translator).toHaveBeenCalledTimes(2);
  });

  it("首次失败后重试成功", async () => {
    const translator = vi.fn()
      .mockRejectedValueOnce(new Error("blip"))
      .mockResolvedValueOnce("结果");

    const { results, status } = await translateParagraphs(
      ["result"],
      translator as ParagraphTranslator,
      "zh-CN",
    );

    expect(results).toEqual(["结果"]);
    expect(status[0].failed).toBe(false);
    expect(translator).toHaveBeenCalledTimes(2);
  });

  it("空字符串和空数组安全处理", async () => {
    const translator = vi.fn().mockResolvedValue("x");

    const { results: r1 } = await translateParagraphs([], translator as ParagraphTranslator, "zh-CN");
    expect(r1).toEqual([]);

    const { results: r2 } = await translateParagraphs(["", "  ", ""], translator as ParagraphTranslator, "zh-CN");
    expect(r2).toEqual(["", "x", ""]);
    expect(translator).toHaveBeenCalledTimes(1);
  });

  it("并发 workers 不超出 concurrency 上限", async () => {
    let active = 0;
    let maxActive = 0;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const translator = vi.fn().mockImplementation(async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await wait(10);
      active--;
      return "ok";
    });

    await translateParagraphs(
      Array.from({ length: 20 }, (_, i) => `text-${i}`),
      translator as ParagraphTranslator,
      "zh-CN",
      undefined,
      3,
    );

    expect(maxActive).toBeLessThanOrEqual(3);
    expect(maxActive).toBeGreaterThan(1);
  });
});

// ===========================================================================
// 4. end-to-end: createTranslator → translateParagraphs
// ===========================================================================
describe("translateParagraphs + createTranslator 串联", () => {
  it("端到端：AI 翻译器 + 多段 + 公式保护", async () => {
    const provider = fakeProvider("该结果由公式给出");
    modelRouter.resolve.mockReturnValue(provider);
    modelRouter.resolveModelId.mockReturnValue("m1");

    const translate = createTranslator("zh-CN", "en-US");
    const { results, status } = await translateParagraphs(
      [
        "The value {v0} is given by {v1}.",
        "{v2}",
        "See {v3} for details.",
      ],
      translate,
      "zh-CN",
      "en-US",
    );

    expect(results[0]).toBe("该结果由公式给出");
    expect(results[1]).toBe("{v2}");
    expect(results[2]).toBe("该结果由公式给出");
    expect(status[1].skippedFormula).toBe(true);
    expect(status.every((s) => !s.failed)).toBe(true);
    expect(provider.execute).toHaveBeenCalledTimes(2);
  });
});

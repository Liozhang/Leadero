/** utilities skill handlers. */

import { getString } from "../../../../utils/locale";
import { getPrefDynamic } from "../../../../utils/prefs";
import modelRouter from "../../../ai/ModelRouter";
import { executeSkill } from "../registry";
import ConfigManager from "../../../../utils/config/ConfigManager";
import { ClipboardManager } from "../../../utils/ClipboardManager";

const handlers = {
  async clipboardRead(args: { format?: "plain" | "html" }): Promise<any> {
    const clipboard = ClipboardManager.getInstance();

    if (!clipboard?.isReady()) {
      // Lazy initialization if not ready
      try {
        await clipboard.initialize();
      } catch (error) {
        return {
          success: false,
          error: "clipboard-init-failed",
          message: getString("clipboard-error") || "Failed to initialize clipboard access",
        };
      }
    }

    try {
      const text = await clipboard.readText();

      if (!text) {
        return {
          success: false,
          error: "clipboard-empty",
          message: getString("clipboard-empty") || "Clipboard is empty",
        };
      }

      return {
        success: true,
        text: text,
        length: text.length,
        preview: text.substring(0, 100) + (text.length > 100 ? "..." : ""),
      };
    } catch (error: any) {
      if (error.message === "clipboard-permission-denied") {
        return {
          success: false,
          error: "clipboard-permission-denied",
          message:
            getString("clipboard-permission-denied") ||
            "Clipboard access denied. Please grant permission in your browser/Zotero settings.",
        };
      }

      throw error;
    }
  },

  /**
   * Translate text using AI (P0-2)
   * Supports independent model configuration via translate.defaultModel pref
   */
  async translateText(args: {
    text: string;
    targetLanguage: string;
    sourceLanguage?: string;
    model?: string;
  }): Promise<any> {
    const { text, sourceLanguage, model: requestedModel } = args;
    const targetLanguage = args.targetLanguage || Zotero.locale || 'en-US';

    if (!text || text.trim().length === 0) {
      return {
        success: false,
        error: "empty-text",
        message: getString("translate-error") || "Text to translate is empty",
      };
    }

    // Read config from pref (skill argument can override pref)
    const maxChars = (getPrefDynamic("translate.maxChars") as number) ?? 10000;
    const defaultModel = ConfigManager.getModelForFeature("translation") || "glm-4.5-flash";
    const model = requestedModel || defaultModel;  // Argument takes priority, otherwise use pref

    // Truncate oversized text (prevent token overflow)
    let truncated = false;
    let processingText = text;
    if (maxChars > 0 && text.length > maxChars) {
      processingText = text.substring(0, maxChars) + "...[truncated]";
      truncated = true;
    }

    // Build translation prompt
    const sourceLangDesc = sourceLanguage
      ? (getString(`language-${sourceLanguage}` as any) || sourceLanguage)
      : (getString("language-auto") || "auto-detected");

    const targetLangDesc = executeSkill.getLanguageName(targetLanguage);

    const systemPrompt = `You are a professional academic translator.
Translate the following text from ${sourceLangDesc} to ${targetLangDesc}.

Guidelines:
1. Preserve academic terminology and proper nouns
2. Maintain the original tone and style
3. Keep mathematical formulas and citations unchanged
4. If the text contains mixed languages, translate only the target portions
5. Output ONLY the translated text, no explanations`;

    try {
      // Get AI Provider
      const provider = modelRouter.resolve("translate.text");
      if (!provider) {
        return {
          success: false,
          error: "ai-not-configured",
          message: getString("translate-ai-not-configured") || "AI provider not configured. Please set up your API key in Preferences → AI.",
        };
      }

      // Call AI (use provider.execute, supports model override)
      const result = await provider.execute({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: processingText },
        ],
        model: model,
        maxTokens: Math.min(processingText.length * 2, 4000),
      });

      return {
        success: true,
        translatedText: result.content,
        truncated,
        originalLength: text.length,
        translatedLength: result.content.length,
        modelUsed: model,
      };
    } catch (error: any) {
      // Specific error mapping
      if (error.message?.includes("quota") || error.message?.includes("rate limit") || error.message?.includes("billing")) {
        return {
          success: false,
          error: "ai-quota-exceeded",
          message: getString("translate-quota-error") || "AI API quota exceeded. Please check your API key or billing.",
        };
      }

      if (error.message?.includes("not configured") || error.message?.includes("api key")) {
        return {
          success: false,
          error: "ai-not-configured",
          message: getString("translate-ai-not-configured") || "AI provider not configured. Please set up your API key in Preferences → AI.",
        };
      }

      if (error.message?.includes("model") || error.message?.includes("invalid") || error.message?.includes("not support")) {
        return {
          success: false,
          error: "invalid-model",
          message:
            getString("translate-invalid-model") ||
            `Model '${model || defaultModel}' is invalid or not supported by the current provider.`,
        };
      }

      throw error;
    }
  },

  async executeCode(args: {
    language: string;
    code: string;
    timeout?: number;
  }): Promise<any> {
    const { executeCodeSkill } = await import("../atomic/code-executor");
    return executeCodeSkill(args);
  },

  async createSkill(args: any): Promise<any> {
    const { createSkill } = await import("../atomic/skill-creator");
    return createSkill(args);
  },

  async getSkill(args: any): Promise<any> {
    const { getSkill } = await import("../atomic/skill-editor");
    return getSkill(args);
  },

  async editSkill(args: any): Promise<any> {
    const { editSkill } = await import("../atomic/skill-editor");
    return editSkill(args);
  },

  async deleteSkill(args: any): Promise<any> {
    const { deleteSkill } = await import("../atomic/skill-editor");
    return deleteSkill(args);
  },
};

export default handlers;

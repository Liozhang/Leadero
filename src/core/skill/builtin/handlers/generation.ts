/** generation skill handlers. */

import AIProviderRegistry from "../../../ai/AIProviderRegistry";
import ConfigManager from "../../../../utils/config/ConfigManager";
import type { ImageGenParams, ModelConfig } from "../../../../types/provider";

const handlers = {

  /**
   * Edit an image using text instructions.
   * Source image can be a base64 data URL or a cached imageId.
   * Result is cached and a new imageId is returned for inline rendering.
   */
  async editImage(args: {
    imageSource: string;
    prompt: string;
  }): Promise<any> {
    // Only use dedicated image-edit or image-gen providers — no fallback.
    let provider = AIProviderRegistry.getProviderForFeature("image-edit");
    if (!provider) {
      provider = AIProviderRegistry.getProviderForFeature("image-gen");
    }
    if (!provider) {
      return {
        success: false,
        error: "not-configured",
        message: "Image editing is not enabled. Assign a model to the image-edit or image-gen feature in Preferences.",
      };
    }

    if (!provider.editImage) {
      return {
        success: false,
        error: "unsupported",
        message: "Current provider does not support image editing. Configure a provider that supports /images/edits in Preferences.",
      };
    }

    // Resolve image source: could be a cached imageId or a base64 data URL
    let imageBase64 = args.imageSource;
    if (!args.imageSource.startsWith("data:")) {
      // Try to resolve as a cached imageId
      const { getCachedImage } = await import("../atomic/image-generator");
      const cached = getCachedImage(args.imageSource);
      if (cached?.base64) {
        imageBase64 = cached.base64;
      } else {
        return {
          success: false,
          error: "invalid-source",
          message: `Image source "${args.imageSource}" is not a valid data URL or cached imageId.`,
        };
      }
    }

    try {
      const result = await provider.editImage!(imageBase64, args.prompt);

      if (!result.base64 && !result.url) {
        return { success: false, error: "no-image", message: "Image editing returned no data" };
      }

      // Cache the result
      const { generateImageId, cacheImageResult } = await import("../atomic/image-generator");
      const imageId = generateImageId();
      cacheImageResult(imageId, result, args.prompt);

      return {
        success: true,
        imageId,
        hasImage: true,
        message: "Image edited successfully. The edited image is displayed below.",
      };
    } catch (e: any) {
      return {
        success: false,
        error: "edit-failed",
        message: e?.message || "Image editing failed",
      };
    }
  },

  /**
   * Generate image from text prompt.
   * Image data is cached in memory (not sent to AI context) to avoid token waste.
   * Returns a lightweight imageId for the chat UI to render.
   */
  async generateImage(args: {
    prompt: string;
    size?: string;
  }): Promise<any> {
    // Only use the dedicated image-gen provider — no fallback to chat/agent.
    // If no image-gen feature is assigned, image generation is disabled.
    const provider = AIProviderRegistry.getProviderForFeature("image-gen");
    if (!provider) {
      return {
        success: false,
        error: "not-configured",
        message: "Image generation is not enabled. Assign a model to the image-gen feature in Preferences → AI.",
      };
    }

    if (!provider.generateImage) {
      return {
        success: false,
        error: "unsupported",
        message: "Current provider does not support image generation. Use an OpenAI-compatible image-gen model.",
      };
    }

    // Look up the model's imageParams for default values
    let imageParams: ImageGenParams | undefined;
    const featureModelId = ConfigManager.getModelForFeature("image-gen");
    if (featureModelId) {
      const model = ConfigManager.getAllModels().find((m: ModelConfig) => m.modelId === featureModelId);
      imageParams = model?.imageParams;
    }

    // Merge: tool call arg > model default > hardcoded fallback
    const size = args.size || imageParams?.size || "1024x1024";

    try {
      const result = await provider.generateImage!(args.prompt, { size, imageParams });

      const hasData = result.url || result.base64;
      if (!hasData) {
        return { success: false, error: "no-image", message: "Image generation returned no data" };
      }

      // Cache image data separately — do NOT return base64 to AI context
      const { generateImageId, cacheImageResult } = await import("../atomic/image-generator");
      const imageId = generateImageId();
      cacheImageResult(imageId, result, args.prompt);

      return {
        success: true,
        imageId,
        hasImage: true,
        message: "Image generated successfully. The image is displayed below this message.",
        revisedPrompt: result.revisedPrompt,
      };
    } catch (e: any) {
      return {
        success: false,
        error: "generation-failed",
        message: e?.message || "Image generation failed",
      };
    }
  },

};

export default handlers;

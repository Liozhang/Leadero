/** generation skill handlers. */

import AIProviderRegistry from "../../../ai/AIProviderRegistry";

const handlers = {

  /**
   * Generate image from text prompt.
   * Image data is cached in memory (not sent to AI context) to avoid token waste.
   * Returns a lightweight imageId for the chat UI to render.
   */
  async generateImage(args: {
    prompt: string;
    size?: string;
  }): Promise<any> {
    // Use the dedicated image-gen provider, not the chat provider.
    // Falls back to getActive() only if no image-gen model is assigned.
    let provider = AIProviderRegistry.getProviderForFeature("image-gen");
    if (!provider) {
      provider = AIProviderRegistry.getActive();
    }
    if (!provider) {
      return {
        success: false,
        error: "not-configured",
        message: "Image generation model not configured. Set up an image-gen model in Preferences → AI.",
      };
    }

    if (!provider.generateImage) {
      return {
        success: false,
        error: "unsupported",
        message: "Current provider does not support image generation. Use an OpenAI-compatible image-gen model.",
      };
    }

    const allowedSizes = ["1024x1024", "1024x1792", "1792x1024"];
    const size = allowedSizes.includes(args.size || "") ? args.size! : "1024x1024";

    try {
      const result = await provider.generateImage!(args.prompt, { size });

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

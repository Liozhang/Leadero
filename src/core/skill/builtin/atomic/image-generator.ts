/**
 * Image generation result cache.
 *
 * Isolates base64 image data from AI context to avoid wasting tokens.
 * The handler stores image data here and returns only a lightweight imageId.
 * The chat UI reads from this cache to render images inline.
 */

interface CachedImage {
  /** data:image/png;base64,... */
  base64: string;
  /** URL if API returned one instead of base64 */
  url?: string;
  /** Original prompt used for generation */
  prompt: string;
  /** Revised prompt from the API (e.g. DALL-E) */
  revisedPrompt?: string;
  createdAt: number;
}

const imageCache = new Map<string, CachedImage>();

const MAX_CACHE_SIZE = 20;
const MAX_CACHE_AGE_MS = 30 * 60 * 1000; // 30 minutes

export function generateImageId(): string {
  return `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function cacheImageResult(
  imageId: string,
  data: { base64?: string; url?: string; revisedPrompt?: string },
  prompt: string,
): void {
  cleanup();
  if (imageCache.size >= MAX_CACHE_SIZE) {
    const oldest = [...imageCache.entries()]
      .sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
    if (oldest) imageCache.delete(oldest[0]);
  }
  imageCache.set(imageId, {
    base64: data.base64 || "",
    url: data.url,
    prompt,
    revisedPrompt: data.revisedPrompt,
    createdAt: Date.now(),
  });
}

export function getCachedImage(imageId: string): CachedImage | undefined {
  return imageCache.get(imageId);
}

function cleanup(): void {
  const now = Date.now();
  for (const [id, entry] of imageCache) {
    if (now - entry.createdAt > MAX_CACHE_AGE_MS) {
      imageCache.delete(id);
    }
  }
}

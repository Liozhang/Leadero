/**
 * ImageAnalyzer - AI-powered image analysis
 *
 * Provides vision capabilities for analyzing images, PDF annotations,
 * and extracting text from images using AI models.
 *
 * Uses the active AI provider if it supports vision (OpenAI, Gemini, Claude).
 */

import AIProviderRegistry from '../ai/AIProviderRegistry';
import type { IAIProvider } from '../../types/ai';

import { getPref } from '../../utils/prefs';

export interface ImageAnalysisResult {
  description: string;
  confidence: number;
  detectedObjects?: string[];
  detectedText?: string;
  tags?: string[];
  dominantColors?: string[];
  ocrText?: string;
}

export interface AnnotationImageResult {
  annotationID: number;
  pageNumber: number;
  analysis: ImageAnalysisResult;
  extractedText?: string;
}

export interface ImageAnalysisOptions {
  includeOCR?: boolean;
  detectObjects?: boolean;
  extractText?: boolean;
  maxDetail?: 'low' | 'medium' | 'high';
}

/**
 * Image Analyzer
 * Provides AI-powered image understanding and OCR via vision-capable providers
 */
export class ImageAnalyzer {
  private enabled = false;
  private provider: IAIProvider | null = null;
  private initPromise: Promise<void> | null = null;

  constructor() {
    // Read vision.enabled pref; provider check deferred to ensureProvider()
    this.enabled = (getPref('vision.enabled') as boolean) || false;
  }

  private async ensureProvider(): Promise<void> {
    if (this.provider) return;

    this.initPromise ??= (async () => {
      if (!this.enabled) {
        throw new Error('Vision features are disabled in preferences');
      }
      const provider = AIProviderRegistry.getProviderForFeature("vision");
      if (!provider) {
        this.enabled = false;
        throw new Error('No vision-capable provider configured. Please set ai.selection.vision in preferences.');
      }
      this.provider = provider;
    })();

    await this.initPromise;
  }

  async analyzeImage(
    imageData: string,
    options: ImageAnalysisOptions = {},
  ): Promise<ImageAnalysisResult> {
    await this.ensureProvider();
    if (!this.provider) {
      throw new Error('No vision provider available');
    }

    const {
      includeOCR = false,
      detectObjects = true,
      extractText = true,
      maxDetail = 'medium',
    } = options;

    const prompt = this.buildAnalysisPrompt({ includeOCR, detectObjects, extractText, maxDetail });

    try {
      const response = await this.provider.execute({
        messages: [
          {
            role: 'user',
            content: prompt,
            images: [{ type: 'image_url', dataUrl: imageData }],
          },
        ],
        temperature: 0.3,
      });

      return this.parseAnalysisResponse(response.content);
    } catch (error: any) {
      throw error;
    }
  }

  async extractText(imageData: string): Promise<string> {
    await this.ensureProvider();
    if (!this.provider) {
      throw new Error('No vision provider available');
    }

    try {
      const response = await this.provider.execute({
        messages: [
          {
            role: 'user',
            content: 'Extract all text visible in this image. Output only the extracted text, preserving the original layout and formatting as closely as possible. If no text is visible, respond with "No text detected."',
            images: [{ type: 'image_url', dataUrl: imageData }],
          },
        ],
        temperature: 0.1,
      });

      const text = response.content.trim();
      return text === 'No text detected.' ? '' : text;
    } catch (error: any) {
      throw error;
    }
  }

  async analyzePDFAnnotations(itemID: number): Promise<AnnotationImageResult[]> {
    await this.ensureProvider();
    if (!this.provider) {
      throw new Error('No vision provider available');
    }

    const item = Zotero.Items.get(itemID);
    if (!item) {
      throw new Error('Item not found');
    }

    try {
      const attachments = item.getAttachments();
      const pdfAttachments = attachments.filter((attID: number) => {
        const att = Zotero.Items.get(attID);
        return att && att.isAttachment() && att.attachmentContentType === 'application/pdf';
      });

      if (pdfAttachments.length === 0) return [];

      const results: AnnotationImageResult[] = [];

      for (const attID of pdfAttachments) {
        const annotations = await this.getAnnotationsFromPDF(attID);
        for (const annotation of annotations) {
          if (annotation.image) {
            try {
              const analysis = await this.analyzeImage(annotation.image, {
                includeOCR: true,
                extractText: true,
              });
              results.push({
                annotationID: annotation.id,
                pageNumber: annotation.page,
                analysis,
              });
            } catch (e) {
              Zotero.debug("[Leadero] Image annotation analysis error: " + e);
            }
          }
        }
      }

      return results;
    } catch (error: any) {
      throw error;
    }
  }

  async detectChart(imageData: string): Promise<{
    type: 'bar' | 'line' | 'pie' | 'scatter' | 'unknown';
    title?: string;
    dataPoints?: Array<{ label: string; value: number }>;
    description: string;
  }> {
    await this.ensureProvider();
    if (!this.provider) {
      throw new Error('No vision provider available');
    }

    try {
      const response = await this.provider.execute({
        messages: [
          {
            role: 'user',
            content: 'Analyze the chart or graph in this image. Respond in this exact JSON format:\n{"type":"bar|line|pie|scatter|unknown","title":"chart title if visible","dataPoints":[{"label":"label","value":0}],"description":"what the chart shows"}\nIf no chart is detected, set type to "unknown" and describe what you see instead.',
            images: [{ type: 'image_url', dataUrl: imageData }],
          },
        ],
        temperature: 0.2,
      });

      try {
        // Try to extract JSON from the response
        const jsonMatch = response.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]);
        }
      } catch (e) {
        Zotero.debug("[Leadero] Chart JSON parse error: " + e);
      }

      return {
        type: 'unknown',
        description: response.content,
      };
    } catch (error: any) {
      throw error;
    }
  }

  async compareImages(
    image1: string,
    image2: string,
  ): Promise<{
    similar: boolean;
    similarity: number;
    differences: string[];
  }> {
    await this.ensureProvider();
    if (!this.provider) {
      throw new Error('No vision provider available');
    }

    try {
      // Analyze each image separately, then compare descriptions
      const [desc1, desc2] = await Promise.all([
        this.provider.execute({
          messages: [
            {
              role: 'user',
              content: 'Describe this image in detail. Focus on: main subject, colors, layout, objects, text visible.',
              images: [{ type: 'image_url', dataUrl: image1 }],
            },
          ],
          temperature: 0.3,
        }),
        this.provider.execute({
          messages: [
            {
              role: 'user',
              content: 'Describe this image in detail. Focus on: main subject, colors, layout, objects, text visible.',
              images: [{ type: 'image_url', dataUrl: image2 }],
            },
          ],
          temperature: 0.3,
        }),
      ]);

      // Ask AI to compare the two descriptions
      const compareResponse = await this.provider.execute({
        messages: [
          {
            role: 'user',
            content: `Compare these two image descriptions and respond in this exact JSON format:\n{"similar":true/false,"similarity":0.0-1.0,"differences":["difference1","difference2"]}\n\nImage 1: ${desc1.content}\n\nImage 2: ${desc2.content}`,
          },
        ],
        temperature: 0.2,
      });

      try {
        const jsonMatch = compareResponse.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]);
        }
      } catch (e) {
        Zotero.debug("[Leadero] Image compare JSON parse error: " + e);
      }

      return {
        similar: false,
        similarity: 0,
        differences: [compareResponse.content],
      };
    } catch (error: any) {
      throw error;
    }
  }

  private async getAnnotationsFromPDF(attachmentID: number): Promise<Array<{
    id: number;
    page: number;
    image?: string;
  }>> {
    try {
      const pdfAnnotations = await (Zotero as any).Annotations?.getAnnotationsByLibraryID?.(
        Zotero.Libraries.userLibraryID,
      ) || [];

      return pdfAnnotations
        .filter((ann: any) => ann.attachmentID === attachmentID)
        .map((ann: any) => ({
          id: ann.id,
          page: ann.page || ann.pageLabel || 1,
          image: ann.image || undefined,
        }));
    } catch (e) {
      return [];
    }
  }

  private buildAnalysisPrompt(options: {
    includeOCR: boolean;
    detectObjects: boolean;
    extractText: boolean;
    maxDetail: string;
  }): string {
    const parts: string[] = [
      'Analyze this image and provide a structured response in the following JSON format:',
      '{"description":"detailed description","confidence":0.0-1.0,"detectedObjects":["obj1","obj2"],"detectedText":"any visible text","tags":["tag1","tag2"],"dominantColors":["#hex1","#hex2"]}',
      '',
      'Focus on:',
    ];

    if (options.detectObjects) {
      parts.push('- List of objects detected in the image');
    }

    if (options.includeOCR || options.extractText) {
      parts.push('- Any text visible in the image (OCR)');
    }

    parts.push('- Overall description of the image content');
    parts.push('- Relevant tags for categorization');

    if (options.maxDetail === 'high') {
      parts.push('- Detailed breakdown of visual elements');
      parts.push('- Dominant colors in hex format');
    }

    parts.push(`\nDetail level: ${options.maxDetail}`);
    parts.push('\nRespond with valid JSON only.');

    return parts.join('\n');
  }

  private parseAnalysisResponse(content: string): ImageAnalysisResult {
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          description: parsed.description || '',
          confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.5,
          detectedObjects: parsed.detectedObjects,
          detectedText: parsed.detectedText,
          tags: parsed.tags,
          dominantColors: parsed.dominantColors,
          ocrText: parsed.detectedText,
        };
      }
    } catch (e) {
      Zotero.debug("[Leadero] Image analysis response parse error: " + e);
    }

    // Fallback: use raw content as description
    return {
      description: content,
      confidence: 0.5,
    };
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    // Note: provider resolution is lazy via ensureProvider(), no immediate check needed
  }
}

export default new ImageAnalyzer();

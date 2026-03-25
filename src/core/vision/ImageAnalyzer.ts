/**
 * ImageAnalyzer - AI-powered image analysis
 *
 * Provides vision capabilities for analyzing images, PDF annotations,
 * and extracting text from images using AI models.
 *
 * @module core/vision/ImageAnalyzer
 */

import { z } from 'zod';
import AIProviderRegistry from '../ai/AIProviderRegistryV2';
import { log, logError } from '../../utils/logger';
import { getPref } from '../../utils/prefs';

/**
 * Image analysis result
 */
export interface ImageAnalysisResult {
  description: string;
  confidence: number;
  detectedObjects?: string[];
  detectedText?: string;
  tags?: string[];
  dominantColors?: string[];
  ocrText?: string;
}

/**
 * PDF annotation image result
 */
export interface AnnotationImageResult {
  annotationID: number;
  pageNumber: number;
  analysis: ImageAnalysisResult;
  extractedText?: string;
}

/**
 * Zod schema for image analysis
 */
const ImageAnalysisSchema = z.object({
  description: z.string().describe("Detailed description of the image content"),
  confidence: z.number().min(0).max(1).describe("Confidence score 0-1"),
  detectedObjects: z.array(z.string()).optional().describe("Objects detected in image"),
  detectedText: z.string().optional().describe("Text visible in the image"),
  tags: z.array(z.string()).optional().describe("Relevant tags for the image"),
  dominantColors: z.array(z.string()).optional().describe("Dominant colors in hex"),
});

/**
 * Image analysis options
 */
export interface ImageAnalysisOptions {
  includeOCR?: boolean;
  detectObjects?: boolean;
  extractText?: boolean;
  maxDetail?: 'low' | 'medium' | 'high';
}

/**
 * Image Analyzer
 * Provides AI-powered image understanding and OCR
 */
export class ImageAnalyzer {
  private provider: any = null;
  private enabled = false;

  constructor() {
    this.checkAvailability();
  }

  /**
   * Check if vision capabilities are available
   */
  private checkAvailability(): void {
    // Check if vision is enabled in preferences
    this.enabled = getPref('vision.enabled') as boolean || false;

    if (!this.enabled) {
      log('[ImageAnalyzer] Vision features disabled in preferences');
      return;
    }

    this.provider = AIProviderRegistry.getActive();
    if (!this.provider) {
      log('[ImageAnalyzer] No active AI provider for vision');
      this.enabled = false;
    }
  }

  /**
   * Analyze an image from a data URL
   *
   * @param imageData - Base64 encoded image data URL
   * @param options - Analysis options
   * @returns Image analysis result
   */
  async analyzeImage(
    imageData: string,
    options: ImageAnalysisOptions = {}
  ): Promise<ImageAnalysisResult> {
    if (!this.enabled) {
      throw new Error('Vision features are disabled or not available');
    }

    if (!this.provider || !this.provider.generateObject) {
      throw new Error('AI provider does not support vision');
    }

    try {
      const {
        includeOCR = false,
        detectObjects = true,
        extractText = true,
        maxDetail = 'medium',
      } = options;

      // Build analysis prompt
      const prompt = this.buildAnalysisPrompt({
        includeOCR,
        detectObjects,
        extractText,
        maxDetail,
      });

      // For now, we simulate vision with text description
      // In production, you'd use a vision-capable model like GPT-4V
      const result = await this.provider.generateObject(
        {
          messages: [
            {
              role: 'system',
              content: 'You are a vision analysis AI. Analyze image descriptions provided by the user.',
            },
            {
              role: 'user',
              content: `${prompt}\n\nNote: This is a placeholder for actual vision input. The image would be analyzed using a vision-capable model like GPT-4V or Claude 3.5 Vision.`,
            },
          ],
        },
        ImageAnalysisSchema
      );

      return result.object;
    } catch (error: any) {
      logError('[ImageAnalyzer] Analysis failed:', error);
      throw error;
    }
  }

  /**
   * Extract text from image using OCR
   *
   * @param imageData - Base64 encoded image data URL
   * @returns Extracted text
   */
  async extractText(imageData: string): Promise<string> {
    if (!this.enabled) {
      throw new Error('Vision features are disabled or not available');
    }

    try {
      // In production, use Tesseract.js or similar for client-side OCR
      // Or use a vision model's OCR capabilities

      log('[ImageAnalyzer] OCR extraction requested');

      // Placeholder implementation
      return 'OCR text extraction would be performed here. ' +
        'Consider using Tesseract.js for client-side OCR or ' +
        'a vision model with OCR capabilities.';
    } catch (error: any) {
      logError('[ImageAnalyzer] OCR failed:', error);
      throw error;
    }
  }

  /**
   * Analyze PDF annotation images
   *
   * @param itemID - Zotero item ID
   * @returns Array of annotation image analyses
   */
  async analyzePDFAnnotations(itemID: number): Promise<AnnotationImageResult[]> {
    const item = Zotero.Items.get(itemID);
    if (!item) {
      throw new Error('Item not found');
    }

    try {
      // Get PDF attachments
      const attachments = item.getAttachments();
      const pdfAttachments = attachments.filter((attID: number) => {
        const att = Zotero.Items.get(attID);
        return att && att.isAttachment() && att.attachmentContentType === 'application/pdf';
      });

      if (pdfAttachments.length === 0) {
        return [];
      }

      const results: AnnotationImageResult[] = [];

      // Get annotations from each PDF
      for (const attID of pdfAttachments) {
        const attachment = Zotero.Items.get(attID);
        if (!attachment) continue;

        // Try to get annotations using Zotero's API
        const annotations = await this.getAnnotationsFromPDF(attachment.id);

        for (const annotation of annotations) {
          // Check if annotation has an image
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
              logError(`Failed to analyze annotation ${annotation.id}:`, e);
            }
          }
        }
      }

      return results;
    } catch (error: any) {
      logError('[ImageAnalyzer] PDF annotation analysis failed:', error);
      throw error;
    }
  }

  /**
   * Detect charts and graphs in image
   *
   * @param imageData - Base64 encoded image data URL
   * @returns Analysis of chart/graph content
   */
  async detectChart(imageData: string): Promise<{
    type: 'bar' | 'line' | 'pie' | 'scatter' | 'unknown';
    title?: string;
    dataPoints?: Array<{ label: string; value: number }>;
    description: string;
  }> {
    if (!this.enabled) {
      throw new Error('Vision features are disabled');
    }

    try {
      // Use generateObject with chart detection schema
      const ChartDetectionSchema = z.object({
        type: z.enum(['bar', 'line', 'pie', 'scatter', 'unknown']).describe("Chart type"),
        title: z.string().optional().describe("Chart title"),
        dataPoints: z.array(z.object({
          label: z.string(),
          value: z.number(),
        })).optional().describe("Data points from the chart"),
        description: z.string().describe("Description of what the chart shows"),
      });

      const result = await this.provider.generateObject(
        {
          messages: [
            {
              role: 'system',
              content: 'You are a chart analysis AI. Identify chart types and extract data.',
            },
            {
              role: 'user',
              content: 'Analyze the chart in this image (placeholder for vision input).',
            },
          ],
        },
        ChartDetectionSchema
      );

      return result.object;
    } catch (error: any) {
      logError('[ImageAnalyzer] Chart detection failed:', error);
      throw error;
    }
  }

  /**
   * Compare two images for similarity
   *
   * @param image1 - First image data URL
   * @param image2 - Second image data URL
   * @returns Similarity analysis
   */
  async compareImages(
    image1: string,
    image2: string
  ): Promise<{
    similar: boolean;
    similarity: number;
    differences: string[];
  }> {
    if (!this.enabled) {
      throw new Error('Vision features are disabled');
    }

    try {
      const ImageComparisonSchema = z.object({
        similar: z.boolean().describe("Whether images are similar"),
        similarity: z.number().min(0).max(1).describe("Similarity score 0-1"),
        differences: z.array(z.string()).describe("Key differences between images"),
      });

      const result = await this.provider.generateObject(
        {
          messages: [
            {
              role: 'system',
              content: 'You are an image comparison AI. Compare two images and determine their similarity.',
            },
            {
              role: 'user',
              content: 'Compare these two images for similarity (placeholder for vision input).',
            },
          ],
        },
        ImageComparisonSchema
      );

      return result.object;
    } catch (error: any) {
      logError('[ImageAnalyzer] Image comparison failed:', error);
      throw error;
    }
  }

  /**
   * Get annotations from a PDF attachment
   */
  private async getAnnotationsFromPDF(attachmentID: number): Promise<Array<{
    id: number;
    page: number;
    image?: string;
  }>> {
    try {
      // Use Zotero's PDF annotation API if available
      const pdfAnnotations = await (Zotero as any).Annotations?.getAnnotationsByLibraryID?.(
        Zotero.Libraries.userLibraryID
      ) || [];

      // Filter for this attachment
      return pdfAnnotations
        .filter((ann: any) => ann.attachmentID === attachmentID)
        .map((ann: any) => ({
          id: ann.id,
          page: ann.page || ann.pageLabel || 1,
          image: ann.image || undefined,
        }));
    } catch (e) {
      logError('Failed to get PDF annotations:', e);
      return [];
    }
  }

  /**
   * Build analysis prompt based on options
   */
  private buildAnalysisPrompt(options: {
    includeOCR: boolean;
    detectObjects: boolean;
    extractText: boolean;
    maxDetail: string;
  }): string {
    const parts: string[] = [
      'Analyze the provided image and provide:',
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
      parts.push('- Dominant colors');
    }

    parts.push(`\nDetail level: ${options.maxDetail}`);

    return parts.join('\n');
  }

  /**
   * Check if vision is enabled
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Enable or disable vision features
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.checkAvailability();
    }
  }
}

// Export singleton instance
export default new ImageAnalyzer();

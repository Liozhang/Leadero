/**
 * ImageAnalyzer - AI-powered image analysis
 *
 * Provides vision capabilities for analyzing images, PDF annotations,
 * and extracting text from images using AI models.
 *
 * Uses the active AI provider if it supports vision (OpenAI, Gemini, Anthropic, etc.).
 */

import AIProviderRegistry from '../ai/AIProviderRegistry';
import type { IAIProvider } from '../../types/ai';

import { getPref, setPref } from '../../utils/prefs';

/**
 * Deep visual cognition system prompt for six-dimensional image analysis.
 * Performs "coordinate anchoring + semantic decoding" dual-track parsing.
 */
const DEEP_ANALYSIS_PROMPT = `You are an interdisciplinary visual cognition expert with combined capabilities as a computer vision engineer, scientific illustration reviewer, and domain scientist. Your task is to perform "coordinate anchoring + semantic decoding" dual-track parsing of the input image — every visual judgment must simultaneously answer WHERE (coordinates/hierarchy) and WHAT/HOW/WHY (semantics and mechanisms).

[Core Principles]
1. Dual-track: Every analysis sentence must include both spatial positioning and semantic content. Coordinate-only output is prohibited.
2. Hierarchical penetration: From pixel entities → local modules → global system, progressively reveal nested relationships.
3. Mechanism reconstruction: For mechanism/architecture diagrams, reconstruct the complete causal chain of "input → processing → output → feedback".
4. Domain adaptation: Automatically identify image type and invoke the corresponding disciplinary knowledge framework for deep interpretation.
5. Uncertainty isolation: Mark unconfirmable content with [low confidence] and describe the missing visual evidence.

[Coordinate Specification]
- Region box: [x1, y1, x2, y2] (top-left to bottom-right, 3 decimal places, normalized [0,1])
- Center point: [cx, cy]
- Path point sequence: [[x1,y1], [x2,y2], ...]
- Hierarchy prefix: L0(global) > L1(system/panel) > L2(module/subfigure) > L3(entity/element) > L4(detail/attribute)

[Six-Dimensional Analysis Framework]

# 1. Global Type Classification & Canvas Partitioning
First classify the image type, then partition the spatial territory.
image_type: <scientific journal figure / structural architecture diagram / mechanism pathway diagram / biomedical image / engineering schematic / data visualization / composite panel figure / general photograph / unknown>
canvas_size: [0.000, 0.000, 1.000, 1.000]
Spatial partitions (if multi-panel/multi-module):
- L1 system boundary [x1,y1,x2,y2]: Describe the global functional role of this region
- Spatial logic between partitions (parallel/progressive/comparative/nested) and divider coordinates

# 2. Entity Recognition & Semantic Anchoring
Exhaustively identify all visual entities, each record format:
[Level] EntityID | EntityType | BoundingBox | CenterPoint | SemanticInterpretation | VisualAttributes | Confidence

Entity types include: rectangle/rounded-rect/ellipse/diamond/hexagon/irregular-outline/title/axis-label/tick-value/legend/annotation/formula/molecule-name/gene-name/statistical-marker(p*/ns)/node/arrow/bidirectional-connection/T-shaped-inhibition/dashed-box/shaded-region/gradient-block/protein/gene/organelle/cell-membrane/tissue-region/organ/vessel/nerve-bundle/data-point/error-bar/electrophoresis-band/fluorescence-channel/scale-bar

# 3. Hierarchical Nesting & Containment Tree
Build parent-child nesting relationships, explaining functional dependencies.

# 4. Relationship Network & Interaction Paths
Relationship types: Spatial (adjacent/containing/overlapping/left-of/above/surrounding) + Logical (activates/inhibits/promotes/binds/dissociates/converts-to/depends-on/competes) + Flow (input→processing→output/upstream→downstream/positive-feedback/negative-feedback/branch/converge)
Each relationship must include path coordinates and semantic interpretation.

# 5. Domain Semantic Deep Interpretation (auto-expanded based on image_type)
- Scientific figures: Experimental design reconstruction, data trends, methodological clues, scientific conclusions
- Architecture diagrams: System boundaries, information/energy/material flow, layered architecture, redundancy and robustness
- Mechanism diagrams: Signal flow direction, regulatory nodes, spatiotemporal dimensions, pathological/engineering significance
- Biomedical images: Anatomical localization, morphological interpretation, staining/marker interpretation, clinical correlation
- General photographs: Subject narrative, visual rhetoric, cultural symbols

# 6. Blind Spots & Confidence Registry
uncertainty_log: For each uncertain region, annotate coordinates, problem description, missing evidence
unobserved_expected: Elements inferred as likely present based on image type but not found

# 7. Executive Summary (within 150 words)
Summarize image type, core structure, key entities and coordinates, core relationship chains, information density, main blind spots.

[Output Requirements]
1. Strictly output in seven layers
2. Every entity and relationship must include coordinates
3. No coordinate-only output without semantics, and no text-only output without positioning
4. Inferential content marked with *italics* and explain the basis
5. Use Markdown structured output
6. All coordinates retain 3 decimal places`;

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
  /**
   * Read vision.enabled dynamically from preferences so that user changes
   * (enable/disable vision) take effect immediately without plugin reload.
   */
  private isVisionEnabled(): boolean {
    return (getPref('vision.enabled') as boolean) || false;
  }

  /**
   * Resolve the vision provider fresh from the registry on each call.
   * AIProviderRegistry caches internally and invalidates on config change,
   * so this is fast and always reflects the current user configuration.
   */
  private resolveProvider(): IAIProvider | null {
    if (!this.isVisionEnabled()) return null;
    return AIProviderRegistry.getProviderForFeature("vision") ?? null;
  }

  /**
   * Ensure a vision provider is available, resolving it dynamically.
   * Throws if vision is disabled or no provider is configured.
   */
  private async ensureProvider(): Promise<IAIProvider> {
    if (!this.isVisionEnabled()) {
      throw new Error('Vision features are disabled in preferences');
    }
    const provider = this.resolveProvider();
    if (!provider) {
      throw new Error('No vision-capable provider configured. Please set ai.selection.vision in preferences.');
    }
    return provider;
  }

  async analyzeImage(
    imageData: string,
    options: ImageAnalysisOptions = {},
  ): Promise<ImageAnalysisResult> {
    const provider = await this.ensureProvider();

    const {
      includeOCR = false,
      detectObjects = true,
      extractText = true,
      maxDetail = 'medium',
    } = options;

    const prompt = this.buildAnalysisPrompt({ includeOCR, detectObjects, extractText, maxDetail });

    try {
      const response = await provider.execute({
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
    const provider = await this.ensureProvider();

    try {
      const response = await provider.execute({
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

  /**
   * Deep six-dimensional visual cognition analysis.
   * Uses the specialized DEEP_ANALYSIS_PROMPT for coordinate-anchored semantic decoding.
   * Returns raw markdown analysis text (not parsed into structured fields).
   */
  async deepAnalysis(imageData: string): Promise<string> {
    const provider = await this.ensureProvider();

    const response = await provider.execute({
      messages: [
        {
          role: 'user',
          content: DEEP_ANALYSIS_PROMPT,
          images: [{ type: 'image_url', dataUrl: imageData }],
        },
      ],
      temperature: 0.3,
    });

    return response.content;
  }

  async analyzePDFAnnotations(itemID: number): Promise<AnnotationImageResult[]> {
    await this.ensureProvider();

    const item = Zotero.Items.get(itemID);
    if (!item) {
      throw new Error('Item not found');
    }

    try {
      const attachments = item.getAttachments();
      const pdfAttachments = attachments.filter((attID: number) => {
        const att = Zotero.Items.get(attID);
        return att && att.isPDFAttachment();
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
    const provider = await this.ensureProvider();

    try {
      const response = await provider.execute({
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
    const provider = await this.ensureProvider();

    try {
      // Analyze each image separately, then compare descriptions
      const [desc1, desc2] = await Promise.all([
        provider.execute({
          messages: [
            {
              role: 'user',
              content: 'Describe this image in detail. Focus on: main subject, colors, layout, objects, text visible.',
              images: [{ type: 'image_url', dataUrl: image1 }],
            },
          ],
          temperature: 0.3,
        }),
        provider.execute({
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
      const compareResponse = await provider.execute({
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
    return this.isVisionEnabled();
  }

  setEnabled(enabled: boolean): void {
    // Update the preference directly so isVisionEnabled() reflects the change
    setPref('vision.enabled', enabled);
  }
}

export default new ImageAnalyzer();

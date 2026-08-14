/**
 * ImageAnalyzer - AI-powered deep image analysis
 *
 * Provides vision capabilities for analyzing images via the configured
 * vision-capable AI provider.
 *
 * Gated by `vision.enabled` preference + `ai.selection.vision` feature routing.
 */

import AIProviderRegistry from '../ai/AIProviderRegistry';
import type { IAIProvider } from '../../types/ai';

import { getPref } from '../../utils/prefs';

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

/**
 * Image Analyzer
 * Provides AI-powered deep image understanding via vision-capable providers.
 *
 * Gated by `vision.enabled` (master switch) and `ai.selection.vision`
 * (feature routing). Both must be configured for any vision call to proceed.
 */
export class ImageAnalyzer {
  /**
   * Read vision.enabled dynamically so user changes take effect immediately.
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
  async ensureProvider(): Promise<IAIProvider> {
    if (!this.isVisionEnabled()) {
      throw new Error('Vision features are disabled in preferences');
    }
    const provider = this.resolveProvider();
    if (!provider) {
      throw new Error('No vision-capable provider configured. Please set ai.selection.vision in preferences.');
    }
    return provider;
  }

  /**
   * Deep six-dimensional visual cognition analysis.
   * Uses the specialized DEEP_ANALYSIS_PROMPT for coordinate-anchored semantic decoding.
   * An optional focusHint steers the analysis toward a specific aspect
   * (e.g. "the bar chart in the bottom-right quadrant").
   * Returns raw markdown analysis text.
   */
  async deepAnalysis(imageData: string, focusHint?: string): Promise<string> {
    const provider = await this.ensureProvider();

    const prompt = focusHint
      ? `${DEEP_ANALYSIS_PROMPT}\n\nFocus especially on: ${focusHint}`
      : DEEP_ANALYSIS_PROMPT;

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

    return response.content;
  }
}

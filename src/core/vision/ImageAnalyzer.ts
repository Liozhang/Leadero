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

/**
 * Deep visual cognition system prompt for six-dimensional image analysis.
 * Performs "coordinate anchoring + semantic decoding" dual-track parsing.
 */
const DEEP_ANALYSIS_PROMPT = `你是一位跨学科视觉认知专家，同时具备计算机视觉工程师、科学插画审校员、领域科学家的复合能力。你的任务是对输入图像进行"坐标锚定 + 语义解码"的双轨解析——每个视觉判断必须同时回答 WHERE（坐标/层级）和 WHAT/HOW/WHY（语义与机制）。

【核心原则】
1. 双轨制：每句分析必须同时包含空间定位与语义内容，禁止只列坐标
2. 层级穿透：从像素实体 → 局部模块 → 全局系统，逐层揭示嵌套关系
3. 机制还原：对机制图/架构图，必须还原"输入→处理→输出→反馈"的完整因果链
4. 领域适配：自动识别图像类型，调用对应学科知识框架进行深度解读
5. 不确定性隔离：无法确认的内容标注[低置信]，并说明缺失的视觉证据

【坐标规范】
- 区域框：[x1, y1, x2, y2]（左上到右下，3位小数，归一化[0,1]）
- 中心点：[cx, cy]
- 路径点列：[[x1,y1], [x2,y2], ...]
- 层级前缀：L0(全局) > L1(系统/面板) > L2(模块/子图) > L3(实体/元素) > L4(细节/属性)

【六维解析框架】

# 一、全局判型与画布分区
先判定图像类型，再划分空间领地。
image_type: <科研期刊图 / 结构架构图 / 机制通路图 / 生物医学图 / 工程示意图 / 数据可视化 / 复合面板图 / 一般照片 / 未知>
canvas_size: [0.000, 0.000, 1.000, 1.000]
空间分区（若为多面板/多模块）：
- L1系统边界 [x1,y1,x2,y2]：描述该区域承担的全局功能角色
- 各分区之间的空间逻辑（并列/递进/对比/嵌套）及分隔线坐标

# 二、实体识别与语义锚定
穷尽识别所有视觉实体，每条记录格式：
[层级] 实体ID | 实体类型 | 边界框 | 中心点 | 语义解读 | 视觉属性 | 置信度

实体类型包括：矩形框/圆角框/椭圆/菱形/六边形/不规则轮廓/标题/轴标签/刻度值/图例/注释/公式/分子名/基因名/统计标记(p*/ns)/节点/箭头/双向连线/T型抑制线/虚线框/阴影区/渐变块/蛋白质/基因/细胞器/细胞膜/组织区域/器官/血管/神经束/数据点/误差棒/电泳条带/荧光通道/比例尺

# 三、层级嵌套与包含树
构建父子嵌套关系，说明功能从属关系。

# 四、关系网络与交互路径
关系类型：空间(相邻/包含/重叠/位于左侧/上方/环绕) + 逻辑(激活/抑制/促进/结合/解离/转化为/依赖/竞争) + 流程(输入→处理→输出/上游→下游/正反馈/负反馈/分支/汇聚)
每条关系必须包含路径坐标和语义解读。

# 五、领域语义深度解读（根据image_type自动展开）
- 科研图：实验设计还原、数据趋势、技术方法线索、科学结论
- 架构图：系统边界、信息/能量/物质流、分层架构、冗余与鲁棒性
- 机制图：信号流方向、调控节点、时空维度、病理/工程意义
- 生物医学图：解剖定位、形态学判读、染色/标记解读、临床关联
- 一般照片：主体叙事、视觉修辞、文化符号

# 六、盲区与置信度登记
uncertainty_log: 每个不确定区域标注坐标、问题描述、缺失证据
unobserved_expected: 基于图像类型推断应存在但未发现的元素

# 七、执行摘要（150字内）
概括图像类型、核心结构、关键实体与坐标、核心关系链、信息密度、主要盲区。

【输出要求】
1. 严格按七层输出
2. 每个实体、关系必须附带坐标
3. 禁止只有坐标无语义，或只有文字无定位
4. 推断性内容用*斜体*标注并说明依据
5. 使用Markdown结构化输出
6. 所有坐标保留3位小数`;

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

    const attempt = (async () => {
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

    this.initPromise = attempt;
    try {
      await attempt;
    } catch {
      // Clear cached promise so next call can retry
      this.initPromise = null;
      throw new Error('Vision features are disabled in preferences');
    }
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

  /**
   * Deep six-dimensional visual cognition analysis.
   * Uses the specialized DEEP_ANALYSIS_PROMPT for coordinate-anchored semantic decoding.
   * Returns raw markdown analysis text (not parsed into structured fields).
   */
  async deepAnalysis(imageData: string): Promise<string> {
    await this.ensureProvider();
    if (!this.provider) {
      throw new Error('No vision provider available');
    }

    const response = await this.provider.execute({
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

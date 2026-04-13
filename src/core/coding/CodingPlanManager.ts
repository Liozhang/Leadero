/**
 * Coding Plan Manager - AI Coding Plan integration
 *
 * Supports structured coding plan generation from multiple AI providers:
 * - OpenAI (o1 series with reasoning)
 * - Anthropic Claude (with structured output)
 * - Google Gemini (with structured output)
 * - Z.ai Coding (dedicated coding API)
 * - Other OpenAI-compatible providers
 *
 * @module core/coding/CodingPlanManager
 */

import { z } from 'zod';
import AIProviderRegistry from '../ai/AIProviderRegistry';
import modelRouter from '../ai/ModelRouter';

import { getPref } from '../../utils/prefs';
import ConfigManager from '../../utils/config/ConfigManager';

export const CodingStepSchema = z.object({
  description: z.string().describe("Step description"),
  code: z.string().optional().describe("Code to implement (if ready)"),
  filePath: z.string().optional().describe("File path to modify"),
  reasoning: z.string().optional().describe("Why this step is needed"),
  dependencies: z.array(z.string()).optional().describe("Dependencies on other steps"),
  estimatedTime: z.number().optional().describe("Estimated time in minutes"),
});

export type CodingStep = z.infer<typeof CodingStepSchema>;

export const CodingPlanSchema = z.object({
  summary: z.string().describe("Brief summary of the plan"),
  approach: z.string().describe("High-level approach description"),
  steps: z.array(CodingStepSchema).describe("Implementation steps"),
  totalEstimatedTime: z.number().optional().describe("Total estimated time in minutes"),
  risks: z.array(z.string()).optional().describe("Potential risks or considerations"),
  alternatives: z.array(z.string()).optional().describe("Alternative approaches"),
});

export type CodingPlan = z.infer<typeof CodingPlanSchema>;

export interface CodingPlanOptions {
  provider?: string;  // AI provider to use
  model?: string;     // Model to use
  maxSteps?: number;  // Maximum number of steps
  includeCode?: boolean;  // Whether to include actual code in steps
  context?: {     // Additional context
    currentFile?: string;
    selectedCode?: string;
    taskDescription?: string;
  };
}

export interface CodingPlanResult {
  plan: CodingPlan;
  provider: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  duration: number;  // Generation time in ms
}

interface ProviderConfig {
  requiresSpecialAPI: boolean;
  supportsStructuredOutput: boolean;
  defaultModel: string;
  specialEndpoint?: string;
}

const PROVIDER_CONFIGS: Record<string, ProviderConfig> = {
  // OpenAI o1 - has built-in reasoning for coding plans
  openai: {
    requiresSpecialAPI: false,
    supportsStructuredOutput: true,
    defaultModel: 'o1-preview',  // Use o1 for reasoning
  },

  // Anthropic Claude - strong reasoning capabilities
  claude: {
    requiresSpecialAPI: false,
    supportsStructuredOutput: true,
    defaultModel: 'claude-sonnet-4-20250514',
  },

  anthropic: {
    requiresSpecialAPI: false,
    supportsStructuredOutput: true,
    defaultModel: 'claude-sonnet-4-20250514',
  },

  // Google Gemini - supports structured output
  gemini: {
    requiresSpecialAPI: false,
    supportsStructuredOutput: true,
    defaultModel: 'gemini-2.5-flash',  // Flash for faster responses
  },

  // Z.ai Coding - dedicated coding API
  zhipu: {
    requiresSpecialAPI: true,
    supportsStructuredOutput: true,
    defaultModel: 'glm-coding',
    specialEndpoint: 'https://open.bigmodel.cn/api/paas/v4/coding',
  },

  glmcoding: {
    requiresSpecialAPI: true,
    supportsStructuredOutput: true,
    defaultModel: 'glm-coding',
    specialEndpoint: 'https://open.bigmodel.cn/api/paas/v4/coding',
  },

  // DeepSeek - supports structured output
  deepseek: {
    requiresSpecialAPI: false,
    supportsStructuredOutput: true,
    defaultModel: 'deepseek-coder',
  },

  moonshot: {
    requiresSpecialAPI: false,
    supportsStructuredOutput: true,
    defaultModel: 'moonshot-coder',
  },
};

class CodingPlanManagerClass {
  private cache = new Map<string, CodingPlanResult>();
  private cacheTimeout = 5 * 60 * 1000; // 5 minutes

  /**
   * Generate a coding plan for the given task
   *
   * @param taskDescription - Description of the coding task
   * @param options - Generation options
   * @returns Coding plan with metadata
   */
  async generatePlan(
    taskDescription: string,
    options: CodingPlanOptions = {}
  ): Promise<CodingPlanResult> {
    const startTime = Date.now();

    const provider = options.provider || getPref('ai.provider') as string;
    const model = options.model || PROVIDER_CONFIGS[provider]?.defaultModel || 'gpt-4o';
    const providerConfig = PROVIDER_CONFIGS[provider] || PROVIDER_CONFIGS.openai;


    try {
      let plan: CodingPlan;
      let usage: any;

      if (providerConfig.requiresSpecialAPI) {
        // Use provider-specific API (e.g., GLM Coding)
        const result = await this.generateWithSpecialAPI(
          provider,
          taskDescription,
          options
        );
        plan = result.plan;
        usage = result.usage;
      } else {
        // Use standard generateObject with Vercel AI SDK
        const result = await this.generateWithStructuredOutput(
          provider,
          model,
          taskDescription,
          options
        );
        plan = result.plan;
        usage = result.usage;
      }

      const result: CodingPlanResult = {
        plan,
        provider,
        model,
        usage,
        duration: Date.now() - startTime,
      };

      const cacheKey = this.getCacheKey(taskDescription, options);
      this.cache.set(cacheKey, result);

      return result;

    } catch (error: any) {
      throw new Error(`Coding plan generation failed: ${error.message}`);
    }
  }

  private async generateWithSpecialAPI(
    provider: string,
    taskDescription: string,
    options: CodingPlanOptions
  ): Promise<{ plan: CodingPlan; usage: any }> {
    // Implementation for provider-specific APIs
    // For now, fall back to structured output


    const apiKey = await ConfigManager.getApiKey(provider);
    const baseUrl = await ConfigManager.getBaseUrl(provider);
    const model = options.model || PROVIDER_CONFIGS[provider]?.defaultModel;

    if (!apiKey) {
      throw new Error(`API key not configured for ${provider}`);
    }

    // For GLM Coding, use their specific endpoint
    if (provider === 'zhipu' || provider === 'glmcoding') {
      return await this.generateGLMCodingPlan(
        apiKey,
        baseUrl || 'https://open.bigmodel.cn/api/paas/v4/coding',
        model,
        taskDescription,
        options
      );
    }

    // Fallback to structured output for other providers
    return await this.generateWithStructuredOutput(
      provider,
      model || PROVIDER_CONFIGS[provider].defaultModel,
      taskDescription,
      options
    );
  }

  private async generateGLMCodingPlan(
    apiKey: string,
    endpoint: string,
    model: string,
    taskDescription: string,
    options: CodingPlanOptions
  ): Promise<{ plan: CodingPlan; usage: any }> {
    // This would call the GLM Coding API directly


    // For now, use structured output as fallback
    // In production, you'd make an HTTP request to the GLM Coding API
    return await this.generateWithStructuredOutput(
      'zhipu',
      model,
      taskDescription,
      options
    );
  }

  private async generateWithStructuredOutput(
    provider: string,
    model: string,
    taskDescription: string,
    options: CodingPlanOptions
  ): Promise<{ plan: CodingPlan; usage: any }> {
    // Use model router for feature-based provider resolution
    let aiProvider = modelRouter.resolve("plan.coding");
    if (!aiProvider) {
      // Fallback: try resolving by model ID
      aiProvider = AIProviderRegistry.getProviderForModel(model);
    }
    if (!aiProvider) {
      // Last resort: use active provider
      aiProvider = AIProviderRegistry.getActive();
    }

    if (!aiProvider) {
      throw new Error(`No AI provider available for coding plan generation`);
    }

    const prompt = this.buildPrompt(taskDescription, options);

    const result = await aiProvider.generateObject(
      { messages: [{ role: 'user', content: prompt }] },
      CodingPlanSchema
    );

    return {
      plan: result.object,
      usage: result.usage,
    };
  }

  private buildPrompt(taskDescription: string, options: CodingPlanOptions): string {
    let prompt = `You are an expert software architect. Create a detailed implementation plan for the following task:\n\n${taskDescription}\n\n`;

    if (options.context?.currentFile) {
      prompt += `Current file: ${options.context.currentFile}\n`;
    }

    if (options.context?.selectedCode) {
      prompt += `Selected code:\n\`\`\`\n${options.context.selectedCode}\n\`\`\`\n`;
    }

    prompt += `\nProvide a structured plan with:\n`;
    prompt += `- A clear approach\n`;
    prompt += `- Step-by-step implementation\n`;
    prompt += `- Dependencies between steps\n`;
    prompt += `- Estimated time for each step\n`;

    if (options.includeCode) {
      prompt += `- Actual code for each step\n`;
    }

    prompt += `- Potential risks and alternative approaches\n`;

    return prompt;
  }

  getCachedPlan(taskDescription: string, options: CodingPlanOptions = {}): CodingPlanResult | null {
    const cacheKey = this.getCacheKey(taskDescription, options);
    const cached = this.cache.get(cacheKey);

    if (cached && (Date.now() - cached.duration) < this.cacheTimeout) {
      return cached;
    }

    return null;
  }

  private getCacheKey(taskDescription: string, options: CodingPlanOptions): string {
    return `${taskDescription}:${JSON.stringify(options)}`;
  }

  clearCache(): void {
    this.cache.clear();
  }

  getSupportedProviders(): string[] {
    return Object.keys(PROVIDER_CONFIGS);
  }

  getProviderConfig(provider: string): ProviderConfig | undefined {
    return PROVIDER_CONFIGS[provider];
  }

  isProviderSupported(provider: string): boolean {
    return provider in PROVIDER_CONFIGS;
  }

  exportToMarkdown(plan: CodingPlan): string {
    let markdown = `# Coding Plan: ${plan.summary}\n\n`;
    markdown += `## Approach\n\n${plan.approach}\n\n`;
    markdown += `## Implementation Steps\n\n`;

    plan.steps.forEach((step, index) => {
      markdown += `### Step ${index + 1}: ${step.description}\n\n`;

      if (step.reasoning) {
        markdown += `**Reasoning:** ${step.reasoning}\n\n`;
      }

      if (step.filePath) {
        markdown += `**File:** \`${step.filePath}\`\n\n`;
      }

      if (step.dependencies && step.dependencies.length > 0) {
        markdown += `**Dependencies:** ${step.dependencies.join(', ')}\n\n`;
      }

      if (step.estimatedTime) {
        markdown += `**Estimated Time:** ${step.estimatedTime} min\n\n`;
      }

      if (step.code) {
        markdown += `**Code:**\n\`\`\`\n${step.code}\n\`\`\`\n\n`;
      }

      markdown += `---\n\n`;
    });

    if (plan.risks && plan.risks.length > 0) {
      markdown += `## Risks & Considerations\n\n`;
      plan.risks.forEach(risk => {
        markdown += `- ${risk}\n`;
      });
      markdown += `\n`;
    }

    if (plan.alternatives && plan.alternatives.length > 0) {
      markdown += `## Alternative Approaches\n\n`;
      plan.alternatives.forEach(alt => {
        markdown += `- ${alt}\n`;
      });
      markdown += `\n`;
    }

    return markdown;
  }

  exportToJSON(plan: CodingPlan): string {
    return JSON.stringify(plan, null, 2);
  }

  async parsePlan(input: string, format: 'json' | 'markdown' = 'json'): Promise<CodingPlan> {
    if (format === 'json') {
      return JSON.parse(input) as CodingPlan;
    }

    // For markdown, we'd need to parse it - for now, return a basic structure
    // In production, you might use an LLM to parse the markdown back into structured format
    throw new Error('Markdown parsing not yet implemented');
  }

  validatePlan(plan: unknown): { valid: boolean; errors: string[] } {
    try {
      CodingPlanSchema.parse(plan);
      return { valid: true, errors: [] };
    } catch (error: any) {
      const errors = error.errors?.map((e: any) => e.message) || [error.message];
      return { valid: false, errors };
    }
  }

  mergePlans(plans: CodingPlan[]): CodingPlan {
    if (plans.length === 0) {
      throw new Error('Cannot merge empty plans array');
    }

    if (plans.length === 1) {
      return plans[0];
    }

    const summaries = plans.map(p => p.summary);
    const mergedSummary = plans.length > 1
      ? `Merged plan from ${plans.length} sources`
      : plans[0].summary;

    const approaches = plans.map(p => p.approach);
    const mergedApproach = approaches.join('\n\n---\n\n');

    const allSteps = plans.flatMap(p => p.steps);

    const allRisks = [...new Set(plans.flatMap(p => p.risks || []))];
    const allAlternatives = [...new Set(plans.flatMap(p => p.alternatives || []))];

    const totalTime = plans.reduce((sum, p) => sum + (p.totalEstimatedTime || 0), 0);

    return {
      summary: mergedSummary,
      approach: mergedApproach,
      steps: allSteps,
      totalEstimatedTime: totalTime,
      risks: allRisks,
      alternatives: allAlternatives,
    };
  }

  comparePlans(plan1: CodingPlan, plan2: CodingPlan): {
    stepsDifference: number;
    timeDifference: number;
    similarities: string[];
  } {
    const stepsDifference = plan1.steps.length - plan2.steps.length;
    const timeDifference = (plan1.totalEstimatedTime || 0) - (plan2.totalEstimatedTime || 0);

    // Find similarities (common approaches)
    const similarities: string[] = [];

    if (plan1.steps[0]?.description === plan2.steps[0]?.description) {
      similarities.push('Both start with the same first step');
    }

    if (plan1.approach.toLowerCase().includes(plan2.approach.toLowerCase().substring(0, 20))) {
      similarities.push('Similar high-level approach');
    }

    return {
      stepsDifference,
      timeDifference,
      similarities,
    };
  }
}

const CodingPlanManager = new CodingPlanManagerClass();

export default CodingPlanManager;
export { CodingPlanManagerClass, PROVIDER_CONFIGS };

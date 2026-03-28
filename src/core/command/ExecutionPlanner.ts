/**
 * ExecutionPlanner - Streaming execution plan generator
 *
 * Uses streamObject to generate execution plans in real-time.
 * Provides progressive updates as the plan is being created.
 *
 * @module core/command/ExecutionPlanner
 */

import { z } from 'zod';
import { streamObject } from 'ai';
import AIProviderRegistry from '../ai/AIProviderRegistryV2';
import { log, logError } from '../../utils/logger';

/**
 * Single execution step
 */
export interface ExecutionStep {
  description: string;
  skill: string;
  arguments: Record<string, any>;
  estimatedTime: number; // in seconds
  dependencies?: string[]; // step IDs this depends on
}

/**
 * Complete execution plan
 */
export interface ExecutionPlan {
  planId: string;
  steps: ExecutionStep[];
  totalEstimatedTime: number;
  requiresConfirmation: boolean;
  reasoning: string;
  potentialRisks: string[];
  suggestedSkills: string[];
}

/**
 * Partial execution plan during streaming
 */
export interface PartialExecutionPlan {
  planId?: string;
  steps?: Partial<ExecutionStep>[];
  totalEstimatedTime?: number;
  requiresConfirmation?: boolean;
  reasoning?: string;
  potentialRisks?: string[];
  suggestedSkills?: string[];
}

/**
 * Zod schema for execution plan generation
 */
const ExecutionStepSchema = z.object({
  id: z.string().describe("Unique step identifier"),
  description: z.string().describe("What this step does"),
  skill: z.string().describe("Skill ID to use (e.g., 'search-items', 'export-notes')"),
  arguments: z.record(z.any()).describe("Arguments for the skill"),
  estimatedTime: z.number().describe("Estimated time in seconds"),
  dependencies: z.array(z.string()).optional().describe("Step IDs this depends on"),
});

const ExecutionPlanSchema = z.object({
  planId: z.string().describe("Unique plan identifier"),
  steps: z.array(ExecutionStepSchema).describe("Execution steps"),
  totalEstimatedTime: z.number().describe("Total estimated time in seconds"),
  requiresConfirmation: z.boolean().describe("Whether user confirmation is needed"),
  reasoning: z.string().describe("Explanation of the plan"),
  potentialRisks: z.array(z.string()).describe("Potential risks or issues"),
  suggestedSkills: z.array(z.string()).describe("Skills that will be used"),
});

/**
 * Execution planner options
 */
export interface PlannerOptions {
  maxSteps?: number;
  requireConfirmation?: boolean;
  timeout?: number; // in milliseconds
}

/**
 * Execution Planner
 * Generates structured execution plans using AI streaming
 */
export class ExecutionPlanner {
  private provider: any = null;

  constructor() {
    this.initialize();
  }

  /**
   * Initialize with AI provider
   */
  private initialize(): void {
    // Provider is obtained lazily in generatePlan() to avoid
    // accessing Zotero APIs at module load time
  }

  /**
   * Get the active AI provider (lazy initialization)
   */
  private getProvider(): any {
    this.provider = AIProviderRegistry.getActive();
    if (!this.provider) {
      throw new Error('AI provider not configured. Please set an AI provider in Claw settings.');
    }
    return this.provider;
  }

  /**
   * Generate execution plan with streaming updates
   *
   * @param userRequest - User's natural language request
   * @param context - Optional context (selected items, active collection, etc.)
   * @param options - Planning options
   * @param onUpdate - Callback for partial updates
   * @returns Complete execution plan
   */
  async generatePlan(
    userRequest: string,
    context?: {
      selectedItems?: number[];
      activeCollection?: number;
      availableSkills?: string[];
    },
    options: PlannerOptions = {},
    onUpdate?: (partial: PartialExecutionPlan) => void
  ): Promise<ExecutionPlan> {
    const provider = this.getProvider();

    const {
      maxSteps = 10,
      requireConfirmation = true,
      timeout = 30000,
    } = options;

    try {
      // Build context-aware prompt
      const contextPrompt = this.buildContextPrompt(context);

      // Create plan ID
      const planId = `plan-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // Use streamObject (note: this is a placeholder implementation)
      // In actual usage, we'd use the Vercel AI SDK's streamObject
      const result = await this.generatePlanInternal(
        provider,
        userRequest,
        contextPrompt,
        planId,
        maxSteps,
        requireConfirmation,
        onUpdate
      );

      return result;
    } catch (error: any) {
      logError('[ExecutionPlanner] Plan generation failed:', error);
      throw error;
    }
  }

  /**
   * Internal plan generation using generateObject
   * (placeholder for streamObject when available)
   */
  private async generatePlanInternal(
    provider: any,
    userRequest: string,
    contextPrompt: string,
    planId: string,
    maxSteps: number,
    requireConfirmation: boolean,
    onUpdate?: (partial: PartialExecutionPlan) => void
  ): Promise<ExecutionPlan> {
    // Simulate streaming updates with progress
    if (onUpdate) {
      setTimeout(() => {
        onUpdate({ planId, reasoning: 'Analyzing request...' });
      }, 100);

      setTimeout(() => {
        onUpdate({ planId, reasoning: 'Identifying required skills...' });
      }, 300);

      setTimeout(() => {
        onUpdate({
          planId,
          reasoning: 'Creating execution steps...',
          steps: [{ description: 'Searching for items...' }],
        });
      }, 500);
    }

    // Generate actual plan using generateObject
    const result = await provider.generateObject(
      {
        messages: [
          {
            role: 'system',
            content: this.getSystemPrompt(maxSteps, requireConfirmation),
          },
          {
            role: 'user',
            content: `${contextPrompt}\n\nUser request: "${userRequest}"`,
          },
        ],
      },
      ExecutionPlanSchema
    );

    // Override with our plan ID and normalize step format for ExecutionCoordinator
    const plan: ExecutionPlan = {
      ...result.object,
      planId,
      steps: result.object.steps.map((step: any, i: number) => ({
        id: step.id || String(i),
        description: step.description,
        skill: step.skill,
        arguments: step.arguments,
        estimatedTime: step.estimatedTime,
        dependencies: step.dependencies || [],
      })),
    };

    // Final update
    if (onUpdate) {
      onUpdate(plan);
    }

    return plan;
  }

  /**
   * Generate plan from template
   * For common operations with predefined templates
   */
  async generateFromTemplate(
    templateName: string,
    parameters: Record<string, any>
  ): Promise<ExecutionPlan> {
    const templates: Record<string, ExecutionPlan> = {
      'export-bibliography': {
        planId: `template-${Date.now()}`,
        steps: [
          {
            description: 'Get selected items',
            skill: 'get_selected_items',
            arguments: {},
            estimatedTime: 1,
          },
          {
            description: 'Generate bibliography',
            skill: 'export_bibliography',
            arguments: { format: parameters.format || 'apa' },
            estimatedTime: 5,
            dependencies: ['0'],
          },
        ],
        totalEstimatedTime: 6,
        requiresConfirmation: false,
        reasoning: 'Export selected items as bibliography',
        potentialRisks: [],
        suggestedSkills: ['export'],
      },
      'search-and-organize': {
        planId: `template-${Date.now()}`,
        steps: [
          {
            description: 'Search for items',
            skill: 'search_items',
            arguments: { query: parameters.query },
            estimatedTime: 3,
          },
          {
            description: 'Create collection',
            skill: 'create_collection',
            arguments: { name: parameters.collectionName },
            estimatedTime: 1,
          },
          {
            description: 'Add items to collection',
            skill: 'add_to_collection',
            arguments: {},
            estimatedTime: 2,
            dependencies: ['0', '1'],
          },
        ],
        totalEstimatedTime: 6,
        requiresConfirmation: true,
        reasoning: 'Search for items and organize into collection',
        potentialRisks: ['Collection might already exist'],
        suggestedSkills: ['search', 'organize'],
      },
      'duplicate-check': {
        planId: `template-${Date.now()}`,
        steps: [
          {
            description: 'Scan library for duplicates',
            skill: 'scan_duplicates',
            arguments: { threshold: parameters.threshold || 0.9 },
            estimatedTime: 30,
          },
          {
            description: 'Display duplicate results',
            skill: 'display_duplicates',
            arguments: {},
            estimatedTime: 1,
            dependencies: ['0'],
          },
        ],
        totalEstimatedTime: 31,
        requiresConfirmation: false,
        reasoning: 'Scan library for potential duplicate items',
        potentialRisks: ['May take time for large libraries'],
        suggestedSkills: ['duplicate'],
      },
    };

    const template = templates[templateName];
    if (!template) {
      throw new Error(`Template not found: ${templateName}`);
    }

    return { ...template, planId: `template-${Date.now()}` };
  }

  /**
   * Validate an execution plan
   */
  validatePlan(plan: ExecutionPlan): {
    valid: boolean;
    errors: string[];
    warnings: string[];
  } {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check required fields
    if (!plan.planId) errors.push('Missing plan ID');
    if (!plan.steps || plan.steps.length === 0) errors.push('No execution steps');

    // Validate each step
    plan.steps.forEach((step, index) => {
      if (!step.description) errors.push(`Step ${index}: Missing description`);
      if (!step.skill) errors.push(`Step ${index}: Missing skill`);
      if (step.estimatedTime < 0) errors.push(`Step ${index}: Invalid time estimate`);

      // Check dependencies
      if (step.dependencies) {
        step.dependencies.forEach(dep => {
          const depNum = parseInt(dep);
          if (isNaN(depNum) || depNum >= index) {
            warnings.push(`Step ${index}: Invalid dependency "${dep}"`);
          }
        });
      }
    });

    // Estimate total time
    const calculatedTotal = plan.steps.reduce((sum, step) => sum + step.estimatedTime, 0);
    if (Math.abs(calculatedTotal - plan.totalEstimatedTime) > 5) {
      warnings.push(`Total time estimate (${plan.totalEstimatedTime}s) differs from sum of steps (${calculatedTotal}s)`);
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Format plan as human-readable text
   */
  formatPlan(plan: ExecutionPlan): string {
    const lines: string[] = [];

    lines.push(`# Execution Plan: ${plan.planId}`);
    lines.push(`\n**Reasoning:** ${plan.reasoning}`);

    if (plan.potentialRisks.length > 0) {
      lines.push(`\n**Potential Risks:**`);
      plan.potentialRisks.forEach(risk => lines.push(`  - ${risk}`));
    }

    lines.push(`\n**Estimated Time:** ${plan.totalEstimatedTime} seconds`);
    lines.push(`\n**Steps:**`);

    plan.steps.forEach((step, index) => {
      lines.push(`\n${index + 1}. ${step.description}`);
      lines.push(`   Skill: ${step.skill}`);
      lines.push(`   Time: ${step.estimatedTime}s`);

      if (Object.keys(step.arguments).length > 0) {
        lines.push(`   Arguments: ${JSON.stringify(step.arguments)}`);
      }

      if (step.dependencies && step.dependencies.length > 0) {
        lines.push(`   Depends on: ${step.dependencies.join(', ')}`);
      }
    });

    if (plan.suggestedSkills.length > 0) {
      lines.push(`\n**Suggested Skills:** ${plan.suggestedSkills.join(', ')}`);
    }

    if (plan.requiresConfirmation) {
      lines.push(`\n⚠️ This plan requires confirmation before execution.`);
    }

    return lines.join('\n');
  }

  /**
   * Get system prompt for plan generation
   */
  private getSystemPrompt(maxSteps: number, requireConfirmation: boolean): string {
    return `You are an execution planner for Zotero Claw, an AI assistant for Zotero reference manager.

Your job is to break down user requests into clear, executable steps.

**Available Skills:**
- search_items: Search for items in the library
- get_item: Get details of specific items
- export_bibliography: Export items in various formats
- create_collection: Create a new collection
- add_to_collection: Add items to a collection
- create_note: Create a new note
- scan_duplicates: Scan for duplicate items
- summarize: Summarize items or notes

**Planning Guidelines:**
- Break down complex requests into 2-5 clear steps
- Estimate realistic time for each step
- Identify dependencies between steps
- Flag operations that modify data as requiring confirmation
- Consider potential risks (large operations, irreversible changes)

**Output Format:**
Provide a structured plan with:
- Clear description of what each step does
- Which skill to use
- Required arguments
- Estimated time (1-30 seconds per step)
- Dependencies between steps
- Whether confirmation is needed
- Potential risks to warn about`;
  }

  /**
   * Build context information for the prompt
   */
  private buildContextPrompt(context?: {
    selectedItems?: number[];
    activeCollection?: number;
    availableSkills?: string[];
  }): string {
    const parts: string[] = ['Current context:'];

    if (context?.selectedItems && context.selectedItems.length > 0) {
      parts.push(`- User has ${context.selectedItems.length} items selected`);
    }

    if (context?.activeCollection) {
      parts.push(`- Active collection ID: ${context.activeCollection}`);
    }

    if (context?.availableSkills) {
      parts.push(`- Available skills: ${context.availableSkills.join(', ')}`);
    }

    return parts.join('\n');
  }
}

// Export singleton instance
export default new ExecutionPlanner();

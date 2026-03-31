/**
 * Command Mode Engine
 *
 * Orchestrates the command execution pipeline:
 * IntentAnalyzer → ExecutionPlanner → ExecutionCoordinator
 *
 * @module core/command/CommandModeEngine
 */

import IntentAnalyzer from './IntentAnalyzer';
import executionPlanner from './ExecutionPlanner';
import executionCoordinator from './ExecutionCoordinator';
import { log, logError } from '../../utils/logger';
import type { ExecutionPlan } from './ExecutionPlanner';
import type { ExecutionProgress, ExecutionStep } from './ExecutionCoordinator';

export interface CommandResult {
  success: boolean;
  content: string;
  plan?: ExecutionPlan;
  progress?: ExecutionProgress;
  error?: string;
}

export class CommandModeEngine {
  private analyzer = IntentAnalyzer;
  private planner = executionPlanner;
  private coordinator = executionCoordinator;
  private activePlanId: string | null = null;

  /**
   * Process a natural language command through the full pipeline
   */
  async processCommand(
    userInput: string,
    context?: {
      selectedItems?: number[];
      activeCollection?: number;
    },
  ): Promise<CommandResult> {
    try {
      // 1. Analyze intent
      log(`[CommandModeEngine] Analyzing intent: "${userInput}"`);
      const intent = await this.analyzer.analyzeIntent(userInput, context);

      // 2. Generate execution plan
      log(`[CommandModeEngine] Generating plan for: ${intent.intentType}`);
      const plan = await this.planner.generatePlan(userInput, {
        selectedItems: context?.selectedItems,
        activeCollection: context?.activeCollection,
      });

      // 3. Adapt plan format for ExecutionCoordinator
      const adaptedPlan = this.adaptPlan(plan);

      // 4. Execute the plan
      log(`[CommandModeEngine] Executing plan with ${adaptedPlan.steps.length} steps`);
      this.activePlanId = adaptedPlan.id;
      const progress = await this.coordinator.executePlan(adaptedPlan, {
        onProgress: (p) =>
          log(`[CommandModeEngine] Progress: ${p.currentStep}/${p.totalSteps}`),
        onError: (e, stepId) => {
          logError(`[CommandModeEngine] Step ${stepId} failed:`, e);
          return true; // continue on error
        },
      });

      // 5. Format result
      this.activePlanId = null;
      return this.formatResult(progress, plan);
    } catch (error: any) {
      this.activePlanId = null;
      logError('[CommandModeEngine] Command processing failed:', error);
      return {
        success: false,
        content: '',
        error: error.message || String(error),
      };
    }
  }

  /**
   * Cancel the currently running plan
   */
  cancelExecution(): void {
    if (this.activePlanId) {
      this.coordinator.cancelPlan(this.activePlanId);
      log(`[CommandModeEngine] Cancelled plan: ${this.activePlanId}`);
      this.activePlanId = null;
    } else {
      log('[CommandModeEngine] No active plan to cancel');
    }
  }

  /**
   * Adapt ExecutionPlanner's plan format to ExecutionCoordinator's format
   *
   * Planner uses: arguments, dependencies
   * Coordinator uses: params, dependsOn
   */
  private adaptPlan(plan: ExecutionPlan): {
    id: string;
    title: string;
    description: string;
    steps: ExecutionStep[];
    estimatedTime: number;
  } {
    return {
      id: plan.planId,
      title: plan.reasoning || 'Command execution',
      description: plan.potentialRisks?.join(', ') || '',
      steps: plan.steps.map((step: any, i: number) => ({
        id: step.id || String(i),
        description: step.description,
        skill: step.skill,
        params: step.params || step.arguments || {},
        dependsOn: step.dependsOn || step.dependencies || [],
        timeout: (step.estimatedTime || 30) * 1000,
      })),
      estimatedTime: plan.totalEstimatedTime || 30,
    };
  }

  /**
   * Format execution progress into a readable result
   */
  private formatResult(
    progress: ExecutionProgress,
    plan: ExecutionPlan,
  ): CommandResult {
    const results: string[] = [];

    for (const [, result] of progress.results) {
      if (typeof result === 'string') {
        results.push(result);
      } else if (result?.data) {
        if (typeof result.data === 'string') {
          results.push(result.data);
        } else {
          try {
            results.push(JSON.stringify(result.data));
          } catch {
            results.push('[Object]');
          }
        }
      }
    }

    if (progress.errors.length > 0) {
      const errorSummary = progress.errors
        .map((e) => `- ${e.stepId}: ${e.error}`)
        .join('\n');
      return {
        success: false,
        content: results.join('\n'),
        plan,
        progress,
        error: `${progress.errors.length} step(s) failed:\n${errorSummary}`,
      };
    }

    return {
      success: progress.status === 'completed',
      content: results.join('\n') || 'Plan executed successfully (no output)',
      plan,
      progress,
    };
  }
}

export default new CommandModeEngine();

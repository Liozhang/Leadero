/**
 * Execution Coordinator with ProgressQueue Support
 *
 * Coordinates execution of multi-step plans with progress tracking
 */

import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
  cleanupQueue,
  formatDuration,
} from "../../utils/progressQueue";

import SkillManager from '../skill/SkillManager';

export interface ExecutionStep {
  id: string;
  description: string;
  skill: string;
  params: Record<string, any>;
  dependsOn: string[];
  timeout?: number;
}

export interface ExecutionPlan {
  id: string;
  title: string;
  description: string;
  steps: ExecutionStep[];
  estimatedTime: number;
}

export enum ExecutionStatus {
  PENDING = "pending",
  RUNNING = "running",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
}

export interface ExecutionProgress {
  planId: string;
  status: ExecutionStatus;
  currentStep: number;
  totalSteps: number;
  currentStepId?: string;
  startTime: number;
  elapsed: number;
  results: Map<string, any>;
  errors: Array<{
    stepId: string;
    error: string;
  }>;
  queueId?: string;
}

export interface ProgressCallbacks {
  onProgress?: (progress: ExecutionProgress) => void;
  onStepStart?: (step: ExecutionStep) => void;
  onStepComplete?: (step: ExecutionStep, result: any) => void;
  onError?: (error: Error, stepId: string) => boolean;
}

export class ExecutionCoordinator {
  private static instance: ExecutionCoordinator;
  private activePlans: Map<string, ExecutionProgress> = new Map();
  private config = {
    maxConcurrentSteps: 3,
    defaultTimeout: 30000,
    retryOnFailure: true,
    maxRetries: 2,
  };

  private constructor() {}

  static getInstance(): ExecutionCoordinator {
    if (!this.instance) {
      this.instance = new ExecutionCoordinator();
    }
    return this.instance;
  }

  async executePlan(
    plan: ExecutionPlan,
    callbacks?: ProgressCallbacks
  ): Promise<ExecutionProgress> {
    const planId = plan.id;
    const queueId = createProgressQueue(
      plan.title,
      plan.steps.length,
      "chrome://zotero/skin/16/universal/process.svg"
    );

    const progress: ExecutionProgress = {
      planId,
      status: ExecutionStatus.RUNNING,
      currentStep: 0,
      totalSteps: plan.steps.length,
      startTime: Date.now(),
      elapsed: 0,
      results: new Map(),
      errors: [],
      queueId,
    };

    this.activePlans.set(planId, progress);

    try {

      const DAG = this.buildDependencyGraph(plan.steps);
      const executed = new Set<string>();

      let lastExecutedSize = -1;
      while (executed.size < plan.steps.length) {
        const readySteps = this.getReadySteps(plan.steps, executed, DAG);

        if (readySteps.length === 0 && executed.size < plan.steps.length) {
          // No progress made — either circular dep or all remaining steps failed
          if (executed.size === lastExecutedSize) {
            throw new Error("Circular dependency detected or all remaining steps failed");
          }
          break;
        }

        lastExecutedSize = executed.size;

        // Execute steps with concurrency limit, tracking results individually
        const stepPromises = readySteps
          .slice(0, this.config.maxConcurrentSteps)
          .map(async (step) => {
            try {
              await this.executeStep(step, progress, callbacks);
              executed.add(step.id);
            } catch (error: any) {
              // Record error but mark as executed so dependent steps can be skipped
              executed.add(step.id);
              // Check if caller wants to continue on error
              if (callbacks?.onError) {
                const shouldContinue = callbacks.onError(error, step.id);
                if (!shouldContinue) {
                  throw error; // re-throw to abort plan
                }
              }
              // Continue on error — step already recorded in progress.errors by executeStep
            }
          });

        await Promise.all(stepPromises);

        progress.elapsed = Date.now() - progress.startTime;
        updateProgress(
          queueId,
          executed.size,
          `Step ${executed.size}/${plan.steps.length} completed`
        );

        if (callbacks?.onProgress) {
          callbacks.onProgress(progress);
        }
      }

      if (progress.errors.length > 0) {
        progress.status = ExecutionStatus.FAILED;
        failQueue(queueId, `${progress.errors.length} steps failed`);
      } else {
        progress.status = ExecutionStatus.COMPLETED;
        const duration = formatDuration(progress.elapsed);
        completeQueue(queueId, `Completed in ${duration}`);
      }

    } catch (error: any) {
      progress.status = ExecutionStatus.FAILED;
      progress.errors.push({
        stepId: progress.currentStepId || "unknown",
        error: error.message,
      });
      failQueue(queueId, error.message);

      if (callbacks?.onError) {
        const shouldContinue = callbacks.onError(error, progress.currentStepId || "");
        if (!shouldContinue) {
          progress.status = ExecutionStatus.CANCELLED;
        }
      }
    }

    return progress;
  }

  private async executeStep(
    step: ExecutionStep,
    progress: ExecutionProgress,
    callbacks?: ProgressCallbacks
  ): Promise<void> {
    progress.currentStep++;
    progress.currentStepId = step.id;

    const startTime = Date.now();

    if (callbacks?.onStepStart) {
      callbacks.onStepStart(step);
    }

    try {
      // Simulate step execution (replace with actual skill execution)
      const result = await this.executeSkill(step);

      progress.results.set(step.id, result);

      const duration = Date.now() - startTime;

      if (callbacks?.onStepComplete) {
        callbacks.onStepComplete(step, result);
      }
    } catch (error: any) {
      progress.errors.push({
        stepId: step.id,
        error: error.message,
      });
      throw error; // Let caller (executePlan loop) decide whether to continue
    }
  }

  private async executeSkill(step: ExecutionStep): Promise<any> {
    const result = await SkillManager.executeToolCall({
      id: step.id,
      type: 'function',
      function: {
        name: step.skill,
        arguments: JSON.stringify(step.params),
      },
    });

    if (!result.success) {
      throw new Error(result.error || `Skill ${step.skill} failed`);
    }

    return {
      stepId: step.id,
      success: true,
      data: result.data,
    };
  }

  private buildDependencyGraph(steps: ExecutionStep[]): Map<string, Set<string>> {
    const graph = new Map<string, Set<string>>();

    for (const step of steps) {
      graph.set(step.id, new Set(step.dependsOn));
    }

    return graph;
  }

  private getReadySteps(
    steps: ExecutionStep[],
    executed: Set<string>,
    DAG: Map<string, Set<string>>
  ): ExecutionStep[] {
    return steps.filter((step) => {
      if (executed.has(step.id)) return false;

      const dependencies = DAG.get(step.id) || new Set();
      return Array.from(dependencies).every((dep) => executed.has(dep));
    });
  }

  cancelPlan(planId: string): void {
    const progress = this.activePlans.get(planId);
    if (progress && progress.status === ExecutionStatus.RUNNING) {
      progress.status = ExecutionStatus.CANCELLED;
      if (progress.queueId) {
        cleanupQueue(progress.queueId);
      }
    }
  }

  getProgress(planId: string): ExecutionProgress | undefined {
    return this.activePlans.get(planId);
  }

  getActivePlans(): Map<string, ExecutionProgress> {
    return new Map(this.activePlans);
  }

  cleanup(): void {
    const now = Date.now();
    const maxAge = 5 * 60 * 1000; // 5 minutes

    for (const [planId, progress] of this.activePlans) {
      if (
        progress.status === ExecutionStatus.COMPLETED ||
        progress.status === ExecutionStatus.FAILED ||
        progress.status === ExecutionStatus.CANCELLED
      ) {
        if (now - progress.startTime > maxAge) {
          this.activePlans.delete(planId);
          if (progress.queueId) {
            cleanupQueue(progress.queueId);
          }
        }
      }
    }
  }
}

export default ExecutionCoordinator.getInstance();

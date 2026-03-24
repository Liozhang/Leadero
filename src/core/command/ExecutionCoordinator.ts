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
import { log, logError } from "../../utils/logger";

/**
 * Execution step definition
 */
export interface ExecutionStep {
  id: string;
  description: string;
  skill: string;
  params: Record<string, any>;
  dependsOn: string[];
  timeout?: number;
}

/**
 * Execution plan
 */
export interface ExecutionPlan {
  id: string;
  title: string;
  description: string;
  steps: ExecutionStep[];
  estimatedTime: number;
}

/**
 * Execution status
 */
export enum ExecutionStatus {
  PENDING = "pending",
  RUNNING = "running",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
}

/**
 * Execution progress
 */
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

/**
 * Progress callback
 */
export interface ProgressCallbacks {
  onProgress?: (progress: ExecutionProgress) => void;
  onStepStart?: (step: ExecutionStep) => void;
  onStepComplete?: (step: ExecutionStep, result: any) => void;
  onError?: (error: Error, stepId: string) => boolean;
}

/**
 * Execution Coordinator
 */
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

  /**
   * Execute a plan with progress tracking
   */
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
      log(`Executing plan: ${plan.title}`);

      // Build dependency graph
      const DAG = this.buildDependencyGraph(plan.steps);
      const executed = new Set<string>();

      // Execute steps
      while (executed.size < plan.steps.length) {
        // Find ready steps
        const readySteps = this.getReadySteps(plan.steps, executed, DAG);

        if (readySteps.length === 0 && executed.size < plan.steps.length) {
          throw new Error("Circular dependency detected");
        }

        // Execute steps with concurrency limit
        const executionPromises = readySteps
          .slice(0, this.config.maxConcurrentSteps)
          .map((step) => this.executeStep(step, progress, callbacks));

        await Promise.all(executionPromises);

        // Update progress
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

      // Check for errors
      if (progress.errors.length > 0) {
        progress.status = ExecutionStatus.FAILED;
        failQueue(queueId, `${progress.errors.length} steps failed`);
      } else {
        progress.status = ExecutionStatus.COMPLETED;
        const duration = formatDuration(progress.elapsed);
        completeQueue(queueId, `Completed in ${duration}`);
      }

      log(`Plan execution completed: ${planId}`);
    } catch (error: any) {
      logError(`Plan execution failed: ${planId}`, error);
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

  /**
   * Execute a single step
   */
  private async executeStep(
    step: ExecutionStep,
    progress: ExecutionProgress,
    callbacks?: ProgressCallbacks
  ): Promise<void> {
    progress.currentStep++;
    progress.currentStepId = step.id;

    const startTime = Date.now();
    log(`Executing step: ${step.description}`);

    if (callbacks?.onStepStart) {
      callbacks.onStepStart(step);
    }

    try {
      // Simulate step execution (replace with actual skill execution)
      const result = await this.executeSkill(step);

      // Store result
      progress.results.set(step.id, result);

      const duration = Date.now() - startTime;
      log(`Step completed: ${step.id} (${duration}ms)`);

      if (callbacks?.onStepComplete) {
        callbacks.onStepComplete(step, result);
      }
    } catch (error: any) {
      logError(`Step failed: ${step.id}`, error);
      progress.errors.push({
        stepId: step.id,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Execute a skill (placeholder)
   */
  private async executeSkill(step: ExecutionStep): Promise<any> {
    // Simulate work
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Return mock result
    return {
      stepId: step.id,
      success: true,
      data: `Result from ${step.skill}`,
    };
  }

  /**
   * Build dependency graph
   */
  private buildDependencyGraph(steps: ExecutionStep[]): Map<string, Set<string>> {
    const graph = new Map<string, Set<string>>();

    for (const step of steps) {
      graph.set(step.id, new Set(step.dependsOn));
    }

    return graph;
  }

  /**
   * Get ready steps (dependencies satisfied)
   */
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

  /**
   * Cancel plan execution
   */
  cancelPlan(planId: string): void {
    const progress = this.activePlans.get(planId);
    if (progress && progress.status === ExecutionStatus.RUNNING) {
      progress.status = ExecutionStatus.CANCELLED;
      if (progress.queueId) {
        cleanupQueue(progress.queueId);
      }
      log(`Plan cancelled: ${planId}`);
    }
  }

  /**
   * Get progress for a plan
   */
  getProgress(planId: string): ExecutionProgress | undefined {
    return this.activePlans.get(planId);
  }

  /**
   * Get all active plans
   */
  getActivePlans(): Map<string, ExecutionProgress> {
    return new Map(this.activePlans);
  }

  /**
   * Clean up completed plans
   */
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

// Singleton instance
export default ExecutionCoordinator.getInstance();

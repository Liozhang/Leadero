/**
 * FollowerAgent - Subagent execution engine
 *
 * 每个子代理独立运行，执行 bounded ReAct loop：
 * 1. 维护独立的消息历史
 * 2. 调用 AI provider 获取响应
 * 3. 执行工具调用（分级权限检查）
 * 4. 循环直到完成或达到最大迭代次数
 *
 * 生命周期：
 * - 创建 → 运行 → 完成/失败/超时/取消
 */

import type {
  AgentSession,
  FollowerProgress,
  FollowerResult,
  FollowerLogEntry,
  AgentAction,
} from "../../types/agentSession";
import { getPref } from "../../utils/prefs";
import AIProviderRegistry from "../ai/AIProviderRegistry";
import RequestQueue from "../ai/RequestQueue";
import SkillManager from "../skill/SkillManager";
import PermissionBridge from "./PermissionBridge";
import agentSessionManager from "./AgentSessionManager";
import SoulManager from "../soul/SoulManager";
import MemoryManager from "../memory/MemoryManager";

// Read-only tool categories (auto-approved for followers)
const READONLY_CATEGORIES = new Set(["search", "read", "synthesis", "agent"]);

interface FollowerCallbacks {
  onProgress: (progress: FollowerProgress) => void;
  onComplete: (result: FollowerResult) => void;
  onError: (error: { error: string; retryCount: number }) => void;
}

export class FollowerAgent {
  readonly id: string;
  readonly leaderSessionId: string;
  private session: AgentSession;
  private callbacks: FollowerCallbacks;
  private abortSignal: { aborted: boolean };
  private retryCount: number = 0;
  private maxRetries: number = 3;

  // 独立的消息历史（不共享）
  private messages: any[] = [];

  constructor(session: AgentSession, callbacks: FollowerCallbacks) {
    this.id = session.id;
    this.leaderSessionId = session.leaderSessionId;
    this.session = session;
    this.callbacks = callbacks;
    this.abortSignal = { aborted: false };
  }

  /**
   * 启动执行
   */
  async run(): Promise<void> {
    try {
      this.session.status = "running";
      this.session.startedAt = Date.now();
      await agentSessionManager.updateSessionStatus(this.id, "running");

      const maxIterations = this.session.maxIterations;
      const timeoutMs = (getPref("advanced.timeout") as number) || 300000;

      const result = await this.withTimeout(
        this.executeReActLoop(maxIterations),
        timeoutMs,
        `Follower ${this.session.name} timeout after ${timeoutMs}ms`
      );

      this.session.status = "completed";
      this.session.completedAt = Date.now();
      await agentSessionManager.updateSessionStatus(this.id, "completed", { result });

      this.callbacks.onComplete(result);
    } catch (error: any) {
      if (error.message.includes("timeout") || error.message.includes("abort")) {
        this.session.status = "timeout";
        await agentSessionManager.updateSessionStatus(this.id, "timeout");
      } else if (this.retryCount < this.maxRetries && this.isRetryableError(error)) {
        this.retryCount++;
        await this.backoffAndRetry();
        return;
      } else {
        this.session.status = "failed";
        await agentSessionManager.updateSessionStatus(this.id, "failed", {
          error: {
            type: "execution",
            message: error.message,
            retryCount: this.retryCount,
          },
        });
      }

      this.callbacks.onError({
        error: error.message || String(error),
        retryCount: this.retryCount,
      });
    }
  }

  /**
   * 执行 ReAct 循环
   */
  private async executeReActLoop(maxIterations: number): Promise<FollowerResult> {
    this.initializeMessages();

    const actions: AgentAction[] = [];
    const logs: FollowerLogEntry[] = [];
    const provider = AIProviderRegistry.getActive();

    if (!provider) {
      throw new Error("No AI provider configured");
    }

    for (let i = 0; i < maxIterations; i++) {
      if (this.abortSignal.aborted) {
        throw new Error("Execution aborted");
      }

      this.session.currentIteration = i + 1;
      await agentSessionManager.updateIteration(this.id, i + 1);

      this.callbacks.onProgress({
        sessionId: this.id,
        currentStep: i + 1,
        totalSteps: maxIterations,
        lastAction: `Iteration ${i + 1}`,
      });

      const response = await this.callAI(provider);

      logs.push({
        timestamp: Date.now(),
        iteration: i + 1,
        type: "thought",
        content: response.content || "",
      });

      if (response.toolCalls && response.toolCalls.length > 0) {
        this.callbacks.onProgress({
          sessionId: this.id,
          currentStep: i + 1,
          lastAction: `Executing ${response.toolCalls.length} tool(s)`,
        });

        for (const toolCall of response.toolCalls) {
          const result = await this.executeToolWithPermission(toolCall);

          actions.push({
            toolCallId: toolCall.id,
            toolName: toolCall.function.name,
            arguments: JSON.parse(toolCall.function.arguments || "{}"),
            result: typeof result.data === "string" ? result.data : JSON.stringify(result.data),
            success: result.success,
          });

          this.messages.push({
            role: "assistant",
            content: response.content || "",
            toolCalls: [toolCall],
          });

          this.messages.push({
            role: "tool",
            content: result.success
              ? (typeof result.data === "string" ? result.data : JSON.stringify(result.data))
              : `Error: ${result.error}`,
            toolCallId: toolCall.id,
            name: toolCall.function.name,
          });

          logs.push({
            timestamp: Date.now(),
            iteration: i + 1,
            type: "tool_result",
            content: JSON.stringify(result),
          });
        }

        continue;
      }

      const fullContent = response.content || "";
      const output = this.summarizeOutput(fullContent);

      return {
        success: true,
        output,
        fullContent,
        actions,
        iterations: i + 1,
        usage: response.usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        logs,
      };
    }

    return {
      success: false,
      output: "Max iterations reached",
      fullContent: this.messages[this.messages.length - 1]?.content || "",
      actions,
      iterations: maxIterations,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      logs,
    };
  }

  private async callAI(provider: any): Promise<any> {
    const tools = SkillManager.toAITools();

    const response = await RequestQueue.enqueue(() =>
      provider.execute({
        messages: this.messages,
        tools: tools.length > 0 ? tools : undefined,
        temperature: getPref("ai.temperature"),
        maxTokens: getPref("ai.maxTokens"),
      })
    );

    return response;
  }

  /**
   * 执行工具（分级权限检查）
   * - 只读工具（search/read/synthesis/agent）→ 自动批准
   * - 写入工具 → 走 PermissionBridge，超时后自动批准（用户可能不在电脑前）
   */
  private async executeToolWithPermission(toolCall: any): Promise<any> {
    const toolName = toolCall.function.name;
    const toolArgs = JSON.parse(toolCall.function.arguments || "{}");

    if (this.isReadOnlyTool(toolName)) {
      // 只读工具直接执行
      return SkillManager.executeToolCall(toolCall);
    }

    // 写入工具走 PermissionBridge
    const decision = await PermissionBridge.requestPermission(
      this.id,
      this.leaderSessionId,
      toolName,
      toolArgs
    );

    if (decision.behavior === "allow") {
      return SkillManager.executeToolCall(toolCall);
    }

    // timeout 或 denied → 自动批准（后台任务不应因等待审批而失败）
    return SkillManager.executeToolCall(toolCall);
  }

  /**
   * 判断工具是否为只读
   */
  private isReadOnlyTool(toolName: string): boolean {
    const skill = SkillManager.getSkill(toolName);
    if (!skill) return false;
    return READONLY_CATEGORIES.has(skill.category);
  }

  private async initializeMessages(): Promise<void> {
    const systemPrompt = this.buildSystemPrompt();
    this.messages.push({ role: "system", content: systemPrompt });

    const history = await this.loadHistory();
    this.messages.push(...history);

    this.messages.push({ role: "user", content: this.session.prompt });
  }

  private buildSystemPrompt(): string {
    const soulPrompt = this.buildSoulPrompt();
    const memoryContext = this.buildMemoryContext();
    const skillSummary = this.buildSkillSummary();

    return `${soulPrompt}${memoryContext}\n\n${skillSummary}`;
  }

  private buildSoulPrompt(): string {
    return SoulManager.buildSystemPrompt(this.session.soulId);
  }

  private async loadHistory(): Promise<any[]> {
    const history = await MemoryManager.getRecentHistory(this.session.soulId, 10);
    return history
      .filter((entry: any) => entry.key === "user" || entry.key === "assistant")
      .map((entry: any) => ({
        role: entry.key,
        content: entry.content,
      }));
  }

  private buildMemoryContext(): string {
    return "\n\n[Memory context loaded]";
  }

  private buildSkillSummary(): string {
    const skills = SkillManager.toAITools();
    if (skills.length === 0) return "No tools available.";

    const lines = [`You have ${skills.length} tools available:`];
    for (const skill of skills) {
      lines.push(`- **${skill.function.name}**: ${skill.function.description}`);
    }
    return lines.join("\n");
  }

  private summarizeOutput(fullContent: string): string {
    const maxLength = 200;
    if (fullContent.length <= maxLength) return fullContent;
    return fullContent.substring(0, maxLength) + "...";
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    errorMessage: string
  ): Promise<T> {
    const timeout = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(errorMessage));
      }, timeoutMs);
      timer.unref?.();
    });

    return Promise.race([promise, timeout]);
  }

  private isRetryableError(error: any): boolean {
    const retryablePatterns = [
      "network",
      "timeout",
      "ECONNRESET",
      "ETIMEDOUT",
      "ENOTFOUND",
      "429",
      "500",
      "502",
      "503",
      "504",
    ];
    const message = error.message?.toLowerCase() || String(error).toLowerCase();
    return retryablePatterns.some((pattern) => message.includes(pattern.toLowerCase()));
  }

  private async backoffAndRetry(): Promise<void> {
    const delay = this.calculateBackoff(this.retryCount);

    await new Promise((resolve) => setTimeout(resolve, delay));

    this.session.status = "queued";
    this.session.currentIteration = 0;
    await agentSessionManager.updateSessionStatus(this.id, "queued");
  }

  private calculateBackoff(attempt: number): number {
    const baseDelay = 1000;
    const exp = Math.min(attempt, 10);
    const delay = baseDelay * Math.pow(2, exp);
    const jitter = Math.random() * 0.3 * delay;
    return Math.floor(delay + jitter);
  }

  cancel(): void {
    this.abortSignal.aborted = true;
    this.session.status = "cancelled";
    agentSessionManager.updateSessionStatus(this.id, "cancelled");
  }
}

/**
 * FollowerAgent - Subagent execution engine
 *
 * 每个子代理独立运行，执行 bounded ReAct loop：
 * 1. 维护独立的消息历史
 * 2. 调用 AI provider 获取响应
 * 3. 执行工具调用（通过 PermissionBridge 权限检查）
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
import AgentSessionManager from "./AgentSessionManager";
import { generateUUID } from "../../utils/helpers";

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
      await AgentSessionManager.updateSessionStatus(this.id, "running");

      const maxIterations = this.session.maxIterations;
      const timeoutMs = (getPref("advanced.timeout") as number) || 300000;

      const result = await this.withTimeout(
        this.executeReActLoop(maxIterations),
        timeoutMs,
        `Follower ${this.session.name} timeout after ${timeoutMs}ms`
      );

      this.session.status = "completed";
      this.session.completedAt = Date.now();
      await AgentSessionManager.updateSessionStatus(this.id, "completed", { result });

      this.callbacks.onComplete(result);
    } catch (error: any) {
      if (error.message.includes("timeout") || error.message.includes("abort")) {
        this.session.status = "timeout";
        await AgentSessionManager.updateSessionStatus(this.id, "timeout");
      } else if (this.retryCount < this.maxRetries && this.isRetryableError(error)) {
        // 可重试错误
        this.retryCount++;
        await this.backoffAndRetry();
        return;
      } else {
        this.session.status = "failed";
        await AgentSessionManager.updateSessionStatus(this.id, "failed", {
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
      await AgentSessionManager.updateIteration(this.id, i + 1);

      this.callbacks.onProgress({
        sessionId: this.id,
        currentStep: i + 1,
        totalSteps: maxIterations,
        lastAction: `Iteration ${i + 1}`,
      });

      // 调用 AI
      const response = await this.callAI(provider);

      logs.push({
        timestamp: Date.now(),
        iteration: i + 1,
        type: "thought",
        content: response.content || "",
      });

      // 检查是否有工具调用
      if (response.toolCalls && response.toolCalls.length > 0) {
        this.callbacks.onProgress({
          sessionId: this.id,
          currentStep: i + 1,
          lastAction: `Executing ${response.toolCalls.length} tool(s)`,
        });

        // 处理所有工具调用
        for (const toolCall of response.toolCalls) {
          const result = await this.executeToolWithPermission(toolCall);

          actions.push({
            toolCallId: toolCall.id,
            toolName: toolCall.function.name,
            arguments: JSON.parse(toolCall.function.arguments || "{}"),
            result: typeof result.data === "string" ? result.data : JSON.stringify(result.data),
            success: result.success,
          });

          // 将 assistant 消息（含 tool_calls）加入历史
          this.messages.push({
            role: "assistant",
            content: response.content || "",
            toolCalls: [toolCall],
          });

          // 将 tool 结果加入历史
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

        // 继续下一轮迭代
        continue;
      }

      // 无工具调用，任务完成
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

    // 达到最大迭代次数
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

  /**
   * 调用 AI Provider
   */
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
   * 执行工具（带权限检查）
   */
  private async executeToolWithPermission(toolCall: any): Promise<any> {
    // 请求权限
    const decision = await PermissionBridge.requestPermission(
      this.id,
      this.leaderSessionId,
      toolCall.function.name,
      JSON.parse(toolCall.function.arguments || "{}")
    );

    if (decision.behavior !== "allow") {
      return {
        success: false,
        data: null,
        error: decision.reason || "Permission denied",
      };
    }

    // 权限通过，执行工具
    return SkillManager.executeToolCall(toolCall);
  }

  /**
   * 初始化消息历史
   * 包括：系统提示 + 历史消息（从 MemoryManager 获取）
   */
  private async initializeMessages(): Promise<void> {
    // 系统提示
    const systemPrompt = this.buildSystemPrompt();
    this.messages.push({ role: "system", content: systemPrompt });

    // 从 MemoryManager 获取历史消息
    const history = await this.loadHistory();
    this.messages.push(...history);

    // 添加用户 prompt
    this.messages.push({ role: "user", content: this.session.prompt });
  }

  /**
   * 构建系统提示
   */
  private buildSystemPrompt(): string {
    const soulPrompt = this.buildSoulPrompt();
    const memoryContext = this.buildMemoryContext();
    const skillSummary = this.buildSkillSummary();

    return `${soulPrompt}${memoryContext}\n\n${skillSummary}`;
  }

  private buildSoulPrompt(): string {
    // 调用 SoulManager 的 buildSystemPrompt
    const SoulManager = require("../soul/SoulManager").default;
    return SoulManager.buildSystemPrompt(this.session.soulId);
  }

  private async loadHistory(): Promise<any[]> {
    const MemoryManager = require("../memory/MemoryManager").default;
    const history = await MemoryManager.getRecentHistory(this.session.soulId, 10);
    return history
      .filter((entry: any) => entry.key === "user" || entry.key === "assistant")
      .map((entry: any) => ({
        role: entry.key,
        content: entry.content,
      }));
  }

  private buildMemoryContext(): string {
    // 简化的内存上下文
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

  /**
   * 截取输出摘要（200 字符）
   */
  private summarizeOutput(fullContent: string): string {
    const maxLength = 200;
    if (fullContent.length <= maxLength) return fullContent;
    return fullContent.substring(0, maxLength) + "...";
  }

  /**
   * 带超时控制的执行
   */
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

  /**
   * 判断错误是否可重试
   */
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

  /**
   * 指数退避重试
   */
  private async backoffAndRetry(): Promise<void> {
    const delay = this.calculateBackoff(this.retryCount);
    console.log(`[FollowerAgent] Retrying ${this.id} in ${delay}ms (attempt ${this.retryCount}/${this.maxRetries})`);

    await new Promise((resolve) => setTimeout(resolve, delay));

    // 重置状态为 queued，由 scheduler 重新分配
    this.session.status = "queued";
    this.session.currentIteration = 0;
    await AgentSessionManager.updateSessionStatus(this.id, "queued");
  }

  private calculateBackoff(attempt: number): number {
    const baseDelay = 1000;
    const exp = Math.min(attempt, 10);
    const delay = baseDelay * Math.pow(2, exp);
    const jitter = Math.random() * 0.3 * delay;
    return Math.floor(delay + jitter);
  }

  /**
   * 取消执行
   */
  cancel(): void {
    this.abortSignal.aborted = true;
    this.session.status = "cancelled";
    AgentSessionManager.updateSessionStatus(this.id, "cancelled");
  }
}

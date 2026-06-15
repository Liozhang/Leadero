/**
 * AI Mock Responses — 旅程测试专用预设响应。
 *
 * 扩展基础 ai-response-mock.ts，添加旅程测试专用的多步骤响应序列。
 */

import { enableAIMock, disableAIMock, type MockScenario } from "../../helpers/ai-response-mock";

// ── 多步骤响应序列 ──

export interface StepResponse {
  step: number;
  scenario: string;
  overrides?: Partial<MockScenario>;
}

let currentStep = 0;
let sequence: StepResponse[] = [];

export function setResponseSequence(steps: StepResponse[]): void {
  currentStep = 0;
  sequence = steps;
  applyCurrentStep();
}

export function advanceResponseStep(): void {
  currentStep++;
  if (currentStep < sequence.length) {
    applyCurrentStep();
  } else {
    disableAIMock();
  }
}

function applyCurrentStep(): void {
  const step = sequence[currentStep];
  if (step) {
    enableAIMock(step.scenario as any, step.overrides);
  }
}

export function resetResponseSequence(): void {
  currentStep = 0;
  sequence = [];
  disableAIMock();
}

// ── 预定义序列 ──

export const ONBOARDING_SEQUENCE: StepResponse[] = [
  { step: 0, scenario: "chat_simple" },
  { step: 1, scenario: "chat_simple", overrides: { content: "配置已保存，准备就绪。" } },
];

export const RESEARCH_SEQUENCE: StepResponse[] = [
  { step: 0, scenario: "agent_single_tool" },
  { step: 1, scenario: "agent_single_tool", overrides: {
    toolCalls: [{
      id: "tc-annotate", type: "function" as const,
      function: { name: "extractAnnotations", arguments: JSON.stringify({ itemId: 1 }) },
    }],
  }},
  { step: 2, scenario: "agent_final_summary" },
];

export const DEEP_RESEARCH_SEQUENCE: StepResponse[] = [
  { step: 0, scenario: "agent_multi_tool" },
  { step: 1, scenario: "agent_single_tool", overrides: {
    toolCalls: [{
      id: "tc-get", type: "function" as const,
      function: { name: "getItem", arguments: JSON.stringify({ itemId: 1 }) },
    }],
  }},
  { step: 2, scenario: "agent_single_tool", overrides: {
    toolCalls: [{
      id: "tc-explain", type: "function" as const,
      function: { name: "explainText", arguments: JSON.stringify({ text: "attention" }) },
    }],
  }},
  { step: 3, scenario: "agent_final_summary", overrides: {
    content: "经过深入分析，以下是综合结论：Transformer 架构通过自注意力机制...",
  }},
];

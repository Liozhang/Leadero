// src/core/protocol/MarkdownPipelineParser.ts

import type { PipelineStep } from "./types";
import { getString } from "../../utils/locale";

const STEP_LINE_REGEX = /^\s*(\d+)\.\s+(.+)$/;
const PROTOCOL_REF_REGEX = /@protocol\[([a-zA-Z0-9_-]+)\]/;
const PARAMS_BLOCK_REGEX = /\{([^}]+)\}/;
const SUB_STEP_REGEX = /^\s+-\s+(.+)$/;

export interface ParsedPipeline {
  name: string;
  steps: Omit<PipelineStep, "id">[];
  notes: string[];
}

export function parseMarkdownToSteps(
  markdown: string,
  _pipelineId: string,
): PipelineStep[] {
  const parsed = parseMarkdown(markdown);
  return parsed.steps.map((s, idx) => ({
    id: `step_parsed_${idx}_${Math.random().toString(36).slice(2, 8)}`,
    ...s,
  }));
}

export function parseMarkdown(markdown: string): ParsedPipeline {
  const lines = markdown.split("\n");
  let name = "";
  let currentSection: "unknown" | "steps" | "notes" = "unknown";
  const steps: Array<Omit<PipelineStep, "id">> = [];
  const notes: string[] = [];
  let currentStep: Omit<PipelineStep, "id"> | null = null;

  for (const line of lines) {
    const h1Match = /^#\s+(.+)$/.exec(line);
    if (h1Match) {
      name = h1Match[1].trim();
      continue;
    }

    const h2Match = /^##\s+(.+)$/.exec(line);
    if (h2Match) {
      const sectionTitle = h2Match[1].trim().toLowerCase();
      if (
        sectionTitle.includes("步骤") ||
        sectionTitle.includes("步驟") ||
        sectionTitle.includes("step")
      ) {
        currentSection = "steps";
      } else if (
        sectionTitle.includes("备注") ||
        sectionTitle.includes("備註") ||
        sectionTitle.includes("note")
      ) {
        currentSection = "notes";
        if (currentStep) {
          steps.push(currentStep);
          currentStep = null;
        }
      } else {
        currentSection = "unknown";
        if (currentStep) {
          steps.push(currentStep);
          currentStep = null;
        }
      }
      continue;
    }

    if (currentSection === "steps") {
      const stepMatch = STEP_LINE_REGEX.exec(line);
      if (stepMatch) {
        if (currentStep) steps.push(currentStep);
        const order = parseInt(stepMatch[1], 10);
        const rest = stepMatch[2];
        currentStep = parseStepLine(order, rest);
        continue;
      }
      const subMatch = SUB_STEP_REGEX.exec(line);
      if (subMatch && currentStep) {
        currentStep.rawText += `\n  - ${subMatch[1]}`;
        continue;
      }
    }

    if (currentSection === "notes" && line.trim()) {
      notes.push(line.trim().replace(/^-\s+/, ""));
    }
  }

  if (currentStep) steps.push(currentStep);

  return { name, steps, notes };
}

function parseStepLine(order: number, text: string): Omit<PipelineStep, "id"> {
  const protocolMatch = PROTOCOL_REF_REGEX.exec(text);
  const paramsMatch = PARAMS_BLOCK_REGEX.exec(text);
  const protocolId = protocolMatch ? protocolMatch[1] : undefined;

  let rawText = text;
  if (protocolMatch) {
    rawText = rawText.replace(PROTOCOL_REF_REGEX, `[${protocolId}]`).trim();
  }
  if (paramsMatch) {
    rawText = rawText.replace(PARAMS_BLOCK_REGEX, "").trim();
  }

  let parametersOverride: Record<string, any> | undefined;
  if (paramsMatch) {
    parametersOverride = parseParamsBlock(paramsMatch[1]);
  }

  return {
    order,
    protocolId,
    rawText,
    parametersOverride,
  };
}

function parseParamsBlock(block: string): Record<string, any> {
  const result: Record<string, any> = {};
  const pairs = block
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const pair of pairs) {
    const colonIdx = pair.indexOf(":");
    if (colonIdx === -1) continue;
    const key = pair.slice(0, colonIdx).trim();
    let value: any = pair.slice(colonIdx + 1).trim();
    if (/^-?\d+$/.test(value)) value = parseInt(value, 10);
    else if (/^-?\d+\.\d+$/.test(value)) value = parseFloat(value);
    result[key] = value;
  }
  return result;
}

export function serializeStepsToMarkdown(
  name: string,
  steps: PipelineStep[],
  notes?: string[],
): string {
  const lines: string[] = [];
  lines.push(`# ${name}`);
  lines.push("");
  lines.push(`## ${getString("pipeline-default-pipeline-steps-heading")}`);
  for (const step of steps) {
    let line = `${step.order}. ${step.rawText}`;
    if (step.protocolId) {
      // Remove [protocolId] from rawText if present (idempotent)
      const textWithoutProtocolRef = step.rawText
        .replace(`[${step.protocolId}]`, "")
        .trim();
      line =
        `${step.order}. ${textWithoutProtocolRef} @protocol[${step.protocolId}]`
          .replace(/\s+/g, " ")
          .trim();
    }
    if (
      step.parametersOverride &&
      Object.keys(step.parametersOverride).length > 0
    ) {
      const paramsStr = Object.entries(step.parametersOverride)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      line += ` {${paramsStr}}`;
    }
    lines.push(line);
  }
  if (notes && notes.length > 0) {
    lines.push("");
    lines.push(`## ${getString("pipeline-default-pipeline-notes-heading")}`);
    for (const note of notes) {
      lines.push(`- ${note}`);
    }
  }
  return lines.join("\n");
}

export function validateMarkdown(markdown: string): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = parseMarkdown(markdown);

  if (!parsed.name) {
    warnings.push("缺少 # 标题（Pipeline 名称）");
  }
  if (parsed.steps.length === 0) {
    warnings.push("没有解析到任何步骤（需要 ## 步骤 + 编号列表）");
  }

  for (let i = 0; i < parsed.steps.length; i++) {
    if (parsed.steps[i].order !== i + 1) {
      warnings.push(
        `步骤 ${parsed.steps[i].order} 编号不连续（应为 ${i + 1}）`,
      );
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

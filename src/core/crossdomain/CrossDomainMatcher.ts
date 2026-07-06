/**
 * CrossDomainMatcher — Searches for isomorphic solutions in other domains
 * based on the abstracted concept tags from the user's problem.
 *
 * Uses the concept isomorphism map + LLM to find structurally similar
 * methods from different domains.
 */

import { CrossDomainCandidate, ReasoningStep } from '../../types/crossdomain';
import { ConceptIsomorphism, CONCEPT_ISOMORPHISMS, findIsomorphisms } from './conceptMap';

export interface MatchingResult {
  candidates: CrossDomainCandidate[];
  reasoningChain: ReasoningStep[];
}

export class CrossDomainMatcher {
  private conceptMapContext: string;

  constructor() {
    const entries: string[] = [];
    for (const iso of CONCEPT_ISOMORPHISMS) {
      entries.push(`[${iso.concept}] ${iso.description}`);
      for (const d of iso.domains.slice(0, 4)) {
        entries.push(`  -> ${d.domain}/${d.name}: ${d.properties.slice(0, 3).join(', ')}`);
      }
    }
    this.conceptMapContext = entries.join('\n');
  }

  buildSystemPrompt(): string {
    return `你是一个跨领域结构同构发现专家。你的任务是根据用户问题的概念标签，在其他领域中寻找结构同构的解法。

## 跨领域概念映射表

${this.conceptMapContext}

## 任务

给定一组概念标签，找到 2-5 个来自不同领域的候选方法。每个候选方法必须满足：
1. 与用户问题存在结构同构（不仅仅是表面相似）
2. 来自与用户领域不同的领域
3. 有可解释的迁移路径

## 输出格式

输出 JSON 数组：
[
  {
    "id": "candidate-1",
    "name": "方法名",
    "sourceDomain": "源领域",
    "coreIdea": "核心思想（50-100字）",
    "isomorphismScore": 0.0-1.0,
    "isomorphismReasoning": "为什么结构同构的论证",
    "migrationFeasibility": {
      "score": 1-5,
      "implementationPath": "迁移实现路径",
      "constraints": [
        {"name": "约束名", "compatible": true/false, "note": "说明"}
      ],
      "risks": ["风险1", "风险2"]
    },
    "references": [
      {"title": "参考文献标题", "url": "可选链接", "summary": "摘要"}
    ]
  }
]

同时输出推理链：
{
  "reasoningChain": [
    {"from": "用户概念A", "to": "领域X概念B", "relation": "同构", "explanation": "...", "hop": 1},
    ...
  ]
}`;
  }

  buildUserMessage(abstraction: {
    problemStatement: string;
    conceptTags: string[];
    structureType: string;
    constraints: Array<{ name: string; value: string; type: string }>;
  }): string {
    return `## 问题抽象结果

**结构化问题陈述**: ${abstraction.problemStatement}

**概念标签**: ${abstraction.conceptTags.join(', ')}

**结构类型**: ${abstraction.structureType}

**约束条件**:
${abstraction.constraints.map(c => `- ${c.name} (${c.type}): ${c.value}`).join('\n') || '无'}

请基于以上抽象结果，搜索跨领域同构候选方法。`;
  }

  findRelevantIsomorphisms(tags: string[]): ConceptIsomorphism[] {
    return findIsomorphisms(tags);
  }
}

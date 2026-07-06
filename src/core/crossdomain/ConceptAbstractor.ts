/**
 * ConceptAbstractor — Abstracts a user's technical problem into structured
 * concept tags and structural type.
 *
 * Uses LLM (via AgentEngine) to map the problem description to abstract
 * concept labels, guided by the cross-domain concept isomorphism map.
 */

import { ConceptAbstraction } from '../../types/crossdomain';
import { CONCEPT_ISOMORPHISMS } from './conceptMap';

export class ConceptAbstractor {
  private conceptMapContext: string;

  constructor() {
    // Build condensed concept map context for prompt injection
    this.conceptMapContext = CONCEPT_ISOMORPHISMS.map(iso => {
      const domainSummary = iso.domains
        .slice(0, 6)
        .map(d => `${d.domain}: ${d.name} (${d.properties.slice(0, 3).join(', ')})`)
        .join('; ');
      return `${iso.concept} -> ${domainSummary}`;
    }).join('\n');
  }

  /**
   * Abstract a problem description into structured concept tags.
   * TODO: Replace with AgentEngine.execute() call when available.
   */
  abstract(
    problemDescription: string,
    hints?: { domain?: string; constraints?: string[]; goal?: string }
  ): ConceptAbstraction {
    // Placeholder: AgentEngine integration will replace this
    return {
      problemStatement: '',
      conceptTags: [],
      structureType: 'custom',
      constraints: [],
    };
  }

  buildSystemPrompt(): string {
    return `你是一个跨领域结构分析专家。你的任务是将用户的技术问题抽象为结构概念标签。

## 跨领域概念映射参考

${this.conceptMapContext}

## 你的任务

1. 理解用户描述的技术问题
2. 将其抽象为结构层面的概念标签（参考上表中的概念）
3. 识别问题的结构类型（优化/分类/检测/预测/压缩/分割/自定义）
4. 识别隐含的约束条件（硬约束 vs 软约束）
5. 输出结构化的问题表征

## 输出格式

输出 JSON：
{
  "problemStatement": "问题的结构化重述",
  "conceptTags": ["tag1", "tag2", ...],
  "structureType": "optimization|classification|detection|prediction|compression|segmentation|custom",
  "constraints": [
    {"name": "约束名", "value": "约束描述", "type": "hard|soft"}
  ]
}`;
  }

  buildUserMessage(
    problemDescription: string,
    hints?: { domain?: string; constraints?: string[]; goal?: string }
  ): string {
    let msg = `## 用户问题\n\n${problemDescription}`;
    if (hints?.domain) msg += `\n\n## 所属领域\n${hints.domain}`;
    if (hints?.constraints?.length) msg += `\n\n## 已知约束\n${hints.constraints.map(c => `- ${c}`).join('\n')}`;
    if (hints?.goal) msg += `\n\n## 目标\n${hints.goal}`;
    return msg;
  }
}

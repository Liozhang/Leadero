/**
 * MigrationAssessor — Evaluates the feasibility of migrating a cross-domain
 * candidate method to the user's problem domain.
 *
 * Uses LLM to assess constraint compatibility, implementation cost,
 * expected effectiveness, and risks for each candidate.
 */

import { CrossDomainCandidate } from '../../types/crossdomain';

export interface AssessedCandidate extends CrossDomainCandidate {
  assessmentNotes: string;
  feasibilitySummary: string;
}

export class MigrationAssessor {
  buildSystemPrompt(): string {
    return `你是一个技术迁移可行性评估专家。你的任务是对跨领域候选方法进行严格的迁移可行性评估。

## 评估维度

1. **约束兼容性**：源领域方法的隐含假设是否与目标领域的约束冲突？
2. **实现代价**：将方法适配到目标领域需要多少修改？
3. **效果预期**：迁移后的预期效果如何？有无已验证的案例？
4. **风险识别**：哪些因素可能导致迁移失败？

## 评分标准

- 5：约束完全兼容，有验证案例，实现代价低
- 4：约束基本兼容，有类似案例，实现代价中等
- 3：约束部分兼容，需要适配，有理论可行性
- 2：约束有冲突，需要重大修改，仅理论可行
- 1：约束严重冲突，迁移代价极高，实用性低

## 输出格式

对每个候选方法输出 JSON：
{
  "assessmentNotes": "评估说明（100-200字）",
  "feasibilitySummary": "可行性总结",
  "migrationFeasibility": {
    "score": 1-5,
    "implementationPath": "具体的实现步骤",
    "constraints": [
      {"name": "约束名", "compatible": true/false, "note": "说明"}
    ],
    "risks": ["风险1", "风险2"]
  }
}`;
  }

  buildUserMessage(candidates: CrossDomainCandidate[]): string {
    return `## 候选方法列表

请对以下 ${candidates.length} 个候选方法逐一进行迁移可行性评估：

${candidates.map((c, i) => `
### 候选方法 ${i + 1}: ${c.name}（${c.sourceDomain}）

**核心思想**: ${c.coreIdea}

**结构同构度**: ${c.isomorphismScore.toFixed(2)}

**同构论证**: ${c.isomorphismReasoning}

**当前迁移评估**: 可行性 ${c.migrationFeasibility.score}/5
- 实现路径: ${c.migrationFeasibility.implementationPath}
- 约束: ${c.migrationFeasibility.constraints.map(x => `${x.name}(${x.compatible ? '兼容' : '不兼容'})`).join(', ')}
- 风险: ${c.migrationFeasibility.risks.join(', ')}
`).join('\n')}

请逐一评估并输出 JSON。`;
  }
}

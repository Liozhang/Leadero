/**
 * ReportGenerator — Aggregates analysis results into a structured report.
 *
 * Combines ConceptAbstraction, CrossDomainCandidate list, and ReasoningStep
 * chain into a single CrossDomainReport with a human-readable summary.
 */

import { CrossDomainReport, ConceptAbstraction, CrossDomainCandidate, ReasoningStep } from '../../types/crossdomain';

export interface AssessedCandidate extends CrossDomainCandidate {
  assessmentNotes: string;
  feasibilitySummary: string;
}

export class ReportGenerator {
  generate(
    sessionId: string,
    abstraction: ConceptAbstraction,
    candidates: CrossDomainCandidate[],
    reasoningChain: ReasoningStep[]
  ): CrossDomainReport {
    return {
      id: `report-${sessionId}-${Date.now()}`,
      sessionId,
      problemStructure: {
        abstractDescription: abstraction.problemStatement,
        conceptTags: abstraction.conceptTags,
        structureType: abstraction.structureType,
        constraints: abstraction.constraints,
      },
      candidates: candidates.map(c => ({ ...c, savedAsEntity: false })),
      reasoningChain,
      generatedAt: Date.now(),
    };
  }

  /**
   * Generate a human-readable summary of the report for system messages
   * and discussion context injection.
   */
  generateSummary(report: CrossDomainReport): string {
    const lines: string[] = [
      `## 跨领域分析报告`,
      ``,
      `### 问题结构`,
      report.problemStructure.abstractDescription,
      ``,
      `**概念标签**: ${report.problemStructure.conceptTags.join(', ')}`,
      `**结构类型**: ${report.problemStructure.structureType}`,
      ``,
      `### 跨领域候选方法（${report.candidates.length} 个）`,
      ``,
    ];

    for (const c of report.candidates) {
      lines.push(`#### ${c.name}（${c.sourceDomain}）`);
      lines.push(`**同构度**: ${'⭐'.repeat(Math.round(c.isomorphismScore * 5))} (${c.isomorphismScore.toFixed(2)})`);
      lines.push(`**核心思想**: ${c.coreIdea}`);
      lines.push(`**迁移可行性**: ${'⭐'.repeat(c.migrationFeasibility.score)} (${c.migrationFeasibility.score}/5)`);
      lines.push(`**实现路径**: ${c.migrationFeasibility.implementationPath}`);
      if (c.migrationFeasibility.risks.length) {
        lines.push(`**风险**: ${c.migrationFeasibility.risks.join('; ')}`);
      }
      lines.push(``);
    }

    if (report.reasoningChain.length) {
      lines.push(`### 推理链`);
      for (const step of report.reasoningChain) {
        lines.push(`${step.from} ->[${step.relation}]-> ${step.to}（跳数: ${step.hop}）`);
      }
    }

    return lines.join('\n');
  }
}

/**
 * Static tag mapping for agent capabilities.
 * Returns 2-3 representative keywords per agent, separated by ' · '.
 */

const TAGS_ZH: Record<string, string> = {
  'reader-copilot': '阅读 · 标注 · PDF',
  'synthesis-agent': '跨文 · 搜索 · 引用',
  'digest-agent': '标注 · 聚类 · 笔记',
  'organization-master': '组织 · 批量 · 标签',
  'peer-reviewer': '审稿 · 评分 · 引用',
  'writing-coach': '写作 · 翻译 · 导出',
  'rebuttal-strategist': '回复 · 搜索 · 论证',
  'translation-bridge': '翻译 · 网页 · 导出',
  'lab-senior': '推荐 · 分析 · 生存',
  'devils-advocate': '反驳 · 评估 · 缺口',
  'design-advisor': '设计 · Estimand · 审计',
};

const TAGS_EN: Record<string, string> = {
  'reader-copilot': 'Reading · Annotations · PDF',
  'synthesis-agent': 'Cross-Paper · Search · Citations',
  'digest-agent': 'Annotations · Clustering · Notes',
  'organization-master': 'Organize · Batch · Tags',
  'peer-reviewer': 'Review · Scoring · Citations',
  'writing-coach': 'Writing · Translation · Export',
  'rebuttal-strategist': 'Rebuttal · Search · Argument',
  'translation-bridge': 'Translation · Web · Export',
  'lab-senior': 'Recommend · Analysis · Survival',
  'devils-advocate': 'Critique · Evaluation · Gaps',
  'design-advisor': 'Design · Estimand · Audit',
};

export function getSoulTags(agentId: string): string | null {
  const lang = navigator.language || '';
  const isZh = lang.startsWith('zh');
  const map = isZh ? TAGS_ZH : TAGS_EN;
  return map[agentId] ?? null;
}

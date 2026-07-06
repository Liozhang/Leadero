/**
 * Cross-domain concept isomorphism map.
 *
 * Each entry describes a fundamental structural concept and its isomorphic
 * instances across multiple domains. Used as reference in LLM system prompts
 * to guide cross-domain association.
 */

export interface ConceptIsomorphism {
  concept: string;
  description: string;
  properties: string[];
  domains: Array<{
    domain: string;
    name: string;
    properties: string[];
    keyDifference?: string;
  }>;
}

export const CONCEPT_ISOMORPHISMS: ConceptIsomorphism[] = [
  {
    concept: 'tokenization',
    description: '对连续/结构化输入进行离散化分段，得到上层处理的原子单元',
    properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'],
    domains: [
      { domain: 'NLP', name: 'Token (LLM)', properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'], keyDifference: 'BPE 统计学习边界，非固定长度' },
      { domain: '分子生物学', name: 'Codon (密码子)', properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'], keyDifference: '长度固定为 3，遗传密码表硬编码映射' },
      { domain: '分子生物学', name: 'K-mer', properties: ['离散化', '原子性', '位置性'], keyDifference: '机械滑窗分段，无语义边界' },
      { domain: '语言学', name: 'Phoneme (音位)', properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'], keyDifference: '从语音而非文字出发' },
      { domain: '语言学', name: 'Morpheme (词素)', properties: ['离散化', '原子性', '映射关系', '位置性', '组合性'], keyDifference: '意义驱动的自然边界' },
      { domain: '化学', name: 'Functional Group (官能团)', properties: ['离散化', '原子性', '映射关系', '词汇表', '组合性'], keyDifference: '图结构而非序列' },
      { domain: '化学', name: 'Amino Acid (氨基酸)', properties: ['离散化', '原子性', '映射关系', '词汇表', '位置性', '组合性'], keyDifference: '天然 token，词汇表=20' },
      { domain: '信号处理', name: 'Sample (采样)', properties: ['离散化', '原子性', '位置性'], keyDifference: '机械等距分段，无语义' },
      { domain: '信号处理', name: 'Wavelet Coefficient (小波系数)', properties: ['映射关系', '位置性', '组合性'], keyDifference: '多尺度分层编码' },
      { domain: '视觉', name: 'Patch (图像块)', properties: ['离散化', '原子性', '映射关系', '位置性'], keyDifference: '机械切割，非语义边界' },
      { domain: '视觉', name: 'Superpixel (超像素)', properties: ['离散化', '映射关系', '组合性'], keyDifference: '内容驱动的边界' },
      { domain: '认知科学', name: 'Chunk (组块)', properties: ['离散化', '原子性', '位置性', '组合性'], keyDifference: '认知层面的组块化' },
      { domain: '认知科学', name: 'Concept (概念)', properties: ['原子性', '映射关系', '词汇表', '组合性'], keyDifference: '概念即思维的 token' },
      { domain: '金融/时序', name: 'Event / Bar (K 线)', properties: ['离散化', '原子性', '位置性'], keyDifference: '时序上的离散化' },
    ],
  },
  {
    concept: 'change_point_detection',
    description: '在有序数据流中检测结构变化/异常/断点的位置',
    properties: ['有序数据', '局部突变', '连续性中断', '噪声', '一维定位'],
    domains: [
      { domain: '统计学', name: '变点检测', properties: ['有序数据', '局部突变', '连续性中断', '统计显著性'] },
      { domain: '机器学习', name: '异常检测', properties: ['有序数据', '局部突变', '噪声'] },
      { domain: '信号处理', name: '边缘检测', properties: ['有序数据', '局部突变', '连续性中断'] },
      { domain: '金融', name: '结构性断裂', properties: ['有序数据', '局部突变', '统计显著性'] },
      { domain: '质量控制', name: 'CUSUM 控制图', properties: ['有序数据', '局部突变', '累积偏差'] },
      { domain: '计量经济学', name: 'Bai-Perron 检验', properties: ['有序数据', '局部突变', '统计显著性', '多断点'] },
      { domain: '生物信息学', name: 'SV 检测', properties: ['有序数据', '局部突变', '噪声', '连续性中断'] },
      { domain: 'NLP', name: 'TextTiling (话题分割)', properties: ['有序数据', '连续性中断', '局部突变'] },
    ],
  },
  {
    concept: 'resource_allocation_optimization',
    description: '在约束条件下最优分配有限资源',
    properties: ['有限资源', '约束条件', '最优目标', '离散/连续空间'],
    domains: [
      { domain: '运筹学', name: '设施选址问题 (FLP)', properties: ['有限资源', '约束条件', '最优目标', '离散空间'] },
      { domain: '计算机科学', name: '负载均衡', properties: ['有限资源', '约束条件', '最优目标'] },
      { domain: '免疫系统', name: '克隆选择', properties: ['有限资源', '约束条件', '最优目标'] },
      { domain: '生态学', name: '生态位分配', properties: ['有限资源', '约束条件', '最优目标'] },
    ],
  },
  {
    concept: 'dimensionality_reduction',
    description: '从高维数据中提取低维表示，保留关键信息',
    properties: ['高维输入', '低维输出', '信息保留', '线性/非线性映射'],
    domains: [
      { domain: '统计学', name: '主成分分析 (PCA)', properties: ['高维输入', '低维输出', '信息保留', '线性映射'] },
      { domain: '机器学习', name: '自编码器 (Autoencoder)', properties: ['高维输入', '低维输出', '信息保留', '非线性映射'] },
      { domain: '信号处理', name: '正交变换', properties: ['高维输入', '低维输出', '信息保留', '线性映射'] },
      { domain: '金融', name: '因子模型', properties: ['高维输入', '低维输出', '信息保留'] },
    ],
  },
];

export function findIsomorphisms(tags: string[]): ConceptIsomorphism[] {
  const lowerTags = tags.map(t => t.toLowerCase());
  return CONCEPT_ISOMORPHISMS.filter(iso => {
    const conceptMatch = lowerTags.some(t => iso.concept.toLowerCase().includes(t));
    const propertyMatch = iso.domains.some(d =>
      d.properties.some(p => lowerTags.some(t => p.toLowerCase().includes(t) || t.includes(p.toLowerCase())))
    );
    return conceptMatch || propertyMatch;
  });
}

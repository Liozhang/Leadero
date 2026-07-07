import { describe, it, expect } from 'vitest';
import {
  buildRelationTree,
  buildReverseRefs,
  collectAllTags,
} from '../../../src/react/components/Pipeline/relationTree';
import type { Protocol, Pipeline } from '../../../src/core/protocol/types';

/* ── 工厂: 构造最小可用的 Protocol / Pipeline ── */
let idCounter = 0;
const nextId = (prefix: string) => `${prefix}_${++idCounter}`;

function makeProtocol(over: Partial<Protocol> = {}): Protocol {
  return {
    id: nextId('protocol'),
    name: 'unnamed',
    category: 'custom',
    parameters: {},
    source: { type: 'manual' },
    version: 1,
    isPreset: false,
    tags: [],
    executionCount: 0,
    createdAt: 1000,
    updatedAt: 1000,
    deleted: false,
    ...over,
  };
}

function makePipeline(over: Partial<Pipeline> = {}): Pipeline {
  return {
    id: nextId('pipeline'),
    name: 'unnamed',
    category: 'mixed',
    markdownSource: '',
    steps: [],
    source: { type: 'manual' },
    version: 1,
    isPreset: false,
    tags: [],
    executionCount: 0,
    createdAt: 1000,
    updatedAt: 1000,
    deleted: false,
    ...over,
  };
}

describe('buildRelationTree', () => {
  it('流程引用的方法出现在流程节点下', () => {
    const pcr = makeProtocol({ id: 'protocol_pcr', name: 'PCR' });
    const seq = makeProtocol({ id: 'protocol_seq', name: '测序' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      name: '实验流程',
      steps: [
        { id: 's1', order: 1, protocolId: 'protocol_pcr', rawText: '做PCR' },
        { id: 's2', order: 2, protocolId: 'protocol_seq', rawText: '测序' },
      ],
    });
    const tree = buildRelationTree([flow], [pcr, seq], { search: '', tags: [] });
    expect(tree.workflows).toHaveLength(1);
    expect(tree.workflows[0].referencedMethods.map((m) => m.protocol?.name)).to.deep.equal([
      'PCR',
      '测序',
    ]);
  });

  it('未被引用的方法归入独立方法组', () => {
    const used = makeProtocol({ id: 'protocol_used', name: '已用' });
    const orphan = makeProtocol({ id: 'protocol_orphan', name: '孤儿' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_used', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [used, orphan], { search: '', tags: [] });
    expect(tree.independentMethods.map((m) => m.protocol.name)).to.deep.equal(['孤儿']);
  });

  it('多对多: 一个方法被多个流程引用时在每个流程下都出现,不在独立方法组', () => {
    const shared = makeProtocol({ id: 'protocol_shared', name: '共用' });
    const f1 = makePipeline({
      id: 'pipeline_f1',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_shared', rawText: 'x' }],
    });
    const f2 = makePipeline({
      id: 'pipeline_f2',
      steps: [{ id: 's2', order: 1, protocolId: 'protocol_shared', rawText: 'x' }],
    });
    const tree = buildRelationTree([f1, f2], [shared], { search: '', tags: [] });
    expect(tree.workflows).toHaveLength(2);
    expect(tree.independentMethods).toHaveLength(0);
  });

  it('搜索匹配 name 过滤流程与方法', () => {
    const pcr = makeProtocol({ id: 'protocol_pcr', name: 'PCR 扩增' });
    const stats = makeProtocol({ id: 'protocol_stats', name: '统计检验' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      name: '实验流程',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_pcr', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [pcr, stats], { search: 'pcr', tags: [] });
    expect(tree.workflows.map((w) => w.pipeline.name)).to.deep.equal(['实验流程']); // 引用了命中的 PCR
    expect(tree.independentMethods).toHaveLength(0); // PCR 被引用,统计未命中
  });

  it('搜索匹配 purpose', () => {
    const p = makeProtocol({ name: 'X', purpose: '用于基因扩增' });
    const tree = buildRelationTree([], [p], { search: '基因', tags: [] });
    expect(tree.independentMethods).toHaveLength(1);
  });

  it('标签多选 OR 过滤', () => {
    const a = makeProtocol({ id: 'protocol_a', name: 'A', tags: ['湿实验'] });
    const b = makeProtocol({ id: 'protocol_b', name: 'B', tags: ['计算'] });
    const c = makeProtocol({ id: 'protocol_c', name: 'C', tags: ['其他'] });
    const tree = buildRelationTree([], [a, b, c], { search: '', tags: ['湿实验', '计算'] });
    expect(tree.independentMethods.map((m) => m.protocol.name).sort()).to.deep.equal([
    'A',
    'B',
    ]);
  });

  it('搜索命中方法但其流程未命中时,流程节点仍显示', () => {
    const pcr = makeProtocol({ id: 'protocol_pcr', name: 'PCR' });
    const flow = makePipeline({
      id: 'pipeline_flow',
      name: '完全不相关名字',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_pcr', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [pcr], { search: 'pcr', tags: [] });
    expect(tree.workflows).toHaveLength(1); // 因引用了命中的 PCR 而显示
  });

  it('脏数据: protocolId 找不到方法时 protocol 为 null', () => {
    const flow = makePipeline({
      id: 'pipeline_flow',
      steps: [{ id: 's1', order: 1, protocolId: 'protocol_deleted', rawText: 'x' }],
    });
    const tree = buildRelationTree([flow], [], { search: '', tags: [] });
    expect(tree.workflows[0].referencedMethods[0].protocol).to.equal(null);
  });

  it('流程按 updatedAt 倒序,独立方法按 name 升序', () => {
    const old = makePipeline({ id: 'pipeline_old', name: '旧', updatedAt: 1000 });
    const recent = makePipeline({ id: 'pipeline_recent', name: '新', updatedAt: 5000 });
    const z = makeProtocol({ id: 'protocol_z', name: 'Z方法' });
    const a = makeProtocol({ id: 'protocol_a', name: 'A方法' });
    const tree = buildRelationTree([old, recent], [z, a], { search: '', tags: [] });
    expect(tree.workflows.map((w) => w.pipeline.name)).to.deep.equal(['新', '旧']);
    expect(tree.independentMethods.map((m) => m.protocol.name)).to.deep.equal([
      'A方法',
      'Z方法',
    ]);
  });
});

describe('buildReverseRefs', () => {
  it('方法被哪些流程引用、步骤序号正确', () => {
    const f1 = makePipeline({
      id: 'pipeline_f1',
      name: 'F1',
      steps: [
        { id: 's1', order: 1, protocolId: 'protocol_x', rawText: 'x' },
        { id: 's2', order: 2, protocolId: 'protocol_y', rawText: 'y' },
      ],
    });
    const f2 = makePipeline({
      id: 'pipeline_f2',
      name: 'F2',
      steps: [{ id: 's3', order: 3, protocolId: 'protocol_x', rawText: 'x' }],
    });
    const refs = buildReverseRefs([f1, f2]);
    expect(refs.get('protocol_x')?.map((r) => r.pipelineName)).to.deep.equal(['F1', 'F2']);
    expect(refs.get('protocol_x')?.map((r) => r.stepOrder)).to.deep.equal([1, 3]);
    expect(refs.get('protocol_y')?.map((r) => r.pipelineName)).to.deep.equal(['F1']);
    expect(refs.has('protocol_unused')).to.equal(false);
  });

  it('空 steps 的流程不产生引用', () => {
    const f = makePipeline({ id: 'pipeline_f', steps: [] });
    expect(buildReverseRefs([f]).size).to.equal(0);
  });
});

describe('collectAllTags', () => {
  it('聚合 + 去重 + 字典序（Unicode 码点）', () => {
    const p1 = makeProtocol({ tags: ['湿实验', '分子'] });
    const p2 = makeProtocol({ tags: ['分子', '计算'] });
    const f = makePipeline({ tags: ['计算'] });
    expect(collectAllTags([f], [p1, p2])).to.deep.equal(['分子', '湿实验', '计算']);
  });

  it('无标签返回空数组', () => {
    expect(collectAllTags([], [])).to.deep.equal([]);
  });
});

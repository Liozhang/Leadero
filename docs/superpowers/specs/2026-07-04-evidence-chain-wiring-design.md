# EvidenceChain Wiring (P1.5) 功能设计

> 日期: 2026-07-04
> 状态: 设计阶段（待 implementation plan）
> 关联: 修复 `docs/superpowers/specs/2026-07-03-domain-lens-design.md` P1 的 EvidenceChain 未接线缺口

## 一、背景与问题

### 问题陈述

P0+P1 实现后，发现 `EvidenceChain`（commit `ef4acd89` "P0-P3 academic agent harness improvements" 引入）**从未被实际接线**：

- `new EvidenceChain` 在整个 `src/` 零调用（grep 直接证据）
- `_evidenceChain` 在 pipeline state 从未被赋值
- `linkClaimToEvidence` 方法从未被外部调用（只找到定义和"future hooks"注释）
- `research-task.ts:1210` + `BeliefRevisor.ts:6` 注释明确说 "populated by **future** pipeline hooks"

### 影响（已确认）

- P1 的 `ContradictionSync` 实际是死代码——`chain?.detectContradictions?.()` 永远返回 `[]`
- `leadero_brain_contradictions` 表永远空（用户切换 inquiry 看到的"矛盾 0"是真 0，不是查询 bug）
- P1 的"矛盾发现"核心价值**实际未交付**
- P2 C 方案（"真实证据列表"）的数据源**根本不存在**

### 根因

`ef4acd89` 是"18 items"大 commit。EvidenceChain class 本身 + `serialize` / `deserialize` / `detectContradictions` / `linkClaimToEvidence` 都实现了，看起来完整。但**真正产生数据的 pipeline 调用**遗漏了。

`docs/academic-agent-harness-architecture.md` 定义了 3 个接线点（exploration / investigation / section-writing 阶段都应该调 `chain.linkClaimToEvidence()`），但实际代码从未实现这些调用。

### 不是什么

- 不是 EvidenceChain class 本身的 bug（class 实现完整，单元测试可能也过）
- 不是 BeliefRevisor 的 bug（它基于"EvidenceChain 会被填充"的合理假设）
- 不是 ContradictionSync 的 bug（P1 实现正确，只是上游无数据）
- 是**"设计有、实现无"的差距**——架构文档定义了接线点，commit 引入了 class 本身，但 pipeline 调用从未实现

## 二、目标

让 EvidenceChain 在 Deep Research pipeline 跑完后有真实的 claim-evidence links 数据：

1. **修复 P1 的 ContradictionSync 死代码**（让 `leadero_brain_contradictions` 表有数据）
2. **为 P2 C 方案提供"真实证据列表"数据地基**
3. **不破坏现有 pipeline 行为**（接线失败时 pipeline 必须继续工作）

## 三、架构决策

### 范围：完整 3 阶段接线

按 `docs/academic-agent-harness-architecture.md` 原设计，在 3 个阶段调 `linkClaimToEvidence`：

| 阶段 | 产出 claim 的特点 | 接线价值 |
|---|---|---|
| **exploration** | 关键维度识别产生探索性 claim | 早期证据画像 |
| **investigation**（dim×N 循环） | 深度分析产生详细 claim，每维度独立 | 主体 claim-evidence 关系 |
| **section-writing**（sec×N 循环） | section 论述产生综合 claim | 写作阶段的论证关系 |

**不接线的阶段**：
- `outline`（纯大纲，不产生 evidence-backed claim）
- `review`（已有 `verifyCitations`，不重复；review 阶段消费 EvidenceChain 数据做 BeliefRevisor，不产生）

### 接线策略：复用现有 LLM + JSON 解析（方案 B）

每个阶段 LLM 已经在分析内容，让它在 markdown 输出末尾"顺便"输出结构化 JSON claim-evidence 对。

**为什么不选 A（额外 LLM 调用）**：
- 3 阶段 × 额外调用 = 大幅 token 增量（用户已经选 P2 全 claim 评估，token 敏感）
- 不必要——现有 LLM 已经分析了内容，结构化提取是"附加"任务

**为什么不选 C（规则提取）**：
- citation 数据只能告诉你"文献 X 被引用"，不能判断"支持/反对"
- 文本相似度算法实现复杂且不准

### ID 策略

- **claimId** = `hashClaim(claim 文本)`：跨阶段稳定（同一 claim 在 exploration 和 investigation 出现时 ID 一致），让 EvidenceChain 能聚合多阶段证据
- **evidenceId** = `String(itemId)`：直接映射 Zotero item ID
- **relation** = LLM 输出的 `'supports' | 'contradicts' | 'qualifies'`（EvidenceChain 已支持这 3 种）

## 四、数据流

```
pipeline 开始
  ↓ state.mutable._evidenceChain = new EvidenceChain()
  ↓
exploration 阶段
  ↓ LLM 输出 markdown + <!-- claim-evidence-links --> JSON 块
  ↓ explorationHooks.afterSubTask 解析 JSON
  ↓ 遍历 links，调 chain.linkClaimToEvidence(claimId, evidenceId, relation)
  ↓
investigation 阶段（dim×N 循环）
  ↓ 每维度独立同上
  ↓
outline 阶段（不接线）
  ↓
section-writing 阶段（sec×N 循环）
  ↓ 每 section 独立同上
  ↓
review 阶段
  ↓ verifyCitations（已有，验证引用存在）
  ↓ chain.detectContradictions() ← 现在有数据
  ↓ ContradictionSync.syncFromRecords → leadero_brain_contradictions 表
  ↓
pipeline 结束
  ↓ P1 UI 显示真实矛盾 + P2 有地基
```

## 五、JSON 输出格式

LLM 在 markdown 输出末尾追加（prompt 里要求）：

````markdown
... 正常 markdown 分析 ...

<!-- claim-evidence-links -->
```json
{
  "links": [
    {
      "claim": "Transformer 在长序列上效率低于 SSM",
      "evidenceItemId": 12345,
      "relation": "supports"
    },
    {
      "claim": "SSM 在 16K+ 长度上全面优于 Transformer",
      "evidenceItemId": 67890,
      "relation": "contradicts"
    }
  ]
}
```
<!-- /claim-evidence-links -->
````

**字段约束**：
- `claim`: 非空字符串（parser 会截断到 200 字符，避免 hash 碰撞 + DB 膨胀）
- `evidenceItemId`: 整数（Zotero item ID）
- `relation`: `'supports'` | `'contradicts'` | `'qualifies'` 之一（parser 会 lowercase normalize）

## 六、组件设计

### 新建

#### `src/core/research/ClaimEvidenceLinkParser.ts`

```typescript
export interface ParsedLink {
  claim: string;
  evidenceItemId: number;
  relation: 'supports' | 'contradicts' | 'qualifies';
}

/**
 * Extract claim-evidence links from LLM markdown output.
 * Looks for <!-- claim-evidence-links --> ... <!-- /claim-evidence-links -->
 * block containing a ```json``` fenced block.
 *
 * Robust: returns [] on any parse failure. Never throws.
 * Logs malformed samples via Zotero.debug for prompt iteration.
 */
export function parseClaimEvidenceLinks(markdown: string): ParsedLink[];
```

**鲁棒性要求**：
- 不输出 JSON 块 → 返回 `[]`
- JSON malformed → try/catch 返回 `[]`，`Zotero.debug` 记录失败样本
- 多个 JSON 块 → 取第一个含 `claim-evidence-links` 标记的
- 部分项无效（空 claim / 非数字 itemId / 无效 relation）→ 过滤无效项，返回有效部分
- claim 文本重复 → 去重（同 claim+evidence+relation 组合）

#### `src/core/research/claimIdHash.ts`

```typescript
/**
 * Stable hash for claim text. Used as EvidenceChain claimId to ensure
 * same claim produces same ID across pipeline stages.
 *
 * NOT cryptographic — just needs stable + collision-resistant for
 * typical claim lengths. Uses djb2 variant (zero dependencies).
 */
export function hashClaim(claim: string): string;
```

**实现**：normalize（trim + lowercase）→ djb2 hash → base36 字符串。

**为什么不用 crypto**：
- claimId 只需要"稳定 + 跨阶段一致"，不需要密码学强度
- djb2 简单、零依赖、对短文本碰撞率低

### 修改

#### `src/core/pipeline/presets/research-task.ts`

**1. pipeline 初始化**（在 buildPipeline 或现有初始化点）：

```typescript
import { EvidenceChain } from '../../research/EvidenceChain';
// ...
state.mutable._evidenceChain = new EvidenceChain();
```

**2. 三阶段 PhaseHooks.afterSubTask**：

```typescript
import { parseClaimEvidenceLinks } from '../../research/ClaimEvidenceLinkParser';
import { hashClaim } from '../../research/claimIdHash';

function linkClaimsToEvidence(output: string, chain: EvidenceChain): void {
  const links = parseClaimEvidenceLinks(output);
  for (const link of links) {
    const claimId = hashClaim(link.claim);
    chain.linkClaimToEvidence(
      claimId,
      String(link.evidenceItemId),
      link.relation,
    );
  }
}

// 在每个阶段的 PhaseHooks.afterSubTask 末尾追加：
const chain = ctx.state.mutable._evidenceChain;
if (chain) linkClaimsToEvidence(output, chain);
```

**3. review 阶段已有 ContradictionSync 调用**（P1 实现，commit `3fd9c135`），无需改动——它会自动从有数据的 chain 同步矛盾。

#### 3 个阶段 prompt template

找 `research-exploration` / `research-investigation` / `research-section-writing` 三个 system prompt（在 systemPromptKey 配置 → 找对应 template 文件）。

在每个 prompt 末尾追加（具体措辞在 plan 阶段细化）：

```
## 额外要求（claim-evidence links）

在你的分析完成后，**在输出最末尾**追加一个 claim-evidence 链接块，格式如下：

<!-- claim-evidence-links -->
\`\`\`json
{
  "links": [
    {
      "claim": "你提到的某个主张（简明陈述）",
      "evidenceItemId": <引用的 Zotero item ID 整数>,
      "relation": "supports" | "contradicts" | "qualifies"
    }
  ]
}
\`\`\`
<!-- /claim-evidence-links -->

规则：
- 只列出本阶段分析中**明确提到**的 claim-evidence 关系
- evidenceItemId 必须是你引用过的 Zotero item ID
- relation 三选一：supports（证据支持）/ contradicts（证据反对）/ qualifies（证据限定或补充）
- 没有明确关系时输出空数组 "links": []
- 这个 JSON 块**不影响你的正常分析输出**，只在末尾追加
```

## 七、Edge cases

| 情况 | 处理 |
|---|---|
| LLM 不输出 JSON 块 | parser 返回 `[]`，pipeline 不影响 |
| JSON malformed | try/catch 返回 `[]`，`Zotero.debug` 记录失败样本用于迭代 prompt |
| claim 文本重复（同阶段或跨阶段） | hash 一致，`EvidenceChain.linkClaimToEvidence` 已有 dedup |
| evidenceItemId 不在 closed citation universe | 忽略（pipeline 已有约束 + parser 只校验是数字） |
| LLM 输出多个 JSON 块 | parser 取第一个含 `claim-evidence-links` 标记的 |
| LLM 输出 relation 大小写错误 | parser normalize（lowercase）后校验，无效则过滤 |
| claim 文本超长 | parser 截断到 200 字符（避免 hash 碰撞 + DB 膨胀） |
| `_evidenceChain` 注入失败（state.mutable 类型问题） | afterSubTask 里 `if (chain)` 守卫，跳过 linking 但不阻塞 pipeline |

## 八、风险

1. **prompt 改造影响 pipeline 行为**
   - 3 阶段 prompt 加 JSON 指令可能让 LLM 分心（要输出结构化数据）
   - **缓解**：prompt 明确"先输出完整 markdown 分析，最后追加 JSON 块"，且 JSON 块用 HTML 注释标记隔离（不影响 markdown 渲染）
   - **监控**：P1.5-3 验证 exploration 阶段的 markdown 输出质量没退化

2. **JSON 格式不稳定**
   - LLM 输出可能格式错（缺逗号、多余字段、错误标记）
   - **缓解**：parser 鲁棒 + `Zotero.debug` 记录失败样本用于迭代 prompt
   - **接受**：P1.5 是"有数据总比无好"，不追求 100% 解析率

3. **claim 提取准确性**
   - LLM 可能输出"伪 claim"（不是真实主张）或过度概括
   - **缓解**：P1.5 接受（数据有总比无好），P2 用 confidence 过滤

4. **Token 增量**
   - 3 阶段输出 JSON 块约 +10-20% token
   - **可接受**：spec §13 P2 已经预期 token 成本，且 JSON 块紧凑

5. **pipeline 性能**
   - parser 在每阶段 afterSubTask 跑，markdown 字符串处理快（< 10ms 典型）
   - 不阻塞 pipeline

## 九、与现有功能的关系

| 现有功能 | 关系 |
|---|---|
| `EvidenceChain`（commit `ef4acd89`） | **激活**：从死代码变成实际使用 |
| `BeliefRevisor` | **受益**：基于 `_evidenceChain.detectContradictions()`，激活后有真实数据 |
| `ContradictionSync`（P1，commit `3fd9c135`） | **修复死代码**：`syncFromRecords` 终于接收非空数组 |
| `leadero_brain_contradictions` 表（P1） | **有数据**：从永远空到真实存矛盾 |
| Lens UI "矛盾" tab（P1） | **价值交付**：用户看到真实矛盾而非永远 0 |
| `verifyCitations`（commit `ef4acd89` #4） | **互补**：verifyCitations 验证引用存在，EvidenceChain 记录 claim-evidence 关系，不重叠 |
| `ParseReview`（commit `ef4acd89` #6） | **模式参考**：复用"LLM 输出末尾附结构化 JSON"模式 |
| `extractItemIds`（commit `ef4acd89` #5） | **复用**：parser 校验 evidenceItemId 时可选用 |

## 十、实现路径

| Phase | 内容 | 核心价值 | 验收标志 |
|---|---|---|---|
| **P1.5-1** | `ClaimEvidenceLinkParser` + `claimIdHash` + 单元测试 | 解析基础设施 | parser 单元测试通过（含全部 edge cases） |
| **P1.5-2** | EvidenceChain 实例化 + 注入 `research-task.ts` pipeline state | pipeline 集成点 | `_evidenceChain` 在 pipeline 跑时非 undefined（单元测试可验证） |
| **P1.5-3** | exploration 阶段 prompt + hook 接线 | 第一阶段验证（最小闭环） | exploration 跑完后 `chain.links` 非空（集成测试） |
| **P1.5-4** | investigation + section-writing hook 接线 + prompt 改造 | 完整 3 阶段 | 三阶段都贡献 links |
| **P1.5-5** | end-to-end 验证 | P1 闭环 + P2 地基 | 跑一次小规模 Deep Research，contradictions 表有数据，Lens UI 显示真实矛盾 |

**关键里程碑**：P1.5-3 完成时即验证最小闭环（exploration 阶段产出 → EvidenceChain → `detectContradictions` → contradictions 表）。如果 P1.5-3 通过，P1.5-4/5 是扩展性工作，风险低。

## 十一、测试策略

### 单元测试（P1.5-1，可自动化）

**`parseClaimEvidenceLinks`**：
- 正常 JSON 块 → 返回 links
- 无 JSON 块（纯 markdown）→ 返回 `[]`
- malformed JSON（缺逗号、多余字段）→ 返回 `[]`
- 部分项无效（空 claim / 非数字 itemId / 无效 relation）→ 过滤无效项，返回有效部分
- 多 JSON 块 → 取第一个含 `claim-evidence-links` 标记的
- 大小写混合 relation（如 `Supports`）→ normalize 后接受
- claim 文本超长 → 截断到 200 字符
- 重复项 → 去重

**`hashClaim`**：
- 同一 claim 跨多次调用一致
- 不同 claim（含细微差异如大小写、空格）→ normalize 后一致
- 完全不同 claim → 不同 hash

### 集成测试（P1.5-5，手动）

跑一次小规模 Deep Research（3-5 篇文献，单一维度），验证：
- `_evidenceChain` 在 pipeline 结束时非 undefined
- `chain.links` 数组非空
- `chain.detectContradictions()` 可能返回结果（取决于文献内容是否真的有矛盾）
- `leadero_brain_contradictions` 表可能有新行（如果有矛盾）
- Lens UI "矛盾" tab 显示真实数字（不再永远 0）

**注意**：集成测试需要 LLM API key + 真实文献，不在 CI 自动跑。手动验证 + 记录样本。

## 十二、与 P2 的衔接

P1.5 完成后：
- P2 C 方案的"真实证据列表"数据源就绪（pipeline 内 in-memory）
- LensPropertyAssessor 理论上可查询 per-claim 的 support/contradict

**重要范围说明**：当前 P1.5 spec **不覆盖 EvidenceChain 全量持久化**。

- P1.5 只让 EvidenceChain 在 pipeline 运行期间有数据（in-memory）
- pipeline 结束后，`chain` 对象随 pipeline state 释放
- 只有 `contradictions`（subset）通过 ContradictionSync 持久化到 DB
- **如果 P2 C 方案要在 pipeline 结束后查询 per-claim 证据**（用户手动触发评估时），需要 P1.6 把 EvidenceChain 全量 links 持久化（类似 ContradictionSync 但支持 supports/contradicts/qualifies 全量）

P1.6 是 follow-up，**不在 P1.5 范围**。P1.5 完成后视 P2 实际需求决定是否做 P1.6。

## 十三、CLAUDE.md 合规检查

- ✅ 无 `console.log`（用 `Zotero.debug` 记录失败样本）
- ✅ `??` 用于 nullable defaults
- ✅ 无 CSS 改动（P1.5 是后端 pipeline 改造）
- ✅ 无 i18n 改动（P1.5 不新增 UI）
- ✅ 不破坏现有 pipeline（接线失败时 afterSubTask 守卫返回）
- ✅ 不引入新依赖（hashClaim 用 djb2，零依赖）
- ✅ 单元测试覆盖 edge cases（P1.5-1）
- ✅ 失败可见（parser 失败时 `Zotero.debug` 记录，不静默吞）

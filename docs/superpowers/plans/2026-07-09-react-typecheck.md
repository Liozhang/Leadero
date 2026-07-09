# React 类型检查治本 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 src/react 全量 tsc 类型检查，新 import 缺失/类型错误 build/CI 即拦截，彻底防 S1 类运行时崩溃。

**Architecture:** 独立 tsconfig.react.json（保留 sandbox Zotero 类型 + Gecko DOM）检查全 src，主 tsconfig 不变。补 Gecko DOM polyfill + CSS module 声明解决 no-default-lib 导致的标准 DOM 缺失，再分批修 324→0 既存错误，最后集成 build 阻断。

**Tech Stack:** TypeScript 5.8、zotero-types（Gecko DOM）、React 18、tsconfig 项目隔离。

**关键约束（调研确认）：**
- `zotero-types/.../lib.gecko.dom.d.ts:8` 含 `no-default-lib="true"` → 禁用标准 lib.dom，即使配 `lib:["DOM"]` 也不加载。Gecko DOM 缺全局 `getComputedStyle`/`cancelAnimationFrame`。
- src/react 用 Zotero 全局 36 处/16 文件 → 必须保留 sandbox types，不能去（否则 36 处 Zotero TS2339）。
- 324 错误全在 src/react；sandbox（bridge/core）加 DOM 0 错误。
- 基线命令：`npx tsc -p tsconfig.react.json --noEmit`（当前 324）

---

### Task 0: 配置 + Gecko DOM polyfill + CSS module 声明

**Files:**
- Exists: `tsconfig.react.json`（已配：sandbox types + lib DOM + jsx react-jsx + include src/typings）
- Create: `typings/gecko-dom-polyfill.d.ts`
- Create: `typings/css-modules.d.ts`

- [ ] **Step 1: 确认 tsconfig.react.json 配置**

`tsconfig.react.json` 内容（已存在，确认；extends 主 tsconfig 继承 strictNullChecks/skipLibCheck + sandbox Zotero 类型）：
```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "lib": ["ESNext", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["zotero-types/entries/sandbox"]
  },
  "include": ["src", "typings"],
  "exclude": []
}
```
注：lib DOM 因 Gecko DOM（zotero-types）的 `no-default-lib="true"` 不加载 lib.dom.d.ts，但保留声明无碍；实际 DOM 类型来自 Gecko DOM + 下面的 polyfill。

- [ ] **Step 2: 创建 Gecko DOM polyfill（补全局函数）**

Create `typings/gecko-dom-polyfill.d.ts`:
```ts
/**
 * Gecko DOM (zotero-types) 缺失的标准 DOM 全局函数 polyfill。
 * zotero-types 用 Gecko DOM 替代标准 lib.dom（no-default-lib="true"），
 * Gecko DOM 未声明全局 getComputedStyle/cancelAnimationFrame（src/react 全局调用）。
 * CSSStyleDeclaration/Element 类型 Gecko DOM 已提供。
 */
declare function getComputedStyle(
  elt: Element,
  pseudoElt?: string | null,
): CSSStyleDeclaration;
declare function cancelAnimationFrame(handle: number): void;
```

- [ ] **Step 3: 创建 CSS module 声明（批3 CSS import 用）**

Create `typings/css-modules.d.ts`:
```ts
declare module '*.css';
```

- [ ] **Step 4: 跑 tsc 验证 Task 0 效果**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -c "error TS"`
Expected: 数量从 324 下降（DOM globals 6 + CSS 模块部分解决，预期降至 ~310）
Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -E "getComputedStyle|cancelAnimationFrame|\.css'"`
Expected: 0 行（DOM globals + CSS import 解决）

- [ ] **Step 5: Commit**

```bash
git add tsconfig.react.json typings/gecko-dom-polyfill.d.ts typings/css-modules.d.ts
git commit -m "🔧 build(react): tsconfig.react.json + Gecko DOM polyfill + CSS module 声明"
```

---

### Task 1: 批4 剩余 cannot find name（import 缺失）

**范围:** TS2304/2552 中非 DOM globals 的（getString/useSetAtom 等未 import）
**Files:** 逐个报错文件（tsc 输出指示）

- [ ] **Step 1: 列出剩余 name 错误**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -E "TS2304|TS2552"`
预期样本：`TagInput.tsx:87 getString`（补 `import { getString } from '../../utils/locale'`）、`SearchBar.tsx:22 useSetAtom`（补 `import { useSetAtom } from 'jotai'`）

- [ ] **Step 2: 逐个补 import**

每个 TS2304/2552 错误：Read 报错行 → 确认缺失的标识符来源 → 补对应 import（参考同目录其他文件的 import 模式）。**不滥用 `as any`/`@ts-ignore`**。

- [ ] **Step 3: 验证 name 错误清零**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -E "TS2304|TS2552" | wc -l`
Expected: 0

- [ ] **Step 4: build:react 确认运行时不变**

Run: `npm run build:react:dev 2>&1 | tail -2`
Expected: `webpack...compiled successfully`

- [ ] **Step 5: Commit**

```bash
git add -A src/react
git commit -m "🐛 fix(react): 补齐缺失 import（TS2304/2552 cannot find name）"
```

---

### Task 2: 批3 模块解析（TS2307，扣除已解决的 CSS）

**范围:** Cannot find module（路径错/类型声明缺）
**Files:** 逐个报错文件

- [ ] **Step 1: 列出剩余模块错误**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep "TS2307"`
样本：`useCrossDomain.ts:17 '../../../types/crossdomain'`（确认 src/types/crossdomain.ts 是否存在，路径深度对不对）、`shared.ts:2 '../../bridge/PostMessageBridge'`

- [ ] **Step 2: 逐个修复**

每处 TS2307：
- 路径错 → 修正相对路径（数 `../` 层级）
- 文件不存在 → 确认是否拼写错/该建文件
- 第三方模块缺类型 → 补 `declare module` 到 typings/

- [ ] **Step 3: 验证模块错误清零**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep "TS2307" | wc -l`
Expected: 0

- [ ] **Step 4: build:react + Commit**

Run: `npm run build:react:dev 2>&1 | tail -2` → 期望成功
```bash
git add -A src/react typings && git commit -m "🐛 fix(react): 修正模块解析路径（TS2307）"
```

---

### Task 3: 批1 null 检查（TS18047/2531/18048，~194，机械修复）

**范围:** possibly null/undefined
**Files:** 全 src/react（按文件聚类修）

- [ ] **Step 1: 提取 null 错误按文件聚类**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -E "TS18047|TS2531|TS18048" | grep -oE "src/react[^:]+" | sort | uniq -c | sort -rn`
按文件从多到少逐文件修。

- [ ] **Step 2: 逐文件修复（策略）**

每处 possibly null：
- **优先 `?.`**（可选链）：`res.foo` → `res?.foo`（res 可能 null 且需容错）
- **优先 `??`**（默认值）：`res ?? defaultValue`（需非 null 默认）
- **类型守卫**：`if (res) { ... }`（后续块内非 null）
- **`!` 非空断言**：仅当**确认运行时非 null**（如刚 await 的赋值、ref.current 在 effect 内）—— 滥用会掩盖真 null 风险，每处加注释说明为何非空

样本：`LensContradictionView.tsx:46 'res' is possibly null`（res 是 await 结果）→ `res?.foo` 或 `if (res) res.foo`

- [ ] **Step 3: 每 3-5 文件验证一次**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -cE "TS18047|TS2531|TS18048"`
Expected: 持续下降。修完预期 0。

- [ ] **Step 4: build:react + 分批 Commit**

Run: `npm run build:react:dev`（每批后确认编译）
每 5-10 文件一个 commit：`🐛 fix(react): null 安全（?. / ?? / 守卫）— <文件组>`

---

### Task 4: 批2 类型不匹配（TS2322/2339/2345，~72，逐个分析）

**范围:** Type not assignable / Property does not exist
**Files:** 逐个报错文件

- [ ] **Step 1: 提取类型错误**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -E "TS2322|TS2339|TS2345"`
样本：`ModelResponse.tsx:83 Property '_onAction' does not exist on 'ModelResponseViewProps'`（props 传了未声明的 `_onAction`）

- [ ] **Step 2: 逐个分析修复**

每处：
- **TS2339 属性不存在**：props 接口缺声明 → 补 props 类型（如 `_onAction?: () => void`）；或调用方传错属性名 → 改正
- **TS2322 不可赋值**：类型标注与实现不符 → 修类型或实现（优先修类型标注贴合实现）
- **TS2345 参数不可赋值**：同上

**原则**：修根因（类型/实现一致），不为过 tsc 滥用 `as any`。若发现 `_xxx` 下划线前缀模式（疑似 WIP 重命名残留），确认是否 props 接口漏更新。

- [ ] **Step 3: 验证类型错误清零**

Run: `npx tsc -p tsconfig.react.json --noEmit 2>&1 | grep -E "TS2322|TS2339|TS2345" | wc -l`
Expected: 0

- [ ] **Step 4: build:react + Commit**

Run: `npm run build:react:dev` → 成功
```bash
git add -A src/react && git commit -m "🐛 fix(react): 类型一致性（TS2322/2339/2345）"
```

---

### Task 5: 集成 build 阻断 + 防复发

**Files:** `package.json`（build/build:prod/update:xul/update:full 脚本）

- [ ] **Step 1: 确认 tsc.react 0 error**

Run: `npx tsc -p tsconfig.react.json --noEmit`
Expected: 退出码 0，无输出

- [ ] **Step 2: 集成到 build 脚本**

Modify `package.json` 的 4 个含 `tsc --noEmit` 的脚本，在 `tsc --noEmit` 后加 `&& npx tsc -p tsconfig.react.json --noEmit`：
- `build`、`build:prod`、`update:xul`、`update:full`

- [ ] **Step 3: 验证 build 阻断生效**

Run: `npm run build:prod 2>&1 | tail -3`
Expected: 成功（tsc.react 0 error）

模拟回归（临时删一个 getString import）→ Run build → Expected: tsc.react 报错阻断（验证后恢复 import）。

- [ ] **Step 4: 清理临时文件**

Delete: `tmp/tsc-react.log`（调试用）

- [ ] **Step 5: Commit**

```bash
git add package.json && git commit -m "🔧 build: tsc.react 集成 build 阻断（防 React 类型错误复发）"
```

---

## Self-Review

**Spec coverage:** spec §4 配置 → Task 0；§5 修错误 4 批 → Task 1-4（顺序调整：name/模块先，因 import/模块解决可能级联减少 null/类型错误）；§6 集成 → Task 5；§7 风险（! 滥用）→ Task 3 策略强调。Gecko DOM no-default-lib 是 spec 批准后发现的关键约束 → Task 0 Step 2 polyfill 解决。

**Placeholder scan:** 无 TBD/TODO。错误样本均真实采集（ForceGraph:53 getComputedStyle、LensContradictionView:46 res null、ModelResponse:83 _onAction）。318 错误逐个 unpredictable，故用"批次策略+验证"非逐个预判——这是错误修复场景的必要适配（每批有明确 tsc 验证命令 + 预期数）。

**Type consistency:** polyfill 的 `CSSStyleDeclaration`/`Element` 来自 Gecko DOM（28 处确认存在）；css-modules.d.ts `declare module '*.css'` 标准 webpack 模式。

**工程量提示:** 318 错误（null 194 机械 + 类型 72 逐个 + 模块/name），Task 3/4 是主要工作量，建议分多 session/commit 推进。Task 0-2 + 5 可单 session 完成。

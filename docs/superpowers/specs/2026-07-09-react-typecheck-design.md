# React 类型检查治本设计

| 字段 | 值 |
|---|---|
| 日期 | 2026-07-09 |
| 状态 | 待审核 |
| 相关 | S1 修复（ResearchPane getString import）、`memory/audit-verification-traps.md` |

## 1. 背景与动机

S1 bug：`src/react/components/Hub/research/ResearchPane.tsx` 使用 `getString()` 但未 import，运行时 notification 触发即 `ReferenceError`，keep-alive 下整个 Hub 崩成错误兜底页。

**根因**：`tsconfig.json` 的 `"exclude": ["build", "addon", "src/react"]` 把整个 React 树排除在 tsc 之外。

**exclude 历史**：commit `8d538bf6 feat(chat): add React UI framework` 引入 exclude，commit `d5fe6f57 fix: resolve all 253 TypeScript compilation errors to zero` 沿用——当年为让 tsc 报 0 而规避 React 的 253 个类型错误。esbuild/webpack 编译不做类型检查，故此类漏 import 无任何编译期拦截，运行时才崩。

**彻底治本的障碍**（已调研确认）：
1. `zotero-types/entries/sandbox/tsconfig.json` 的 `lib: ["ESNext"]` **不含 DOM**——React 用 `window`/`document` 会报 `Cannot find name 'window'`，这是 exclude 的技术原因。
2. `src/react` 经 `src/hooks → bridge → core` 依赖**整个 src**（如 `useLeaderoAPI` import `../../bridge/types`、`useCrossDomain` import `../../core/utils/id`），include src/react 会拉入全 src（TS6307）。
3. 评估：`tsconfig.react.json`（全 src + DOM + JSX）跑 tsc，**324 个既存错误，全部来自 src/react**（sandbox/bridge/core 加 DOM lib 后 0 错误，Zotero XUL 本就有 window）。

## 2. 目标

- **治本**：src/react 全量 tsc 类型检查，新 import 缺失/类型错误在 build/CI 即拦截，不再运行时才崩
- **彻底**：修复全部 324 个既存错误到 0（用户选定"彻底"而非 eslint 轻量方案）
- **隔离**：主 tsconfig（sandbox 检查）不受影响，tsc --noEmit 全程报 0

## 3. 非目标

- 不重构 src/react 现有架构（只修类型错误，不改业务逻辑）
- 不引入 composite references（324 错误全在 react、sandbox 加 DOM 0 错误，无需隔离 sandbox）
- 不改 esbuild/webpack 编译流程（仍用它们打包，tsc 只做类型检查）

## 4. 配置方案（方案 B：独立 tsconfig.react.json）

新增 `tsconfig.react.json`（已创建用于评估，配置确认可用）：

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

**设计要点**：
- `extends ./tsconfig.json` 继承 `strictNullChecks`/`skipLibCheck` + sandbox 的 Zotero 类型
- `lib` 覆盖为 ESNext + DOM（React 需 window/document），sandbox 代码加 DOM 后 0 错误（已验证）
- `jsx: react-jsx`（React 18 自动 runtime，src/react 已用此模式）
- `include: ["src", "typings"]` + `exclude: []` 覆盖父级 exclude，检查全 src（react 依赖整个 src）
- **主 tsconfig.json 不变**（仍 exclude src/react，tsc --noEmit 报 0，sandbox 检查隔离）

## 5. 修错误策略（324 错误，全在 src/react）

分批修复，每批独立 commit（CLAUDE.md 逐步提交）：

| 批次 | 错误码 | 数量 | 性质 | 策略 |
|---|---|---|---|---|
| 1 | TS18047/2531/18048 | 194 | null/undefined 检查 | 机械：可选链 `?.` / 空值合并 `??` / 非空断言 `!` / 类型守卫。逐处判断哪种合适（不可滥用 `!`） |
| 2 | TS2322/2339/2345 | 72 | 类型不匹配/属性不存在 | 逐个分析：改类型标注、加 narrowing、修正实现。最耗时 |
| 3 | TS2307 | 40 | Cannot find module | 查路径/补 @types/补类型声明。可能 DOM lib 改变模块解析 |
| 4 | TS2304/2552 | 8 | Cannot find name | 补 import（含 S1 类 getString 漏导入）。最直接 |

**修复原则**：
- 不为过 tsc 而滥用 `as any` / `@ts-ignore`（违反 CLAUDE.md 类型安全）——逐个修根因
- 批 1 的 null 检查：优先 `?.`/`??`，仅在确认非空时 `!`，运行时可能 null 的加守卫
- 批 2 的类型不匹配：分 file 聚类修（同类错误一次改完）

## 6. 集成与防复发

**分阶段集成**（不阻断主 build 直到修完）：

1. **阶段 1（配置 + 修错）**：保留 `tsconfig.react.json`，分批修 324→0。此阶段主 `npm run build` 不受影响（仍用主 tsconfig，tsc --noEmit 报 0）。开发者本地跑 `npx tsc -p tsconfig.react.json --noEmit` 监控进度。
2. **阶段 2（集成阻断）**：324 修到 0 后，`package.json` 的 `build`/`build:prod`/`update:xul`/`update:full` 脚本在 `tsc --noEmit` 后加 `tsc -p tsconfig.react.json --noEmit`。新错误 CI 即阻断，防 S1 类复发。

## 7. 风险

| 风险 | 缓解 |
|---|---|
| 324 修复量大，工期长 | 分批 commit，每批可独立合并；批 1（194 机械）快速推进 |
| 修 null 检查时 `!` 滥用掩盖真 null 风险 | 批 1 逐处判断，优先 `?.`/`??`，`!` 仅确认非空 |
| 批 2 类型不匹配改类型可能影响运行时 | 改类型标注为主，改实现需验证；每批后 `npm run build:react:dev` 确认编译 |
| DOM lib 让 sandbox 代码"合法化"误用 DOM API | 已验证 sandbox 加 DOM 0 错误；sandbox 是 Zotero XUL 主进程，有 window，DOM 合理 |

## 8. 验证

- 每批修复后：`npx tsc -p tsconfig.react.json --noEmit` 错误数下降 + `npm run build:react:dev` 编译成功（运行时行为不变）
- 全部修完：tsc.react 0 error + `npm run build`（含新 tsc.react 步骤）全绿
- 回归：S1 场景（删一个 getString import）→ tsc.react 立即报错拦截，不再运行时崩

## 9. 工作量评估

324 错误，批 1（194 机械）约 30-40% 工作量，批 2（72 逐个）约 40%，批 3+4 约 20%。中型工程，建议分多个 session/commit 推进。

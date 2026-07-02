# ESLint 批量修复策略

> 从 Leadero 项目 203→0 ESLint error 修复中提炼的高效批量处理模式

## 核心策略：量化 → 分类 → 批量处理

### 1. 精确映射 error 到文件

```bash
# 生成 file | line | rule | error 格式
npx eslint src/ 2>&1 | awk 'BEGIN{file=""} /^[A-Z]:/{file=$0} /  error  /{print file " | " $0}'
```

### 2. 按 error 类型分组

| 模式 | 典型数量 | 修复策略 |
|------|---------|---------|
| `no-useless-assignment` | 16 | `let x = []` → `let x: T[]` |
| `no-require-imports` | 15 | 转 dynamic import 或文件级注释 |
| `no-empty` | 5 | 加 `// best-effort` 注释 |
| `preserve-caught-error` | 2 | 补 `{ cause: e }` |
| `no-useless-catch` | 1 | 移除无意义外层 try-catch |

### 3. no-useless-assignment 模式

**场景**：`let x = []` 然后在 try 内立即 `x = ...` 赋值

```typescript
// Before
let tracks: TrackedItem[] = [];
try {
  tracks = await Store.listActiveTracks();
} catch { return; }

// After
let tracks: TrackedItem[];
try {
  tracks = await Store.listActiveTracks();
} catch { return; }
```

**原理**：初始化值 `[]` 在 try 内被立即覆盖，编译器优化会消除冗余，但 ESLint 规则检测到赋值未被使用。

### 4. require() vs dynamic import

**能转的转**：`const { X } = require('...')` → `const { default: X } = await import('...')`

**不能转的保留 + 注释**：
- XUL 事件处理器（同步上下文，不能用 await）
- 打破循环依赖（Zotero 插件常见）

```typescript
// require() to avoid circular dep with prefs module
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { setPref } = require("../../utils/prefs");
```

**文件级禁用**：整个文件都需要 require() 时
```typescript
/* eslint-disable @typescript-eslint/no-require-imports */
```

### 5. 关键规则配置

```javascript
// .ts 文件：warn 级别，允许 _ 前缀
"@typescript-eslint/no-unused-vars": ["warn", {
  argsIgnorePattern: "^_",
  varsIgnorePattern: "^_",
  caughtErrorsIgnorePattern: "^_"  // ← 必须同时设置
}]

// .tsx 文件：error 级别，同样需要 ^_ 模式
```

**注意**：ts 和 tsx 的配置**必须分别设置**，否则 `_e` catch 变量在 tsx 中报错。

### 6. 常见陷阱

| 陷阱 | 表现 | 解决 |
|------|------|------|
| `eslint-disable` 不能内联 | "Unused eslint-disable directive" | 注释独占一行，放在代码行之前 |
| `(as unknown[])?.[0]?.prop` 不工作 | TS2339: Property does not exist on type '{}' | 改为 `((as unknown[])[0] as any)?.prop` |
| `as any[]` → `as unknown[]` 暴露隐藏错误 | map 回调参数变为 `unknown` | 补 `(c: any)` 或结构化类型 |
| Edit 工具匹配失败 | regex 含反斜杠时无法匹配 | 用 Node.js `fs.readFileSync/writeFileSync` 做字节级替换 |

### 7. 批量修复的 Node.js 脚本模式

```javascript
// 当 Edit 工具无法处理时
const fs = require('fs');
let content = fs.readFileSync('file.ts', 'utf8');
content = content.replace(/pattern/g, 'replacement');
fs.writeFileSync('file.ts', content);
```

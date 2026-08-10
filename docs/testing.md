# Testing

Leadero 测试分两套，独立运行。

## 目录与框架

| 目录 | 框架 | 运行环境 | 文件后缀 |
|---|---|---|---|
| `test/` | Mocha + Chai + Sinon | Zotero 内（端到端） | `.spec.js` |
| `tests/` | Vitest | 独立 Node.js（单元测试） | `.test.ts` |

## 运行测试

```bash
npm test                                  # Mocha 端到端测试（需要 Zotero）
npx vitest run                            # Vitest 全部单元测试
npx vitest run tests/path/to/file.test.ts # 运行单个 Vitest 文件
```

## 编写测试

**单元测试**（`tests/`，推荐优先写）：
- 框架：Vitest，`import { describe, it, expect } from 'vitest'`
- Mock：`vi.mock()`、`vi.hoisted()`
- 参考：`tests/multi-agent/AgentEngineFactory.test.ts`

**端到端测试**（`test/`）：
- 框架：Mocha + Chai + Sinon
- 在 Zotero 环境内运行，可访问真实 Zotero API
- 参考：`test/window-reopen-race.spec.js`

## 约定

- 新功能必须添加测试，详见[贡献指南](contributing.md)
- ESM 单例测试必须 `afterEach` 清理状态，避免用例间数据污染

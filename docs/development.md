# Development

## 环境要求

- Node.js 18+
- npm 或 yarn
- Zotero 7.0+
- TypeScript 5.8+

## 构建命令

```bash
# 安装依赖
npm install

# 开发模式（自动重载）
npm run dev

# 生产构建
npm run build

# 运行测试
npm test

# 发布新版本
npm run release
```

## 调试

1. **TypeScript 检查**：`npx tsc --noEmit`
2. **浏览器控制台**：Zotero 内 `Ctrl+Shift+J` 查看 iframe 内部错误
3. **Zotero 日志**：Zotero → Help → Debug Output Logging
4. **二分法隔离**：在已知正常和问题状态之间逐步缩小范围

常见问题排查：
- `"Uncaught (in promise) undefined"` 计数递增 → Bridge 事件 listener 泄漏
- UI 修改不生效 → 检查构建产物是否包含修改，`npm run build` 后重启 Zotero

## 测试

测试文件位于 `tests/` 目录，使用 Mocha + Chai + Sinon。

```bash
npm test                # 运行所有测试
npx mocha tests/path/to/test.ts   # 运行单个测试文件
```

## 架构参考

- `docs/architecture.md` — 项目结构与架构决策
- `memory/` — 技术细节和 Bug 修复历史

---

> 首次贡献？请先阅读 `docs/contributing.md`。
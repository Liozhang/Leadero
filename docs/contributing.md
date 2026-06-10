# Contributing

Leadero 凝聚了开源社区的集体智慧——每一行代码背后，都有全球开发者的心血。

## 开源承诺

本项目基于 [AGPL-3.0](../LICENSE) 协议开源。任何基于本项目的二次开发必须同样开源。你可以 fork、修改、再分发，但源代码必须保持开放。知识应当自由流通。

## 贡献流程

### 提交 Issue

- 🐛 **Bug 报告**：描述复现步骤、预期行为、Zotero 版本和 Leadero 版本
- 💡 **功能需求**：描述使用场景和预期效果

### 提交 Pull Request

1. Fork 仓库并从 `main` 分支创建 feature 分支
2. 编写代码（TypeScript），遵循项目 ESLint 规则
3. 为新功能添加测试
4. 运行 `npm test` 和 `npx tsc --noEmit` 确保通过
5. 提交 PR，标题遵循 [Conventional Commits](https://www.conventionalcommits.org/) 规范
6. 在 PR 描述中说明：做了什么、为什么做、如何验证

### Commit 规范

使用 Conventional Commits 格式：

```
feat: add batch export to Markdown
fix: prevent memory leak in Bridge listener
docs: update configuration guide
refactor: extract annotation parser
```

### 代码风格

- 使用 TypeScript 编写所有新代码
- 遵循项目 ESLint 配置（`npx eslint src/`）
- 添加必要的注释，保持文档更新
- UI 修改后验证构建产物包含你的修改
- 新 UI 组件必须同步 i18n 翻译 key

## 赞助

与其默默 fork 从头来过，不如成为贡献者。赞助者的功能需求会被优先考虑。

[Sponsor on GitHub](../FUNDING.md) | [中文](../FUNDING-zh.md)

---

> 开发指南详见 `docs/development.md`。
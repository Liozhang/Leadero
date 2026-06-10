# Security

Leadero 在设计上将安全作为核心约束，而非事后补救。它能够读写你的 Zotero 文献库、执行代码、调用外部 API——这些能力在带来强大功能的同时也意味着风险。安全模型通过权限分级、沙盒隔离和用户审批流程来管理这些风险。

## 设计原则

1. **最小权限**：每个操作只有完成任务所需的最小权限
2. **显式批准**：破坏性操作必须经过用户确认
3. **可配置边界**：用户可调整安全策略以适应自己的风险偏好
4. **透明执行**：所有操作可追溯，不出现在暗处

---

## PermissionManager — 权限管理系统

`PermissionManager` 是 Leadero 的权限中枢，对每个工具调用进行分类和路由。权限匹配基于精确的正则表达式，而非通配符前缀。

### 自动批准（只读操作）

以下工具调用通过正则匹配**自动放行**，无需用户批准：

- `get-item` / `get-collection` / `get-tag` / `get-annotation` 等 — 读取论文、注释、笔记、标签等
- `search-papers` / `search-online-papers` / `search-user-memory` — 检索文献库和记忆
- `list-collections` / `list-items` / `list-sessions` — 列出合集、条目、会话
- `extract-user-profile` / `qa-cross-papers` / `cluster-annotations` 等只读操作

这些操作不修改任何数据，因此默认可信。完整列表见代码中 `AUTO_APPROVE_PATTERNS` 正则数组。

### 始终确认（破坏性操作）

以下工具调用通过正则匹配**始终需要用户明确批准**：

- `delete-item` / `delete-collection` / `delete-annotation` / `delete-note` — 删除操作
- `merge-duplicate` — 合并重复条目
- `clear-session` / `clear-all` / `clear-soul` — 清空数据
- `move-item` / `move-collection` — 移动操作

每次此类操作前，Leadero 会弹出确认对话框，说明将要执行什么操作以及影响范围。完整列表见代码中 `ALWAYS_CONFIRM_PATTERNS` 正则数组。

### 用户可配置白名单

用户可以在设置中添加自定义规则：

```jsonc
// 始终允许（即使属于破坏性类别）
{ "pattern": "powershell:Get-*" }

// 允许某语言的所有命令
{ "pattern": "python:*" }
```

白名单条目为 JSON 对象，格式为 `{ "pattern": "<语言>:<glob模式>" }`，其中 glob 模式仅支持尾部通配符 `*`。配置保存在 Zotero 偏好设置 `security.codeExec.whitelist` 中。这让你可以根据自己的工作流程微调安全策略。

---

## 代码执行

某些 Agent 操作需要执行代码——例如数据分析、格式转换、批量处理。Leadero 通过 `CodeExecutor` 管理代码执行：

**JavaScript 执行策略**：
1. **优先使用 Node.js 子进程** — 可被 timeout 终止，防止无限循环
2. **回退使用 Cu.Sandbox** — 以 null principal 运行，无文件系统/网络/XPCOM 访问权限

**其他语言**（Python、PowerShell、Bash、R）：
- 通过 `nsIProcess` 启动外部进程执行
- 写入临时文件 → 执行 → 收集输出

**安全措施**：
- **可配置超时**：长时间运行自动终止
- **权限审批**：所有代码执行需通过 `PermissionManager` 审批
- **白名单机制**：用户可配置允许的语言和命令模式

默认配置下仅允许 JavaScript 执行。其他语言需在设置中显式开启。

---

## API Key 管理

你的 AI Provider API Key 安全存储：

- Key 保存在 Zotero 的偏好设置中（存储在 prefs.js 文件，非加密）
- 从不写入日志或调试输出
- 不通过 Bridge 传输明文
- 支持多个 Provider 各自独立的 Key

---

## 数据隐私

- **本地优先**：所有文献库数据留在本地 Zotero 数据库中
- **API 调用控制**：你可以选择使用哪个 AI Provider，数据发送到哪里由你决定
- **可选择的云端功能**：所有需要外传数据的功能默认关闭，需手动启用
- **无遥测**：Leadero 不回传任何使用数据

---

## 安全最佳实践

1. **审查自动批准规则**：定期检查你的自定义白名单，确保没有过度放宽
2. **先在小合集测试**：对不熟悉的 Agent 操作，先在小型测试合集上试用
3. **关注确认对话框内容**：不要习惯性点"确定"，确认对话框里的操作描述值得一读
4. **定期检查 Hook 配置**：Hook 可以执行自定义脚本，确保它们没有被意外修改

---

> 权限由 `PermissionManager` 管理，代码执行由 `CodeExecutor` 实现。安全相关配置在 Leadero 设置中管理。
# Skill Templates Reference

> ⚠️ **注意：这些模板已废弃，仅供开发参考。当前插件使用硬编码的内置技能（`SkillManager.registerBuiltinSkills()`）。**

## 概述

本目录包含历史遗留的预设技能模板，采用 Markdown 格式，包含完整的 YAML frontmatter 和 prompt 模板（body）。

这些模板 originally 设计用于通过 `SkillManager.loadPresetSkills()` 加载，但由于与内置技能 ID 冲突且缺少 `handler` 字段，已不再使用。

## 文件结构

每个技能模板包含：

```yaml
---
id: search-items              # 技能唯一标识符（与内置技能 ID 相同）
name: Search Library Items    # 技能显示名称
description: ...              # 技能描述
category: search              # 分类
---
```

**Body**（markdown 内容）是完整的 AI 指令模板，说明 AI 应如何使用该技能。

## 可用模板

| 模板 | ID | 分类 | 说明 |
|------|----|------|------|
| [search-items.md](search-items.md) | `search-items` | search | 搜索 Zotero 库 |
| [explain-text.md](explain-text.md) | `explain-text` | reader | 在论文上下文中解释选中文本 |
| [summarize-section.md](summarize-section.md) | `summarize-section` | reader | 总结论文指定章节 |
| [cross-paper-qa.md](cross-paper-qa.md) | `cross-paper-qa` | synthesis | 跨多篇论文问答 |
| [compare-papers.md](compare-papers.md) | `compare-papers` | synthesis | 对比两篇论文 |
| [cluster-annotations.md](cluster-annotations.md) | `cluster-annotations` | synthesis | 按主题聚类标注 |
| [synthesize-notes.md](synthesize-notes.md) | `synthesize-notes` | synthesis | 从标注生成结构化笔记 |

## 如何使用这些模板

### 作为自定义技能的参考

如果你想要修改某个技能的行为，可以复制对应模板到你的自定义技能目录：

```bash
# 1. 复制模板
cp docs/skill-templates/explain-text.md ~/.leadero/skills/my-explain-text.md

# 2. 修改 frontmatter（必须更改 ID 以避免冲突！）
#    将 id 改为 "my-explain-text" 或其他唯一标识符

# 3. 在插件偏好设置中指向自定义目录，或使用 Claude Code 导入
```

### 新增自定义技能

1. **创建 markdown 文件**（可基于模板修改）
2. **必须更改 `id` 字段**：不能与任何内置技能 ID 相同
3. **配置自定义目录**：Preferences → Leadero → Skills → Custom Directory
4. **重启插件**：自定义技能将在下次启动时加载

## 与内置技能的关系

当前插件的技能系统有两层：

| 层级 | 来源 | 加载方式 | 示例 |
|------|------|----------|------|
| **内置技能（活跃）** | `src/core/skill/SkillManager.ts` → `registerBuiltinSkills()` | 硬编码 | `search-items`, `explain-text`, `summarize-pdf` |
| **预设模板（废弃）** | `docs/skill-templates/` | 不加载 | `search-items.md` (原版) |
| **自定义技能** | 用户目录 | `loadCustomSkills()` | 用户创建的任意技能 |

**ID 冲突处理**：
- 自定义技能的 ID 不得与内置技能 ID 相同（插件会跳过冲突的 ID 并记录调试日志）
- 预设模板的 ID 恰好与内置技能完全相同，因此被覆盖

## Prompt 模板的实际使用

当前 AI 调用技能时，指令来源：

1. **技能描述**（`skill.description`） → 注入为工具描述
2. **Soul 人格的 `systemPrompt`** → 注入为系统指令
3. **用户自定义指令**（Custom Instructions） → 注入为额外上下文

**预设模板中的 `body` 字段并未自动使用**。如需自定义技能行为，请：
- 修改 Soul 的 `systemPrompt`
- 或创建自定义技能并修改其 `description` 字段
- 或在技能调用时通过参数传递详细指令

## 相关代码

- `src/core/skill/SkillManager.ts` - 技能管理器
- `src/core/skill/SkillParser.ts` - Markdown 解析器
- `src/core/skill/builtin/registry.ts` - 内置技能处理器
- `src/types/skill.ts` - 技能类型定义

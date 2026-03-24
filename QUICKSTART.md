# Zotero-Claw 快速开始

## 🚀 启动开发模式

```bash
cd D:\github_code\zotero-claw
npm start
```

等待看到：
```
✔ Installed D:\github_code\zotero-claw\.scaffold\build\addon as a temporary add-on
✔ Server Ready!
```

## ✅ 验证插件

在 Zotero 中：
1. **Tools → Add-ons** → 应该看到 "Zotero Claw"
2. **选中文献条目** → 右侧应该看到 "Claw Chat" 面板
3. **Browser Console (Ctrl+Shift+J)** → 运行 `Zotero.ZoteroClaw`

## 🔥 热重载

修改 `src/` 或 `addon/` 中的文件，插件会自动重新构建并重载！

## 🛑 停止

按 `Ctrl+C`

## 📝 配置 AI Provider

1. **Zotero → Edit → Preferences → Claw**
2. 选择 Provider（如 OpenAI）
3. 输入 API Key
4. 选择模型
5. 点击 OK

## 🧪 测试聊天

1. 选中任意文献条目
2. 在 "Claw Chat" 面板中输入消息
3. 发送测试消息："你好，请介绍一下你自己"

## 🎯 可用技能

插件内置以下 Zotero 操作技能：

### 搜索与检索
- `search-items` - 搜索文献库
- `get-item` - 获取文献详情
- `get-notes` - 获取笔记
- `get-annotations` - 获取 PDF 标注
- `get-pdf-text` - 提取 PDF 文本
- `get-collections` - 列出收藏夹

### 笔记管理
- `create-note` - 创建笔记
- `update-note` - 更新笔记内容
- `delete-note` - 删除笔记
- `append-to-note` - 追加内容到笔记

### 标签管理
- `add-tags` - 添加标签
- `remove-tags` - 移除标签
- `set-tags` - 设置标签（替换现有）

### 收藏夹管理
- `create-collection` - 创建收藏夹
- `add-to-collection` - 添加文献到收藏夹

### 字段修改
- `update-item-field` - 更新文献字段

### 批量操作
- `batch-update-tags` - 批量更新标签

### 导出功能
- `export-notes` - 导出笔记（Markdown/JSON/文本）

## 📖 更多文档

- `TESTING_GUIDE.md` - 完整测试指南
- `DEV_MODE_SETUP.md` - 开发环境配置
- `docs/COMMAND_MODE_DESIGN.md` - 命令模式设计文档

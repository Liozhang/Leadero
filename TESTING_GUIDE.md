# zotero-claw 实际测试指南

## 📦 第一步：确认插件已打包

### 检查构建输出

```bash
cd D:/github_code/zotero-claw
npm run build
```

**打包后的文件位置：**
```
.scaffold/build/zotero-claw.xpi  # 插件安装包
```

**验证插件包内容：**
```bash
# 查看 XPI 包内容（XPI 是 ZIP 文件）
unzip -l .scaffold/build/zotero-claw.xpi
```

预期包含：
- `manifest.json` - 插件清单
- `bootstrap.js` - 生命周期脚本
- `prefs.js` - 默认偏好设置
- `content/scripts/zoteroclaw.js` - 编译后的主代码
- `content/css/` - 样式文件
- `content/skills/` - 技能定义
- `content/souls/` - 人格定义
- `locale/en-US/` - 英文本地化
- `locale/zh-CN/` - 中文本地化

---

## 🚀 第二步：在 Zotero 8 中安装插件

### 方法 1：拖拽安装（推荐）

1. **打开 Zotero 8**
2. **找到插件包：**
   ```
   D:\github_code\zotero-claw\.scaffold\build\zotero-claw.xpi
   ```
3. **拖拽 XPI 文件到 Zotero 窗口**
4. **确认安装提示**

### 方法 2：从文件安装

1. **Zotero → Tools → Add-ons**
2. **点击齿轮图标 → Install Add-on from File...**
3. **选择 `zotero-claw.xpi`**
4. **重启 Zotero**

### 验证安装

安装成功后，你应该能看到：
- **Tools → Preferences** 中出现 "Claw" 标签页
- **右键点击条目** 出现 "Claw" 子菜单
- **选中条目的 ItemPane** 出现 "Claw Chat" 选项

---

## ⚙️ 第三步：配置 AI Provider

### 1. 打开设置

**Zotero → Edit → Preferences → Claw**

### 2. 选择 AI Provider

在 "AI Provider" 下拉菜单中选择：

#### 选项 A：OpenAI
```
API Key: sk-xxxxxxxxxxxxx
Model: gpt-4o (或 gpt-4o-mini)
Base URL: https://api.openai.com/v1 (默认)
```

#### 选项 B：Claude (Anthropic)
```
API Key: sk-ant-xxxxxxxxxxxxx
Model: claude-sonnet-4-20250514 (或 claude-opus-4-20250514)
Base URL: https://api.anthropic.com (默认)
```

#### 选项 C：智谱 GLM
```
API Key: xxxxxxxxxxxxxxxxxxxxxxxx.xxxxxxxx
Model: glm-4 (或 glm-4-plus, glm-4-flash)
Base URL: https://open.bigmodel.cn/api/paas/v4 (默认)
```

#### 选项 D：Local (Ollama/LM Studio)
```
无需 API Key
Model: llama3 (或 mistral, qwen2)
Base URL: http://localhost:11434 (Ollama 默认)
```

### 3. 保存配置

点击 "OK" 保存设置。

---

## 🧪 第四步：测试聊天面板

### 1. 打开聊天面板

1. **在 Zotero 中选择任意条目**
2. **在右侧 ItemPane 中找到 "Claw Chat" 面板**
3. **你应该看到：**
   - Soul 选择器（下拉菜单）
   - 聊天消息区域
   - 状态指示器（显示 "Idle"）
   - 输入框和发送按钮
   - 欢迎消息："Claw is ready"

### 2. 发送第一条消息

**输入：** `你好，请介绍一下你自己`

**预期结果：**
- 状态变为 "Thinking..."（带旋转动画）
- 几秒后收到 AI 回复
- 消息以 Markdown 格式渲染

### 3. 测试 Soul 切换

1. **在 Soul 选择器中选择 "Academic"**
2. **你应该看到系统消息：** "Switched to soul: academic"
3. **发送消息：** `请用学术严谨的语气总结量子计算的基础概念`
4. **验证回复风格是否更学术化**

---

## 🖱️ 第五步：测试右键菜单

### 1. 测试 "Ask Claw"

1. **右键点击任意条目**
2. **选择 Claw → Ask Claw**
3. **预期结果：**
   - 聊天面板打开或获得焦点
   - 条目信息自动作为上下文

### 2. 测试 "Summarize this item"

1. **右键点击一个有内容的条目**
2. **选择 Claw → Summarize this item**
3. **预期结果：**
   - 进度窗口显示："Summarizing: [条目标题]"
   - AI 生成摘要
   - 日志中显示完成信息

### 3. 测试 "Generate Notes"

1. **右键点击条目**
2. **选择 Claw → Generate Notes**
3. **预期结果：**
   - AI 分析条目内容
   - 创建新笔记并附加到条目
   - 进度窗口显示确认

### 4. 测试 "Find Related Items"

1. **右键点击条目**
2. **选择 Claw → Find Related items**
3. **预期结果：**
   - AI 搜索相关条目
   - 基于标签、类型或作者查找

---

## 🔧 第六步：测试错误处理

### 场景 1：未配置 API Key

1. **清空 AI Provider 的 API Key**
2. **尝试发送消息**
3. **预期结果：** 友好的错误提示："请先配置 AI Provider 的 API Key"

### 场景 2：无效的 API Key

1. **输入错误的 API Key**
2. **尝试发送消息**
3. **预期结果：**
   - 错误消息显示在聊天面板
   - 状态变为 "Error"

### 场景 3：网络超时

1. **设置很短的超时时间**
2. **发送复杂消息**
3. **预期结果：**
   - 超时后自动中断
   - 显示超时错误信息

---

## 📊 第七步：查看调试日志

### 启用调试日志

1. **Zotero → Edit → Preferences → Claw → Advanced**
2. **勾选 "Enable Debug Log"**
3. **查看日志：**
   - **Zotero → Help → Debug Output Logging → View Output**
   - **搜索 "[ZoteroClaw]"**

### 日志级别

- `[ZoteroClaw]` - 一般信息
- `[ZoteroClaw ERROR]` - 错误信息
- `[ZoteroClaw]` - 调试信息（启用调试后）

---

## 🎯 测试检查清单

### 基础功能

- [ ] 插件成功安装
- [ ] 设置面板可打开
- [ ] 可以选择 AI Provider
- [ ] 可以配置 API Key
- [ ] Soul 选择器显示 3 个选项

### 聊天功能

- [ ] 可以发送消息
- [ ] AI 返回响应
- [ ] Markdown 正确渲染
- [ ] 状态指示器工作
- [ ] 可以切换 Soul

### 右键菜单

- [ ] 菜单显示正确
- [ ] Ask Claw 工作
- [ ] Summarize 生成摘要
- [ ] Generate Notes 创建笔记
- [ ] Find Related 搜索相关条目

### 错误处理

- [ ] 无 API Key 时显示错误
- [ ] 网络错误有重试
- [ ] 超时有中断机制
- [ ] 无选中项时有提示

---

## 🐛 常见问题排查

### 问题 1：插件未加载

**症状：** 设置中看不到 "Claw" 标签页

**解决：**
1. 检查 Zotero 版本是否为 8.x
2. 查看 Debug Log 是否有加载错误
3. 尝试手动从文件安装

### 问题 2：聊天面板不显示

**症状：** ItemPane 中看不到 "Claw Chat"

**解决：**
1. 确保已选中一个条目
2. 刷新 ItemPane（关闭重开）
3. 检查是否在阅读器模式下（某些面板只在特定模式显示）

### 问题 3：AI 无响应

**症状：** 状态一直显示 "Thinking..."

**解决：**
1. 检查 API Key 是否正确
2. 检查网络连接
3. 查看 Debug Log 中的错误信息
4. 验证 Base URL 是否正确

### 问题 4：Markdown 显示异常

**症状：** 格式错乱或代码未正确渲染

**解决：**
1. 检查 `chat.css` 是否正确加载
2. 查看 `markdown.ts` 中的转换逻辑
3. 验证 `markdown.css` 是否存在

### 问题 5：右键菜单无功能

**症状：** 点击菜单项没有任何反应

**解决：**
1. 检查 `hooks.ts` 中 `onShortcuts` 函数是否实现
2. 查看 Debug Log 中的错误信息
3. 确保已选中条目

---

## 📝 测试报告模板

在测试时，请记录以下信息：

```
测试日期：_____________
测试者：_____________
Zotero 版本：_____________
操作系统：_____________

## 功能测试结果

### 聊天面板
- [ ] 消息发送
- [ ] AI 响应
- [ ] Markdown 渲染
- [ ] Soul 切换
- [ ] 状态指示

### 右键菜单
- [ ] Ask Claw
- [ ] Summarize
- [ ] Generate Notes
- [ ] Find Related

### AI Provider
- [ ] OpenAI
- [ ] Claude
- [ ] Zhipu
- [ ] Local

### 错误处理
- [ ] 无 API Key
- [ ] 网络错误
- [ ] 超时

## 发现的问题

1.
2.
3.

## 建议和反馈

1.
2.
3.
```

---

## 🚀 下一步

测试完成后，您可以：

1. **报告 Bug**：在 GitHub Issues 中报告发现的问题
2. **请求功能**：提出新功能建议
3. **贡献代码**：提交 Pull Request
4. **分享体验**：告诉其他用户您的使用体验

祝测试顺利！🎉

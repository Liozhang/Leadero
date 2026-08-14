# Leadero Roadmap

> Leading Open Academic Agent for Zotero
> Version: 0.10.0-dev | Last Updated: 2026-08-14

---

## 已完成

### v0.9.0 (2026-07)

- **Academic Brain** — 五层知识图谱，自动从论文/标注/笔记提取概念
- **Deep Research** — 五阶段研究管线，带证据持久化和多层验证
- **Domain Discovery** — 11 维实体挖掘引擎，支持定时调度
- **PDF 布局保留翻译** — OpenDataLoader + DocLayout-YOLO + 自研渲染管线
- **15 个专用 Soul Agent** — 每个有独立人格和隔离记忆
- **180+ 内置技能** — 覆盖搜索、阅读、写作、标注、导出、自动化
- **多层验证系统** — 引用有效性 / 声明溯源 / 元数据交叉校验 / 交叉灵魂审核
- **四层自动化** — AutoActions / AutoAnalyzer / Cron / Hook
- **安全模型** — PermissionManager + CodeExecutor 沙箱 + 白名单
- **Hub 界面重构** — 统一 React iframe 架构

### v0.8.0 (2026-06)

- 翻译桥（中英双向学术翻译）
- 多引擎翻译 + 分屏同步阅读
- ONNX 运行时兼容性修复
- 综合代码清理和质量改进

---

## 进行中

### v0.10.0 (2026-08, 开发中)

已合入 main 的主要功能：

- **MCP Server** — 将 Leadero 工具暴露给外部 Agent 客户端
- **设置中心化** — 移除原生 XUL 偏好面板，Hub 成为唯一设置界面；新增 FeatureReadiness 预检与 Provider 连通性探测
- **LLM 批量翻译** — token 预算分块引擎，接入分屏翻译路径（支持协作式取消）
- **PDF 后端级联** — MinerU 远程解析（LaTeX 公式/表格质量最优）+ ODL fallback，替代旧 pdfjs 引擎
- **Embedding 架构升级** — 本地 ONNX (e5-small) 零配置默认，API 模式可选
- **Deep Research 增强** — 管线强化 + 引用核验（ClaimSourceVerifier）+ 聊天内验证面板
- **Hub 图谱细化** — graph detail overlay + 缺口溯源 + Settings IA 重排

### 持续进行

| 功能 | 说明 |
|------|------|
| 性能优化 | 首包体积和内存占用优化 |
| 测试覆盖 | 扩充单元测试和集成测试 |
| 文档完善 | 用户指南和开发者文档 |

---

## 未来方向

- **更多 AI 提供商集成** — 扩展本地模型和私有部署支持
- **知识图谱可视化增强** — 交互式图谱浏览
- **协作功能** — 实验室/团队共享记忆
- **插件生态** — 第三方技能市场
- **移动端支持** — 响应式界面适配

---

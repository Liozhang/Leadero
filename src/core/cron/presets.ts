/**
 * Cron Job Presets
 *
 * Pre-configured cron jobs for common Zotero workflows.
 */

import type { CronJobCreate } from "./types";

export const CRON_PRESETS: Array<CronJobCreate & { id: string }> = [
  {
    id: "preset-daily-summary",
    name: "每日阅读总结",
    description: "每天早上总结昨天添加到库中的文献，给出每篇的核心要点",
    enabled: false,
    schedule: { kind: "cron", expr: "0 9 * * *" },
    payload: {
      kind: "agentTurn",
      message: "请总结昨天添加到 Zotero 库中的所有文献。对每篇文献给出：标题、核心要点、研究方法、主要结论。如果没有新文献，说明'昨天没有新增文献'。",
      soulId: "academic",
    },
    soulId: "academic",
  },
  {
    id: "preset-weekly-duplicates",
    name: "每周重复检查",
    description: "每周一检查库中可能的重复文献条目",
    enabled: false,
    schedule: { kind: "cron", expr: "0 10 * * 1" },
    payload: {
      kind: "agentTurn",
      message: "检查 Zotero 库中是否存在重复的文献条目。使用搜索功能查找标题相似的条目，列出可能的重复项及其 ID，建议保留哪一个。",
    },
  },
  {
    id: "preset-weekly-summary",
    name: "每周研究进展",
    description: "每周五生成本周研究进展摘要",
    enabled: false,
    schedule: { kind: "cron", expr: "0 17 * * 5" },
    payload: {
      kind: "agentTurn",
      message: "生成本周研究进展报告：1) 本周添加了哪些文献 2) 做了哪些笔记和标注 3) 标签使用情况 4) 建议下周关注的文献。请用中文回复。",
      soulId: "academic",
    },
    soulId: "academic",
  },
  {
    id: "preset-monthly-cleanup",
    name: "每月库整理",
    description: "每月1号检查未分类文献和空笔记",
    enabled: false,
    schedule: { kind: "cron", expr: "0 9 1 * *" },
    payload: {
      kind: "agentTurn",
      message: "检查 Zotero 库的整理状态：1) 找出没有分类集合的条目 2) 找出没有标签的条目 3) 找出没有笔记的条目 4) 给出整理建议。",
    },
  },
  {
    id: "preset-daily-note-review",
    name: "每日笔记回顾",
    description: "每天早上回顾最近的笔记，生成知识连接",
    enabled: false,
    schedule: { kind: "cron", expr: "30 8 * * *" },
    payload: {
      kind: "agentTurn",
      message: "回顾最近 7 天内的笔记和标注，找出其中的共同主题和潜在联系。生成一份简短的知识连接报告，指出可能被忽略的关联。",
      soulId: "creative",
    },
    soulId: "creative",
  },
];

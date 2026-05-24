/**
 * Cron Manager Dialog — lists cron jobs and provides basic management.
 */

import cronScheduler from "../core/cron/CronScheduler";

const NULL_WIN = null as any;

export async function openCronManagerDialog(): Promise<void> {
  const jobs = await cronScheduler.listJobs();

  if (jobs.length === 0) {
    Services.prompt.alert(
      NULL_WIN,
      "Leadero — Cron 定时任务",
      "当前没有定时任务。\n\n可通过聊天让 Agent 创建定时任务（例如：每天早上9点帮我总结昨天添加的论文）。",
    );
    return;
  }

  const lines = jobs.map(j => {
    const status = j.enabled ? "启用" : "停用";
    const lastRun = j.state.lastRunAt
      ? new Date(j.state.lastRunAt).toLocaleString()
      : "未执行";
    const nextRun = j.state.nextRunAt
      ? new Date(j.state.nextRunAt).toLocaleString()
      : "未计划";
    return `${status} | ${j.name}\n  上次执行: ${lastRun} | 下次执行: ${nextRun}\n  ID: ${j.id}`;
  });

  const message = `当前有 ${jobs.length} 个定时任务：\n\n${lines.join("\n\n")}`;
  Services.prompt.alert(NULL_WIN, "Leadero — Cron 定时任务", message);
}

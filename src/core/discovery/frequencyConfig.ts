/**
 * followFrequency 频率 → cron 表达式映射（共享单一数据源）。
 *
 * MiningConfigModal（配置入口）、DomainCreateWizard（创建向导）、
 * FollowingPane（Hub 关注页 toggle）共用此映射，避免多处重复定义漂移。
 *
 * manual 表示不自动调度（用户手动触发挖掘），不在 FREQ_TO_CRON 中。
 *
 * @module core/discovery/frequencyConfig
 */
import type { FollowFrequency } from '../../types/discovery';

/** 自动跟踪频率集合（排除 manual — manual 不产生 cron）。 */
export type AutoFrequency = Exclude<FollowFrequency, 'manual'>;

/** followFrequency → cron 表达式。manual 不在此映射（调用方需排除）。 */
export const FREQ_TO_CRON: Record<AutoFrequency, string> = {
  daily: '0 9 * * *',
  '7days': '0 9 */7 * *',
  monthly: '0 9 1 * *',
  '3months': '0 9 1 1,4,7,10 *',
};

/**
 * Hub 关注页 toggle「关注」时，若 domain 未配频率（manual / 缺失），
 * 用 daily 作默认自动跟踪频率。
 */
export const DEFAULT_TRACK_FREQ: AutoFrequency = 'daily';

/**
 * 将 followFrequency 解析为可用的 cron 表达式。
 * manual / 缺失 / 旧值（不在映射表，如历史 'weekly'）→ 回退到 DEFAULT_TRACK_FREQ，
 * 避免 FREQ_TO_CRON 查不到返回 undefined 导致 cronExpr 为空。
 */
export function freqToCronOrDefault(freq: FollowFrequency | undefined | null): string {
  if (freq && freq !== 'manual' && freq in FREQ_TO_CRON) {
    return FREQ_TO_CRON[freq as AutoFrequency];
  }
  return FREQ_TO_CRON[DEFAULT_TRACK_FREQ];
}

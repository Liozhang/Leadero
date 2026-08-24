/**
 * Shared duration formatters for the research UI.
 *
 * Use formatCompactDuration() for subtask/section/phase durations shown inline
 * next to task names. The research dashboard also defines display-specific
 * formatters (formatElapsed / formatMMSS) locally in ActiveResearchView for
 * the overall timer readout.
 */

/** Format ms as compact duration: "45s" / "4m 15s" / "1h 23m". */
export function formatCompactDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}

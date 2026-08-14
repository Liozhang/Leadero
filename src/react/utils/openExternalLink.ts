/**
 * openExternalLink — window.open 失败兜底（共享实现）。
 *
 * iframe 宿主可能拦截弹窗（window.open 返回 null）：复制地址到剪贴板
 * （走 copyText 回退链）+ 警告 toast，用户可手动打开。
 * 此前 Markdown/components.tsx 与 CrossLink/RecommendItem.tsx 各持一份
 * 逐字相同的实现（仅 toast 文案键不同）。
 *
 * @module react/utils/openExternalLink
 */
import { copyText } from "./clipboard";

export function openExternalLink(
  href: string,
  addToast: (t: { message: string; severity: "info" | "success" | "warning" | "error" }) => void,
  /** 弹窗失败时的 toast 文案（调用方用 getString 预构建）。 */
  failedMessage: string,
): void {
  const win = window.open(href, "_blank", "noopener");
  if (win) return;
  // 失败可容忍——toast 本身会展示原始地址
  void copyText(href);
  addToast({ message: failedMessage, severity: "warning" });
}

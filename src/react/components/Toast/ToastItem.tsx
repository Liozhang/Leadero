/**
 * ToastItem — Individual toast notification.
 *
 * UX-M34: ① error 严重级默认 6s、其他 4s（长错误信息读得完）；
 * ② hover/焦点暂停倒计时（onMouseEnter/Leave + onFocus/Blur），移开后继续。
 * UX-M33: refreshedAt 变化时重置倒计时（去重合并刷新，不重挂载）。
 */

import React, { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";

export interface ToastItemProps {
  id: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  duration?: number;
  action?: { label: string; onClick: () => void };
  /** 去重刷新时间戳 — 变化时重置倒计时（UX-M33） */
  refreshedAt?: number;
  onDismiss: (id: string) => void;
}

export function ToastItem({
  id,
  message,
  severity,
  duration,
  action,
  refreshedAt,
  onDismiss,
}: ToastItemProps) {
  // UX-M34: error 给更长的默认阅读时间
  const effectiveDuration = duration ?? (severity === "error" ? 6000 : 4000);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  // 暂停时保留下余时间，恢复后继续倒数
  const remainingRef = useRef(effectiveDuration);
  const startedAtRef = useRef(Date.now());

  // Fade in
  useEffect(() => {
    requestAnimationFrame(() => setVisible(true));
  }, []);

  // 倒计时重置：id / 时长 / 去重刷新任一变化 → 恢复满额剩余时间。
  // 声明在倒计时 effect 之前：重渲染时 cleanup 先扣减旧值，本 effect 再覆写为满额。
  useEffect(() => {
    remainingRef.current = effectiveDuration;
  }, [effectiveDuration, id, refreshedAt]);

  // Auto-dismiss（可暂停）
  useEffect(() => {
    if (paused) return;
    startedAtRef.current = Date.now();
    const timer = setTimeout(() => {
      setVisible(false);
      setTimeout(() => onDismiss(id), 300); // fade out duration
    }, remainingRef.current);
    return () => {
      clearTimeout(timer);
      remainingRef.current = Math.max(
        0,
        remainingRef.current - (Date.now() - startedAtRef.current),
      );
    };
  }, [id, paused, refreshedAt, effectiveDuration, onDismiss]);

  return (
    <div
      className={`toast toast-${severity}${visible ? " toast-visible" : ""}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast-message">{message}</span>
      {action && (
        <span
          className="toast-action"
          role="button"
          tabIndex={0}
          onClick={action.onClick}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              action.onClick();
            }
          }}
        >
          {action.label}
        </span>
      )}
      <span
        className="toast-close"
        role="button"
        tabIndex={0}
        aria-label={getString("btn-close")}
        onClick={() => onDismiss(id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onDismiss(id);
          }
        }}
      >
        <CloseIcon size={ICON.sm} />
      </span>
    </div>
  );
}

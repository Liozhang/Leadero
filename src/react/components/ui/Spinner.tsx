/**
 * Spinner — Loading indicator (Tailwind, XUL-safe).
 *
 * 纯 Tailwind 实现：animate-spin + border + token 颜色。
 * 替代旧 leadero-spinner-wrap/ring CSS 类（已删除）。
 */

import React from "react";
import { cn } from "@/lib/utils";

interface SpinnerProps {
  size?: number;
  className?: string;
}

export const Spinner: React.FC<SpinnerProps> = ({
  size = 16,
  className = "",
}) => (
  <span
    className={cn("inline-flex items-center", className)}
    aria-hidden="true"
  >
    <span
      className="animate-spin motion-reduce:animate-none rounded-full border-2 border-[var(--spinner-border)] border-t-[var(--spinner-top)] box-border"
      style={{ width: `${size}px`, height: `${size}px` }}
    />
  </span>
);

export default Spinner;

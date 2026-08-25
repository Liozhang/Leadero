/**
 * textarea.tsx — shadcn/ui Textarea（官方 v4 形态）。
 *
 * 原生 <textarea>，类串逐字对齐 v4.shadcn.com 注册表。
 *
 * @module react/components/ui/textarea
 */

import * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "appearance-none box-border flex field-sizing-content min-h-16 w-full rounded-[var(--radius-btn)] border border-input bg-transparent px-3 py-2 text-[length:var(--text-control)] transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:ring-destructive/40",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
export default Textarea;

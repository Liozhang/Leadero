/**
 * progress.tsx — shadcn Progress（Base UI Progress）。
 *
 * 基于 @base-ui/react/progress，用 cn-progress-* 类。
 * 受控 API：value (0-100)，自动渲染 track + indicator。
 *
 * @module react/components/ui/progress
 */

import * as React from "react";
import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import { cn } from "@/lib/utils";

function Progress({
  className,
  value = 0,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  /** 进度值 0-100 */
  value?: number;
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn(
        "cn-progress relative h-2 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
      {...props}
    >
      <ProgressPrimitive.Track className="cn-progress-track h-full w-full overflow-hidden rounded-full">
        <ProgressPrimitive.Indicator
          className="cn-progress-indicator h-full rounded-full bg-primary transition-all"
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  );
}

export { Progress };
export default Progress;

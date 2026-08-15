/**
 * progress.tsx — shadcn/ui Progress（官方 v4 形态，Base UI 底座）。
 *
 * Base UI 的 Root/Track/Indicator 三层结构保留；表面类串对齐官方 v4
 * （track 透明、root 承载 bg-primary/20、indicator 按宽度百分比推进）。
 * 受控 API：value (0-100)。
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
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={clamped}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-primary/20",
        className,
      )}
      {...props}
    >
      <ProgressPrimitive.Track className="h-full w-full overflow-hidden rounded-full">
        <ProgressPrimitive.Indicator
          data-slot="progress-indicator"
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${clamped}%` }}
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  );
}

export { Progress };
export default Progress;

/**
 * skeleton.tsx — shadcn/ui Skeleton（官方 v4 形态）。
 *
 * motion-reduce:animate-none 为 leadero 补充（spec §1.11 降级动效契约）。
 *
 * @module react/components/ui/skeleton
 */

import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "animate-pulse rounded-md bg-accent motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };

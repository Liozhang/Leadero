/**
 * label.tsx — 表单 Label 组件。
 *
 * Base UI 当前版本无独立 label 模块（label 语义由 Field 组件或原生
 * <label> 提供）。本组件用原生 <label> + cn-label 类，保持 shadcn API
 * 兼容（htmlFor / children），消费端可无缝使用。
 *
 * @module react/components/ui/label
 */

import * as React from "react";
import { cn } from "@/lib/utils";

function Label({
  className,
  htmlFor,
  ...props
}: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      htmlFor={htmlFor}
      className={cn("cn-label flex items-center text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50", className)}
      {...props}
    />
  );
}

export { Label };
export default Label;

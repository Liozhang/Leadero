/**
 * switch.tsx — Base UI Switch（保留 leadero Toggle API）。
 *
 * 基于 @base-ui/react/switch，对外保持 leadero 原 Toggle API 不变
 * （checked/onChange/loading/disabled/ariaLabel），消费端零改动。
 *
 * 由原 Toggle.tsx 迁移而来（已在 Base UI Switch 之上，仅移动文件到小写
 * 命名 + cn-switch 类）。导出保留 Toggle 别名以兼容现有 import。
 *
 * @module react/components/ui/switch
 */

import * as React from "react";
import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

export interface ToggleProps {
  /** 当前开关状态 */
  checked: boolean;
  /** 切换回调（点击或键盘 Space 时触发，传新状态） */
  onChange: (next: boolean) => void;
  /** 切换中（禁用点击 + 视觉反馈，避免重复请求） */
  loading?: boolean;
  /** 禁用（灰色不可交互） */
  disabled?: boolean;
  /** 可访问名称（aria-label），必填——开关本身无可见文本 */
  ariaLabel: string;
}

function Toggle({
  checked,
  onChange,
  loading = false,
  disabled = false,
  ariaLabel,
}: ToggleProps): React.ReactElement {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled || loading}
      className={cn(
        "cn-switch inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-primary" : "bg-muted",
        loading && "animate-pulse motion-reduce:animate-none",
      )}
      aria-label={ariaLabel}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "cn-switch-thumb pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg ring-0 transition-transform",
          checked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Toggle };
export default Toggle;

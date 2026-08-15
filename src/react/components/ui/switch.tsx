/**
 * switch.tsx — shadcn/ui Switch（官方 v4 形态，Base UI 底座，leadero Toggle API）。
 *
 * 类串对齐 v4.shadcn.com 注册表；官方 data-[state=checked/unchecked] 翻译为
 * Base UI 的 data-checked / data-unchecked。对外 Toggle API
 * （checked/onChange/loading/disabled/ariaLabel）冻结不变。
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
        "peer group/switch inline-flex shrink-0 cursor-pointer items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:h-[1.15rem] data-checked:w-8 data-unchecked:h-[1.15rem] data-unchecked:w-8 data-checked:bg-primary data-unchecked:bg-input dark:data-unchecked:bg-input/80",
        loading && "animate-pulse motion-reduce:animate-none",
      )}
      aria-label={ariaLabel}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform data-checked:translate-x-[calc(100%-2px)] data-unchecked:translate-x-0 dark:data-checked:bg-primary-foreground dark:data-unchecked:bg-foreground",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Toggle };
export default Toggle;

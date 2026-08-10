/**
 * radio-group.tsx — shadcn Radio Group（Base UI Radio Group + Radio）。
 *
 * RadioGroup 来自 @base-ui/react/radio-group，Radio 来自 @base-ui/react/radio。
 * 用 cn-radio-group-* 类。
 * 受控 API：value/onValueChange，复合组件结构（RadioGroup + RadioGroupItem）。
 *
 * @module react/components/ui/radio-group
 */

import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { cn } from "@/lib/utils";

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive>) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn("cn-radio-group grid gap-2", className)}
      {...props}
    />
  );
}

function RadioGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof RadioPrimitive.Root>) {
  return (
    <RadioPrimitive.Root
      data-slot="radio-group-item"
      className={cn(
        "cn-radio-group-item cn-radio-group-item-aria aspect-square size-4 rounded-full border border-input text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <RadioPrimitive.Indicator className="cn-radio-group-indicator flex items-center justify-center">
        <span className="cn-radio-group-indicator-icon size-2 rounded-full bg-primary-foreground" />
      </RadioPrimitive.Indicator>
    </RadioPrimitive.Root>
  );
}

export { RadioGroup, RadioGroupItem };
export default RadioGroup;

/**
 * combobox.tsx — Base UI Combobox（保留 leadero SearchableSelect API，
 * 表面类串对齐官方 v4 Select 形态）。
 *
 * 基于 @base-ui/react/combobox，对外保持 SearchableSelect 的 API
 * （options/value/onChange/placeholder/className），消费端零改动。
 * 视觉：官方 trigger/content/item 类串（bg-popover / shadow-md /
 * data-[highlighted] 高亮），无 cn-* 依赖。
 *
 * Base UI Combobox 自带：过滤（contains）、键盘导航（Arrow/Enter/Escape）、
 * aria-activedescendant、失焦收起。无需手写。
 *
 * 用法：
 *   <SearchableSelect
 *     options={[{id:1,label:"A"},{id:2,label:"B"}]}
 *     value={v} onChange={set} placeholder="选择..."
 *   />
 *
 * @module react/components/ui/combobox
 */

import * as React from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReuiPortal } from "@/components/ui/reui-portal";
import { getString } from "@/utils/locale";

export interface SearchableSelectProps {
  options: Array<{ id: number | string; label: string }>;
  value?: number | string;
  onChange: (value: number | string | undefined) => void;
  placeholder?: string;
  className?: string;
  /** 追加到内部 Input 的类名（覆盖默认 w-full / h-9 等） */
  inputClassName?: string;
}

/**
 * SearchableSelect —— 可搜索下拉（基于 Base UI Combobox）。
 *
 * 值类型为 id（number|string）；Base UI 内部用 {value,label} 结构，
 * 封装层做 id↔value 映射，对外仍用 id。清除时 onChange(undefined)。
 */
function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  className,
  inputClassName,
}: SearchableSelectProps): React.ReactElement {
  const portalContainer = useReuiPortal();

  // Base UI 用 {value,label}；映射 id→value。value 类型保留原 id 类型。
  const items = options.map((o) => ({ value: o.id, label: o.label }));

  return (
    <ComboboxPrimitive.Root<string | number>
      items={items}
      // 受控 value：Base UI value 是 item.value（即原 id）；null=未选。
      value={value ?? null}
      onValueChange={(next) => {
        // next 是 item.value（number|string）或 null。null→undefined。
        onChange(next ?? undefined);
      }}
    >
      <div className={cn("relative", className)}>
        <div className="relative">
          <ComboboxPrimitive.Input
            data-slot="combobox-input"
            /* v1.63 C3：显式 data-size=default 让类串 data-[size=default]:h-8
               生效（32px 控件阶梯；不传时基线 h-9=36 脱阶梯、与同行 Select/
               Input 差 4px——同 select.tsx:72 制式）。 */
            data-size="default"
            className={cn(
              "flex h-9 items-center justify-between gap-2 rounded-[var(--radius-btn)] border border-input bg-transparent px-3 py-2 text-[length:var(--text-control)] whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:ring-destructive/40 data-[size=sm]:h-7 data-[size=default]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
              /* v1.63 C4：右内距按尾部占用动态预留——箭头常驻 24px；
                 有值时 × 让位到箭头左侧再加 28px，防长值文本压到 ×。 */
              value != null ? "pr-[52px]" : "pr-8",
              inputClassName,
            )}
            placeholder={placeholder || ""}
          />
          {/* v1.63 C4：下拉箭头常驻（原型 .comb comb-arrow 制式；此前无值时
              触发器伪装成普通输入框，下拉可供性缺失——Concepts 审计项）。 */}
          <ChevronDownIcon className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 opacity-50" />
          {value != null && (
            <button
              type="button"
              data-slot="combobox-clear"
              className="absolute right-8 top-1/2 -translate-y-1/2 inline-flex h-4 w-4 items-center justify-center text-muted-foreground hover:text-foreground"
              // 阻止 input blur（与原实现一致），防止点击 × 时下拉先收起
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(undefined);
              }}
              tabIndex={-1}
              title={String.fromCharCode(215)}
            >
              &times;
            </button>
          )}
        </div>
        <ComboboxPrimitive.Portal
          container={portalContainer?.current ?? undefined}
        >
          <ComboboxPrimitive.Positioner
            data-slot="combobox-positioner"
            className="relative z-dropdown"
          >
            <ComboboxPrimitive.Popup
              data-slot="combobox-content"
              /* v1.63 C2：宽度锁 --anchor-width（Base UI Positioner 下发的触发器
                 宽 CSS 变量）——此前弹层无任何宽度约束，宽度=最长选项单行
                 max-content（Filter by Item 选项是论文标题，点开即横贯整个
                 Hub 面板）。min-w 8rem 保窄触发器下限；box-border 防
                 border+padding 外溢（preflight 关闭无全局 border-box）。 */
              className="relative z-dropdown max-h-96 box-border w-[var(--anchor-width)] min-w-[180px] overflow-x-hidden overflow-y-auto rounded-[var(--radius-btn)] border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-md)] outline-none"
            >
              <ComboboxPrimitive.List>
                {(item: { value: number | string; label: string }) => (
                  <ComboboxPrimitive.Item
                    key={String(item.value)}
                    value={item.value}
                    data-slot="combobox-item"
                    title={item.label}
                    className="relative flex w-full cursor-default select-none items-center gap-2 rounded-sm py-1.5 pl-8 pr-2 text-[length:var(--text-control)] outline-hidden hover:bg-accent hover:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[selected]:font-medium"
                  >
                    {/* v1.63 C2：锁宽配套——长标题截两行防文字墙（列表顶满
                        max-h-96），悬停 title 看全文。 */}
                    <span className="min-w-0 flex-1 line-clamp-2">
                      {item.label}
                    </span>
                    {/* pl-8 一直为指示器留位；补上选中态 ✓（对齐 select.tsx） */}
                    <ComboboxPrimitive.ItemIndicator
                      data-slot="combobox-item-indicator"
                      className="absolute left-2 flex size-4 items-center justify-center"
                    >
                      <CheckIcon className="size-4" />
                    </ComboboxPrimitive.ItemIndicator>
                  </ComboboxPrimitive.Item>
                )}
              </ComboboxPrimitive.List>
              <ComboboxPrimitive.Empty
                data-slot="combobox-empty"
                className="relative flex w-full select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-[length:var(--text-control)] text-muted-foreground"
              >
                <span>{getString("ui-combobox-no-match")}</span>
              </ComboboxPrimitive.Empty>
            </ComboboxPrimitive.Popup>
          </ComboboxPrimitive.Positioner>
        </ComboboxPrimitive.Portal>
      </div>
    </ComboboxPrimitive.Root>
  );
}

export { SearchableSelect };
export default SearchableSelect;

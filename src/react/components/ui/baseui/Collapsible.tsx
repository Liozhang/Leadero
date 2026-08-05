/**
 * Collapsible — Base UI Collapsible 的 leadero 封装。
 *
 * 用于未来新增的标准 disclosure（展开/折叠切换）场景。现有定制实现
 * （CollapsibleBlock 的单向展开、RunErrorDisplay 的 atom 驱动、GrillCard
 * 的逐行展开）保持手写，因它们的语义超出标准 disclosure 范畴。
 *
 * portal：Collapsible 不需要 portal（内容原地展开/折叠），无 scope 风险。
 * 复用 .leadero-collapsible-* CSS（与 CollapsibleBlock 视觉风格一致）。
 *
 * 用法：
 *   <Collapsible>
 *     <Collapsible.Trigger>展开</Collapsible.Trigger>
 *     <Collapsible.Panel>折叠内容...</Collapsible.Panel>
 *   </Collapsible>
 *
 *   // 受控：
 *   <Collapsible open={isOpen} onOpenChange={setIsOpen}>...</Collapsible>
 *
 * @module react/components/ui/baseui/Collapsible
 */

import React from 'react';
import { Collapsible as BaseCollapsible } from '@base-ui/react/collapsible';

export interface CollapsibleProps {
  /** 受控开关。不传则非受控。 */
  open?: boolean;
  /** 默认开关（非受控初始值）。 */
  defaultOpen?: boolean;
  /** 开关变化回调。 */
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

/**
 * Collapsible —— 标准展开/折叠容器。
 *
 * namespace 形式暴露 Trigger/Panel，对应 Base UI Collapsible 子组件。
 * Base UI 自带 WAI-ARIA disclosure 模式（aria-expanded + aria-controls）。
 */
export const Collapsible: React.FC<CollapsibleProps> & {
  Trigger: typeof BaseCollapsible.Trigger;
  Panel: typeof BaseCollapsible.Panel;
} = ({ open, defaultOpen, onOpenChange, children }) => {
  const handleOpenChange = React.useCallback((next: boolean) => {
    onOpenChange?.(next);
  }, [onOpenChange]);
  return (
    <BaseCollapsible.Root open={open} defaultOpen={defaultOpen} onOpenChange={handleOpenChange}>
      {children}
    </BaseCollapsible.Root>
  );
};

Collapsible.Trigger = BaseCollapsible.Trigger;
Collapsible.Panel = BaseCollapsible.Panel;

export default Collapsible;

/**
 * SourcePills — "#itemID" 来源药丸行（Brain 域共享）。
 *
 * 点击在 Zotero 主面板定位该条目。此前 LensContradictionView 与
 * BrainGapsTab 各持一份逐字相同的实现（docs/component-audit-2026-08-14.md M-3）。
 *
 * @module react/components/Brain/SourcePills
 */
import React from "react";
import Button from "@/components/ui/button";
import { getString } from "../../utils/locale";

function openInZotero(pid: number): void {
  const z = (window as any).Zotero;
  z?.getActiveZoteroPane?.()?.selectItem?.(pid);
}

export function SourcePills({
  ids,
  titleKey,
  max,
}: {
  /** 要渲染的条目 ID（已去重，顺序保持）。 */
  ids: number[];
  /** 药丸的 title 提示文案键。 */
  titleKey: string;
  /** 最多显示个数；超出部分显示 "+N"。缺省全部显示。 */
  max?: number;
}): React.ReactElement | null {
  if (ids.length === 0) return null;
  const shown = max ? ids.slice(0, max) : ids;
  return (
    <>
      {shown.map((pid) => (
        <Button
          key={pid}
          type="button"
          variant="ghost"
          className="leadero-brain-gap-source h-auto rounded-[var(--radius-sm)] px-1 py-0.5 font-normal text-[length:var(--text-2xs)] hover:bg-[var(--leadero-brand-bg)] hover:text-[var(--leadero-brand)]"
          title={getString(titleKey)}
          onClick={() => openInZotero(pid)}
        >
          #{pid}
        </Button>
      ))}
      {max !== undefined && ids.length > max && (
        <span className="leadero-brain-gap-source-more">
          +{ids.length - max}
        </span>
      )}
    </>
  );
}

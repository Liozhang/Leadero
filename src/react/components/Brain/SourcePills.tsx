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
import { semanticRequest } from "../../utils/semanticBridge";
import { handleUiError } from "../../utils/errorHandler";
import { zoteroNotify } from "@/utils/zoteroNotification";

/* 定位条目走后端桥（semantic.openItem，与 useSemanticSearchState.handleOpenItem
   同一通道）。此前直取 window.Zotero——React iframe 无该全局，点击在 Hub 内
   静默失效（2026-08-25 审计批 D）；失败经 zoteroNotify 反馈。 */
function openInZotero(pid: number): void {
  semanticRequest("semantic.openItem", { itemID: pid }).catch((e: unknown) => {
    zoteroNotify(handleUiError(e));
  });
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
          className="leadero-brain-gap-source"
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

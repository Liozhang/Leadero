/**
 * RestartHint — settings section 中"需重启 Zotero 生效"的通用提示行。
 *
 * 替代此前 4 处重复的
 *   <div className="hub-settings-restart-hint">
 *     <AlertCircleIconSvg size={ICON.base} />
 *     {text}
 *   </div>
 * 样板（ItemColumns / Scihub / Mcp / Brain）。
 *
 * @module react/components/Hub/settings/RestartHint
 */
import React from "react";
import { AlertCircleIconSvg } from "../../../../utils/icons";
import { ICON } from "../../../../utils/iconSizes";

export function RestartHint({
  children,
}: {
  /** 提示文本（通常是 locale getString 调用结果）。 */
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="hub-settings-restart-hint">
      <AlertCircleIconSvg size={ICON.base} />
      {children}
    </div>
  );
}

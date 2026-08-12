/**
 * BackendEventToastBridge —— 订阅后端通知事件并以 Toast 形式呈现。
 *
 * 必须挂载在 <ToastProvider> 内部（依赖 useToast）。
 *
 * 当前处理：
 *   - navigateToPdfFailed：点击 `[[itemId:N]]` 引用后，后端找不到对应文献
 *     或 PDF 附件时推送。此前为静默失败（用户无任何反馈）。
 *
 * 设计为 children 透传，便于在挂载点的 <ToastProvider> 内层包裹一次即可。
 *
 * @module react/components/ui/BackendEventToastBridge
 */

import React, { useEffect } from "react";
import { useToast } from "./Toast";
import { onBackendEvent } from "../../utils/bridge";

export function BackendEventToastBridge({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const toast = useToast();

  useEffect(() => {
    // 引用点击失败：区分"文献未找到"与"无 PDF 附件"两种情况。
    const off = onBackendEvent("navigateToPdfFailed", (payload: any) => {
      const reason = payload?.reason;
      const message =
        reason === "no-pdf-attachment"
          ? "该文献未找到 PDF 附件，无法跳转。"
          : "未找到该文献（可能文献库尚未同步至当前设备）。";
      toast.warning(message, 4000);
    });
    return off;
  }, [toast]);

  return <>{children}</>;
}

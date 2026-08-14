/**
 * BackendEventToastBridge —— 订阅后端通知事件并以 Toast 形式呈现。
 *
 * 必须挂载在 <ToastProvider> 内部（依赖 useToast）。
 *
 * 当前处理：
 *   - navigateToPdfFailed：点击 `[[itemId:N]]` 引用后，后端找不到对应文献
 *     或 PDF 附件时推送。此前为静默失败（用户无任何反馈）。
 *   - recommend_added / recommend_add_failed：推荐面板右键「添加到集合」
 *     的入库结果反馈（成功/失败均推送）。
 *
 * 设计为 children 透传，便于在挂载点的 <ToastProvider> 内层包裹一次即可。
 *
 * @module react/components/ui/BackendEventToastBridge
 */

import React, { useEffect } from "react";
import { useToast } from "./Toast";
import { onBackendEvent } from "../../utils/bridge";
import { getString } from "../../utils/locale";

export function BackendEventToastBridge({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const toast = useToast();

  useEffect(() => {
    // 引用点击失败：区分"文献未找到"与"无 PDF 附件"两种情况。
    const offNav = onBackendEvent("navigateToPdfFailed", (payload: any) => {
      const reason = payload?.reason;
      const message =
        reason === "no-pdf-attachment"
          ? getString("chat-citation-nav-no-pdf")
          : getString("chat-citation-nav-not-found");
      toast.warning(message, 4000);
    });
    // 推荐面板右键入库：成功提示（面板自身监听同一 progress 事件刷新列表）
    const offProgress = onBackendEvent("progress", (event: any) => {
      if (event?.type === "recommend_added") {
        toast.success(
          getString("recommend-add-success", {
            args: { title: event?.title || event?.doi || "" },
          }),
          4000,
        );
      } else if (event?.type === "recommend_add_failed") {
        toast.warning(
          event?.error ||
            getString("recommend-add-failed", { args: { title: "" } }),
          4000,
        );
      }
    });
    return () => {
      offNav();
      offProgress();
    };
  }, [toast]);

  return <>{children}</>;
}

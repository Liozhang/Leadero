/**
 * DiscussionContext — React Context wrapping useDiscussionPane.
 *
 * v1.53 审计批 C1：原 DiscussPane → DiscussionPanel 的 20+ props 隧道收敛为
 * context 供给（照 ResearchHubContext 三件套模式）。Provider 在 DiscussPane
 * 顶层挂载（keep-alive 下持久），消息流 / 控制面板 / 插话输入经
 * useDiscussionPaneContext 取数，不再逐层透传。
 */

import { createContext, useContext } from 'react';
import { useDiscussionPane } from './useDiscussionPane';

type DiscussionPaneValue = ReturnType<typeof useDiscussionPane>;

const DiscussionPaneContext = createContext<DiscussionPaneValue | null>(null);

export function DiscussionPaneProvider({
  isActive,
  children,
}: {
  isActive: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  const d = useDiscussionPane(isActive);
  return (
    <DiscussionPaneContext.Provider value={d}>
      {children}
    </DiscussionPaneContext.Provider>
  );
}

export function useDiscussionPaneContext(): DiscussionPaneValue {
  const ctx = useContext(DiscussionPaneContext);
  if (!ctx)
    throw new Error(
      'useDiscussionPaneContext must be used within DiscussionPaneProvider',
    );
  return ctx;
}

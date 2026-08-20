/**
 * SectionLoading — 统一的 settings section 加载占位。
 *
 * 所有需要异步加载的 section 使用本组件，保证 loading 视觉一致，
 * 消除之前 4 种不同写法的跳变。实现委托 ui/LoadingState（§21.2 单一来源）。
 *
 * @module react/components/Hub/settings/SectionLoading
 */
import React from "react";
import { LoadingState } from "@/components/ui/LoadingState";

export function SectionLoading({
  title,
}: {
  title?: React.ReactNode;
} | undefined = {}): React.ReactElement {
  return <LoadingState title={title} />;
}

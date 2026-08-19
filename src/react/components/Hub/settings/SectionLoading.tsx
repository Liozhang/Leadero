/**
 * SectionLoading — 统一的 settings section 加载占位。
 *
 * 所有需要异步加载的 section 使用本组件，保证 loading 视觉一致
 * （EmptyState busy + Spinner 20px），消除之前 4 种不同写法的跳变。
 *
 * @module react/components/Hub/settings/SectionLoading
 */
import React from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";

export function SectionLoading({
  title,
}: {
  title?: React.ReactNode;
} | undefined = {}): React.ReactElement {
  return <EmptyState busy icon={<Spinner size={16} />} title={title} />;
}

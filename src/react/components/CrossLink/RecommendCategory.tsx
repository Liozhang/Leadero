/**
 * RecommendCategory — Collapsible category group for recommendations.
 *
 * UX-M37: 第一个挂载的分类默认展开（模块级 claim 标记，见 firstCategoryClaimed）；
 * loading 时渲染 shimmer 骨架行（leadero-shimmer-line）而非 12px 裸 spinner。
 * UX-M36: 本地 dismiss 状态 — 隐藏的条目头部显示"已隐藏 N 条"+ 撤销按钮。
 */

import React, { useEffect, useState } from "react";
import type { RecommendCategory as RecommendCategoryType } from "../../../core/crosslink/PaperRecommendService";
import type { RecommendedPaper } from "../../../core/crosslink/PaperRecommendService";
import { RecommendItem } from "./RecommendItem";
import { getString } from "../../utils/locale";
import Button, { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface RecommendCategoryProps {
  category: RecommendCategoryType;
  /** Item whose recommendations are shown (passed through to items) */
  sourceItemId?: number | null;
}

const CATEGORY_LABEL_KEYS: Record<string, string> = {
  citations: "recommend-category-citations",
  cited_by: "recommend-category-cited-by",
  similar: "recommend-category-similar",
  in_library: "recommend-category-in-library",
};

/** UX-M37: PaperRecommendPanel 按 map 顺序渲染分类，首个挂载者认领"默认展开"。
 *  认领者卸载时释放标记，面板重开（或分类集合整体更换）后新的首个分类可再次认领。 */
let firstCategoryClaimed = false;

/** dismiss 去重 key（与 RecommendItem 列表 key 规则一致） */
function paperKey(paper: RecommendedPaper, index: number): string {
  return paper.itemId ? `item-${paper.itemId}` : `${paper.title}-${index}`;
}

/** loading 骨架行数（数量未知，2-3 行示意即可） */
const SKELETON_ROWS = 3;

export function RecommendCategory({
  category,
  sourceItemId,
}: RecommendCategoryProps) {
  // UX-M37: 第一个分类默认展开（懒初始化认领，仅一次）
  const [expanded, setExpanded] = useState(() => {
    if (firstCategoryClaimed) return false;
    firstCategoryClaimed = true;
    return true;
  });
  // UX-M36: 本次会话内被 dismiss 的条目 key 集合
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(new Set());

  // 认领者卸载时释放"首个"标记（面板关闭/重开场景）
  const claimedRef = React.useRef(expanded);
  useEffect(() => {
    if (!claimedRef.current) return;
    return () => {
      firstCategoryClaimed = false;
    };
  }, []);

  const label = getString(CATEGORY_LABEL_KEYS[category.key]) || category.key;

  const visiblePapers = category.papers
    .map((paper, index) => ({ paper, index }))
    .filter(({ paper, index }) => !dismissedKeys.has(paperKey(paper, index)));
  const count = visiblePapers.length;
  const isLoading = category.loading;
  const hasError = !!category.error;
  const isEmpty =
    !isLoading && !hasError && count === 0 && dismissedKeys.size === 0;

  // Hide categories with no DOI error
  if (category.error === "no_doi") return null;

  return (
    <div className="recommend-category">
      {/* HTML 不允许 button 嵌套 button（内层 undo 是真 Button），外层用
          div role=button：样式经 buttonVariants 与原 Button 完全一致。 */}
      <div
        role="button"
        tabIndex={0}
        className={cn(
          buttonVariants({
            variant: "ghost",
            className: "recommend-category-header w-full justify-between",
          }),
        )}
        onClick={(e) => {
          // 内层 undo 按钮动作不同且已自行 stopPropagation；
          // 再按选择器忽略内层交互控件冒泡的点击，防止误触折叠。
          if (
            (e.target as HTMLElement).closest(
              "button,input,[role='menuitem'],a,select,textarea",
            )
          )
            return;
          setExpanded(!expanded);
        }}
        onKeyDown={(e) => {
          // 焦点在内层 undo 按钮时，Enter/Space 归内层处理
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setExpanded(!expanded);
          }
        }}
      >
        <span className="recommend-category-arrow">
          {expanded ? "\u25BC" : "\u25B6"}
        </span>
        <span className="recommend-category-label">{label}</span>
        <span className="recommend-category-count">
          {isLoading ? "..." : count}
        </span>
        {/* UX-M36: dismiss 撤销入口 — 隐藏条目后仍可见可恢复 */}
        {dismissedKeys.size > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="flex-shrink-0 text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)] underline underline-offset-2"
            onClick={(e) => {
              e.stopPropagation();
              setDismissedKeys(new Set());
            }}
          >
            {getString("ux3-rec-hidden-count", { count: dismissedKeys.size })}
            {" · "}
            {getString("ux3-rec-undo-dismiss")}
          </Button>
        )}
      </div>

      {expanded && (
        <div className="recommend-category-content">
          {/* UX-M37: 数量未知的加载态渲染 shimmer 骨架行，替代裸 spinner */}
          {isLoading && (
            <div className="recommend-category-loading flex flex-col gap-[var(--space-1)] py-[var(--space-1)]">
              {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                <div
                  key={i}
                  className={`leadero-shimmer-line${i === 1 ? " w-70" : ""}${i === 2 ? " short" : ""}`}
                />
              ))}
            </div>
          )}
          {hasError && !isLoading && (
            <div className="recommend-category-error">
              {getString("recommend-category-error")}
            </div>
          )}
          {isEmpty && !isLoading && (
            <div className="common-no-results">
              {getString("common-no-results")}
            </div>
          )}
          {!isLoading &&
            visiblePapers.map(({ paper, index }) => (
              <RecommendItem
                key={paperKey(paper, index)}
                paper={paper}
                sourceItemId={sourceItemId}
                onDismiss={() =>
                  setDismissedKeys((prev) =>
                    new Set(prev).add(paperKey(paper, index)),
                  )
                }
              />
            ))}
        </div>
      )}
    </div>
  );
}

/**
 * QuickStartHero — 讨论室群聊化入口：hero 输入框（说一句话即开）。
 *
 * §16.5 键盘约定：Enter 发送；busy 期间按钮显示"正在召集…"；失败信息
 * 持久显示（下次尝试清除）。论文锚定（2026-08-21 裁决：自动 + 手动兜底）：
 * 挂载时主窗口恰好单选一篇文献型条目则自动锚定；未锚定时「锚定文献」
 * 按钮展开 searchLibrary 搜索。
 * 从 DiscussPane.tsx 拆出（2026-08-22 组件复杂度整理批）。
 *
 * @module react/components/Hub/discussion/QuickStartHero
 */

import React, { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SearchInput } from "@/components/ui/SearchInput";
import { useAutoResize } from "../../../hooks/useAutoResize";
import { hubRequest, } from "../../../utils/hubBridge";
import { bridgeRequest } from "../../../utils/bridge";
import { getString } from "../../../utils/locale";

export interface AnchorItem {
  id: number;
  title: string;
}

/** 非文献型条目不作为讨论锚点（attachment/note 无可讨论的学术内容） */
const NON_LITERATURE_TYPES = new Set(["attachment", "note"]);

export function QuickStartHero({
  onSubmit,
}: {
  onSubmit: (
    text: string,
    topicItemId?: number,
  ) => Promise<string | undefined>;
}): React.ReactElement {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(160);
  const [anchor, setAnchor] = useState<AnchorItem | null>(null);
  const [anchorSearchOpen, setAnchorSearchOpen] = useState(false);
  const [anchorQuery, setAnchorQuery] = useState("");
  const [anchorResults, setAnchorResults] = useState<AnchorItem[] | null>(null);
  const [anchorSearching, setAnchorSearching] = useState(false);

  useEffect(() => {
    if (textareaRef.current) resize(textareaRef.current);
  }, [text, resize]);

  // 自动识别：挂载时主窗口单选一篇文献 → 自动锚定（多选/无选中不预填）
  useEffect(() => {
    void (async () => {
      try {
        const items = await hubRequest<
          Array<{ id: number; title: string; data?: { itemType?: string } }>
        >("zotero.getSelectedItems");
        const lit = (items ?? []).filter(
          (it) =>
            typeof it?.id === "number" &&
            it?.data?.itemType &&
            !NON_LITERATURE_TYPES.has(it.data.itemType),
        );
        if (lit.length === 1) {
          setAnchor({ id: lit[0].id, title: lit[0].title ?? String(lit[0].id) });
        }
      } catch {
        /* 桥不可用/无选中——静默，手动兜底仍可用 */
      }
    })();
  }, []);

  // 手动兜底：searchLibrary 检索（debounce 400ms，同 setup 向导）
  useEffect(() => {
    if (!anchorSearchOpen) return;
    const q = anchorQuery.trim();
    if (!q) {
      setAnchorResults(null);
      return;
    }
    setAnchorSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await bridgeRequest<AnchorItem[]>(
          "zotero.searchLibrary",
          { query: q, maxResults: 8 },
        );
        setAnchorResults(results ?? []);
      } catch {
        setAnchorResults([]);
      } finally {
        setAnchorSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [anchorQuery, anchorSearchOpen]);

  const pickAnchor = (item: AnchorItem) => {
    setAnchor(item);
    setAnchorSearchOpen(false);
    setAnchorQuery("");
    setAnchorResults(null);
    if (textareaRef.current) textareaRef.current.focus();
  };

  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    const err = await onSubmit(value, anchor?.id);
    setBusy(false);
    if (err) {
      setError(err);
    } else {
      setText("");
    }
  };

  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="rounded-[10px] border border-input px-[var(--space-3)] py-[var(--space-2)] transition-colors focus-within:border-[color:var(--accent-blue)]">
        <Textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={3}
          aria-label={getString("discussion-quickstart-placeholder")}
          placeholder={getString("discussion-quickstart-placeholder")}
          className="min-h-[66px] w-full resize-none border-0 bg-transparent p-0 [font:var(--ui-font-meta)] leading-relaxed focus-visible:ring-0 focus-visible:outline-none"
        />
      </div>
      {/* 论文锚定行：已锚定 chip（可清除）/ 未锚定「锚定文献」按钮 + 搜索兜底 */}
      {anchor ? (
        <div className="flex items-center gap-[var(--space-2)] rounded-md border border-border px-[var(--space-2)] py-[var(--space-1)]">
          <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)] text-foreground">
            {anchor.title}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAnchor(null)}
          >
            {getString("discussion-clear-selection")}
          </Button>
        </div>
      ) : anchorSearchOpen ? (
        <div className="flex flex-col gap-[var(--space-1)]">
          <SearchInput
            size="sm"
            autoFocus
            value={anchorQuery}
            onChange={(e) => setAnchorQuery(e.target.value)}
            placeholder={getString("discussion-setup-item-placeholder")}
          />
          {anchorResults && (
            <ul className="flex max-h-40 flex-col overflow-y-auto scrollbar">
              {anchorResults.map((item) => (
                <li key={item.id}>
                  <Button
                    variant="ghost"
                    className="flex min-h-[var(--row-height-md)] w-full items-center rounded-md px-[var(--space-2)] text-left"
                    onClick={() => pickAnchor(item)}
                  >
                    <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)] text-foreground">
                      {item.title}
                    </span>
                  </Button>
                </li>
              ))}
              {anchorResults.length === 0 && !anchorSearching && (
                <li className="px-[var(--space-2)] py-[var(--space-2)] [font:var(--ui-font-meta)] text-muted-foreground">
                  —
                </li>
              )}
            </ul>
          )}
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAnchorSearchOpen(false);
                setAnchorQuery("");
                setAnchorResults(null);
              }}
            >
              {getString("discussion-anchor-cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAnchorSearchOpen(true)}
          >
            {getString("discussion-anchor-button")}
          </Button>
        </div>
      )}
      <div className="flex items-center justify-between gap-[var(--space-2)]">
        {error ? (
          <p role="alert" className="min-w-0 flex-1 [font:var(--ui-font-meta)] text-destructive">
            {error}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        <Button disabled={!text.trim() || busy} onClick={() => void submit()}>
          {busy
            ? getString("discussion-quickstart-busy")
            : getString("discussion-quickstart-send")}
        </Button>
      </div>
    </div>
  );
}

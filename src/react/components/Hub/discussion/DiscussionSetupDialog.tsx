/**
 * DiscussionSetupDialog — 新建讨论（决策 2/3：soul 系统选角 + 临时角色 + paper 锚定）。
 *
 * spec 映射：
 * - Dialog 走 §6.2 Hub 对话框约定（header/body/操作栏三段，max-w-lg）
 * - 参与者多选 = Checkbox 列表 + SearchInput(sm) 过滤（§5.4 批量选择对象语义）
 * - paper 锚定 = SearchInput(sm) + 单选列表（zotero.searchLibrary，debounce 400ms）
 * - 临时角色 = 内联表单（名字+一句人设 → discussion.createSoul → addCustomSoul 落库可复用）
 * - 主题 = Input 自由文本（无锚定 paper 时的兜底）
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchInput } from "@/components/ui/SearchInput";
import { Input } from "@/components/ui/input";
import type { SoulConfig } from "../../../../types/soul";
import { getString } from "../../../../utils/locale";
import { bridgeRequest } from "../../../utils/bridge";

interface DiscussionSetupDialogProps {
  open: boolean;
  souls: SoulConfig[];
  onOpenChange: (open: boolean) => void;
  /** 返回 promise；resolve = 创建成功（关闭），reject = 失败（保持打开） */
  onCreate: (opts: {
    participants: string[];
    topicItemId?: number;
    topicText?: string;
    title?: string;
  }) => Promise<void>;
  /** B3：临时角色创建成功后回传（父层刷新 souls 列表） */
  onSoulCreated: (soul: { id: string; name: string }) => void;
}

interface LibraryItem {
  id: number;
  title: string;
  firstCreator: string;
  date: string;
  itemType: string;
}

export function DiscussionSetupDialog({
  open,
  souls,
  onOpenChange,
  onCreate,
  onSoulCreated,
}: DiscussionSetupDialogProps): React.ReactElement {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [topic, setTopic] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // B3：paper 锚定（zotero.searchLibrary 检索 + 单选）
  const [itemQuery, setItemQuery] = useState("");
  const [itemResults, setItemResults] = useState<LibraryItem[] | null>(null);
  const [itemSearching, setItemSearching] = useState(false);
  const [topicItemId, setTopicItemId] = useState<LibraryItem | null>(null);
  // B3：临时角色内联创建（决策 2）
  const [newSoulName, setNewSoulName] = useState("");
  const [newSoulPersona, setNewSoulPersona] = useState("");
  const [newSoulBusy, setNewSoulBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return souls;
    return souls.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.personality ?? "").toLowerCase().includes(q),
    );
  }, [souls, query]);

  // 条目检索（debounce 400ms；空查询清空结果）
  useEffect(() => {
    const q = itemQuery.trim();
    if (!q) {
      setItemResults(null);
      return;
    }
    setItemSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await bridgeRequest<LibraryItem[]>(
          "zotero.searchLibrary",
          { query: q, maxResults: 8 },
        );
        setItemResults(results ?? []);
      } catch {
        setItemResults([]);
      } finally {
        setItemSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [itemQuery]);

  const canStart = selected.size >= 2 && !creating;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateSoul = async () => {
    const name = newSoulName.trim();
    const personality = newSoulPersona.trim();
    if (!name || !personality || newSoulBusy) return;
    setNewSoulBusy(true);
    setError(null);
    try {
      const soul = await bridgeRequest<{ id: string; name: string }>(
        "discussion.createSoul",
        { name, personality },
      );
      if (soul?.id) {
        setSelected((prev) => new Set(prev).add(soul.id));
        onSoulCreated(soul);
        setNewSoulName("");
        setNewSoulPersona("");
      }
    } catch {
      setError(getString("discussion-soul-create-failed"));
    } finally {
      setNewSoulBusy(false);
    }
  };

  const handleStart = async () => {
    setCreating(true);
    setError(null);
    try {
      await onCreate({
        participants: Array.from(selected),
        topicItemId: topicItemId?.id,
        topicText: topic.trim() || topicItemId?.title || undefined,
        title: topic.trim() || topicItemId?.title || undefined,
      });
      // 创建成功：重置并关闭
      setSelected(new Set());
      setTopic("");
      setTopicItemId(null);
      setItemQuery("");
      setItemResults(null);
      onOpenChange(false);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-0">
        <DialogHeader className="px-[var(--space-4)] pt-[var(--space-4)] pb-[var(--space-2)]">
          <DialogTitle className="text-[length:var(--text-lg)] font-semibold">
            {getString("discussion-setup-title")}
          </DialogTitle>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-[var(--space-4)] overflow-y-auto scrollbar px-[var(--space-4)] pb-[var(--space-3)]">
          {/* paper 锚定（决策 3 批次 3：单选，选中后作为讨论锚点注入参与者上下文） */}
          <section className="flex flex-col gap-[var(--space-2)]">
            <label
              htmlFor="discussion-setup-item"
              className="text-[length:var(--text-xs)] font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {getString("discussion-setup-topic-item")}
            </label>
            <SearchInput
              id="discussion-setup-item"
              size="sm"
              value={itemQuery}
              onChange={(e) => setItemQuery(e.target.value)}
              placeholder={getString("discussion-setup-item-placeholder")}
            />
            {topicItemId && (
              <div className="flex items-center gap-[var(--space-2)] rounded-md border border-border px-[var(--space-2)] py-[var(--space-1)]">
                <span className="min-w-0 flex-1 truncate text-[length:var(--text-xs)] text-foreground">
                  {topicItemId.title}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setTopicItemId(null)}
                >
                  {getString("discussion-clear-selection")}
                </Button>
              </div>
            )}
            {!topicItemId && itemResults && (
              <ul className="flex max-h-40 flex-col overflow-y-auto scrollbar">
                {itemResults.map((item) => (
                  <li key={item.id}>
                    <Button
                      variant="ghost"
                      className="flex min-h-[var(--row-height-md)] w-full items-center gap-[var(--space-2)] rounded-md px-[var(--space-2)] text-left"
                      onClick={() => setTopicItemId(item)}
                    >
                      <span className="min-w-0 flex-1 truncate text-[length:var(--text-sm)] text-foreground">
                        {item.title}
                      </span>
                      <span className="shrink-0 text-[length:var(--text-3xs)] text-muted-foreground">
                        {item.firstCreator} {item.date}
                      </span>
                    </Button>
                  </li>
                ))}
                {itemResults.length === 0 && !itemSearching && (
                  <li className="px-[var(--space-2)] py-[var(--space-2)] text-[length:var(--text-xs)] text-muted-foreground">
                    —
                  </li>
                )}
              </ul>
            )}
          </section>

          {/* 主题（可选，paper 未锚定时的自由主题） */}
          <section className="flex flex-col gap-[var(--space-2)]">
            <label
              htmlFor="discussion-setup-topic"
              className="text-[length:var(--text-xs)] font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {getString("discussion-setup-topic")}
            </label>
            <Input
              id="discussion-setup-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={getString("discussion-setup-topic-text")}
            />
          </section>

          {/* 参与者选择：SearchInput + Checkbox 列表 */}
          <section className="flex min-h-0 flex-col gap-[var(--space-2)]">
            <label
              htmlFor="discussion-setup-search"
              className="text-[length:var(--text-xs)] font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {getString("discussion-setup-participants")}（{selected.size}）
            </label>
            <SearchInput
              id="discussion-setup-search"
              size="sm"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={getString("discussion-setup-search-placeholder")}
            />
            <ul className="flex max-h-64 flex-col overflow-y-auto scrollbar">
              {filtered.map((soul) => (
                <li key={soul.id}>
                  <label className="flex min-h-[var(--row-height-md)] cursor-pointer items-center gap-[var(--space-2)] rounded-md px-[var(--space-2)] hover:bg-[color:var(--hub-bg-hover)]">
                    <Checkbox
                      checked={selected.has(soul.id)}
                      onChange={() => toggle(soul.id)}
                      aria-label={soul.name}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[length:var(--text-sm)] text-foreground">
                        {soul.name}
                      </span>
                      <span className="block truncate text-[length:var(--text-xs)] text-muted-foreground">
                        {soul.personality}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
              {filtered.length === 0 && (
                <li className="px-[var(--space-2)] py-[var(--space-3)] text-[length:var(--text-xs)] text-muted-foreground">
                  —
                </li>
              )}
            </ul>
            {/* 临时角色内联创建（决策 2）：名字+一句人设，落库可跨讨论复用 */}
            <div className="flex flex-col gap-[var(--space-2)] rounded-md border border-border p-[var(--space-2)]">
              <span className="text-[length:var(--text-xs)] font-medium text-foreground">
                {getString("discussion-new-soul")}
              </span>
              <div className="flex flex-col gap-[var(--space-1-5)]">
                <Input
                  value={newSoulName}
                  onChange={(e) => setNewSoulName(e.target.value)}
                  placeholder={getString("discussion-new-soul-name")}
                  aria-label={getString("discussion-new-soul-name")}
                />
                <Input
                  value={newSoulPersona}
                  onChange={(e) => setNewSoulPersona(e.target.value)}
                  placeholder={getString("discussion-new-soul-personality")}
                  aria-label={getString("discussion-new-soul-personality")}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    newSoulBusy ||
                    !newSoulName.trim() ||
                    !newSoulPersona.trim()
                  }
                  onClick={handleCreateSoul}
                >
                  {getString("discussion-new-soul-create")}
                </Button>
              </div>
            </div>
          </section>

          {error && (
            <p className="text-[length:var(--text-xs)] text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-[var(--space-2)] border-t border-border px-[var(--space-4)] py-[var(--space-3)]">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {getString("discussion-setup-cancel")}
          </Button>
          <Button disabled={!canStart} onClick={handleStart}>
            {getString("discussion-setup-start")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

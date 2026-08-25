/**
 * QuickStartHero — 讨论室群聊化入口：hero 输入框（说一句话即开）。
 *
 * §16.5 键盘约定：Enter 发送；busy 期间按钮显示"正在召集…"；失败信息
 * 持久显示（下次尝试清除）。
 * 从 DiscussPane.tsx 拆出（2026-08-22 组件复杂度整理批）。
 *
 * @module react/components/Hub/discussion/QuickStartHero
 */

import React, { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAutoResize } from "../../../hooks/useAutoResize";
import { hubRequest, } from "../../../utils/hubBridge";
import { getString } from "../../../utils/locale";

export function QuickStartHero({
  onSubmit,
}: {
  onSubmit: (text: string) => Promise<string | undefined>;
}): React.ReactElement {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(160);

  useEffect(() => {
    if (textareaRef.current) resize(textareaRef.current);
  }, [text, resize]);

  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    const err = await onSubmit(value);
    setBusy(false);
    if (err) {
      setError(err);
    } else {
      setText("");
    }
  };

  const startButton = (
    <Button disabled={!text.trim() || busy} onClick={() => void submit()}>
      {busy
        ? getString("discussion-quickstart-busy")
        : getString("discussion-new")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="rounded-[var(--radius-btn)] border border-input px-[var(--space-3)] py-[var(--space-2)] transition-colors focus-within:border-[color:var(--text-secondary)]">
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
          className="min-h-[var(--row-height-lg)] w-full resize-none border-0 bg-transparent p-0 [font:var(--ui-font-meta)] leading-relaxed focus-visible:ring-0 focus-visible:outline-none"
        />
      </div>
      <div className="flex items-center justify-end gap-[var(--space-2)]">
        {startButton}
      </div>
      {/* 失败信息持久显示（独立成行，下次尝试清除） */}
      {error && (
        <p role="alert" className="min-w-0 [font:var(--ui-font-meta)] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * DiscussionInterjectInput — 插话输入（§16.5 约定的紧凑形态）。
 *
 * 复用 ChatInput 的原语（Textarea + useAutoResize + Enter 发送/Shift+Enter
 * 换行）而非整组件——ChatInput 深耦合 chat 会话 atoms（undo/slash/附件/
 * activeSessionId），拖进讨论室会带进 chat 语义。§16.5 的容器配方
 * （fill-senary 底 + 1px 边框 + 圆角 10px + :focus-within 焦点环）在此保留。
 */

import React, { useEffect, useRef } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useAutoResize } from "../../../hooks/useAutoResize";
import { getString } from "../../../utils/locale";

interface DiscussionInterjectInputProps {
  disabled?: boolean;
  /** 运行中提示：消息将注入当前发言（steer 语义） */
  running?: boolean;
  onSend: (content: string) => void;
}

export function DiscussionInterjectInput({
  disabled,
  running,
  onSend,
}: DiscussionInterjectInputProps): React.ReactElement {
  const [text, setText] = React.useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(120);

  useEffect(() => {
    if (textareaRef.current) resize(textareaRef.current);
  }, [text, resize]);

  const send = () => {
    const value = text.trim();
    if (!value || disabled) return;
    onSend(value);
    setText("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="discussion-interject flex flex-col gap-[var(--space-1)] px-[var(--space-3)] pb-[var(--space-3)]">
      {running && (
        <p className="pl-[var(--space-1)] [font:var(--ui-font-caption)] text-muted-foreground">
          {getString("discussion-interject-running-hint")}
        </p>
      )}
      <div className="rounded-[var(--radius-btn)] border border-input px-[var(--space-2-5)] py-[var(--space-1-5)] transition-colors focus-within:border-[color:var(--fill-secondary)]">
        <Textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          rows={2}
          aria-label={getString("discussion-interject-placeholder")}
          placeholder={getString("discussion-interject-placeholder")}
          className="min-h-[var(--row-height-md)] w-full resize-none border-0 bg-transparent p-0 [font:var(--ui-font-meta)] leading-relaxed focus-visible:ring-0 focus-visible:outline-none"
        />
        {/* 发送入口可视化（2026-08-24 修复批）：此前仅 Enter 可发，
            与 hero Start 按钮同属「发送入口不可见」问题 */}
        <div className="flex justify-end pt-[var(--space-1)]">
          <Button
            variant="ghost"
            size="sm"
            disabled={!text.trim() || disabled}
            onClick={send}
          >
            {getString("discussion-interject-send")}
          </Button>
        </div>
      </div>
    </div>
  );
}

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
import { useAutoResize } from "../../../hooks/useAutoResize";
import { getString } from "../../../../utils/locale";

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const value = text.trim();
      if (!value || disabled) return;
      onSend(value);
      setText("");
    }
  };

  return (
    <div className="discussion-interject flex flex-col gap-[var(--space-1)] px-[var(--space-3)] pb-[var(--space-3)]">
      {running && (
        <p className="pl-[var(--space-1)] text-[length:var(--text-3xs)] text-muted-foreground">
          {getString("discussion-interject-running-hint")}
        </p>
      )}
      <div className="discussion-interject-shell rounded-[10px] border border-input bg-[color:var(--fill-senary)] px-[var(--space-2-5)] py-[var(--space-1-5)] transition-colors focus-within:border-[color:var(--accent-blue)] focus-within:ring-[3px] focus-within:ring-[color:var(--accent-blue-ring,var(--accent-blue))] focus-within:ring-opacity-30">
        <Textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          rows={2}
          aria-label={getString("discussion-interject-placeholder")}
          placeholder={getString("discussion-interject-placeholder")}
          className="min-h-[44px] w-full resize-none border-0 bg-transparent p-0 text-[length:var(--text-sm)] leading-relaxed focus-visible:ring-0 focus-visible:outline-none"
        />
      </div>
    </div>
  );
}

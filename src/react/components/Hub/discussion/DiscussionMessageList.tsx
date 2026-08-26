/**
 * DiscussionMessageList — 讨论室多角色消息流（spec §16.9 立法草案）。
 *
 * 继承 §16 聊天规格的差异点：
 * - 参与者发言 = 助手语义：无气泡、左对齐全宽（§16.1 [MUST]），
 *   前缀行 = Avatar 字形 + soul 名（meta 12px）；正文走 .leadero-markdown.prose
 *   管线（Newsreader 衬线正文，G6 三处合法栖身地之一）
 * - 用户插话 = 用户消息语义：右对齐气泡（--user-bubble-bg、radius-btn 8px、
 *   max-width 75%；v1.65 ⑫ 已对齐原型 .msg-u，勿再回退旧值）
 * - 主持人/system/error = 居中斜体 meta 行（对齐 leadero-system-message 形态）
 * - speaker_start → 发言者行内 OrbitRings 占位；turn 落库后整段替换（无打字机）
 * - 自动滚动：新消息到底部（§16.4 的简化版——无 token 流，按消息粒度跟随；
 *   用户向上滚动超过一屏则停止跟随，出现回到底部按钮由批次 2 补全）
 */

import React, { useEffect, useRef } from "react";
import { MarkdownRenderer } from "../../Markdown/MarkdownRenderer";
import { Button } from "@/components/ui/button";
import { OrbitRings } from "@/components/ui/OrbitRings";
import type { SoulConfig } from "../../../../types/soul";
import type { DiscussionMessage } from "../../../../types/discussion";
import { speakerLabel, speakerInitial } from "./discussionUi";
import { getString } from "../../../utils/locale";

interface DiscussionMessageListProps {
  messages: DiscussionMessage[];
  speakingSoulId: string | null;
  souls: SoulConfig[];
  /** 房间工作中占位（召集期：running + 无发言者 + 空名单）——居中 OrbitRings */
  workingHint?: string | null;
}

/** 讨论室头像字形（§16.9 统一制式：20px sharp 透明底 + 灰字首字母；Panel/消息流共用） */
export function AvatarGlyph({ label }: { label: string }): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      className="flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-sharp)] bg-transparent font-medium text-[color:var(--text-tertiary)]"
    >
      {speakerInitial(label)}
    </span>
  );
}

export function DiscussionMessageList({
  messages,
  speakingSoulId,
  souls,
  workingHint,
}: DiscussionMessageListProps): React.ReactElement {
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const [showScrollButton, setShowScrollButton] = React.useState(false);

  // 用户上滚离开底部 → 停止跟随；新消息仅在贴底时滚动（§16.4 简化）
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      stickToBottomRef.current = distance < el.clientHeight * 0.5;
      setShowScrollButton(distance >= el.clientHeight * 0.5);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (stickToBottomRef.current) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      setShowScrollButton(false);
    }
  }, [messages.length, speakingSoulId]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        className="discussion-message-list scrollbar flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-[var(--space-3)] py-[var(--space-2)]"
        role="log"
        aria-live="polite"
      >
        <div className="flex w-full flex-col gap-[var(--space-3)] pb-[var(--space-4)]">
          {messages.map((m) => {
            // 用户插话：右对齐气泡（§16.1 用户消息语义）
            if (m.role === "user") {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[75%] rounded-[var(--radius-btn)] bg-[var(--user-bubble-bg)] py-[var(--space-2)] px-[var(--space-3)] text-[length:var(--text-base)] [font-family:var(--font-sans)] leading-relaxed">
                    {m.content}
                  </div>
                </div>
              );
            }
            // 主持人播报 system / error：居中斜体 meta 行
            if (m.role === "system" || m.role === "error") {
              return (
                <div
                  key={m.id}
                  className="px-[var(--space-4)] py-[var(--space-1)] text-center [font:var(--ui-font-meta)] italic text-muted-foreground"
                >
                  {m.role === "error" ? (
                    <span className="text-destructive">{m.content}</span>
                  ) : (
                    m.content
                  )}
                </div>
              );
            }
            // 主持人 LLM 旁白（intervention）：轻形态——与模板播报同层次的
            // 居中斜体，不带发言前缀行，扫一眼即知是房间声音而非参与者
            // 观点（2026-08-23 用户裁决「现在就改轻形态」；纪要 kind=
            // "summary" 与旧消息无标记者仍走下方 prose 形态）
            if (m.role === "assistant" && m.metadata?.kind === "intervention") {
              return (
                <div
                  key={m.id}
                  className="px-[var(--space-4)] py-[var(--space-1)] text-center [font:var(--ui-font-meta)] italic text-muted-foreground"
                >
                  {getString("discussion-facilitator-name")}: {m.content}
                </div>
              );
            }
            // 参与者/主持人 LLM 发言：无气泡左对齐 + 前缀行 + prose 正文（§16.9）
            const label = speakerLabel(m.soulId, souls, getString);
            return (
              <div key={m.id} className="flex flex-col gap-[var(--space-1)]">
                <div className="flex items-center gap-[var(--space-1-5)]">
                  <AvatarGlyph label={label} />
                  <span className="[font:var(--ui-font-meta)] text-foreground">
                    {label}
                  </span>
                </div>
                <div className="min-w-0 pl-[calc(var(--space-5)+var(--space-1))]">
                  <MarkdownRenderer content={m.content} />
                </div>
              </div>
            );
          })}
          {/* 房间工作中占位：召集期（running+空名单+无发言）——填充从开局
              到加入播报之间的零反馈空窗（LLM 召集可达 120s） */}
          {!speakingSoulId && workingHint && (
            <div className="flex items-center justify-center gap-[var(--space-1-5)] py-[var(--space-1)] text-muted-foreground">
              <OrbitRings className="size-4" aria-hidden="true" />
              <span className="[font:var(--ui-font-meta)] italic">
                {workingHint}
              </span>
            </div>
          )}
          {/* 发言占位：speaker_start → OrbitRings 行（无打字机，turn 落库整段替换） */}
          {speakingSoulId && (
            <div className="flex items-center gap-[var(--space-1-5)] py-[var(--space-1)] text-muted-foreground">
              <AvatarGlyph label={speakerLabel(speakingSoulId, souls, getString)} />
              <span className="[font:var(--ui-font-meta)]">
                {speakerLabel(speakingSoulId, souls, getString)}
              </span>
              <OrbitRings className="size-4" aria-hidden="true" />
              <span className="sr-only">
                {getString("discussion-status-running")}
              </span>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>
      {/* 回底按钮（§16.4 ScrollToBottomButton 语义；无 token 流故无未读角标） */}
      {showScrollButton && (
        <Button
          variant="outline"
          size="icon"
          className="absolute bottom-[var(--space-3)] right-[var(--space-5)] z-[var(--z-base)] size-8 rounded-full text-muted-foreground shadow-md"
          onClick={() => {
            stickToBottomRef.current = true;
            setShowScrollButton(false);
            endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
          }}
          aria-label={getString("discussion-scroll-bottom")}
        >
          ↓
        </Button>
      )}
    </div>
  );
}

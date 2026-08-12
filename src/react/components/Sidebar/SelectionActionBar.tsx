/**
 * SelectionActionBar — 选区快捷操作条（仅 Reader 侧边栏）。
 *
 * 用户在 PDF 中选中文字后，useReaderTextSelection 把选区写入 latestQuoteAtom。
 * 本组件在 ChatPane 顶部显示该选区的截断预览 + 三个一键动作
 * （解释 / 总结 / 翻译），把"选中→打字→发送"缩短为"选中→点一个按钮"。
 *
 * 关闭（✕）只清空 latestQuoteAtom（隐藏操作条），不影响 pendingQuotes 池里
 * 的引用（那些仍会作为 QuoteChip 出现在输入框）。
 *
 * @module react/components/Sidebar/SelectionActionBar
 */

import { useAtomValue, useSetAtom } from "jotai";
import { latestQuoteAtom } from "../../atoms/reader";
import { getString } from "../../utils/locale";
import {
  SparklesIcon,
  NoteIcon,
  GlobeIcon,
  CloseIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import Button from "@/components/ui/button";

export interface SelectionActionBarProps {
  /** 发送消息的回调（复用 ChatPane 的 sm.handleSend）。选区文字作为引用
   *  附件已存在于 pendingQuotesAtom，这里只发指令 prompt。 */
  onSendMessage: (content: string) => void;
}

/** 选区预览最大长度（超出截断） */
const PREVIEW_MAX = 60;

export function SelectionActionBar({
  onSendMessage,
}: SelectionActionBarProps): React.ReactElement | null {
  const quote = useAtomValue(latestQuoteAtom);
  const clear = useSetAtom(latestQuoteAtom);

  if (!quote) return null;

  const preview =
    quote.text.length > PREVIEW_MAX
      ? quote.text.slice(0, PREVIEW_MAX) + "…"
      : quote.text;

  /** 组装指令 prompt：指令句 + 选区原文（与 ReaderIntegration.routeToReaderSidebar 的
   *  fallback 句式一致，确保 agent 理解"解释/总结这段文字"）。 */
  function send(action: "explain" | "summarize" | "translate") {
    if (!quote) return;
    const text = quote.text;
    const prompt =
      action === "explain"
        ? getString("reader-selection-explain-prompt", { text })
        : action === "summarize"
          ? getString("reader-selection-summarize-prompt", { text })
          : getString("reader-selection-translate-prompt", { text });
    onSendMessage(prompt);
  }

  return (
    <div
      className="leadero-selection-bar"
      role="region"
      aria-label={getString("reader-selection-bar-label")}
    >
      <div className="leadero-selection-bar-preview" title={quote.text}>
        <span className="leadero-selection-bar-quote">“{preview}”</span>
        {quote.page && (
          <span className="leadero-selection-bar-page">p.{quote.page}</span>
        )}
      </div>
      <div className="leadero-selection-bar-actions">
        <Button
          variant="ghost"
          size="sm"
          icon={<SparklesIcon size={ICON.sm} />}
          onClick={() => send("explain")}
          ariaLabel={getString("reader-action-explain")}
          tooltip={getString("reader-action-explain")}
        >
          {getString("reader-action-explain")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<NoteIcon size={ICON.sm} />}
          onClick={() => send("summarize")}
          ariaLabel={getString("reader-action-summarize")}
          tooltip={getString("reader-action-summarize")}
        >
          {getString("reader-action-summarize")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<GlobeIcon size={ICON.sm} />}
          onClick={() => send("translate")}
          ariaLabel={getString("reader-action-translate")}
          tooltip={getString("reader-action-translate")}
        >
          {getString("reader-action-translate")}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          icon={<CloseIcon size={ICON.sm} />}
          onClick={() => clear(null)}
          ariaLabel={getString("common-close")}
          tooltip={getString("common-close")}
        />
      </div>
    </div>
  );
}

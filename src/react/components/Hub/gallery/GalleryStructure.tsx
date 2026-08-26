/**
 * GalleryStructure — 组件画廊 §7「结构 · 导航 · 讨论室」形态族（dev-only）。
 *
 * 全部为**形态原语 demo**（不改真机讨论室页面）：TabBar 是真实 ui/tabs；
 * 右栏面板 / composer / fab / 消息形态按 DiscussionPanel、
 * DiscussionMessageList 的真机解剖逐条复刻（AvatarGlyph 直接复用真实导出），
 * 不发任何 RPC。
 *
 * @module react/components/Hub/gallery/GalleryStructure
 */

import * as React from "react";
import { ArrowDown, File as FileIcon, BookOpen, Network, X } from "lucide-react";
import Button from "@/components/ui/button";
import Textarea from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/switch";
import { TabBar } from "@/components/ui/tabs";
import { MarkdownRenderer } from "../../Markdown/MarkdownRenderer";
import {
  AvatarGlyph,
} from "../discussion/DiscussionMessageList";

/* ── Tab underline（带图标 + 计数 + 2px 底指示条）+ trailing ── */

const svgProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function FileSvg(props: React.SVGProps<SVGSVGElement>): React.ReactElement {
  return (
    <svg {...svgProps} {...props}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}

function BookSvg(props: React.SVGProps<SVGSVGElement>): React.ReactElement {
  return (
    <svg {...svgProps} {...props}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

function NetworkSvg(props: React.SVGProps<SVGSVGElement>): React.ReactElement {
  return (
    <svg {...svgProps} {...props}>
      <circle cx="5" cy="12" r="2" />
      <circle cx="19" cy="6" r="2" />
      <circle cx="19" cy="18" r="2" />
      <path d="M7 12h8M15 12l3-5M15 12l3 5" />
    </svg>
  );
}

export function TabsIconsDemo(): React.ReactElement {
  const [active, setActive] = React.useState("report");
  return (
    <div className="w-full max-w-[420px] border-b border-[var(--hub-hairline)]">
      <TabBar
        variant="underline"
        activeId={active}
        onChange={setActive}
        ariaLabel="gallery structure tabs"
        tabs={[
          { id: "report", label: "Report", icon: FileSvg },
          {
            id: "refs",
            label: (
              <>
                Refs{" "}
                <span className="text-[length:var(--text-2xs)] tabular-nums">42</span>
              </>
            ),
            icon: BookSvg,
          },
          {
            id: "evidence",
            label: (
              <>
                Evidence{" "}
                <span className="text-[length:var(--text-2xs)] tabular-nums text-destructive">2</span>
              </>
            ),
            icon: NetworkSvg,
          },
        ]}
        trailing={
          <span className="ml-[var(--space-2)] self-center [font:var(--ui-font-caption)] whitespace-nowrap text-muted-foreground">
            trailing slot
          </span>
        }
      />
    </div>
  );
}

/* ── 右栏面板形态（2px 左缘容器 · 开关行 · 参与者行发言指示）──
   v1.73（用户裁决「右栏按原型」）：容器左缘 2px 深线（原型 .aside-demo）；
   发言指示 = 行左缘 2px 品牌条（absolute，原在名字右侧）。
   解剖对齐 DiscussionPanel 真机实现。*/

export function RightRailPanelDemo(): React.ReactElement {
  const [autoRotate, setAutoRotate] = React.useState(true);
  const [autoApprove, setAutoApprove] = React.useState(false);
  return (
    <div className="flex w-[280px] flex-col gap-[var(--space-3)] border-l-2 border-[color:var(--border-strong)] pl-[var(--space-3)]">
      <div className="flex items-center justify-between gap-[var(--space-2)]">
        <label className="[font:var(--ui-font-meta)] text-muted-foreground">
          Auto-rotate turns
        </label>
        <Toggle checked={autoRotate} onChange={setAutoRotate} ariaLabel="auto rotate" />
      </div>
      <div className="flex items-center justify-between gap-[var(--space-2)]">
        <label className="[font:var(--ui-font-meta)] text-muted-foreground">
          Auto-approve tools
        </label>
        <Toggle checked={autoApprove} onChange={setAutoApprove} ariaLabel="auto approve" />
      </div>
      <ul className="flex flex-col">
        {/* 发言中：2px 品牌条贴行左缘（§19.3 指示手法） */}
        <li className="group relative flex min-h-[var(--row-height-md)] items-center gap-[var(--space-2)] rounded-md px-[var(--space-2)] hover:bg-[color:var(--hub-bg-hover)]">
          <span
            aria-hidden="true"
            className="absolute bottom-[var(--space-1)] left-0 top-[var(--space-1)] w-[var(--hub-indicator-width)] rounded-full bg-[color:var(--hub-indicator-color)]"
          />
          <AvatarGlyph label="Methodologist" />
          <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)]">
            Methodologist
            <span className="block [font:var(--ui-font-caption)] text-muted-foreground">
              speaking · round 3
            </span>
          </span>
          <span className="shrink-0 text-right [font:var(--ui-font-caption)] tabular-nums text-muted-foreground">
            4
          </span>
        </li>
        <li className="group flex min-h-[var(--row-height-md)] items-center gap-[var(--space-2)] rounded-md px-[var(--space-2)] hover:bg-[color:var(--hub-bg-hover)]">
          <AvatarGlyph label="Surveyor" />
          <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)] text-muted-foreground">
            Surveyor
            <span className="block [font:var(--ui-font-caption)] text-muted-foreground">
              idle
            </span>
          </span>
          <span className="shrink-0 text-right [font:var(--ui-font-caption)] tabular-nums text-muted-foreground">
            3
          </span>
        </li>
      </ul>
    </div>
  );
}

/* ── Composer 编排器（focus-within 边框容器 · anchor chip · 发送主钮）── */

export function ComposerDemo(): React.ReactElement {
  const [text, setText] = React.useState("");
  const [anchor, setAnchor] = React.useState<string | null>(
    "Attention Is All You Need",
  );
  return (
    <div className="flex w-full max-w-[380px] flex-col gap-[var(--space-2)]">
      <div className="flex flex-col gap-[var(--space-2)] rounded-[var(--radius-btn)] border border-input p-[var(--space-2)] transition-colors focus-within:border-ring">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Discuss this paper with the assistant… (Enter to send)"
          rows={2}
          className="resize-none bg-transparent text-[length:var(--text-sm)] leading-relaxed outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-[var(--space-2)]">
          {anchor ? (
            /* v1.73（用户裁决「锚点 chip 按原型」）：radius-btn 近直角 + 细边框 +
               衬线标题（原型 .anchor-chip 制；衬线=红线登记例外）。 */
            <span className="inline-flex min-w-0 max-w-[240px] items-center gap-[var(--space-1)] rounded-[var(--radius-btn)] border border-[var(--border-subtle)] bg-transparent py-[var(--space-1)] pl-[var(--space-1-5)] pr-[var(--space-0-5)]">
              <FileIcon className="size-[var(--icon-xs)] shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 truncate [font-family:var(--font-serif)] [font-size:var(--text-xs)]">
                {anchor}
              </span>
              <Button
                variant="ghost"
                size="icon"
                ariaLabel="Remove anchor"
                onClick={() => setAnchor(null)}
                className="shrink-0 cursor-pointer rounded-[var(--radius-btn)] p-[var(--space-0-5)] text-muted-foreground hover:text-foreground"
              >
                <X className="size-[var(--icon-xs)]" aria-hidden="true" />
              </Button>
            </span>
          ) : (
            <span className="[font:var(--ui-font-caption)] text-muted-foreground">
              no anchor
            </span>
          )}
          <Button
            size="sm"
            disabled={!text.trim()}
            onClick={() => setText("")}
          >
            Send
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ── fab 回底圆钮（画布浮层词汇 · 圆形例外，§19.3 full 族）── */

export function FabDemo(): React.ReactElement {
  return (
    <div className="flex items-center gap-[var(--space-2)]">
      <Button
        variant="outline"
        size="icon"
        className="rounded-full"
        tooltip="Back to bottom"
        ariaLabel="Back to bottom"
      >
        <ArrowDown className="size-[var(--icon-sm)]" aria-hidden="true" />
      </Button>
      <span className="[font:var(--ui-font-meta)] text-muted-foreground">
        scroll-to-bottom FAB — the sanctioned circle exception
      </span>
    </div>
  );
}

/* ── 消息形态：参与者衬线正文（无气泡左对齐）/ 用户右对齐气泡 ──
   解剖逐字对齐 DiscussionMessageList：前缀行 = AvatarGlyph + 名（meta）、
   正文走 .leadero-markdown.prose 管线；用户气泡 = --user-bubble-bg +
   圆角 btn 档 + max-w 75%（原型 .msg-u 法值）。*/

export function MessageFormsDemo(): React.ReactElement {
  return (
    <div className="flex w-full max-w-[400px] flex-col gap-[var(--space-3)]">
      {/* msg-p：参与者发言 */}
      <div className="flex flex-col gap-[var(--space-1)]">
        <div className="flex items-center gap-[var(--space-1-5)]">
          <AvatarGlyph label="Methodologist" />
          <span className="[font:var(--ui-font-meta)] text-foreground">
            Methodologist
          </span>
          <span className="[font:var(--ui-font-caption)] tabular-nums text-muted-foreground">
            #3
          </span>
        </div>
        <div className="min-w-0 pl-[calc(var(--space-5)+var(--space-1))]">
          <MarkdownRenderer content="The core contribution drops attention complexity from quadratic to linear in sequence length." />
        </div>
      </div>
      {/* msg-u：用户插话气泡 */}
      <div className="flex justify-end">
        <div className="max-w-[75%] rounded-[var(--radius-btn)] bg-[var(--user-bubble-bg)] py-[var(--space-2)] px-[var(--space-3)] [font:var(--ui-font-body)] leading-relaxed">
          Can you expand on the evaluation protocol details?
        </div>
      </div>
    </div>
  );
}

/* ── §8 侧边栏组件（原型 §8；lean/outline 真形态在 ui/sidebar，此处为
      无 Provider 环境的等形复刻，类名对齐 sidebar.tsx cva 串） ── */

const NAV_ROW =
  "flex h-8 w-full items-center gap-2 rounded-[var(--radius-btn)] px-2.5 text-left text-sm opacity-75 hover:bg-[var(--hub-bg-hover)] hover:opacity-100";

export function NavOutlineDemo(): React.ReactElement {
  return (
    <div className="w-[230px] flex flex-col gap-0.5">
      <Button variant="ghost" className={NAV_ROW} type="button">Regular (hover scrim)</Button>
      <Button
        variant="ghost"
        className={`${NAV_ROW} shadow-[inset_0_0_0_1px_var(--hub-hairline)] opacity-100`}
        type="button"
      >
        Outline variant
      </Button>
      <Button
        variant="ghost"
        className="flex h-8 w-full items-center gap-2 rounded-[var(--radius-btn)] px-2.5 text-left text-sm font-medium opacity-100 text-[color:var(--leadero-brand-text)]"
        type="button"
      >
        {/* 激活态立法（2026-08-25 深夜终裁，leadero-hub.css [data-active] 单源）：
            品牌红字 + 图标不透明，无左条——红左条方案已销案，勿在此复活。 */}
        Active (brand text)
      </Button>
    </div>
  );
}

export function NavBadgeDemo(): React.ReactElement {
  return (
      <Button variant="ghost" className="flex h-8 w-[230px] items-center gap-2 rounded-[var(--radius-btn)] px-2.5 text-left text-sm hover:bg-[var(--hub-bg-hover)]" type="button">
        Following
        <span className="hub-section-count is-unread ml-auto">7</span>
      </Button>
  );
}

export function IconRailDemo(): React.ReactElement {
  return (
    <div className="flex items-start gap-[var(--space-4)]">
      <div className="flex w-12 flex-col items-center gap-0.5 self-start py-[var(--space-2)]">
        <Button variant="ghost" size="icon" ariaLabel="Home" tooltip="Home">⌂</Button>
        <Button variant="ghost" size="icon" ariaLabel="Search" tooltip="Search">⌕</Button>
        <Button variant="ghost" size="icon" ariaLabel="Following" tooltip="Following">↻</Button>
        <Button variant="ghost" size="icon" ariaLabel="Settings" tooltip="Settings">⚙</Button>
      </div>
      <span className="[font:var(--ui-font-caption)] text-muted-foreground max-w-[200px]">
        Collapsed rail = 48px, GroupLabel hidden, icon-only + tooltip
      </span>
    </div>
  );
}

/**
 * GalleryDataDisplay — 组件画廊 §6「数据展示」形态族（dev-only）。
 *
 * 零漂移终审面的一部分：能复用真实组件的一律直接挂 mock props 复用
 * （Heatmap / SubtaskList / FlowCard / TaskCard / ApprovalCard / GraphLegend /
 * ui primitives）；真实组件不可独立挂载的（ProfileDashboard 的 RadarChart 未
 * 导出且父组件 mount 即发 RPC）才做等形 demo 并在行内注明。
 *
 * 本文件全部为展示形态，不发任何 RPC；文案按画廊惯例硬编码英文。
 *
 * @module react/components/Hub/gallery/GalleryDataDisplay
 */

import * as React from "react";
import { Pencil, Trash2 } from "lucide-react";
import Button from "@/components/ui/button";
import { Toggle } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/Spinner";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from "@/components/ui/avatar";
import { Heatmap } from "../../Usage/Heatmap";
import {
  DAY_KEYS,
  MONTH_KEYS,
  HEATMAP_COLORS,
  getPairedColor,
} from "../../Usage/chartConstants";
import type { HeatmapDatum, HeatmapLabels } from "../../Usage/Heatmap";
import { SubtaskList } from "../../Research/SubtaskList";
import { FlowCard } from "../../Research/active/FlowCard";
import { TaskCard } from "../../Research/TaskCard";
import type { ResearchSessionSummary } from "../../../atoms/researchWindow";
import { ApprovalCard } from "../discussion/ApprovalCard";
import { GraphLegend } from "../graph/GraphLegend";
import { formatQuartile } from "../../JournalSearch/types";
import { getString } from "../../../utils/locale";

/* ── 表格（overline 表头 · 色点列 · 数字右对齐 tabular）── */

export function UsageTableDemo(): React.ReactElement {
  return (
    <Table className="w-full max-w-[480px]">
      <TableHeader>
        <TableRow>
          <TableHead>Model</TableHead>
          <TableHead className="text-right">Input tok.</TableHead>
          <TableHead className="text-right">Output tok.</TableHead>
          <TableHead className="text-right">Calls</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(
          [
            { m: "deepseek-v3", c: "var(--chart-c1)", i: "412,847", o: "96,304", n: "1,204" },
            { m: "qwen-max", c: "var(--chart-c2)", i: "208,392", o: "45,120", n: "866" },
            { m: "glm-4.7", c: "var(--chart-c3)", i: "96,014", o: "12,508", n: "203" },
          ] as const
        ).map((r) => (
          <TableRow key={r.m}>
            <TableCell>
              <span className="flex items-center gap-[var(--space-2)]">
                <span
                  aria-hidden="true"
                  className="size-[6px] shrink-0 rounded-full"
                  style={{ background: r.c }}
                />
                {r.m}
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{r.i}</TableCell>
            <TableCell className="text-right tabular-nums">{r.o}</TableCell>
            <TableCell className="text-right tabular-nums">{r.n}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/* ── 堆叠条行（用量分解 · 无图表库 · 灰阶三段）+ 图例点 ── */

export function StackedBarDemo(): React.ReactElement {
  const rows = [
    { label: "Deep research", pct: "48%", seg: [6, 3, 1] },
    { label: "Chat", pct: "31%", seg: [4, 5, 2] },
  ] as const;
  const segColors = ["var(--text-primary)", "var(--text-tertiary)", "var(--border-subtle)"];
  const legend = ["Input", "Output", "Cache read"];
  return (
    <div className="flex w-[260px] flex-col gap-[var(--space-2-5)]">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-[var(--space-1)] flex items-center justify-between">
            <span className="text-[length:var(--text-xs)]">{r.label}</span>
            <span className="text-[length:var(--text-xs)] tabular-nums text-muted-foreground">
              {r.pct}
            </span>
          </div>
          {/* 数据色禁令：分解条只用灰阶，色相留给图例点以外的场景 */}
          <div className="flex h-[6px] w-full overflow-hidden rounded-[var(--radius)]">
            {r.seg.map((f, i) => (
              <i key={i} style={{ flex: f, background: segColors[i] }} />
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-[var(--space-3)] gap-y-[var(--space-1)]">
        {legend.map((l, i) => (
          <span key={l} className="flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] text-muted-foreground">
            <span
              aria-hidden="true"
              className="size-[6px] rounded-full"
              style={{ background: segColors[i] }}
            />
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── 热图：真实 Usage/Heatmap 挂 mock props（双系列 135° 对切 + 选色点 roving）── */

/** 确定性伪随机 mock（LCG），避免每次渲染抖动。 */
function makeMockHeatmapData(): HeatmapDatum[] {
  const out: HeatmapDatum[] = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const today = new Date();
  for (let i = 130; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const r = rnd();
    const v = r < 0.25 ? 0 : Math.round(r * 48000);
    out.push({
      date: `${y}-${m}-${dd}`,
      value: v,
      count: v > 0 ? Math.max(1, Math.round(v / 2400)) : 0,
      value2: r < 0.3 ? 0 : Math.round(r * 90),
    });
  }
  return out;
}

export function HeatmapDemo(): React.ReactElement {
  const [colorId, setColorId] = React.useState<string>("green");
  const color = HEATMAP_COLORS.find((c) => c.id === colorId) ?? HEATMAP_COLORS[0];
  const color2 = getPairedColor(colorId);
  const data = React.useMemo(makeMockHeatmapData, []);
  const labels: HeatmapLabels = {
    titleKey: "usage-activity-calendar-title",
    unitLabelKey: "usage-tokens-label",
    countLabelKey: "usage-calls-label",
  };
  return (
    <div className="w-full max-w-[560px]">
      <Heatmap
        data={data}
        formatValue={(v) => v.toLocaleString("en-US")}
        color={color.color}
        color2={color2}
        formatValue2={(v) => `${v} min`}
        activeColorId={colorId}
        onColorChange={setColorId}
        dayLabels={DAY_KEYS.map((k) => (k ? getString(k) : ""))}
        monthLabels={MONTH_KEYS.map((k) => getString(k))}
        labels={labels}
        seriesNames={["Tokens", "Reading"]}
        windowNote="mock · last 53 weeks"
      />
    </div>
  );
}

/* ── 子任务行：真实 Research/SubtaskList 挂 mock props ── */

export function SubtasksDemo(): React.ReactElement {
  return (
    <SubtaskList
      title="Draft review subtasks"
      items={["Retrieve seed papers", "Expand citation network", "Write survey draft", "Peer-review pass"]}
      subIndex={3}
      durations={[45000, 130000, undefined]}
    />
  );
}

/* ── 阶段流程链：真实 Research/active/FlowCard 挂 mock props ── */

export function FlowDemo(): React.ReactElement {
  return (
    <div className="w-full max-w-[520px]">
      <FlowCard
        completedNames={new Set(["exploration", "deep-dive", "outline"])}
        activeName="writing"
      />
    </div>
  );
}

/* ── 任务卡：真实 Research/TaskCard 挂 mock sessions（running / completed）── */

export function TaskCardsDemo(): React.ReactElement {
  const now = Date.now();
  const running: ResearchSessionSummary = {
    sessionId: "demo-1",
    question: "Long-context efficiency: comparative study",
    topicName: "Long-context efficiency: comparative study",
    status: "executing",
    pipelineType: "research-task",
    currentPhaseIndex: 2,
    createdAt: now - 15 * 60_000,
    updatedAt: now - 12 * 60_000,
  };
  const done: ResearchSessionSummary = {
    sessionId: "demo-2",
    question: "Transformer efficiency survey",
    topicName: "Transformer efficiency survey",
    status: "completed",
    createdAt: now - 4 * 3600_000,
    updatedAt: now - 2 * 3600_000,
  };
  return (
    <div className="flex w-[320px] flex-col gap-[var(--space-2)]">
      {[running, done].map((s) => (
        <TaskCard
          key={s.sessionId}
          session={s}
          isSelected={false}
          onClick={() => {}}
          onDelete={() => {}}
        />
      ))}
    </div>
  );
}

/* ── 审批卡：真实 discussion/ApprovalCard（300s 倒计时 + 三决策钮）── */

export function ApprovalCardDemo(): React.ReactElement {
  const [resolved, setResolved] = React.useState("");
  if (resolved) {
    return (
      <span className="hub-status" data-tone="info">
        <span className="hub-status-dot" />
        resolved: {resolved} — remount via section reset
      </span>
    );
  }
  return (
    <div className="w-[320px]">
      <ApprovalCard
        approval={{
          approvalId: "demo-approval-1",
          toolId: "web_search",
          argsSummary: 'query="KV cache quantization 2025 survey"',
        }}
        onResolve={(_id, decision) => setResolved(decision)}
      />
    </div>
  );
}

/* ── 引擎状态条（spinner=忙 / hub-status 色点=状态）── */

export function EngineRowsDemo(): React.ReactElement {
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="flex items-center gap-[var(--space-2)]">
        <Spinner size={12} />
        <span className="[font:var(--ui-font-meta)] font-semibold">Semantic Scholar</span>
        <span className="[font:var(--ui-font-meta)] text-muted-foreground">· 412 records · 1.8s</span>
      </div>
      <div className="flex items-center gap-[var(--space-2)]">
        <span className="hub-status" data-tone="danger">
          <span className="hub-status-dot" />
          Crossref
        </span>
        <span className="[font:var(--ui-font-meta)] text-muted-foreground">· 429 rate limited</span>
        <Button variant="ghost" size="xs">Retry</Button>
      </div>
      <div className="flex items-center gap-[var(--space-2)]">
        <span className="hub-status" data-tone="inactive">
          <span className="hub-status-dot" />
          OpenAlex
        </span>
        <span className="[font:var(--ui-font-meta)] text-muted-foreground">· waiting</span>
      </div>
    </div>
  );
}

/* ── 分页条 ── */

export function PagerDemo(): React.ReactElement {
  return (
    <div className="flex items-center gap-[var(--space-3)]">
      <Button variant="outline" size="sm">Prev</Button>
      <span className="text-[length:var(--text-xs)] tabular-nums text-muted-foreground">2 / 7</span>
      <Button variant="outline" size="sm">Next</Button>
    </div>
  );
}

/* ── cron 行（switch + mono 表达式 + 编辑/删除 icon 钮）── */

export function CronRowDemo(): React.ReactElement {
  const [enabled, setEnabled] = React.useState(true);
  return (
    <div className="flex w-[340px] items-center gap-[var(--space-2)] border-t border-[var(--hub-row-divider)] py-[var(--space-2)] first:border-t-0">
      <Toggle checked={enabled} onChange={setEnabled} ariaLabel="enable schedule" />
      <span className="min-w-0 flex-1 truncate text-[length:var(--text-sm)]">
        Morning literature digest
      </span>
      <span className="shrink-0 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] text-muted-foreground">
        0 9 * * 1-5
      </span>
      <Button variant="ghost" size="icon-sm" tooltip="Edit" ariaLabel="Edit">
        <Pencil className="size-[var(--icon-xs)]" />
      </Button>
      <Button variant="ghost" size="icon-sm" tooltip="Delete" ariaLabel="Delete">
        <Trash2 className="size-[var(--icon-xs)]" />
      </Button>
    </div>
  );
}

/* ── 快捷键行（kbd 组合 + 编辑）——kbd 制式逐字对齐 CommandPalette ── */

function Kbd({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <kbd className="inline-flex min-w-[var(--space-5)] items-center justify-center h-[var(--space-5)] px-[var(--space-1)] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] font-[family-name:var(--font-mono)] text-[length:var(--text-3xs)] font-semibold text-[color:var(--text-secondary)]">
      {children}
    </kbd>
  );
}

export function HotkeyRowDemo(): React.ReactElement {
  return (
    <div className="flex w-[340px] items-center gap-[var(--space-1-5)] border-t border-[var(--hub-row-divider)] py-[var(--space-2)] first:border-t-0">
      <Kbd>Ctrl</Kbd>
      <Kbd>Shift</Kbd>
      <Kbd>C</Kbd>
      <span className="min-w-0 flex-1 truncate text-[length:var(--text-sm)] text-muted-foreground">
        Open chat
      </span>
      <Button variant="ghost" size="sm">Edit</Button>
    </div>
  );
}

/* ── Quartile 徽标：等形复刻 JournalMetricCard 的 data-quartile 着色机制 ──
   （原型 .q.q1-q4 蓝透明阶梯徽标在真机 CSS 无对应类；真机唯一实现是
   JournalMetricCard 的 data-quartile 文字着色，画廊以此为准。）*/

export function QuartileDemo(): React.ReactElement {
  // class 与 JournalMetricCard jif/cass quartile 徽标逐字一致
  const qClass =
    "font-semibold text-[length:var(--text-sm)] data-[quartile='1']:text-[color:var(--signal-green)] data-[quartile='2']:text-[color:var(--signal-teal)] data-[quartile='3']:text-[color:var(--signal-yellow)] data-[quartile='4']:text-[color:var(--signal-orange)]";
  return (
    <div className="flex items-center gap-[var(--space-3)]">
      {[1, 2, 3, 4].map((q) => (
        <span key={q} className={qClass} data-quartile={q}>
          {formatQuartile(q)}
        </span>
      ))}
    </div>
  );
}

/* ── 图谱图例：真实 Hub/graph/GraphLegend 挂 mock entries（线型样本）──
   GraphLegend 是画布 absolute 角落浮层，必须挂在定位容器内，否则会
   脱离文档流钉到面板角落（2026-08-26 审计 A1）；虚线盒 = 示意画布。 */

export function GraphLegendLineDemo(): React.ReactElement {
  return (
    <div className="relative h-[96px] w-[240px] rounded-[var(--radius)] border border-dashed border-[var(--hub-hairline)]">
      <GraphLegend
        entries={[
          { type: "cites", label: "Citation", color: "var(--chart-c1)", dashed: false, layer: "demo" },
          { type: "co-occur", label: "Co-occurrence", color: "var(--chart-c3)", dashed: true, layer: "demo" },
          { type: "weak", label: "Weak link", color: "var(--text-tertiary)", dashed: true, layer: "demo" },
        ]}
      />
    </div>
  );
}

/* ── 缩放钮簇：复用单源容器类 .hub-graph-zoom + ghost icon 钮 ──
   （形态同 UnifiedGraphCanvas 的画布浮层钮簇；外框为画廊示意画布）*/

export function ZoomClusterDemo(): React.ReactElement {
  return (
    <div className="relative h-[96px] w-[240px] rounded-[var(--radius)] border border-dashed border-[var(--hub-hairline)]">
      <div className="hub-graph-zoom">
        <Button variant="ghost" size="icon" tooltip="Zoom in" ariaLabel="Zoom in">+</Button>
        <Button variant="ghost" size="icon" tooltip="Zoom out" ariaLabel="Zoom out">−</Button>
        <Button variant="ghost" size="icon" tooltip="Reset view" ariaLabel="Reset view">1:1</Button>
      </div>
    </div>
  );
}

/* ── 雷达图：等形 SVG demo ──
   ProfileDashboard 的 RadarChart 未导出且其宿主 mount 即发 profile.getModel
   RPC，故按同几何（三层网格 + 轴线 + 数据多边形 + 角标签）本地重写；
   配色走通用 token（--profile-radar-* 作用域仅限 usage 页）。*/

const RADAR_DIMS = ["Method", "Theory", "Writing", "Literature", "Review", "Data"];
const RADAR_SCORES = [0.9, 0.62, 0.78, 0.85, 0.4, 0.66];

export function RadarSvgDemo(): React.ReactElement {
  const cx = 66;
  const cy = 60;
  const R = 44;
  const n = RADAR_DIMS.length;
  const step = (2 * Math.PI) / n;
  const pt = (i: number, r: number): [number, number] => {
    const a = i * step - Math.PI / 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const ring = (level: number): string =>
    RADAR_DIMS.map((_, i) => pt(i, R * level).join(",")).join(" ");
  const dataPoly = RADAR_SCORES.map((s, i) => pt(i, R * s).join(",")).join(" ");
  return (
    <svg
      width="148"
      height="136"
      viewBox="-8 -10 148 140"
      role="img"
      aria-label="Radar chart shape demo"
      style={{ overflow: "visible" }}
    >
      <g stroke="var(--border-subtle)" fill="none">
        <polygon points={ring(1)} />
        <polygon points={ring(0.66)} />
        <polygon points={ring(0.33)} />
        {RADAR_DIMS.map((_, i) => {
          const [x, y] = pt(i, R);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} />;
        })}
      </g>
      <polygon
        points={dataPoly}
        strokeWidth="1.5"
        style={{
          fill: "color-mix(in srgb, var(--data-blue) 18%, transparent)",
          stroke: "var(--data-blue)",
        }}
      />
      {RADAR_SCORES.map((s, i) => {
        const [x, y] = pt(i, R * s);
        return <circle key={i} cx={x} cy={y} r="2.5" style={{ fill: "var(--data-blue)" }} />;
      })}
      {RADAR_DIMS.map((label, i) => {
        const [x, y] = pt(i, R + 13);
        return (
          <text
            key={label}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{ fontSize: "var(--text-2xs)", fill: "var(--text-secondary)" }}
          >
            {label}
          </text>
        );
      })}
    </svg>
  );
}

/* ── 头像组（叠放 + 计数）：ui/avatar AvatarGroup sm 叠放制 ── */

export function AvatarStackDemo(): React.ReactElement {
  return (
    <div className="flex items-center gap-[var(--space-2)]">
      <AvatarGroup>
        <Avatar size="sm"><AvatarFallback>M</AvatarFallback></Avatar>
        <Avatar size="sm"><AvatarFallback>F</AvatarFallback></Avatar>
        <Avatar size="sm"><AvatarFallback>L</AvatarFallback></Avatar>
        <AvatarGroupCount>+5</AvatarGroupCount>
      </AvatarGroup>
      <span className="[font:var(--ui-font-caption)] text-muted-foreground">participants</span>
    </div>
  );
}

/* ── 骨架行：ui/skeleton（原型 §6 skel；§4 装饰加载档） ── */

export function SkeletonDemo(): React.ReactElement {
  return (
    <div className="flex flex-col gap-[var(--space-2)] w-full max-w-[280px]">
      <Skeleton className="h-[var(--space-3)] w-[60%] rounded-full" />
      <Skeleton className="h-[var(--space-3)] w-[88%] rounded-full" />
      <Skeleton className="h-[var(--space-3)] w-[44%] rounded-full" />
    </div>
  );
}

/**
 * HubGalleryPane — 真机组件画廊（dev-only，⌘K「Component Gallery」直达）。
 *
 * 定位：重设计组件形态的**零漂移终审面**。docs/redesign-prototype.html 是探索
 * 草稿（token 值为手抄快照，存在漂移）；本页直接渲染真实 ui/ 原语与真实
 * 壳层（Hub pane + SectionHeader + hub-* 单源类），所见即真机所得。
 * 清单契约：docs/redesign-component-inventory.md（七类全量 + 墓碑 + 缺口）。
 *
 * 文案沿 TokenExplorer 先例：开发工具页不做 i18n（硬编码英文）。
 * 布局只用 Tailwind 工具类与既有 hub-* 类——不新增任何 CSS 规则，
 * 画廊自身的呈现也必须是设计法的示范。
 *
 * @module react/components/Hub/HubGalleryPane
 */

import * as React from "react";
import { BookOpenIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Button from "@/components/ui/button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import SectionHeader from "@/components/ui/SectionHeader";
import StatCard from "@/components/ui/stat-card";
import TagInput from "@/components/ui/TagInput";
import EmptyState from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Badge } from "@/components/ui/Badge";
import { Banner } from "@/components/ui/alert";
import { useCommandPalette } from "./CommandPalette";
import { GraphFilterDialog } from "./graph/GraphFilterDialog";
import { DEFAULT_FILTER, DEFAULT_SCOPE } from "./graph/graphFilter";
import { EMPTY_DATA } from "./graph/graphPaneConfig";
import type { GraphLayer } from "./graph/unifiedGraphTypes";
import { AvatarGlyph } from "./discussion/DiscussionMessageList";
import {
  UsageTableDemo,
  StackedBarDemo,
  HeatmapDemo,
  SubtasksDemo,
  FlowDemo,
  TaskCardsDemo,
  ApprovalCardDemo,
  EngineRowsDemo,
  PagerDemo,
  CronRowDemo,
  HotkeyRowDemo,
  QuartileDemo,
  GraphLegendLineDemo,
  ZoomClusterDemo,
  RadarSvgDemo,
  AvatarStackDemo,
  SkeletonDemo,
} from "./gallery/GalleryDataDisplay";
import {
  DiffReplaceDemo,
  DiffUpdateDemo,
  DiffAppendDemo,
  CodeBlockDemo,
  CodeResultDemo,
  PdfExcerptDemo,
  PaperImagesDemo,
  ImageResultDemo,
  AttachmentChipsDemo,
  DragDropDemo,
  GlobeDemo,
  LightboxDemo,
  MathBlockDemo,
  GnetCanvasDemo,
} from "./gallery/GalleryContentRendering";
import {
  TabsIconsDemo,
  RightRailPanelDemo,
  ComposerDemo,
  FabDemo,
  MessageFormsDemo,
  NavOutlineDemo,
  NavBadgeDemo,
  IconRailDemo,
} from "./gallery/GalleryStructure";
import {
  ToggleRowDemo,
  DisabledNumberRowDemo,
  InvalidTextRowDemo,
  ChipGroupRowDemo,
  SelectRowDemo,
  TextAreaStackedDemo,
  RestartHintDemo,
  ProviderCardAnatomyDemo,
  QuickStartWizardDemo,
  ModelDialogAnatomyDemo,
} from "./gallery/GalleryPrefForms";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { MenuDropdown } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NumberField } from "@/components/ui/number-field";
import { SearchInput } from "@/components/ui/SearchInput";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { Toggle } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TabBar } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/Spinner";
import { OrbitRings } from "@/components/ui/OrbitRings";
import { Progress } from "@/components/ui/progress";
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
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/toast";

/** 演示行：左标签 + 右内容的网格（settings 表单行制式）。 */
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="grid grid-cols-[220px_1fr] items-center gap-[var(--space-4)] min-h-[40px] py-[var(--space-2)] border-t border-[var(--hub-row-divider)] first:border-t-0">
      <span className="text-[length:var(--text-xs)] text-[color:var(--text-secondary)]">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-[var(--space-2)] min-w-0">
        {children}
      </div>
    </div>
  );
}

export function HubGalleryPane(): React.ReactElement {
  const toast = useToast();
  const confirm = useConfirm();

  // ── 交互态 ──
  const [checked, setChecked] = React.useState(true);
  const [indeterminate, setIndeterminate] = React.useState(true);
  const [p1, setP1] = React.useState(false);
  const [p2, setP2] = React.useState(true);
  const [typeDots, setTypeDots] = React.useState<string[]>(["method"]);
  const [levels, setLevels] = React.useState<string[]>(["L2", "L3"]);
  const [pct, setPct] = React.useState(45);
  const [yearFrom, setYearFrom] = React.useState(2022);
  const [yearTo, setYearTo] = React.useState(2025);
  const [switchOn, setSwitchOn] = React.useState(true);
  const [switchLoading, setSwitchLoading] = React.useState(false);
  const [seg, setSeg] = React.useState<string>("a");
  const [multi, setMulti] = React.useState<string[]>(["concept", "paper"]);
  const [tab, setTab] = React.useState<string>("report");
  const [tabPill, setTabPill] = React.useState<string>("stats");
  const [slider, setSlider] = React.useState(600);
  const [number, setNumber] = React.useState<number | null>(0.7);
  const [text, setText] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [combo, setCombo] = React.useState<string | number>("ds");
  const [select, setSelect] = React.useState("daily");
  const [tags, setTags] = React.useState<string[]>(["long-context", "attention"]);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [filterDialogOpen, setFilterDialogOpen] = React.useState(false);
  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [progress, setProgress] = React.useState(62);
  const [confirmResult, setConfirmResult] = React.useState("");
  const palette = useCommandPalette();
  const activeLayers = React.useMemo(
    () => new Set<GraphLayer>(["concept", "paper"]),
    [],
  );

  return (
    <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
      {/* v1.71 布局批（2026-08-26 用户裁决「推广 Home 制全页」）：挂 hub-sections
          utility（原型 .section 节奏制），各 section 退役 mt-32 手写间距。 */}
      <div className="hub-sections flex-1 min-h-0 overflow-y-auto px-[var(--page-content-padding)] py-[var(--space-8)]">
        <SectionHeader
          level="display"
          title="Component Gallery"
          desc="Zero-drift ground truth: every control below is a real primitive in the real shell. The HTML prototype (docs/redesign-prototype.html) is the exploration draft; this page is the referee. Inventory contract: docs/redesign-component-inventory.md"
        />
        {/* 2026-08-25 审计批 D：陈列室控件大量为展示性 no-op，页头顶部显式
            声明，防止被误读为故障按钮（用户裁决：加提示条）。 */}
        <Banner
          tone="info"
          message="Style showcase — controls on this page are intentionally inert and not wired to real data."
        />

        <section>
          <SectionHeader title="Triggers" />
          <Field label="Button · variants">
            <Button variant="default">Primary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger-ghost">Danger ghost</Button>
            <Button variant="destructive">Destructive</Button>
            <Button variant="link">Link</Button>
          </Field>
          <Field label="Button · sizes">
            <Button size="xs">xs</Button>
            <Button size="sm">sm</Button>
            <Button size="default">default</Button>
            <Button size="lg">lg</Button>
            <Button size="icon" ariaLabel="icon">＋</Button>
            <Button size="icon-sm" ariaLabel="icon-sm">＋</Button>
          </Field>
          <Field label="States">
            <Button variant="default" loading loadingText="Saving…">
              Loading
            </Button>
            <Button variant="outline" disabled>
              Disabled
            </Button>
            <Button variant="ghost" tooltip="Tooltip via Button prop">
              Hover me
            </Button>
          </Field>
          {/* 2026-08-26 D 组补陈列：图标钮选中态（黑底白 icon = default 变体）
              + 悬停显影删除（hover-reveal，Provider 卡同制）。 */}
          <Field label="Icon button · selected / hover-reveal">
            <Button variant="default" size="icon" ariaLabel="selected icon button">
              <PlusIcon className="size-4" />
            </Button>
            <div className="group flex items-center gap-[var(--space-1)]">
              <Button variant="ghost" size="icon" ariaLabel="row action">
                <PlusIcon className="size-4" />
              </Button>
              <Button
                variant="danger-ghost"
                size="icon"
                className="opacity-0 group-hover:opacity-100"
                ariaLabel="delete (hover reveal)"
              >
                <Trash2Icon className="size-4" />
              </Button>
            </div>
            <span className="[font:var(--ui-font-caption)] text-muted-foreground">
              black square = selected · hover the row → delete reveals
            </span>
          </Field>
          <Field label="ConfirmButton · useConfirm">
            <ConfirmButton
              variant="ghost"
              tone="danger"
              size="compact"
              confirmMessage="Delete this tracker and its 142 events?"
              confirmLabel="Delete"
              onConfirm={() => setConfirmResult("ConfirmButton: confirmed")}
            >
              Two-step delete
            </ConfirmButton>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                const ok = await confirm({
                  title: "Delete tracked entity?",
                  message: "Stops tracking and clears 142 events. Irreversible.",
                  danger: true,
                });
                setConfirmResult(`useConfirm: ${ok ? "confirmed" : "cancelled"}`);
              }}
            >
              useConfirm dialog
            </Button>
            {confirmResult && (
              <span className="hub-status" data-tone="info">
                <span className="hub-status-dot" />
                {confirmResult}
              </span>
            )}
          </Field>
        </section>

        <section>
          <SectionHeader title="Inputs" />
          <Field label="Input · Textarea">
            <Input
              placeholder="Text input…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-[220px]"
            />
            <Textarea placeholder="Auto-growing textarea…" className="w-[280px]" />
          </Field>
          <Field label="NumberField">
            <NumberField
              value={number}
              onChange={(v) => setNumber(v ?? null)}
              min={0}
              max={2}
              step={0.1}
              aria-label="temperature"
            />
          </Field>
          {/* 2026-08-26 D 组补陈列：mono 输入（cron 表达式，原型 §2）。 */}
          <Field label="Mono input · cron">
            <Input
              className="w-[180px] font-[family-name:var(--font-mono)]"
              defaultValue="0 9 * * 1-5"
              aria-label="cron expression"
            />
          </Field>
          <Field label="SearchInput · sm / md / lg">
            <SearchInput
              size="sm"
              placeholder="sm 28px…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-[160px]"
            />
            <SearchInput
              placeholder="md 32px…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-[180px]"
            />
            <SearchInput
              size="lg"
              placeholder="lg 40px…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-[200px]"
            />
          </Field>
          <Field label="TagInput">
            <div className="w-[320px]">
              <TagInput
                values={tags}
                onAdd={(kw) => setTags((p) => [...p, kw])}
                onRemove={(kw) => setTags((p) => p.filter((k) => k !== kw))}
                placeholder="Enter to add…"
              />
            </div>
          </Field>
          <Field label="Slider + readout">
            <Slider
              value={slider}
              onChange={setSlider}
              min={50}
              max={2048}
              step={50}
              ariaLabel="max nodes"
              className="w-[200px]"
            />
            <span className="tabular-nums text-[length:var(--text-xs)] text-[color:var(--text-secondary)]">
              {slider}
            </span>
          </Field>
          {/* 2026-08-26 D 组补陈列：百分比滑杆 + 年份区间对（原型 §2）。 */}
          <Field label="Slider · percent">
            <Slider
              value={pct}
              onChange={setPct}
              min={0}
              max={100}
              step={5}
              ariaLabel="percent"
              className="w-[200px]"
            />
            <span className="tabular-nums text-[length:var(--text-xs)] text-[color:var(--text-secondary)]">
              {pct}%
            </span>
          </Field>
          <Field label="Year range pair">
            <NumberField
              value={yearFrom}
              onChange={(v) => setYearFrom(v ?? 2022)}
              min={1900}
              max={2100}
              step={1}
              aria-label="year from"
              className="w-[88px]"
            />
            <span className="text-[color:var(--text-secondary)]">—</span>
            <NumberField
              value={yearTo}
              onChange={(v) => setYearTo(v ?? 2025)}
              min={1900}
              max={2100}
              step={1}
              aria-label="year to"
              className="w-[88px]"
            />
          </Field>
        </section>

        <section>
          <SectionHeader title="Selection" />
          <Field label="ToggleGroup · filter (single)">
            <ToggleGroup
              variant="filter"
              value={[seg]}
              onValueChange={(v) => setSeg(v[0] ?? "a")}
              aria-label="single select"
            >
              <ToggleGroupItem value="a">All</ToggleGroupItem>
              <ToggleGroupItem value="b">Unread</ToggleGroupItem>
              <ToggleGroupItem value="c">Read</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Field label="ToggleGroup · filter (multi + dots)">
            <ToggleGroup
              variant="filter"
              value={multi}
              onValueChange={setMulti}
              aria-label="multi select"
            >
              <ToggleGroupItem value="paper">Papers</ToggleGroupItem>
              <ToggleGroupItem value="concept">Concepts</ToggleGroupItem>
              <ToggleGroupItem value="author">Authors</ToggleGroupItem>
            </ToggleGroup>
            <ToggleGroup
              variant="filter"
              value={multi}
              onValueChange={setMulti}
              aria-label="colored dots"
            >
              <ToggleGroupItem value="method" dotColor="var(--data-blue)">
                Method
              </ToggleGroupItem>
              <ToggleGroupItem value="theory" dotColor="var(--signal-green)">
                Theory
              </ToggleGroupItem>
            </ToggleGroup>
          </Field>
          {/* 2026-08-26 D 组补陈列：知识类型全 6 类（真机 --type-* token）+
              概念层级 L1–L5（真机 --level-* token）。 */}
          <Field label="ToggleGroup · dots (6 knowledge types)">
            <ToggleGroup
              variant="filter"
              value={typeDots}
              onValueChange={setTypeDots}
              aria-label="knowledge types"
            >
              <ToggleGroupItem value="method" dotColor="var(--type-method)">Method</ToggleGroupItem>
              <ToggleGroupItem value="theory" dotColor="var(--type-theory)">Theory</ToggleGroupItem>
              <ToggleGroupItem value="fact" dotColor="var(--type-fact)">Fact</ToggleGroupItem>
              <ToggleGroupItem value="metric" dotColor="var(--type-metric)">Metric</ToggleGroupItem>
              <ToggleGroupItem value="problem" dotColor="var(--type-problem)">Problem</ToggleGroupItem>
              <ToggleGroupItem value="tool" dotColor="var(--type-tool)">Tool</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Field label="Concept levels L1–L5">
            <ToggleGroup
              variant="filter"
              value={levels}
              onValueChange={setLevels}
              aria-label="concept levels"
            >
              <ToggleGroupItem value="L1" dotColor="var(--level-L1)">L1</ToggleGroupItem>
              <ToggleGroupItem value="L2" dotColor="var(--level-L2)">L2</ToggleGroupItem>
              <ToggleGroupItem value="L3" dotColor="var(--level-L3)">L3</ToggleGroupItem>
              <ToggleGroupItem value="L4" dotColor="var(--level-L4)">L4</ToggleGroupItem>
              <ToggleGroupItem value="L5" dotColor="var(--level-L5)">L5</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Field label="ToggleGroup · default (boxed)">
            <ToggleGroup
              value={[seg]}
              onValueChange={(v) => setSeg(v[0] ?? "a")}
              aria-label="boxed segmenter"
            >
              <ToggleGroupItem value="a">List</ToggleGroupItem>
              <ToggleGroupItem value="b">Grid</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Field label="Checkbox · 3 states">
            <label className="flex cursor-pointer items-center gap-[var(--space-2)] text-[length:var(--text-sm)]">
              <Checkbox
                checked={checked}
                onChange={setChecked}
                aria-label="checked demo"
              />
              On
            </label>
            <label className="flex cursor-pointer items-center gap-[var(--space-2)] text-[length:var(--text-sm)]">
              <Checkbox
                checked={false}
                indeterminate={indeterminate}
                onChange={setIndeterminate}
                aria-label="indeterminate demo"
              />
              Indeterminate
            </label>
            <label className="flex cursor-pointer items-center gap-[var(--space-2)] text-[length:var(--text-sm)]">
              <Checkbox checked={false} onChange={() => {}} aria-label="unchecked demo" />
              Off
            </label>
          </Field>
          {/* 2026-08-26 D 组补陈列：勾选列表行（参与者选择，原型 §3）。 */}
          <Field label="Checkbox list rows">
            <div className="flex w-[300px] flex-col">
              <label className="flex min-h-[44px] cursor-pointer items-center gap-[var(--space-2)] border-t border-[var(--hub-row-divider)] py-[var(--space-2)] first:border-t-0">
                <Checkbox checked={p1} onChange={setP1} aria-label="participant methodologist" />
                <AvatarGlyph label="Methodologist" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[length:var(--text-sm)]">Methodologist</span>
                  <span className="block [font:var(--ui-font-caption)] text-muted-foreground">
                    research design &amp; statistics
                  </span>
                </span>
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-[var(--space-2)] border-t border-[var(--hub-row-divider)] py-[var(--space-2)] first:border-t-0">
                <Checkbox checked={p2} onChange={setP2} aria-label="participant surveyor" />
                <AvatarGlyph label="Surveyor" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[length:var(--text-sm)]">Surveyor</span>
                  <span className="block [font:var(--ui-font-caption)] text-muted-foreground">
                    fast literature mapping
                  </span>
                </span>
              </label>
            </div>
          </Field>
          <Field label="Switch · on / loading">
            <Toggle
              checked={switchOn}
              onChange={setSwitchOn}
              ariaLabel="gallery switch"
            />
            <Toggle
              checked={switchLoading}
              onChange={setSwitchLoading}
              loading={switchLoading}
              ariaLabel="gallery switch loading"
            />
          </Field>
          <Field label="Select · SearchableSelect">
            <Select
              value={select}
              onChange={setSelect}
              options={[
                { value: "hourly", label: "Hourly" },
                { value: "daily", label: "Daily 09:00" },
                { value: "weekly", label: "Weekly (Mon)" },
              ]}
            />
            <SearchableSelect
              options={[
                { id: "ds", label: "deepseek-v3" },
                { id: "qw", label: "qwen-max" },
                { id: "gl", label: "glm-4.7" },
              ]}
              value={combo}
              onChange={(v) => setCombo(v ?? "")}
              placeholder="Combobox…"
            />
          </Field>
          <Field label="TabBar · underline / pill">
            <TabBar
              activeId={tab}
              onChange={setTab}
              tabs={[
                { id: "report", label: "Report" },
                { id: "refs", label: "Refs" },
                { id: "evidence", label: "Evidence" },
              ]}
            />
            <TabBar
              variant="pill"
              activeId={tabPill}
              onChange={setTabPill}
              tabs={[
                { id: "stats", label: "Stats" },
                { id: "profile", label: "Profile" },
              ]}
            />
          </Field>
        </section>

        <section>
          <SectionHeader title="Feedback" />
          <Field label="Banner · tones">
            <div className="flex flex-col gap-[var(--space-2)] w-full max-w-[420px]">
              <Banner tone="error" message="OpenAlex failed: 429 Too Many Requests" onRetry={() => {}} />
              {/* 2026-08-26 D 组补陈列：warning 档 + 关闭 ×（原型 §4 三档全）。 */}
              <Banner
                tone="warn"
                message="Index model is stale — rebuild the full-text index"
                onRetry={() => {}}
                onDismiss={() => {}}
              />
              <Banner tone="info" message="Imported 12 items to Reading List" />
            </div>
          </Field>
          <Field label="Toast · 4 tones">
            <Button variant="outline" size="sm" onClick={() => toast.success("Backup complete · 2.4 MB")}>
              success
            </Button>
            <Button variant="outline" size="sm" onClick={() => toast.error("Export failed: disk full")}>
              error
            </Button>
            <Button variant="outline" size="sm" onClick={() => toast.warning("3 trackers paused")}>
              warning
            </Button>
            <Button variant="outline" size="sm" onClick={() => toast.info("Deep research started")}>
              info
            </Button>
            {/* v1.73（用户裁决「加注」）：此为应用内 C 类通道；生产 A/B 类通知已迁 Zotero 原生弹条 */}
            <span className="w-full [font:var(--ui-font-caption)] text-muted-foreground">
              In-app channel only — production success/error notices route to Zotero native toasts.
            </span>
          </Field>
          <Field label="Spinner · OrbitRings">
            <Spinner size={10} />
            <Spinner size={14} />
            <Spinner size={16} />
            <OrbitRings size={20} />
          </Field>
          <Field label="Badge · tones (display-only)">
            <Badge tone="neutral">neutral</Badge>
            <Badge tone="info">info</Badge>
            <Badge tone="success">success</Badge>
            <Badge tone="warning">warning</Badge>
            <Badge tone="danger">danger</Badge>
            <Badge tone="brand">brand</Badge>
          </Field>
          <Field label="Progress">
            <div className="w-[200px]">
              <Progress value={progress} />
            </div>
            <span className="hub-status" data-tone="ok">
              <span className="hub-status-dot" />
              {progress}%
            </span>
            <Button variant="ghost" size="xs" onClick={() => setProgress((p) => (p >= 100 ? 0 : p + 12))}>
              +12
            </Button>
          </Field>
          <Field label="Empty · Loading · Error">
            <div className="border border-dashed border-[var(--hub-hairline)] rounded-[var(--radius)] px-[var(--space-6)] w-[300px]">
              {/* 2026-08-26 D 组补陈列：空态四件全（图标+标题+描述+主钮，原型 .empty）。 */}
              <EmptyState
                icon={<BookOpenIcon className="size-7" />}
                title="No trackers yet"
                desc="Track authors, citations or domains."
              >
                <Button variant="default" size="lg">+ Add tracker</Button>
              </EmptyState>
            </div>
            <LoadingState title="Loading events…" inline />
            {/* 2026-08-26 D 组补陈列：ErrorState 补 Retry 钮（组件支持 onRetry）。 */}
            <ErrorState message="Failed to load domains" onRetry={() => {}} />
          </Field>
        </section>

        <section>
          <SectionHeader title="Overlays (shadow lives only here)" />
          <Field label="Dialog anatomy">
            <Button variant="default" size="sm" onClick={() => setDialogOpen(true)}>
              Open dialog
            </Button>
            <MenuDropdown
              trigger={<Button variant="outline" size="sm">Dropdown menu</Button>}
              items={[
                { label: "Cross entities", onClick: () => {} },
                { label: "Open in research", onClick: () => {} },
                { label: "Remove from graph", danger: true, onClick: () => {} },
              ]}
            />
          </Field>
          {/* 2026-08-26 D 组补陈列（用户裁决「浮层五件」）：以下五件为原型 §5 全量。 */}
          <Field label="Graph filter dialog (real)">
            <Button variant="default" size="sm" onClick={() => setFilterDialogOpen(true)}>
              Open filter dialog
            </Button>
            <span className="[font:var(--ui-font-caption)] text-muted-foreground">
              real GraphFilterDialog · empty dataset
            </span>
          </Field>
          <Field label="Command palette (⌘K)">
            <Button variant="outline" size="sm" onClick={() => palette.open()}>
              Open palette
            </Button>
            <span className="[font:var(--ui-font-caption)] text-muted-foreground">
              real provider (HubRoot) · grouped overline + 2px red focus bar + kbd footer
            </span>
          </Field>
          <Field label="Shortcut capture (anatomy)">
            <Button variant="outline" size="sm" onClick={() => setCaptureOpen(true)}>
              Recapture shortcut…
            </Button>
            <span className="[font:var(--ui-font-caption)] text-muted-foreground">
              shape replica — the real modal is prefs-bound (Settings → Shortcuts)
            </span>
          </Field>
          <Field label="Lightbox · fullview">
            <LightboxDemo />
          </Field>
          <Field label="Tooltip">
            <Button variant="outline" size="sm" tooltip="Level 4 = can be restated and linked">
              What is a level?
            </Button>
          </Field>
        </section>

        <section>
          <SectionHeader title="Display" />
          <div className="grid grid-cols-3 gap-[var(--space-6)] mt-[var(--space-2)]">
            <StatCard
              primary
              label="Knowledge"
              value="1,063"
              sub="+38 this week"
              subTone="success"
            />
            <StatCard label="Relations" value="4,208" sub="9 stale" subTone="warning" />
            <StatCard label="Papers" value="2,847" />
          </div>
          <div className="mt-[var(--space-4)]">
            <Field label="Table">
              <Table className="w-full max-w-[480px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Model</TableHead>
                    <TableHead className="text-right">In</TableHead>
                    <TableHead className="text-right">Calls</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell>deepseek-v3</TableCell>
                    <TableCell className="text-right">412,847</TableCell>
                    <TableCell className="text-right">1,204</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>qwen-max</TableCell>
                    <TableCell className="text-right">208,392</TableCell>
                    <TableCell className="text-right">866</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Field>
            <Field label="Avatar · group">
              <AvatarGroup>
                <Avatar>
                  <AvatarFallback>YL</AvatarFallback>
                </Avatar>
                <Avatar>
                  <AvatarFallback>FF</AvatarFallback>
                </Avatar>
                <Avatar>
                  <AvatarFallback>M</AvatarFallback>
                </Avatar>
                <AvatarGroupCount>+5</AvatarGroupCount>
              </AvatarGroup>
            </Field>
            <Field label="Card (complex sub-tool box)">
              <Card className="w-[320px]">
                <CardHeader>
                  <CardTitle>Provider</CardTitle>
                  <CardDescription>The only legitimate boxed surface</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <span className="text-[length:var(--text-xs)]">deepseek-v3</span>
                    <Toggle checked={switchOn} onChange={setSwitchOn} ariaLabel="model enabled" />
                  </div>
                </CardContent>
                <CardFooter>
                  <Button variant="ghost" size="sm">Test</Button>
                </CardFooter>
              </Card>
            </Field>
          </div>
        </section>

        <section>
          <SectionHeader title="Data Display · business forms" />
          <Field label="Usage table">
            <UsageTableDemo />
          </Field>
          <Field label="Stacked bar · legend">
            <StackedBarDemo />
          </Field>
          <Field label="Heatmap">
            <HeatmapDemo />
          </Field>
          <Field label="Subtask rows">
            <SubtasksDemo />
          </Field>
          <Field label="Stage flow chain">
            <FlowDemo />
          </Field>
          <Field label="Task cards">
            <TaskCardsDemo />
          </Field>
          <Field label="Approval card (300s countdown)">
            <ApprovalCardDemo />
          </Field>
          <Field label="Engine status rows">
            <EngineRowsDemo />
          </Field>
          <Field label="Pager">
            <PagerDemo />
          </Field>
          <Field label="Cron row · hotkey row">
            <CronRowDemo />
            <HotkeyRowDemo />
          </Field>
          <Field label="Quartile badges">
            <QuartileDemo />
          </Field>
          <Field label="Graph legend · line samples">
            <GraphLegendLineDemo />
          </Field>
          <Field label="Zoom cluster (+/−/1:1)">
            <ZoomClusterDemo />
          </Field>
          <Field label="Radar SVG">
            <RadarSvgDemo />
          </Field>
          <Field label="Avatar stack">
            <AvatarStackDemo />
          </Field>
          <Field label="Skeleton rows">
            <SkeletonDemo />
          </Field>
        </section>

        {/* 2026-08-26 回写：原型 kit 第十节「内容渲染批」（diff/codebox/dgm/
            pdfx/imggrid/atch/dropzone/globe）的真机终审锚点。挂真实组件，
            与 kit 逐一对照（MermaidBlock 因运行时按需注入不在画廊陈列）。 */}
        <section>
          <SectionHeader title="Content Rendering · Tool Output · Rich Blocks" />
          <Field label="Diff · replace / update / append">
            <div className="flex flex-col gap-[var(--space-2)]">
              <DiffReplaceDemo />
              <DiffUpdateDemo />
              {/* 2026-08-26 D 组补陈列：append 变体（原型三变体补齐）。 */}
              <DiffAppendDemo />
            </div>
          </Field>
          <Field label="Code block · copy · collapse">
            <CodeBlockDemo />
          </Field>
          <Field label="Code result · stdout">
            <CodeResultDemo />
          </Field>
          <Field label="PDF excerpt">
            <PdfExcerptDemo />
          </Field>
          <Field label="Paper images grid">
            <PaperImagesDemo />
          </Field>
          <Field label="Image result · svg">
            <ImageResultDemo />
          </Field>
          <Field label="Attachment chips (image / item / file)">
            <AttachmentChipsDemo />
          </Field>
          <Field label="Drag-drop overlay (static)">
            <DragDropDemo />
          </Field>
          <Field label="Globe spinner">
            <GlobeDemo />
          </Field>
          {/* 2026-08-26 D 组补陈列：KaTeX 公式（真管线）+ 关联网络画布锚点。 */}
          <Field label="Math · KaTeX (block + inline)">
            <MathBlockDemo />
          </Field>
          <Field label="Graph canvas anchor (node/edge shapes)">
            <GnetCanvasDemo />
          </Field>
        </section>

        <section>
          <SectionHeader title="Structure · Navigation · Discussion" />
          <Field label="Tab underline · icons · trailing count">
            <TabsIconsDemo />
          </Field>
          <Field label="Right rail panel · speaking indicator">
            <RightRailPanelDemo />
          </Field>
          <Field label="Composer · anchor chip">
            <ComposerDemo />
          </Field>
          <Field label="Scroll-to-bottom fab">
            <FabDemo />
          </Field>
          <Field label="Message forms (serif participant / user bubble)">
            <MessageFormsDemo />
          </Field>
        </section>

        <section>
          <SectionHeader title="Sidebar · Nav components" />
          <Field label="Nav variants (outline / active indicator)">
            <NavOutlineDemo />
          </Field>
          <Field label="nav-badge (unread count)">
            <NavBadgeDemo />
          </Field>
          <Field label="Icon rail (collapsed 48px)">
            <IconRailDemo />
          </Field>
        </section>

        <section className="mb-[var(--space-2)]">
          <SectionHeader title="Settings Form Family · PrefFields anatomy" />
          <div className="mt-[var(--space-2)] flex flex-col gap-[var(--space-3)]">
            <ToggleRowDemo />
            <DisabledNumberRowDemo />
            <InvalidTextRowDemo />
            <ChipGroupRowDemo />
            <SelectRowDemo />
            <TextAreaStackedDemo />
            {/* v1.60：Provider 卡解剖（真实 hub-provider-* 类 + 受控 ApiKeyInput） */}
            <ProviderCardAnatomyDemo />
          </div>
          <Field label="QuickStart wizard (first-run)">
            <QuickStartWizardDemo />
          </Field>
          <Field label="ModelDialog · form dialog (v1.61 caps)">
            <ModelDialogAnatomyDemo />
          </Field>
          <Field label="RestartHint (amber inline)">
            <RestartHintDemo />
          </Field>
        </section>

        <section className="mb-[var(--space-8)]">
          <SectionHeader title="Single-source idioms" />
          <Field label="hub-status · data-tone">
            <span className="hub-status" data-tone="ok">
              <span className="hub-status-dot" />Healthy
            </span>
            <span className="hub-status" data-tone="warn">
              <span className="hub-status-dot" />Stale
            </span>
            <span className="hub-status" data-tone="danger">
              <span className="hub-status-dot" />Failed
            </span>
            <span className="hub-status" data-tone="info">
              <span className="hub-status-dot" />Running
            </span>
            <span className="hub-status" data-tone="brand">
              <span className="hub-status-dot" />Unread
            </span>
          </Field>
          <Field label="hub-overline + count">
            <span className="hub-overline">
              Section label
              <span className="hub-section-count">42</span>
            </span>
          </Field>
        </section>
      </div>

      {/* Dialog demo (full anatomy) */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} modal>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dialog anatomy</DialogTitle>
            <DialogDescription>
              Header → scrollable body → footer. Shadows are legal only in this layer.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-[var(--space-3)]">
              <Input placeholder="Field one…" />
              <div className="flex items-center gap-[var(--space-2)]">
                <NumberField value={number} onChange={(v) => setNumber(v ?? null)} min={0} max={2} step={0.1} aria-label="field two" />
                <ToggleGroup
                  variant="filter"
                  value={[seg]}
                  onValueChange={(v) => setSeg(v[0] ?? "a")}
                  aria-label="dialog segmenter"
                >
                  <ToggleGroupItem value="a">All</ToggleGroupItem>
                  <ToggleGroupItem value="b">Some</ToggleGroupItem>
                </ToggleGroup>
              </div>
              <Slider value={slider} onChange={setSlider} min={50} max={2048} step={50} ariaLabel="dialog slider" />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => setDialogOpen(false)}>
              Apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Graph filter dialog (real component, empty dataset) */}
      <GraphFilterDialog
        open={filterDialogOpen}
        data={EMPTY_DATA}
        activeLayers={activeLayers}
        filter={DEFAULT_FILTER}
        onFilterChange={() => {}}
        scope={DEFAULT_SCOPE}
        onScopeChange={() => {}}
        onClose={() => setFilterDialogOpen(false)}
      />

      {/* Shortcut capture anatomy (shape replica — real modal is prefs-bound) */}
      <Dialog open={captureOpen} onOpenChange={setCaptureOpen} modal>
        <DialogContent ariaLabel="Shortcut capture anatomy">
          <DialogBody>
            <div className="flex flex-col items-center gap-[var(--space-3)] py-[var(--space-4)]">
              <span className="[font:var(--ui-font-meta)]">Capture shortcut</span>
              <span className="flex items-center gap-[var(--space-2)]">
                {["Ctrl", "Shift", "C"].map((k, i) => (
                  <React.Fragment key={k}>
                    <kbd className="inline-flex min-h-[var(--space-6)] items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-[var(--space-2-5)] font-[family-name:var(--font-mono)] text-[length:var(--text-md)] font-semibold text-[color:var(--text-primary)]">
                      {k}
                    </kbd>
                    {i < 2 && (
                      <span className="text-[color:var(--text-tertiary)]">+</span>
                    )}
                  </React.Fragment>
                ))}
              </span>
              <span className="[font:var(--ui-font-caption)] text-muted-foreground">
                Press Esc to cancel · Ctrl/Cmd-only combos are not capturable (browser limit)
              </span>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setCaptureOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => setCaptureOpen(false)}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

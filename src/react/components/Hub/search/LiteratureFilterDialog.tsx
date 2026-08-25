/**
 * LiteratureFilterDialog — 文献搜索筛选弹窗（页面全部过滤与选择器的唯一面）。
 *
 * 三区制（原型图谱筛选弹窗双区范式的扩展）：
 * - 「来源与引擎」：库内语义参与开关 + 外部数据源多选（全不选=全部）。
 * - 「查询条件」：年份对+预设 / 外部源取回排序 / 结果数上限 / 作者 / 期刊。
 * - 「库内全文范围」：全文检索开关 + 章节限定；includeLibrary 关时整组
 *   禁用（不隐藏，弹窗高度稳定）。
 *
 * 复用 GraphFilterDialog 三段式骨架与 hub-graph-filter-* 类族——该类族是
 * Hub 筛选弹窗的通用语言（图谱/文献两处单源），非图谱私有。
 *
 * 生效契约（2026-08-25 用户裁决）：无「应用」钮、改动即时上抛，但到下次
 * 搜索才生效——外部 API 有请求成本，弹窗不触发重查；footer 右置已启用
 * 计数，不做图谱式的实时结果计数。
 *
 * 年份：起止 NumberField 对 + 快捷预设（锚点=当前年；图谱版锚点=数据派生
 * fullRange）。桥接层 year 契约只认「单年份」或「lo-hi 闭区间」
 * （openalex/crossref 均 parseInt 或 includes("-") 分流）——只填结束年没有
 * 无歧义表达，序列化时塌缩为未设置；输入框本地态保留半对，成对后即生效。
 *
 * @module react/components/Hub/search/LiteratureFilterDialog
 */

import React, { useEffect, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { CloseIcon } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { Dialog, DialogContent, DialogClose } from "@/components/ui/dialog";
import { Toolbar } from "@base-ui/react/toolbar";
import { Separator } from "@base-ui/react/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import Button from "@/components/ui/button";
import { NumberField } from "@/components/ui/number-field";
import { SearchInput } from "@/components/ui/SearchInput";
import { Toggle as Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  SORT_OPTIONS,
  AVAILABLE_SOURCES,
} from "../../LiteratureSearch/types";
import { SECTION_OPTIONS } from "../../Semantic/types";

/** 弹窗托管的全部搜索前配置——页面除查询/结果外不再有第二配置面。 */
export interface LiteratureFilterValues {
  // 来源与引擎
  includeLibrary: boolean;
  selectedSources: string[];
  // 查询条件
  yearRange: string;
  sortBy: string;
  maxResults: number;
  author: string;
  journal: string;
  // 库内全文范围
  useFullText: boolean;
  sectionCategory: string | undefined;
}

export const DEFAULT_LITERATURE_FILTERS: LiteratureFilterValues = {
  includeLibrary: true,
  selectedSources: [],
  yearRange: "",
  sortBy: "relevance",
  maxResults: 20,
  author: "",
  journal: "",
  useFullText: false,
  sectionCategory: undefined,
};

function sameSources(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v) => b.includes(v));
}

export function isDefaultLiteratureFilters(
  v: LiteratureFilterValues,
): boolean {
  return (
    v.includeLibrary === DEFAULT_LITERATURE_FILTERS.includeLibrary &&
    sameSources(v.selectedSources, DEFAULT_LITERATURE_FILTERS.selectedSources) &&
    v.yearRange === DEFAULT_LITERATURE_FILTERS.yearRange &&
    v.sortBy === DEFAULT_LITERATURE_FILTERS.sortBy &&
    v.maxResults === DEFAULT_LITERATURE_FILTERS.maxResults &&
    v.author === DEFAULT_LITERATURE_FILTERS.author &&
    v.journal === DEFAULT_LITERATURE_FILTERS.journal &&
    v.useFullText === DEFAULT_LITERATURE_FILTERS.useFullText &&
    v.sectionCategory === DEFAULT_LITERATURE_FILTERS.sectionCategory
  );
}

/** 触发钮角标 / footer 右置计数：偏离默认值的维度数（每维计 1）。 */
export function countActiveLiteratureFilters(v: LiteratureFilterValues): number {
  return (
    (v.includeLibrary ? 0 : 1) +
    (v.selectedSources.length > 0 ? 1 : 0) +
    (v.yearRange !== DEFAULT_LITERATURE_FILTERS.yearRange ? 1 : 0) +
    (v.sortBy !== DEFAULT_LITERATURE_FILTERS.sortBy ? 1 : 0) +
    (v.maxResults !== DEFAULT_LITERATURE_FILTERS.maxResults ? 1 : 0) +
    (v.author !== DEFAULT_LITERATURE_FILTERS.author ? 1 : 0) +
    (v.journal !== DEFAULT_LITERATURE_FILTERS.journal ? 1 : 0) +
    (v.useFullText ? 1 : 0) +
    (v.sectionCategory != null ? 1 : 0)
  );
}

// ── yearRange 串 ↔ 起止数字对 ────────────────────────────────────────────
// 桥接契约：单年份 "2022" 或闭区间 "2020-2024"。

function parseYearRange(raw: string): { lo: number | null; hi: number | null } {
  const m = /^\s*(\d{4})(?:\s*[-–]\s*(\d{4}))?\s*$/.exec(raw);
  if (!m) return { lo: null, hi: null };
  return { lo: Number(m[1]), hi: m[2] ? Number(m[2]) : null };
}

function serializeYearRange(lo: number | null, hi: number | null): string {
  if (lo != null && hi != null) {
    return lo <= hi ? `${lo}-${hi}` : `${hi}-${lo}`;
  }
  if (lo != null) return `${lo}`;
  return ""; // 只填结束年：无桥接契约 → 不生效（见文件头注释）
}

// 快捷预设（标签键复用图谱年份预设：近5年/近10年/全部同文案）；
// 锚点=当前年——文献检索没有图谱式的数据派生 fullRange。
const YEAR_PRESET_DEFS: ReadonlyArray<{ key: string; years: number | null }> = [
  { key: "hub-graph-filter-year-5y", years: 5 },
  { key: "hub-graph-filter-year-10y", years: 10 },
  { key: "hub-graph-filter-year-all", years: null },
];

interface Props {
  open: boolean;
  values: LiteratureFilterValues;
  onChange: (next: LiteratureFilterValues) => void;
  onClose: () => void;
}

/** 区容器：overline 区标签 + 节堆叠（区级节拍由 Separator 的 breakout 边距负责）。 */
function FilterZone({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="hub-graph-filter-group">
      <div className="hub-graph-filter-group-label">{label}</div>
      <div className="flex flex-col gap-[var(--space-3)]">{children}</div>
    </div>
  );
}

export function LiteratureFilterDialog({
  open,
  values,
  onChange,
  onClose,
}: Props): React.ReactElement | null {
  // 快照：打开时保存当前值，「取消」还原（重置不关窗、可再取消找回）。
  const snapshotRef = useRef<LiteratureFilterValues>(values);
  useEffect(() => {
    if (open) snapshotRef.current = { ...values };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 年份对的字段本地态：applied 串表达不了「只填结束年」，半对输入留在
  // 本地。emittedRef 防回写环——外部值与本组件上次上抛一致时不回灌字段
  // （否则塌缩中的半对会被空串冲掉）；取消快照/重置走不同串，正常回灌。
  const [yearLo, setYearLo] = useState<number | null>(null);
  const [yearHi, setYearHi] = useState<number | null>(null);
  const emittedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) return;
    if (emittedRef.current === values.yearRange) return;
    const parsed = parseYearRange(values.yearRange);
    setYearLo(parsed.lo);
    setYearHi(parsed.hi);
    emittedRef.current = values.yearRange;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, values.yearRange]);

  const applyYearPair = (lo: number | null, hi: number | null) => {
    setYearLo(lo);
    setYearHi(hi);
    const next = serializeYearRange(lo, hi);
    emittedRef.current = next;
    if (next !== values.yearRange) onChange({ ...values, yearRange: next });
  };

  const isPresetActive = (years: number | null): boolean => {
    const now = new Date().getFullYear();
    if (years === null) return yearLo == null && yearHi == null;
    return yearLo === now - years + 1 && yearHi === now;
  };

  if (!open) return null;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      modal
    >
      <DialogContent
        className="w-[var(--form-dialog-width)] max-w-[90vw] max-h-[80vh] flex flex-col p-0 gap-0 hub-graph-filter-dialog"
        ariaLabel={getString("hub-lit-filter-title")}
        showCloseButton={false}
      >
        <Toolbar.Root className="hub-graph-filter-header py-[var(--space-3)] px-[var(--space-4-5)] flex justify-between items-center">
          <span className="[font:var(--ui-font-heading)] text-[color:var(--fill-primary)] m-0">
            {getString("hub-lit-filter-title")}
          </span>
          <DialogClose
            className="hub-graph-filter-close bg-transparent border-none cursor-pointer text-[color:var(--fill-secondary)] py-[var(--space-0-5)] px-[var(--space-1-5)] leading-[var(--leading-none)] transition-colors duration-[var(--transition-fast)] hover:text-[color:var(--fill-primary)]"
            aria-label={getString("btn-close")}
          >
            <CloseIcon size={ICON.md} />
          </DialogClose>
        </Toolbar.Root>

        <ScrollArea className="hub-graph-filter-body">
          {/* 生效契约提示（原型 zone overline 同位）：改了不重查，下次搜索带上 */}
          <div className="px-[var(--space-4-5)] pt-[var(--space-3)]">
            <span className="hub-graph-filter-group-label block mb-0">
              {getString("hub-lit-filter-effect-hint")}
            </span>
          </div>
          <div className="hub-graph-filter-body-content flex flex-col">
            {/* ═══ 区一 · 来源与引擎 ═══ */}
            <FilterZone label={getString("hub-lit-filter-zone-sources")}>
              <section className="hub-graph-filter-section">
                <div className="hub-graph-filter-switch">
                  <Switch
                    checked={values.includeLibrary}
                    onChange={(v) =>
                      onChange({ ...values, includeLibrary: v })
                    }
                    ariaLabel={getString("hub-lit-filter-include-library")}
                  />
                  <div>{getString("hub-lit-filter-include-library")}</div>
                </div>
              </section>

              <section className="hub-graph-filter-section">
                <div className="hub-graph-filter-section-title">
                  {getString("lit-filter-sources")}
                </div>
                <ToggleGroup
                  variant="filter"
                  multiple
                  value={values.selectedSources}
                  onValueChange={(v) =>
                    onChange({ ...values, selectedSources: v })
                  }
                >
                  {AVAILABLE_SOURCES.map((src) => (
                    <ToggleGroupItem key={src.value} value={src.value}>
                      {getString(src.labelKey)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <div className="[font:var(--ui-font-caption)] text-[color:var(--fill-tertiary)]">
                  {getString("hub-lit-filter-sources-hint")}
                </div>
              </section>
            </FilterZone>

            <Separator />

            {/* ═══ 区二 · 查询条件 ═══ */}
            <FilterZone label={getString("hub-lit-filter-zone-query")}>
              {/* 发表年份：起止对 + 预设 */}
              <section className="hub-graph-filter-section">
                <div className="hub-graph-filter-section-title">
                  {getString("lit-year-range")}
                </div>
                <div className="hub-graph-filter-year-row">
                  <NumberField
                    value={yearLo}
                    min={1900}
                    max={9999}
                    step={1}
                    className="hub-graph-filter-year-field"
                    aria-label={getString("hub-graph-filter-year-from")}
                    onChange={(v) => applyYearPair(v ?? null, yearHi)}
                  />
                  <span className="hub-graph-filter-year-sep">—</span>
                  <NumberField
                    value={yearHi}
                    min={1900}
                    max={9999}
                    step={1}
                    className="hub-graph-filter-year-field"
                    aria-label={getString("hub-graph-filter-year-to")}
                    onChange={(v) => applyYearPair(yearLo, v ?? null)}
                  />
                </div>
                <ToggleGroup
                  variant="filter"
                  multiple={false}
                  value={[
                    YEAR_PRESET_DEFS.find((p) => isPresetActive(p.years))
                      ?.key ?? "",
                  ].filter(Boolean)}
                  onValueChange={(v) => {
                    if (!v.length) return;
                    const preset = YEAR_PRESET_DEFS.find((p) => p.key === v[0]);
                    if (!preset) return;
                    if (preset.years === null) {
                      applyYearPair(null, null);
                    } else {
                      const now = new Date().getFullYear();
                      applyYearPair(now - preset.years + 1, now);
                    }
                  }}
                >
                  {YEAR_PRESET_DEFS.map((preset) => (
                    <ToggleGroupItem key={preset.key} value={preset.key}>
                      {getString(preset.key)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </section>

              {/* 排序：外部源取回序（区别于结果头的客户端显示排序） */}
              <section className="hub-graph-filter-section">
                <div className="hub-graph-filter-section-title">
                  {getString("hub-lit-filter-sort-ext")}
                </div>
                <ToggleGroup
                  variant="filter"
                  multiple={false}
                  value={[values.sortBy]}
                  onValueChange={(v) => {
                    if (v.length) onChange({ ...values, sortBy: v[0] });
                  }}
                >
                  {SORT_OPTIONS.map((o) => (
                    <ToggleGroupItem key={o.value} value={o.value}>
                      {getString(o.labelKey)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </section>

              {/* 结果数上限（两引擎同步的密度上限） */}
              <section className="hub-graph-filter-section">
                <div className="hub-graph-filter-section-title">
                  {getString("lit-max-results")}
                </div>
                <NumberField
                  value={values.maxResults}
                  min={1}
                  max={50}
                  step={1}
                  className="hub-graph-filter-year-field"
                  aria-label={getString("lit-max-results")}
                  onChange={(v) =>
                    onChange({
                      ...values,
                      maxResults: Math.max(1, Math.min(50, v ?? 20)),
                    })
                  }
                />
              </section>

              {/* 作者 / 期刊 */}
              <section className="hub-graph-filter-section">
                <div className="hub-graph-filter-section-title">
                  {getString("lit-filter-author")}
                </div>
                <SearchInput
                  size="sm"
                  className="hub-graph-filter-keyword"
                  value={values.author}
                  onChange={(e) =>
                    onChange({ ...values, author: e.target.value })
                  }
                  placeholder={getString("lit-filter-author-placeholder")}
                />
              </section>
              <section className="hub-graph-filter-section">
                <div className="hub-graph-filter-section-title">
                  {getString("lit-filter-journal")}
                </div>
                <SearchInput
                  size="sm"
                  className="hub-graph-filter-keyword"
                  value={values.journal}
                  onChange={(e) =>
                    onChange({ ...values, journal: e.target.value })
                  }
                  placeholder={getString("lit-filter-journal-placeholder")}
                />
              </section>
            </FilterZone>

            <Separator />

            {/* ═══ 区三 · 库内全文范围（includeLibrary 关 → 禁用不隐藏） ═══ */}
            <div
              className={
                values.includeLibrary
                  ? undefined
                  : "opacity-50 pointer-events-none"
              }
              aria-disabled={!values.includeLibrary}
            >
              <FilterZone label={getString("hub-lit-filter-zone-library")}>
                <section className="hub-graph-filter-section">
                  <div className="hub-graph-filter-switch">
                    <Switch
                      checked={values.useFullText}
                      onChange={(v) =>
                        onChange({ ...values, useFullText: v })
                      }
                      ariaLabel={getString("semantic-scope-fulltext")}
                    />
                    <div>{getString("semantic-scope-fulltext")}</div>
                  </div>
                  {values.useFullText && (
                    <ToggleGroup
                      variant="filter"
                      multiple={false}
                      value={[values.sectionCategory ?? ""]}
                      onValueChange={(v) => {
                        if (!v.length) return;
                        const found = SECTION_OPTIONS.find(
                          (o) => (o.value ?? "") === v[0],
                        );
                        onChange({
                          ...values,
                          sectionCategory: found?.value,
                        });
                      }}
                    >
                      {SECTION_OPTIONS.map((o) => (
                        <ToggleGroupItem
                          key={o.labelKey}
                          value={o.value ?? ""}
                        >
                          {getString(o.labelKey)}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  )}
                </section>
              </FilterZone>
            </div>
          </div>
        </ScrollArea>

        <Toolbar.Root className="hub-graph-filter-footer">
          <Toolbar.Group>
            <Button
              type="button"
              variant="ghost"
              size="default"
              onClick={() => {
                onChange({ ...snapshotRef.current });
                onClose();
              }}
            >
              {getString("btn-cancel")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="default"
              disabled={isDefaultLiteratureFilters(values)}
              onClick={() => onChange({ ...DEFAULT_LITERATURE_FILTERS })}
            >
              {getString("hub-graph-filter-reset")}
            </Button>
          </Toolbar.Group>
          {countActiveLiteratureFilters(values) > 0 && (
            <span className="hub-graph-filter-count">
              {getString("hub-lit-filter-active-count", {
                args: { count: countActiveLiteratureFilters(values) },
              })}
            </span>
          )}
        </Toolbar.Root>
      </DialogContent>
    </Dialog>
  );
}

export default LiteratureFilterDialog;

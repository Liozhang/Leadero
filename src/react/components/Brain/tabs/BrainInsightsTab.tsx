import React, { useEffect, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { useBrainDomains } from "../../../atoms/brain";
import Button from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MarkdownRenderer } from "../../Markdown/MarkdownRenderer";
import {
  brainRequest,
  DEFAULT_LEVEL,
  DEFAULT_TYPE,
  LEVEL_NAMES,
} from "../shared";
import { useTypeName } from "../hooks/useTypeName";
import EmptyState from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { Spinner } from "@/components/ui/Spinner";
import { ShareNetworkIconSvg } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";

const DIGEST_PAGE_SIZE = 50;

const TIME_RANGE_OPTIONS: { id: "all" | "7d" | "30d"; labelKey: string }[] = [
  { id: "all", labelKey: "common-all" },
  { id: "7d", labelKey: "brain-filter-time-7d" },
  { id: "30d", labelKey: "brain-filter-time-30d" },
];

const TYPE_ORDER = ["method", "theory", "fact", "metric", "problem", "tool"];

/** Insights Tab (Digest Browser). */
export function BrainInsightsTab(): React.ReactElement {
  const getTypeName = useTypeName();

  // ── Browser state ──
  const [content, setContent] = useState("");
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedDomain, setSelectedDomain] = useState("");
  const { domains } = useBrainDomains();
  const [browserTimeRange, setBrowserTimeRange] = useState<
    "all" | "7d" | "30d"
  >("all");
  const [browserGroupBy, setBrowserGroupBy] = useState<
    "level" | "domain" | "type"
  >("level");

  // ── Browser generate ──
  const generateDigest = async (page = 1) => {
    setDigestLoading(true);
    setContent("");
    setDigestError("");
    try {
      // Determine dateFrom based on time range
      let dateFrom: number | undefined;
      if (browserTimeRange === "7d")
        dateFrom = Date.now() - 7 * 24 * 60 * 60 * 1000;
      else if (browserTimeRange === "30d")
        dateFrom = Date.now() - 30 * 24 * 60 * 60 * 1000;

      const digestType = dateFrom ? "weekly" : "domain_overview";
      const result = await brainRequest<any>("brain.generateDigest", {
        type: digestType,
        domain: selectedDomain || undefined,
        since: dateFrom,
        page,
        pageSize: DIGEST_PAGE_SIZE,
      });

      if (!result) {
        setDigestError(getString("brain-digest-no-response"));
        return;
      }
      if (!result.success) {
        setDigestError(result.error || getString("brain-digest-unknown-error"));
        return;
      }

      setCurrentPage(page);
      setTotalCount(result.total || 0);
      const concepts = result.concepts || [];

      const lines: string[] = [];
      const domainLabel = selectedDomain ? `: ${selectedDomain}` : "";
      const timeLabel = dateFrom
        ? ` (${browserTimeRange === "7d" ? getString("brain-filter-time-7d") : getString("brain-filter-time-30d")})`
        : "";
      lines.push(
        `# ${getString("brain-digest-overview-title")}${domainLabel}${timeLabel}\n`,
      );

      const stats = result.stats;
      if (stats) {
        lines.push(`## ${getString("common-overview")}`);
        lines.push(
          `${getString("brain-digest-summary", { total: result.total || 0, shown: concepts.length })}\n`,
        );
      }

      if (result.topDomains && result.topDomains.length > 0) {
        lines.push(`## ${getString("brain-col-domain")}`);
        for (const d of result.topDomains.slice(0, 8)) {
          lines.push(`- ${d.domain}: ${d.count}`);
        }
        lines.push("");
      }

      // Group by selected dimension
      if (browserGroupBy === "level") {
        const byLevel: Record<string, any[]> = {};
        for (const c of concepts) {
          const lv = c.level || DEFAULT_LEVEL;
          if (!byLevel[lv]) byLevel[lv] = [];
          byLevel[lv].push(c);
        }
        for (const level of ["L1", "L2", "L3", "L4", "L5"]) {
          const lvItems = byLevel[level];
          if (!lvItems || lvItems.length === 0) continue;
          lines.push(`## ${LEVEL_NAMES(level)} (${lvItems.length})\n`);
          for (const c of lvItems) {
            lines.push(`### ${c.concept}`);
            if (c.description) lines.push(c.description);
            if (c.domain)
              lines.push(`${getString("brain-col-domain")}: ${c.domain}`);
            lines.push("");
          }
        }
      } else if (browserGroupBy === "type") {
        const byType: Record<string, any[]> = {};
        for (const c of concepts) {
          const t = (c as any).knowledgeType || DEFAULT_TYPE;
          if (!byType[t]) byType[t] = [];
          byType[t].push(c);
        }
        for (const type of TYPE_ORDER) {
          const items = byType[type];
          if (!items || items.length === 0) continue;
          lines.push(`## ${getTypeName(type)} (${items.length})\n`);
          for (const c of items) {
            lines.push(
              `- **${c.concept}** (${LEVEL_NAMES(c.level || DEFAULT_LEVEL)}${c.confidence != null ? `, ${getString("brain-confidence")} ${Math.round(c.confidence * 100)}%` : ""})`,
            );
            if (c.description) lines.push(`  ${c.description}`);
          }
          lines.push("");
        }
      } else {
        const byDomain: Record<string, any[]> = {};
        for (const c of concepts) {
          const d = c.domain || "general";
          if (!byDomain[d]) byDomain[d] = [];
          byDomain[d].push(c);
        }
        for (const [dom, domItems] of Object.entries(byDomain)) {
          lines.push(`## ${dom} (${domItems.length})\n`);
          for (const c of domItems) {
            lines.push(
              `- **${c.concept}** (${LEVEL_NAMES(c.level || DEFAULT_LEVEL)}${c.confidence != null ? `, ${getString("brain-confidence")} ${Math.round(c.confidence * 100)}%` : ""})`,
            );
            if (c.description) lines.push(`  ${c.description}`);
          }
          lines.push("");
        }
      }

      setContent(lines.join("\n"));
    } catch (e: any) {
      setDigestError(e.message || getString("brain-insights-generate-failed"));
    }
    setDigestLoading(false);
  };

  // groupBy 切换后自动重新生成（旧代码需手动再点"生成"，用户以为没生效）
  const firstGroupRef = useRef(true);
  useEffect(() => {
    if (firstGroupRef.current) {
      firstGroupRef.current = false;
      return;
    }
    if (content) void generateDigest(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browserGroupBy]);

  const totalDigestPages = Math.ceil(totalCount / DIGEST_PAGE_SIZE);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* 控制行单行并联：领域 + 分组维度 pill + 时间范围 pill + spacer + 生成按钮
          （原两行布局，两个分段器分居两行浪费纵向空间） */}
      <div className="leadero-brain-controls-row">
        {domains.length > 0 && (
          <Select
            className="leadero-brain-filter-domain"
            size="default"
            value={selectedDomain}
            onChange={setSelectedDomain}
            options={[
              { value: "", label: getString("brain-all-domains") },
              ...domains.map((d) => ({ value: d, label: d })),
            ]}
          />
        )}
        {/* 分组维度 + 时间范围：v1.63 批2-G1 按原型改判为描边 chip
            （kit §3「筛选选择 = chip 容器无盒；.seg 分段器只留页级视图切换」；
            原 TabBar pill「控制面唯一形态」旧裁决废止，选中态细下划线不可辨识）。
            单选制式同 LiteratureSearchPage 语义筛选：忽略空选（点选中项不反选）。 */}
        <span className="hub-overline self-center">{getString("brain-group-by-label")}</span>
        <ToggleGroup
          variant="filter"
          value={[browserGroupBy]}
          onValueChange={(v) => {
            if (v.length) setBrowserGroupBy(v[0] as "level" | "domain" | "type");
          }}
        >
          <ToggleGroupItem value="level">
            {getString("brain-group-by-level")}
          </ToggleGroupItem>
          <ToggleGroupItem value="type">
            {getString("brain-group-by-type")}
          </ToggleGroupItem>
          <ToggleGroupItem value="domain">
            {getString("brain-group-by-domain")}
          </ToggleGroupItem>
        </ToggleGroup>
        <span className="hub-overline self-center">{getString("brain-time-range-label")}</span>
        <ToggleGroup
          variant="filter"
          value={[browserTimeRange]}
          onValueChange={(v) => {
            if (v.length) setBrowserTimeRange(v[0] as "all" | "7d" | "30d");
          }}
        >
          {TIME_RANGE_OPTIONS.map((opt) => (
            <ToggleGroupItem key={opt.id} value={opt.id}>
              {getString(opt.labelKey)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <span className="leadero-brain-flex-1" />
        <Button
          size="default"
          variant="default"
          onClick={() => generateDigest(1)}
          disabled={digestLoading}
        >
          {digestLoading
            ? getString("progress-generating")
            : getString("brain-generate-digest")}
        </Button>
      </div>
      <div className="leadero-brain-readable-content">
      {digestError && (
        <ErrorBanner
          message={digestError}
          onDismiss={() => setDigestError("")}
        />
      )}
      {digestLoading ? (
        <LoadingState />
      ) : content ? (
        <>
          <MarkdownRenderer
            content={content}
            className="leadero-brain-digest-content"
          />
          {totalDigestPages > 1 && (
            <div className="leadero-pagination">
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage <= 1}
                onClick={() => generateDigest(currentPage - 1)}
              >
                {getString("brain-prev-page")}
              </Button>
              <span className="leadero-pagination-info">
                {currentPage} / {totalDigestPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage >= totalDigestPages}
                onClick={() => generateDigest(currentPage + 1)}
              >
                {getString("brain-next-page")}
              </Button>
            </div>
          )}
        </>
      ) : (
        /* 空态制式沿原型 .empty（图标+标题+描述），但不含主动作按钮——
           「生成摘要」入口常驻控制行，空态再放一个是同屏重复（2026-08-25 裁决，
           收回批1-B2 的 CTA 对齐；原型示例把动作放进空态是因为该动作无别的常驻入口）。
           原文案 "Select type" 指向不存在的控件——digest 类型由 RANGE 隐式派生
           （7d/30d→weekly，all→domain_overview），标题改为陈述式。 */
        <EmptyState
          icon={<ShareNetworkIconSvg size={ICON.xl} />}
          title={getString("brain-digest-empty-title")}
          desc={getString("brain-digest-empty-desc")}
        />
      )}
      </div>
    </div>
  );
}

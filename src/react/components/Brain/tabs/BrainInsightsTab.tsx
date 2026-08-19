import React, { useEffect, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { useBrainDomains } from "../../../atoms/brain";
import Button from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { TabBar } from "@/components/ui/tabs";
import { MarkdownRenderer } from "../../Markdown/MarkdownRenderer";
import {
  brainRequest,
  DEFAULT_LEVEL,
  DEFAULT_TYPE,
  LEVEL_NAMES,
} from "../shared";
import { useTypeName } from "../hooks/useTypeName";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/page-header";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { Spinner } from "@/components/ui/Spinner";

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
    <>
      <PageHeader
        titleAs="h2"
        padded={false}
        className="mb-[var(--space-8)]"
        title={getString("brain-insights-title")}
        sub={getString("brain-insights-desc")}
      />

      {/* ── Concepts Browser Mode ── */}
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
        {/* 分组维度切换：TabBar pill——Hub 全域分段器唯一形态
            （原 ghost 按钮 + .active 自定义类，2026-08-15 收编；
            原按钮 tooltip 与 label 同文，去掉零信息损失） */}
        <TabBar
          variant="pill"
          activeId={browserGroupBy}
          onChange={(id) =>
            setBrowserGroupBy(id as "level" | "domain" | "type")
          }
          tabs={[
            { id: "level", label: getString("brain-group-by-level") },
            { id: "type", label: getString("brain-group-by-type") },
            { id: "domain", label: getString("brain-group-by-domain") },
          ]}
        />
        <TabBar
          variant="pill"
          activeId={browserTimeRange}
          onChange={(id) => setBrowserTimeRange(id as "all" | "7d" | "30d")}
          tabs={TIME_RANGE_OPTIONS.map((opt) => ({
            id: opt.id,
            label: getString(opt.labelKey),
          }))}
        />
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
      {digestError && (
        <ErrorBanner
          message={digestError}
          onDismiss={() => setDigestError("")}
        />
      )}
      {digestLoading ? (
        <EmptyState icon={<Spinner size={16} />} busy />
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
        <EmptyState
          title={getString("brain-digest-empty-title")}
          desc={getString("brain-digest-empty-desc")}
        />
      )}
    </>
  );
}

import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { useToast } from "@/components/ui/Toast";
import { toErrorMessage } from "../../../utils/error";
import Button from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { MarkdownRenderer } from "../../Markdown/MarkdownRenderer";
import { LightbulbIcon } from "../../../utils/icons";
import {
  brainRequest,
  DEFAULT_LEVEL,
  DEFAULT_TYPE,
  LEVEL_NAMES,
} from "../shared";
import { useTypeName } from "../hooks/useTypeName";
import EmptyState from "@/components/ui/EmptyState";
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
  const [domains, setDomains] = useState<string[]>([]);
  const [browserTimeRange, setBrowserTimeRange] = useState<
    "all" | "7d" | "30d"
  >("all");
  const [browserGroupBy, setBrowserGroupBy] = useState<
    "level" | "domain" | "type"
  >("level");

  const toast = useToast();

  // Load domains on mount（失败时 toast 提示，与 ConceptsTab 一致；旧代码静默吞错，
  // domain Select 默默为空，用户无法区分"无数据"与"加载失败"）
  useEffect(() => {
    brainRequest<string[]>("brain.getAllDomains")
      .then((d) => {
        if (d) setDomains(d);
      })
      .catch((e: unknown) => {
        toast.error(toErrorMessage(e) || getString("brain-stats-load-failed"));
      });
  }, [toast]);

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
      setDigestError(e.message || "Failed to generate");
    }
    setDigestLoading(false);
  };

  const totalDigestPages = Math.ceil(totalCount / DIGEST_PAGE_SIZE);

  return (
    <>
      <div className="leadero-brain-content-header">
        <h2>{getString("brain-insights-title")}</h2>
        <p>{getString("brain-insights-desc")}</p>
      </div>

      {/* ── Concepts Browser Mode ── */}
      <div className="leadero-brain-controls-row">
        {domains.length > 0 && (
          <Select
            className="leadero-brain-filter-select"
            value={selectedDomain}
            onChange={setSelectedDomain}
            options={[
              { value: "", label: getString("brain-all-domains") },
              ...domains.map((d) => ({ value: d, label: d })),
            ]}
          />
        )}
        <div className="leadero-brain-view-toggle">
          <Button
            variant="ghost"
            size="sm"
            className={`leadero-brain-view-toggle-btn ${browserGroupBy === "level" ? "active" : ""}`}
            onClick={() => setBrowserGroupBy("level")}
            tooltip={getString("brain-group-by-level")}
          >
            {getString("brain-group-by-level")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={`leadero-brain-view-toggle-btn ${browserGroupBy === "type" ? "active" : ""}`}
            onClick={() => setBrowserGroupBy("type")}
            tooltip={getString("brain-group-by-type")}
          >
            {getString("brain-group-by-type")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={`leadero-brain-view-toggle-btn ${browserGroupBy === "domain" ? "active" : ""}`}
            onClick={() => setBrowserGroupBy("domain")}
            tooltip={getString("brain-group-by-domain")}
          >
            {getString("brain-group-by-domain")}
          </Button>
        </div>
      </div>
      <div className="leadero-brain-time-range-row">
        {TIME_RANGE_OPTIONS.map((opt) => (
          <Button
            key={opt.id}
            variant={browserTimeRange === opt.id ? "default" : "outline"}
            className="leadero-brain-action-btn"
            onClick={() => setBrowserTimeRange(opt.id)}
          >
            {getString(opt.labelKey)}
          </Button>
        ))}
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
        <div className="leadero-brain-digest-loading">
          <Spinner size={16} />
        </div>
      ) : content ? (
        <>
          <MarkdownRenderer
            content={content}
            className="leadero-brain-digest-content"
          />
          {totalDigestPages > 1 && (
            <div className="leadero-pagination">
              <Button
                size="default"
                variant="outline"
                disabled={currentPage <= 1}
                onClick={() => generateDigest(currentPage - 1)}
              >
                {getString("brain-prev-page")}
              </Button>
              <span>
                {currentPage} / {totalDigestPages}
              </span>
              <Button
                size="default"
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

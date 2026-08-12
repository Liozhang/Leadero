import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { toErrorMessage } from "../../../utils/error";
import { AlertCircleIcon } from "../../../utils/icons";
import { brainRequest } from "../shared";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";

interface Contradiction {
  id: number;
  type: string;
  severity: number;
  stanceA: string | null;
  stanceB: string | null;
  status: string;
  detectedAt: number;
  evidenceAIds?: number[];
  evidenceBIds?: number[];
}

function typeLabel(type: string): string {
  switch (type) {
    case "direct":
      return getString("lens-contradiction-direct");
    case "medium":
      return getString("lens-contradiction-medium");
    case "cross_domain":
      return getString("lens-contradiction-cross-domain");
    case "latent":
      return getString("lens-contradiction-latent");
    default:
      return type;
  }
}

export function LensContradictionView({
  inquiryId,
}: {
  inquiryId: number;
}): React.ReactElement {
  const [items, setItems] = useState<Contradiction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    brainRequest<{ items: Contradiction[] }>("lens.getContradictions", {
      inquiryId,
    }).then(
      (res) => {
        setItems(res?.items ?? []);
        setLoading(false);
      },
      (e: unknown) => {
        // CLAUDE.md: 用户操作必须有反馈 — 不允许静默吞错显示假空列表
        setLoadError(toErrorMessage(e));
        setLoading(false);
      },
    );
  }, [inquiryId]);

  if (loading) {
    return (
      <div className="lens-loading">
        <Spinner size={16} />
        <span>{getString("common-loading")}</span>
      </div>
    );
  }
  if (loadError) {
    return (
      <ErrorBanner
        message={`${getString("lens-error-load-failed")}: ${loadError}`}
      />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<AlertCircleIcon size={24} />}
        desc={getString("lens-empty-no-contradictions")}
      />
    );
  }

  return (
    <ul className="lens-contradiction-list">
      {items.map((c) => (
        <li key={c.id} className={`lens-contradiction-card type-${c.type}`}>
          <div className="lens-contradiction-header">
            <span className="lens-contradiction-type">{typeLabel(c.type)}</span>
            <span className="lens-contradiction-severity">
              severity {(c.severity * 100).toFixed(0)}%
            </span>
          </div>
          <div className="lens-contradiction-stance-a">
            A: {c.stanceA ?? "—"}
          </div>
          <div className="lens-contradiction-stance-b">
            B: {c.stanceB ?? "—"}
          </div>
          {(() => {
            const ids = Array.from(
              new Set([...(c.evidenceAIds ?? []), ...(c.evidenceBIds ?? [])]),
            );
            if (ids.length === 0) return null;
            return (
              <div className="lens-contradiction-sources">
                <span className="lens-contradiction-sources-label">
                  {getString("lens-contradiction-sources")}
                </span>
                {ids.map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    className="lens-contradiction-source"
                    title={getString("lens-contradiction-open-source")}
                    onClick={() => {
                      const z = (window as any).Zotero;
                      z?.getActiveZoteroPane?.()?.selectItem?.(pid);
                    }}
                  >
                    #{pid}
                  </button>
                ))}
              </div>
            );
          })()}
        </li>
      ))}
    </ul>
  );
}

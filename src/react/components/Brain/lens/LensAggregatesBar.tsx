import React, { useEffect, useState } from 'react';
import { getString } from '../../../utils/locale';
import { toErrorMessage } from '../../../utils/error';
import { brainRequest } from '../shared';

type Tab = 'consensus' | 'contradictions' | 'open' | 'cross';

export function LensAggregatesBar({
  inquiryId,
  active,
  onChange,
}: {
  inquiryId: number;
  active: Tab;
  onChange: (t: Tab) => void;
}): React.ReactElement {
  const [counts, setCounts] = useState({
    consensus: 0,
    contradictions: 0,
    open: 0,
    crossDomain: 0,
  });
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setLoadError(null);
    brainRequest<{
      consensus: number;
      contradictions: number;
      open: number;
      crossDomain: number;
    }>('lens.getAggregateCounts', { inquiryId }).then(
      (r) => { if (r) setCounts(r); },
      (e: unknown) => {
        // CLAUDE.md: 用户操作必须有反馈 — 不允许静默吞错显示假 0
        setLoadError(toErrorMessage(e));
      },
    );
  }, [inquiryId]);

  const tabs: { id: Tab; count: number; labelKey: string }[] = [
    { id: 'consensus', count: counts.consensus, labelKey: 'lens-tab-consensus' },
    {
      id: 'contradictions',
      count: counts.contradictions,
      labelKey: 'lens-tab-contradictions',
    },
    { id: 'open', count: counts.open, labelKey: 'lens-tab-open' },
    { id: 'cross', count: counts.crossDomain, labelKey: 'lens-tab-cross' },
  ];

  if (loadError) {
    return (
      <div className="lens-aggregates-bar lens-load-error">
        {getString('lens-error-load-failed')}: {loadError}
      </div>
    );
  }

  return (
    <div className="lens-aggregates-bar">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`lens-aggregate-tab ${active === t.id ? 'active' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {getString(t.labelKey)} · {t.count}
        </button>
      ))}
    </div>
  );
}

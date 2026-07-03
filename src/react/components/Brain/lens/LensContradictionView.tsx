import React, { useEffect, useState } from 'react';
import { getString } from '../../../utils/locale';
import { brainRequest } from '../shared';

interface Contradiction {
  id: number;
  type: string;
  severity: number;
  stanceA: string | null;
  stanceB: string | null;
  status: string;
  detectedAt: number;
}

function typeLabel(type: string): string {
  switch (type) {
    case 'direct':
      return getString('lens-contradiction-direct');
    case 'medium':
      return getString('lens-contradiction-medium');
    case 'cross_domain':
      return getString('lens-contradiction-cross-domain');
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

  useEffect(() => {
    setLoading(true);
    brainRequest<{ items: Contradiction[] }>('lens.getContradictions', {
      inquiryId,
    }).then(
      (res) => {
        setItems(res.items ?? []);
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [inquiryId]);

  if (loading) {
    return <div className="lens-loading">Loading…</div>;
  }
  if (items.length === 0) {
    return (
      <div className="lens-empty">{getString('lens-empty-no-inquiry')}</div>
    );
  }

  return (
    <ul className="lens-contradiction-list">
      {items.map((c) => (
        <li key={c.id} className={`lens-contradiction-card type-${c.type}`}>
          <div className="lens-contradiction-header">
            <span className="lens-contradiction-type">
              {typeLabel(c.type)}
            </span>
            <span className="lens-contradiction-severity">
              severity {(c.severity * 100).toFixed(0)}%
            </span>
          </div>
          <div className="lens-contradiction-stance-a">
            A: {c.stanceA ?? '—'}
          </div>
          <div className="lens-contradiction-stance-b">
            B: {c.stanceB ?? '—'}
          </div>
        </li>
      ))}
    </ul>
  );
}

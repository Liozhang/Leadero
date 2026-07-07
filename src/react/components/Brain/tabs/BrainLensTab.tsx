import React, { useState } from 'react';
import { getString } from '../../../utils/locale';
import { LensInquirySelector } from '../lens/LensInquirySelector';
import { LensAggregatesBar } from '../lens/LensAggregatesBar';
import { LensContradictionView } from '../lens/LensContradictionView';

type Tab = 'consensus' | 'contradictions' | 'open' | 'cross';

export function BrainLensTab(): React.ReactElement {
  const [inquiryId, setInquiryId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('contradictions');

  return (
    <div className="leadero-brain-lens-tab">
      <div className="leadero-brain-lens-header">
        <h2 className="leadero-brain-lens-title">{getString('lens-tab-title')}</h2>
        <LensInquirySelector selectedId={inquiryId} onSelect={setInquiryId} />
      </div>
      {inquiryId === null ? (
        <p className="leadero-brain-lens-empty">
          {getString('lens-empty-no-inquiry')}
        </p>
      ) : (
        <>
          <LensAggregatesBar
            inquiryId={inquiryId}
            active={tab}
            onChange={setTab}
          />
          <div className="leadero-brain-lens-content">
            {tab === 'contradictions' && (
              <LensContradictionView inquiryId={inquiryId} />
            )}
            {tab === 'consensus' && (
              <div className="lens-placeholder">Consensus view (P2)</div>
            )}
            {tab === 'open' && (
              <div className="lens-placeholder">Open issues view (P2)</div>
            )}
            {tab === 'cross' && (
              <div className="lens-placeholder">Cross-domain view (P2)</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

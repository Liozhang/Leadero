/**
 * DuplicatesTab — Scans library for likely duplicate items via embeddings.
 *
 * Extracted from SemanticDashboard.tsx. Pure presentational component; the
 * parent owns scanning state and triggers the scan via the callback.
 *
 * @module react/components/Semantic/DuplicatesTab
 */

import React from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';
import { DuplicateGroup } from './types';

interface DuplicatesTabProps {
  duplicateResults: DuplicateGroup[];
  isScanning: boolean;
  scanProgress: { current: number; total: number } | null;
  hasScanned: boolean;
  onScanStart: () => void;
  onOpenItem: (itemID: number) => void;
}

export function DuplicatesTab({
  duplicateResults,
  isScanning,
  scanProgress,
  hasScanned,
  onScanStart,
  onOpenItem,
}: DuplicatesTabProps): React.ReactElement {
  return (
    <div className="semantic-duplicates-section">
      <div className="semantic-results-header">{getString('semantic-results-header-duplicates')}</div>

      {!isScanning && duplicateResults.length === 0 && !hasScanned && !scanProgress && (
        <>
          <div className="semantic-empty">
            <div className="leadero-empty-desc">{getString('semantic-scan-desc')}</div>
          </div>
          <Button variant="solid" size="md" onClick={onScanStart}>
            {getString('semantic-scan-btn')}
          </Button>
        </>
      )}

      {isScanning && scanProgress && (
        <div className="semantic-scan-progress">
          <div className="leadero-spinner" />
          <span>
            {getString('semantic-scanning', {
              args: {
                current: scanProgress.current,
                total: scanProgress.total,
                percent: scanProgress.total > 0
                  ? ((scanProgress.current / scanProgress.total) * 100).toFixed(0)
                  : '0',
              },
            })}
          </span>
        </div>
      )}

      {!isScanning && duplicateResults.length === 0 && hasScanned && (
        <div className="semantic-empty">
          <div className="leadero-empty-desc">{getString('semantic-no-duplicates')}</div>
        </div>
      )}

      {!isScanning && duplicateResults.length > 0 && (
        <div className="semantic-duplicate-list">
          <div className="semantic-duplicate-count">
            {getString('semantic-duplicate-groups', { args: { count: duplicateResults.length } })}
          </div>
          {duplicateResults.map(group => (
            <div key={group.itemID} className="semantic-duplicate-group">
              <span className="semantic-duplicate-main">
                {getString('semantic-duplicate-item', {
                  args: { title: group.title, count: group.duplicateIDs.length },
                })}
                <span className="semantic-duplicate-confidence">
                  {(group.confidence * 100).toFixed(0)}%
                </span>
              </span>
              <span className="semantic-duplicate-ids">
                <Button
                  variant="ghost"
                  size="compact"
                  className="semantic-duplicate-id-btn"
                  onClick={() => onOpenItem(group.itemID)}
                >
                  #{group.itemID}
                </Button>
                {group.duplicateIDs.map((dupID, idx) => (
                  <React.Fragment key={dupID}>
                    {idx > 0 && <span className="semantic-duplicate-id-sep">,</span>}
                    <Button
                      variant="ghost"
                      size="compact"
                      className="semantic-duplicate-id-btn"
                      onClick={() => onOpenItem(dupID)}
                    >
                      #{dupID}
                    </Button>
                  </React.Fragment>
                ))}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default DuplicatesTab;

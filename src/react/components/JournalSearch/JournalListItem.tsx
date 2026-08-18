/**
 * JournalListItem — compact row for modes 'discover' and 'library'.
 *
 * Shows journal name, ISSN, one of {worksCount | libraryCount}, plus inline
 * quality badges (JCR Q, CAS Q, top, warning, predatory).
 *
 * @module react/components/JournalSearch/JournalListItem
 */

import { Card } from "@/components/ui/card";
import React from 'react';
import { getString } from '../../utils/locale';
import type { JournalListItem } from '../../../types/journalSearch';
import { normalizeQuartile, formatQuartile } from './types';

interface JournalListItemProps {
  item: JournalListItem;
  /** Which count to surface — 'works' (OpenAlex) for discover, 'library' for library mode. */
  countKind: 'works' | 'library';
  onClick?: (name: string, issn?: string) => void;
}

export function JournalListItemView({ item, countKind, onClick }: JournalListItemProps): React.ReactElement {
  const count = countKind === 'works' ? item.worksCount : item.libraryCount;
  const countLabel = countKind === 'works'
    ? getString('journal-works-count-label')
    : getString('journal-library-count-label');

  return (
    <Card
      className="journal-list-item"
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick ? () => onClick(item.name, item.issn) : undefined}
      onKeyDown={onClick ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick(item.name, item.issn);
        }
      } : undefined}
    >
      <div className="journal-list-item-main">
        <span className="journal-list-item-name">{item.name}</span>
        <span className="journal-list-item-badges">
          {item.jifQuartile && (
            <span className="journal-quartile-badge" data-quartile={normalizeQuartile(item.jifQuartile) ?? ""}>
              {getString('journal-jif-label').slice(0, 1)}{formatQuartile(item.jifQuartile)}
            </span>
          )}
          {item.cassQuartile != null && (
            <span className="journal-quartile-badge" data-quartile={normalizeQuartile(item.cassQuartile) ?? ""}>
              {formatQuartile(item.cassQuartile)}
            </span>
          )}
          {item.cassIsTop && <span className="journal-top-badge">★</span>}
          {item.warningLevel && <span className="journal-risk-badge is-warning">{getString('journal-warning-label')}</span>}
          {item.isPredatory && (
            <span className="journal-risk-badge is-predatory" title={getString('journal-predatory-data-year')}>
              {getString('journal-predatory-label')}
            </span>
          )}
        </span>
      </div>
      <div className="journal-list-item-meta">
        {item.issn && <span className="journal-list-item-issn">ISSN: {item.issn}</span>}
        {item.jif != null && <span>{getString('journal-jif-label')} {item.jif.toFixed(1)}</span>}
        {count != null && (
          <span>{countLabel} {count.toLocaleString()}</span>
        )}
        {item.h5Index != null && <span>h5 {item.h5Index}</span>}
      </div>
    </Card>
  );
}

export default JournalListItemView;

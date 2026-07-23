/**
 * DuplicateGroupItem — one duplicate-group row (primary item + its duplicate ids).
 *
 * Extracted from the former DuplicatesTab. Pure presentational; the parent owns
 * the duplicate list and open-item callback.
 *
 * @module react/components/Semantic/DuplicateGroupItem
 */

import React from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';
import { DuplicateGroup } from './types';

interface DuplicateGroupItemProps {
  group: DuplicateGroup;
  onOpenItem: (itemID: number) => void;
}

export function DuplicateGroupItem({ group, onOpenItem }: DuplicateGroupItemProps): React.ReactElement {
  return (
    <div className="semantic-duplicate-group">
      <span className="semantic-duplicate-main">
        {getString('semantic-duplicate-item', {
          args: { title: group.title, count: group.duplicateIDs.length },
        })}
        <span className="semantic-duplicate-confidence">
          {(typeof group.confidence === 'number' ? group.confidence * 100 : 0).toFixed(0)}%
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
  );
}

export default DuplicateGroupItem;

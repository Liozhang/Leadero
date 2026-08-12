/**
 * DuplicateGroupItem — one duplicate-group row (primary item + its duplicate ids).
 *
 * Extracted from the former DuplicatesTab. Pure presentational; the parent owns
 * the duplicate list and open-item callback.
 *
 * @module react/components/Semantic/DuplicateGroupItem
 */

import React from "react";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import { DuplicateGroup } from "./types";

interface DuplicateGroupItemProps {
  group: DuplicateGroup;
  onOpenItem: (itemID: number) => void;
}

export function DuplicateGroupItem({
  group,
  onOpenItem,
}: DuplicateGroupItemProps): React.ReactElement {
  return (
    <div className="semantic-duplicate-group flex flex-col gap-[var(--space-0-5)] px-[var(--space-2-5)] py-[var(--space-2)] bg-[var(--fill-quinary)] rounded-[var(--radius-md)]">
      <span className="semantic-duplicate-main font-[var(--font-weight-semibold)] text-[length:var(--text-base)] text-[color:var(--accent-red-strong)] overflow-hidden text-ellipsis whitespace-nowrap">
        {getString("semantic-duplicate-item", {
          args: { title: group.title, count: group.duplicateIDs.length },
        })}
        <span className="semantic-duplicate-confidence">
          {(typeof group.confidence === "number"
            ? group.confidence * 100
            : 0
          ).toFixed(0)}
          %
        </span>
      </span>
      <span className="semantic-duplicate-ids flex flex-wrap gap-[var(--space-1)] overflow-hidden text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)]">
        <Button
          variant="ghost"
          size="sm"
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
              size="sm"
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

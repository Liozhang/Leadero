/**
 * CollectionChip — Compact chip showing a Zotero collection context.
 * Displayed in the chat input attachment area when a collection is selected.
 */

import Button from "@/components/ui/button";
import { FolderIcon, CloseIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";

export interface CollectionChipProps {
  name: string;
  itemCount: number;
  onRemove: () => void;
}

export function CollectionChip({
  name,
  itemCount,
  onRemove,
}: CollectionChipProps) {
  const label = getString("collection-chip-label");
  const countText = getString("collection-chip-items-count", {
    count: itemCount,
  });

  return (
    <div
      className="attachment-chip collection-chip"
      title={`${label}: ${name} (${countText})`}
    >
      <span className="collection-chip-icon">
        <FolderIcon size={ICON.sm} />
      </span>
      <span className="collection-chip-name">{name}</span>
      <span className="collection-chip-count">{countText}</span>
      <Button
        variant="ghost"
        size="icon"
        className="attachment-remove"
        aria-label={getString("ux3-aria-remove-collection")}
        onClick={onRemove}
      >
        <CloseIcon size={ICON.xs} />
      </Button>
    </div>
  );
}

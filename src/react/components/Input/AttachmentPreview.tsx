/**
 * AttachmentPreview — Image thumbnails, Zotero item tags, and file chips with remove buttons.
 */

import Button from "@/components/ui/button";
import { CloseIcon, FileTextIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";

export interface ImageAttachment {
  dataUrl: string;
  name: string;
}

export interface ZoteroItemAttachment {
  id: number;
  title: string;
  creators: string;
  year: string;
  itemType: string;
}

export interface FileAttachment {
  name: string;
  size: number;
  type: "pdf" | "text" | "other";
  path?: string; // 绝对路径（仅当通过文件选择器选择时填充）
}

export interface AttachmentPreviewProps {
  images?: ImageAttachment[];
  zoteroItems?: ZoteroItemAttachment[];
  files?: FileAttachment[];
  onRemoveImage?: (index: number) => void;
  onRemoveItem?: (id: number) => void;
  onRemoveFile?: (index: number) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentPreview({
  images = [],
  zoteroItems = [],
  files = [],
  onRemoveImage,
  onRemoveItem,
  onRemoveFile,
}: AttachmentPreviewProps) {
  if (images.length === 0 && zoteroItems.length === 0 && files.length === 0)
    return null;

  return (
    <>
      {images.map((img, i) => (
        <div key={`img-${i}`} className="attachment-chip image-chip">
          <img src={img.dataUrl} alt={img.name} className="attachment-thumb" />
          {onRemoveImage && (
            <Button
              variant="ghost"
              size="icon"
              className="attachment-remove"
              aria-label={getString("ux3-aria-remove-attachment")}
              onClick={() => onRemoveImage(i)}
            >
              <CloseIcon size={ICON.xs} />
            </Button>
          )}
        </div>
      ))}
      {zoteroItems.map((item) => (
        <div key={`item-${item.id}`} className="attachment-chip item-chip">
          <span className="attachment-item-title">{item.title}</span>
          {onRemoveItem && (
            <Button
              variant="ghost"
              size="icon"
              className="attachment-remove"
              aria-label={getString("ux3-aria-remove-item")}
              onClick={() => onRemoveItem(item.id)}
            >
              <CloseIcon size={ICON.xs} />
            </Button>
          )}
        </div>
      ))}
      {files.map((file, i) => (
        <div
          key={`file-${i}`}
          className={`attachment-chip file-chip ${file.type}-chip`}
        >
          <span className="file-chip-icon">
            <FileTextIcon size={ICON.sm} />
          </span>
          <span className="file-chip-name">{file.name}</span>
          <span className="file-chip-size">{formatFileSize(file.size)}</span>
          {file.path && (
            <span className="file-path-badge" title={file.path}>
              {file.path}
            </span>
          )}
          {onRemoveFile && (
            <Button
              variant="ghost"
              size="icon"
              className="attachment-remove"
              aria-label={getString("ux3-aria-remove-file")}
              onClick={() => onRemoveFile(i)}
            >
              <CloseIcon size={ICON.xs} />
            </Button>
          )}
        </div>
      ))}
    </>
  );
}

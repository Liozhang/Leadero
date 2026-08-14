/**
 * Verification tag preprocessing — converts inline verifier markers into
 * styled chips before markdown parsing.
 *
 * The verifiers (src/core/verification/*) annotate assistant content with
 * literal tags placed right after citations they flagged:
 *   [INVALID]           — cited item does not exist in the Zotero library
 *   [UNREAD_SOURCE]     — cited item was never retrieved in this session
 *   [UNVERIFIED_CLAIM]  — claim could not be traced back to the source text
 *   [POLARITY_MISMATCH] — claim uses same source but with inverted meaning
 *
 * This pass rewrites each literal tag into a
 * `<span class="verification-tag …" title="…">` chip so the React layer can
 * style it (leadero-markdown.css). Same pipeline stage as preprocessCitations:
 * pure string rewrite, relies on rehypeRaw + sanitizeSchema (className/title
 * are allowed on '*').
 */

import { getString } from "../../../utils/locale";

const TAG_PATTERN = /\[(INVALID|UNREAD_SOURCE|UNVERIFIED_CLAIM|POLARITY_MISMATCH)\]/g;

interface TagMeta {
  className: string;
  labelKey: string;
  tooltipKey: string;
}

const TAG_META: Record<string, TagMeta> = {
  INVALID: {
    className: "verification-tag-invalid",
    labelKey: "verification-tag-invalid",
    tooltipKey: "verification-tag-invalid-tooltip",
  },
  UNREAD_SOURCE: {
    className: "verification-tag-unread",
    labelKey: "verification-tag-unread",
    tooltipKey: "verification-tag-unread-tooltip",
  },
  UNVERIFIED_CLAIM: {
    className: "verification-tag-unverified",
    labelKey: "verification-tag-unverified",
    tooltipKey: "verification-tag-unverified-tooltip",
  },
  POLARITY_MISMATCH: {
    className: "verification-tag-polarity",
    labelKey: "verification-tag-polarity",
    tooltipKey: "verification-tag-polarity-tooltip",
  },
};

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

export function preprocessVerificationTags(md: string): string {
  if (!md || md.indexOf("[") === -1) return md;
  return md.replace(TAG_PATTERN, (_match, tag: string) => {
    const meta = TAG_META[tag];
    if (!meta) return _match;
    // getString() returns the key itself on a cache miss — fall back to the raw tag.
    const resolved = getString(meta.labelKey);
    const label = resolved && resolved !== meta.labelKey ? resolved : tag;
    const tooltip = getString(meta.tooltipKey);
    const titleAttr =
      tooltip && tooltip !== meta.tooltipKey
        ? ` title="${escapeHtmlAttr(tooltip)}"`
        : "";
    return `<span class="verification-tag ${meta.className}"${titleAttr}>${escapeHtmlAttr(label)}</span>`;
  });
}

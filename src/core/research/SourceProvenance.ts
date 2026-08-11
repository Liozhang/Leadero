/**
 * SourceProvenance — classify a Zotero item's epistemic position.
 *
 * Pure function, no I/O. Maps itemType + tags to a source tier
 * (primary/secondary/tertiary) based on distance to original evidence.
 *
 * Classification rules are transparent and domain-agnostic:
 *   primary:   original research, raw data, laws, patents (the source itself)
 *   secondary: reviews, surveys, meta-analyses, books (analysis of primary)
 *   tertiary:  webpages, blogs, news, magazines (popularization of secondary)
 *
 * @module core/research/SourceProvenance
 */

export type SourceTier = "primary" | "secondary" | "tertiary";

const REVIEW_TAGS = /\b(review|survey|meta-analysis|systematic|literature|scoping)\b/i;

const TIER_BY_ITEM_TYPE: Record<string, SourceTier> = {
  // Original research → primary
  journalArticle: "primary",
  conferencePaper: "primary",
  preprint: "primary",
  report: "primary",
  statute: "primary",
  bill: "primary",
  patent: "primary",
  hearing: "primary",
  map: "primary",
  dataset: "primary",
  // Analysis/synthesis → secondary
  book: "secondary",
  bookSection: "secondary",
  thesis: "secondary",
  encyclopediaArticle: "tertiary",
  dictionaryEntry: "tertiary",
  // Popular media → tertiary
  webpage: "tertiary",
  blogPost: "tertiary",
  newspaperArticle: "tertiary",
  magazineArticle: "tertiary",
  forumPost: "tertiary",
  socialMedia: "tertiary",
};

/**
 * Classify an item's source tier from its itemType and tags.
 *
 * A journalArticle with a "review" tag is reclassified as secondary.
 * Unknown itemTypes default to secondary.
 */
export function classifySourceTier(
  itemType: string,
  tags: string[] = [],
): SourceTier {
  // Check for review/survey tags → secondary regardless of type
  const hasReviewTag = tags.some((t) => REVIEW_TAGS.test(t));
  if (hasReviewTag) return "secondary";

  return TIER_BY_ITEM_TYPE[itemType] ?? "secondary";
}

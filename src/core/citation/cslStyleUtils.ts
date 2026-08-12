/**
 * CSL style classification helpers.
 *
 * Used by the batch in-text citation resolver: numeric styles (IEEE / Vancouver /
 * GB/T 7714 numeric) require document-wide first-appearance ordering, which a
 * per-item `previewCitationCluster` cannot produce — so they are numbered by the
 * caller instead of via the CSL engine.
 */

/**
 * Heuristic: does this CSL style id render numeric in-text citations?
 * Covers the common numeric styles (ieee, vancouver, gb7714-2015-numeric, ACM, AMA).
 * Author-date variants (e.g. gb7714-2015-author-date, apa, springer-basic-author-date)
 * intentionally return false.
 */
export function isNumericStyle(styleId: string | undefined | null): boolean {
  if (!styleId) return false;
  const s = styleId.toLowerCase();
  if (s.includes("numeric")) return true;
  // well-known numeric styles whose ids don't contain "numeric"
  const exact = [
    "ieee",
    "vancouver",
    "acm-siggraph",
    "acm-sig",
    "american-medical-association",
    "ama",
    "annual-reviews",
    "biomed-central",
    "nature",
  ];
  if (exact.includes(s)) return true;
  // prefixes like "ieee-..." or "vancouver-..."
  return ["ieee-", "vancouver-", "acm-"].some((p) => s.startsWith(p));
}

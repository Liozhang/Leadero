/**
 * Citation Jump Navigation
 *
 * Resolves citation references (Author, Year) and [[itemId:N]] links to
 * specific PDF page locations, then navigates the Zotero Reader to that page.
 */

export interface CitationLocation {
  itemId: number;
  attachmentId: number;
  pageIndex: number; // 0-indexed for Zotero Reader
  matchedText: string;
}

// In-memory cache: "author-year" or "itemId-N" → CitationLocation
const MAX_CACHE_SIZE = 200;
const cache = new Map<string, CitationLocation>();

function cacheSet(key: string, value: CitationLocation): void {
  if (cache.size >= MAX_CACHE_SIZE) {
    // Evict oldest entry
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cacheSet(key, value);
}

/**
 * Find a Zotero library item by author surname and publication year.
 * Uses the quick search API which searches across creators, title, etc.
 */
async function findItemByAuthorYear(
  author: string,
  year: string,
): Promise<number | null> {
  // Try Zotero's search API first
  const s = new Zotero.Search();
  s.addCondition("creator", "contains", author);
  s.addCondition("date", "is", year);
  const ids = await s.search();
  if (ids.length > 0) {
    return ids[0];
  }

  // Broader fallback: search by year only in creator field
  const s2 = new Zotero.Search();
  s2.addCondition("creator", "contains", author);
  s2.addCondition("date", "contains", year);
  const ids2 = await s2.search();
  if (ids2.length > 0) {
    return ids2[0];
  }

  return null;
}

/**
 * Get the first PDF attachment of an item.
 */
function getPdfAttachment(itemId: number): number | null {
  const item = Zotero.Items.get(itemId);
  if (!item) return null;

  const attachments = item.getAttachments();
  for (const attId of attachments) {
    const att = Zotero.Items.get(attId);
    if (att && att.isPDFAttachment()) {
      return attId;
    }
  }
  return null;
}

/**
 * Get full-text content and page offsets for a PDF attachment.
 */
async function getFullTextWithPages(
  attachmentId: number,
): Promise<{ fullText: string; pages: Array<{ index: number; chars: number }> } | null> {
  const Fulltext = (Zotero as any).Fulltext;
  if (!Fulltext) return null;

  try {
    // Try getFullText API
    const fullText = (await Fulltext.getFullText(attachmentId)) as string | undefined;
    const pages = (await Fulltext.getPages(attachmentId)) as
      | Array<{ index: number; chars: number }>
      | undefined;

    if (fullText && pages && pages.length > 0) {
      return { fullText, pages };
    }

    // Fallback: query fulltextItems table directly
    const rows = (await (Zotero.DB as any).queryAsync(
      "SELECT content FROM fulltextItems WHERE itemID = ?",
      [attachmentId],
    )) as Array<{ content: string }>;

    if (rows && rows.length > 0 && rows[0].content) {
      // Without page offsets, estimate pages at ~5000 chars each
      const text = rows[0].content;
      const estimatedPages: Array<{ index: number; chars: number }> = [];
      for (let i = 0; i < text.length; i += 5000) {
        estimatedPages.push({ index: estimatedPages.length, chars: i });
      }
      return { fullText: text, pages: estimatedPages };
    }
  } catch {
    // Fulltext not available
  }

  return null;
}

/**
 * Search for citation text within the full text of a paper to find the page.
 * Uses a multi-strategy approach: exact → case-insensitive → prefix match.
 */
function findPageByText(
  fullText: string,
  pages: Array<{ index: number; chars: number }>,
  searchText: string,
): number | null {
  if (!searchText || searchText.length < 5) return null;

  const strategies = [
    // Exact match
    (text: string, query: string) => text.indexOf(query),
    // Case-insensitive match
    (text: string, query: string) => text.toLowerCase().indexOf(query.toLowerCase()),
    // Prefix match (first 30 chars)
    (text: string, query: string) => {
      const prefix = query.slice(0, 30).toLowerCase();
      return text.toLowerCase().indexOf(prefix);
    },
  ];

  for (const strategy of strategies) {
    const pos = strategy(fullText, searchText);
    if (pos >= 0) {
      // Find which page this position falls on
      for (let i = pages.length - 1; i >= 0; i--) {
        if (pages[i].chars <= pos) {
          return pages[i].index;
        }
      }
      return 0;
    }
  }

  return null;
}

/**
 * Navigate Zotero Reader to a specific page in a PDF attachment.
 */
async function navigateToPage(attachmentId: number, pageIndex: number): Promise<boolean> {
  try {
    const item = await Zotero.Items.getAsync(attachmentId);
    if (!item) return false;

    // Select the item in the main pane first
    const win = Zotero.getMainWindow();
    if (win) {
      const pane = win.ZoteroPane;
      if (pane) {
        (pane as any).selectItem(item.id);
      }
    }

    // Try to open in Reader and navigate
    const Reader = (Zotero as any).Reader;
    if (Reader && Reader.open) {
      await Reader.open(attachmentId);
      // Wait a tick for the reader to load, then navigate
      setTimeout(() => {
        try {
          const readers = (Zotero.Reader as any)._readers;
          if (readers && readers.length > 0) {
            const lastReader = readers[readers.length - 1];
            if (lastReader && lastReader.navigate) {
              lastReader.navigate({ pageIndex });
            }
          }
        } catch {
          // Reader navigation not available; the item is at least selected
        }
      }, 300);
      return true;
    }

    return true; // Item selected even if Reader navigation fails
  } catch {
    return false;
  }
}

/**
 * Resolve a citation reference to a specific page location in a PDF.
 *
 * @param author - Author surname (for "(Author, Year)" format)
 * @param year - Publication year (for "(Author, Year)" format)
 * @param itemId - Direct Zotero item ID (for "[[itemId:N]]" format)
 * @param searchText - Text to search for in the PDF (optional, helps locate exact page)
 * @returns CitationLocation or null if not found
 */
export async function resolveCitationLocation(options: {
  author?: string;
  year?: string;
  itemId?: number;
  searchText?: string;
}): Promise<CitationLocation | null> {
  const { author, year, itemId, searchText } = options;

  // Build cache key
  const cacheKey = itemId
    ? `item-${itemId}`
    : author && year
      ? `${author.toLowerCase()}-${year}`
      : null;

  if (cacheKey && cache.has(cacheKey)) {
    return cache.get(cacheKey)!;
  }

  // Resolve item ID
  let resolvedItemId = itemId;
  if (!resolvedItemId && author && year) {
    resolvedItemId = (await findItemByAuthorYear(author, year)) ?? undefined;
  }

  if (!resolvedItemId) return null;

  // Get PDF attachment
  const attachmentId = getPdfAttachment(resolvedItemId);
  if (!attachmentId) return null;

  // Default to page 0 if no search text
  if (!searchText) {
    const location: CitationLocation = {
      itemId: resolvedItemId,
      attachmentId,
      pageIndex: 0,
      matchedText: "",
    };
    if (cacheKey) cacheSet(cacheKey, location);
    return location;
  }

  // Find page by searching text
  const ftData = await getFullTextWithPages(attachmentId);
  if (!ftData) {
    const location: CitationLocation = {
      itemId: resolvedItemId,
      attachmentId,
      pageIndex: 0,
      matchedText: "",
    };
    if (cacheKey) cacheSet(cacheKey, location);
    return location;
  }

  const pageIndex = findPageByText(ftData.fullText, ftData.pages, searchText);
  const location: CitationLocation = {
    itemId: resolvedItemId,
    attachmentId,
    pageIndex: pageIndex ?? 0,
    matchedText: searchText,
  };

  if (cacheKey) cacheSet(cacheKey, location);
  return location;
}

/**
 * Navigate to a citation location in the Zotero Reader.
 * Opens the PDF and scrolls to the resolved page.
 */
export async function jumpToCitation(options: {
  author?: string;
  year?: string;
  itemId?: number;
  searchText?: string;
}): Promise<boolean> {
  const location = await resolveCitationLocation(options);
  if (!location) return false;

  return navigateToPage(location.attachmentId, location.pageIndex);
}

/**
 * Clear the citation location cache.
 */
export function clearCitationCache(): void {
  cache.clear();
}

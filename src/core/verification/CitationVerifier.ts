import type { AgentAction } from "../../types/agent";
import { extractItemIds } from "../../utils/extractItemIds";

export interface CitationWarning {
  raw: string;
  itemId?: number;
  type: "invalid" | "unverified" | "resolved";
  message: string;
}

export interface CitationVerificationResult {
  annotatedContent: string;
  warnings: CitationWarning[];
  validCount: number;
  totalCount: number;
  confidence: number;
}

interface AuthorYearEntry {
  itemId: number;
  lastName: string;
  year: string;
}

/**
 * Verifies that [[itemId:N]] and (Author, Year) references in AI output
 * actually correspond to real Zotero items.
 *
 * All operations are synchronous and use in-memory Zotero.Items.get().
 */
export class CitationVerifier {
  /**
   * Main entry point. Verifies citations in AI-generated content against
   * items that appeared in tool results during the session.
   */
  static verify(
    content: string,
    actions: AgentAction[],
  ): CitationVerificationResult {
    const knownIds = CitationVerifier.extractKnownItemIds(actions);
    const authorYearIndex = CitationVerifier.buildAuthorYearIndex(knownIds);

    const warnings: CitationWarning[] = [];
    let validCount = 0;
    let totalCount = 0;
    let annotated = content;

    // Phase 1: Validate [[itemId:N]] citations
    annotated = CitationVerifier.validateItemIdCitations(
      annotated,
      knownIds,
      warnings,
    );
    // Count occurrences (NOT deduped — duplicate citations each count toward
    // totalCount/validCount, affecting confidence ratio). Cannot use extractItemIds here.
    const itemIdPattern = /\[\[itemId:(\d+)\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = itemIdPattern.exec(annotated)) !== null) {
      totalCount++;
      const id = parseInt(m[1], 10);
      if (knownIds.has(id)) {
        validCount++;
      }
    }

    // Phase 2: Resolve (Author, Year) patterns to [[itemId:N]]
    const resolveResult = CitationVerifier.resolveAuthorYearCitations(
      annotated,
      authorYearIndex,
      warnings,
    );
    annotated = resolveResult.annotatedContent;
    totalCount += resolveResult.additionalTotal;
    validCount += resolveResult.additionalValid;

    const confidence = totalCount > 0 ? validCount / totalCount : 1;

    return {
      annotatedContent: annotated,
      warnings,
      validCount,
      totalCount,
      confidence,
    };
  }

  /**
   * Collect all item IDs that appeared in tool results during the session.
   * Parses JSON result bodies, [[itemId:N]] patterns, "id":N patterns,
   * and tool arguments (args.itemId, args.itemIds[]).
   */
  static extractKnownItemIds(actions: AgentAction[]): Set<number> {
    const ids = new Set<number>();

    for (const action of actions) {
      const resultText = action.result || "";

      // Parse [[itemId:N]] from result text (Set dedupes — extractItemIds safe here)
      for (const id of extractItemIds(resultText)) {
        ids.add(id);
      }

      // Parse "id": N or "id":N JSON patterns
      const jsonIdPattern = /"id"\s*:\s*(\d+)/g;
      let match: RegExpExecArray | null;
      while ((match = jsonIdPattern.exec(resultText)) !== null) {
        ids.add(parseInt(match[1], 10));
      }

      // Parse JSON result for data.id, data.items[].id, data.itemId
      try {
        const parsed = JSON.parse(resultText);
        if (parsed && typeof parsed === "object") {
          CitationVerifier.extractIdsFromJsonObject(parsed, ids);
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\verification\CitationVerifier: " + e);
        // Not JSON — already handled by regex patterns above
      }

      // Parse arguments for itemId and itemIds[]
      let args: Record<string, unknown>;
      try {
        args =
          typeof action.arguments === "string"
            ? JSON.parse(action.arguments)
            : action.arguments;
      } catch (e) {
        Zotero.debug("[Leadero] src\core\verification\CitationVerifier: " + e);
        continue;
      }
      if (args) {
        if (typeof args.itemId === "number") {
          ids.add(args.itemId);
        }
        if (Array.isArray(args.itemIds)) {
          for (const id of args.itemIds) {
            if (typeof id === "number") ids.add(id);
          }
        }
        // Some tools use "ids" instead of "itemIds"
        if (Array.isArray(args.ids)) {
          for (const id of args.ids) {
            if (typeof id === "number") ids.add(id);
          }
        }
      }
    }

    return ids;
  }

  /**
   * Build a (lastName, year) -> itemId index from Zotero data for known items.
   * Creates entries for both "smith_2023" and "smith et al._2023" forms.
   */
  static buildAuthorYearIndex(
    knownIds: Set<number>,
  ): Map<string, AuthorYearEntry[]> {
    const index = new Map<string, AuthorYearEntry[]>();

    for (const id of knownIds) {
      try {
        const item = Zotero.Items.get(id);
        if (!item || item.isNote() || item.isAttachment()) continue;

        const firstCreator = (item.getField("firstCreator") as string) || "";
        const dateField =
          (item.getField("date") as string) ||
          (item.getField("year") as string) ||
          "";

        // Extract 4-digit year from date field
        const yearMatch = dateField.match(/\b((?:19|20)\d{2})\b/);
        if (!firstCreator || !yearMatch) continue;
        const year = yearMatch[1];

        // Extract last name from firstCreator
        // Zotero firstCreator can be "Smith", "Smith et al.", "Smith and Jones", etc.
        const lastName = CitationVerifier.extractLastName(firstCreator);
        if (!lastName) continue;

        // Index under "lastname_year"
        const key = `${lastName.toLowerCase()}_${year}`;
        const entry: AuthorYearEntry = { itemId: id, lastName, year };

        if (!index.has(key)) {
          index.set(key, []);
        }
        index.get(key)!.push(entry);

        // Also index under "lastname et al._year" if the firstCreator contains "et al."
        if (firstCreator.includes("et al.")) {
          const etAlKey = `${lastName.toLowerCase()} et al._${year}`;
          if (!index.has(etAlKey)) {
            index.set(etAlKey, []);
          }
          index.get(etAlKey)!.push(entry);
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\verification\CitationVerifier: " + e);
        // Item may not be loaded in memory — skip
      }
    }

    return index;
  }

  /**
   * Validate [[itemId:N]] citations: check if ID exists in knownIds or in Zotero.
   * Annotate invalid citations with inline warnings.
   */
  private static validateItemIdCitations(
    content: string,
    knownIds: Set<number>,
    warnings: CitationWarning[],
  ): string {
    // Collect all citations first to avoid regex issues with replacement.
    // Needs match.index and match[0] (raw text) for splice-based in-place edits
    // — cannot use extractItemIds which only returns ids without positions.
    const citations: Array<{ raw: string; id: number; index: number }> = [];
    const pattern = /\[\[itemId:(\d+)\]\]/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      citations.push({
        raw: match[0],
        id: parseInt(match[1], 10),
        index: match.index,
      });
    }

    // Process in reverse order to preserve indices
    let result = content;
    for (let i = citations.length - 1; i >= 0; i--) {
      const cit = citations[i];

      if (knownIds.has(cit.id)) {
        // Known valid — no action needed
        continue;
      }

      // Not in known IDs — try Zotero lookup
      try {
        const item = Zotero.Items.get(cit.id);
        if (item) {
          // Item exists in Zotero but wasn't seen in tool results — unverified
          warnings.push({
            raw: cit.raw,
            itemId: cit.id,
            type: "unverified",
            message: `Item ${cit.id} exists but was not retrieved by any tool in this session`,
          });
        } else {
          // Item doesn't exist at all — invalid
          warnings.push({
            raw: cit.raw,
            itemId: cit.id,
            type: "invalid",
            message: `Item ${cit.id} does not exist in the Zotero library`,
          });
          result =
            result.substring(0, cit.index) +
            `${cit.raw}[INVALID]` +
            result.substring(cit.index + cit.raw.length);
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\verification\CitationVerifier: " + e);
        // Zotero.Items.get threw — treat as invalid
        warnings.push({
          raw: cit.raw,
          itemId: cit.id,
          type: "invalid",
          message: `Item ${cit.id} could not be resolved`,
        });
        result =
          result.substring(0, cit.index) +
          `${cit.raw}[INVALID]` +
          result.substring(cit.index + cit.raw.length);
      }
    }

    return result;
  }

  /**
   * Resolve (Author, Year) patterns to [[itemId:N]] using the author-year index.
   * Only resolves when a match is found; leaves unmatched patterns as-is.
   */
  private static resolveAuthorYearCitations(
    content: string,
    index: Map<string, AuthorYearEntry[]>,
    warnings: CitationWarning[],
  ): {
    annotatedContent: string;
    additionalTotal: number;
    additionalValid: number;
  } {
    let additionalTotal = 0;
    let additionalValid = 0;

    // Match patterns like (Smith, 2023), (Smith et al., 2023), (Smith & Jones, 2023)
    const authorYearPattern =
      /\(([A-Z][a-zA-Z\u4e00-\u9fff]+(?:\s*(?:et al\.?|&|and)\s*[A-Z][a-zA-Z\u4e00-\u9fff]+)*)\s*,\s*((?:19|20)\d{2})\s*\)/g;

    const replacements: Array<{
      from: string;
      to: string;
      index: number;
      match: string;
    }> = [];
    let match: RegExpExecArray | null;

    while ((match = authorYearPattern.exec(content)) !== null) {
      const fullMatch = match[0];
      const authorStr = match[1];
      const year = match[2];

      additionalTotal++;

      // Extract last name from author string
      const lastName = authorStr.split(/\s*(?:et al\.?|&|and|,)\s*/)[0].trim();
      const key = `${lastName.toLowerCase()}_${year}`;

      const entries = index.get(key);
      if (entries && entries.length > 0) {
        // Use the first matching entry
        const entry = entries[0];
        const replacement = `[[itemId:${entry.itemId}]]`;
        replacements.push({
          from: fullMatch,
          to: replacement,
          index: match.index,
          match: fullMatch,
        });
        warnings.push({
          raw: fullMatch,
          itemId: entry.itemId,
          type: "resolved",
          message: `Resolved ${fullMatch} to [[itemId:${entry.itemId}]]`,
        });
        additionalValid++;
      }
      // If not found, leave as-is (don't modify)
    }

    // Apply replacements in reverse order
    let result = content;
    for (let i = replacements.length - 1; i >= 0; i--) {
      const r = replacements[i];
      result =
        result.substring(0, r.index) +
        r.to +
        result.substring(r.index + r.from.length);
    }

    return { annotatedContent: result, additionalTotal, additionalValid };
  }

  /**
   * Extract the primary last name from a Zotero firstCreator string.
   * "Smith" → "Smith"
   * "Smith et al." → "Smith"
   * "Smith and Jones" → "Smith"
   */
  static extractLastName(firstCreator: string): string {
    if (!firstCreator) return "";
    // Split on common delimiters and take the first segment
    const cleaned = firstCreator
      .replace(/\s*et al\.?\s*/i, "")
      .replace(/\s*(?:and|&)\s+/i, ", ")
      .split(",")[0]
      .trim();
    return cleaned;
  }

  /**
   * Recursively extract numeric IDs from a parsed JSON object.
   */
  private static extractIdsFromJsonObject(obj: any, ids: Set<number>): void {
    if (!obj || typeof obj !== "object") return;

    // Direct id field
    if (typeof obj.id === "number") {
      ids.add(obj.id);
    }

    // Direct itemId field
    if (typeof obj.itemId === "number") {
      ids.add(obj.itemId);
    }

    // data.id
    if (obj.data && typeof obj.data === "object") {
      if (typeof obj.data.id === "number") {
        ids.add(obj.data.id);
      }
      if (typeof obj.data.itemId === "number") {
        ids.add(obj.data.itemId);
      }
      // data.items[] array
      if (Array.isArray(obj.data.items)) {
        for (const item of obj.data.items) {
          if (typeof item?.id === "number") {
            ids.add(item.id);
          }
        }
      }
    }

    // Top-level items[] array
    if (Array.isArray(obj.items)) {
      for (const item of obj.items) {
        if (typeof item?.id === "number") {
          ids.add(item.id);
        }
      }
    }

    // results[] array
    if (Array.isArray(obj.results)) {
      for (const item of obj.results) {
        if (typeof item?.id === "number") {
          ids.add(item.id);
        }
      }
    }
  }
}

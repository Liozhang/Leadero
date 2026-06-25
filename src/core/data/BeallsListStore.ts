/**
 * BeallsListStore — Layered query API for Beall's List predatory journal data.
 *
 * Match layers (executed in order, first hit wins):
 *   L1: URL domain match   — Beall's URL domain vs item URL domain (confidence: 1.0)
 *   L2: Exact name match  — normalized uppercase exact compare (confidence: 1.0)
 *   L3: Abbreviation match — Beall's abbr vs item name stripped of stop words (confidence: 0.9)
 *   L4: Keyword overlap   — significant words overlap ratio (confidence: 0.7)
 *
 * @module core/data/BeallsListStore
 */

import { queryPlain } from "./queryPlain";

// --- Types ---

export type MatchLayer = "url" | "exact" | "abbr" | "keyword";

export interface BeallsJournalRecord {
  id: number;
  journal_name: string | null;
  journal_url: string | null;
  category: "standalone" | "hijacked";
  extra: string | null;
}

export interface BeallsPublisherRecord {
  id: number;
  publisher_name: string | null;
  publisher_url: string | null;
}

export interface BeallsMetricRecord {
  id: number;
  metric_name: string | null;
  metric_url: string | null;
}

export interface BeallsCheckResult {
  isPredatory: boolean;
  /** Best match layer found */
  bestLayer: MatchLayer | null;
  /** Best confidence score (0-1) */
  confidence: number;
  /** Journal-level matches across all layers */
  journals: Array<BeallsJournalRecord & { layer: MatchLayer }>;
  /** Publisher-level matches */
  publishers: Array<BeallsPublisherRecord & { layer: MatchLayer }>;
  /** Misleading metrics organization matches */
  metrics: Array<BeallsMetricRecord & { layer: MatchLayer }>;
}

// --- Normalization helpers ---

const STOP_WORDS = new Set([
  "THE", "OF", "AND", "FOR", "IN", "ON", "A", "AN", "TO",
  "DE", "LA", "LE", "LES", "DES", "DU", "ET", "EN", "UN", "UNE",
  "JOURNAL", "INTERNATIONAL", "ADVANCES", "RESEARCH", "SCIENCE",
  "STUDIES", "REVIEW", "REVIEWS", "ANNALS",
]);

function normalizeJournalName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

function extractDomain(url: string): string | null {
  if (!url) return null;
  const u = url.trim().toLowerCase();
  if (!u.startsWith("http")) return null;
  try {
    const host = u.replace(/^https?:\/\//, "").split("/")[0];
    // Remove www. prefix
    return host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function extractKeywords(name: string): Set<string> {
  const upper = normalizeJournalName(name);
  const words = upper.replace(/[^A-Z0-9\s]/g, " ").split(/\s+/);
  return new Set(words.filter(w => w.length > 1 && !STOP_WORDS.has(w)));
}

function keywordOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const w of a) {
    if (b.has(w)) overlap++;
  }
  return overlap / Math.min(a.size, b.size);
}

// --- In-memory index (loaded from SQLite on first use) ---

interface JournalEntry {
  id: number;
  name: string | null;
  url: string | null;
  domain: string | null;
  abbr: string | null;
  abbrUpper: string | null;
  keywords: Set<string>;
  category: "standalone" | "hijacked";
  extra: string | null;
}

interface PublisherEntry {
  id: number;
  name: string | null;
  url: string | null;
  domain: string | null;
}

interface MetricEntry {
  id: number;
  name: string | null;
  url: string | null;
  domain: string | null;
}

class BeallsListStore {
  private initialized = false;

  // In-memory indexes
  private journalByDomain = new Map<string, JournalEntry>();
  private journalByName = new Map<string, JournalEntry>();
  private journalByAbbr = new Map<string, JournalEntry>();
  private allJournals: JournalEntry[] = [];

  private publisherByDomain = new Map<string, PublisherEntry>();
  private publisherByName = new Map<string, PublisherEntry>();

  private metricByDomain = new Map<string, MetricEntry>();
  private metricByName = new Map<string, MetricEntry>();

  private indexLoaded = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  /**
   * Load all entries from SQLite into memory indexes.
   * Called lazily on first query.
   */
  private async ensureIndex(): Promise<void> {
    if (this.indexLoaded) return;
    this.indexLoaded = true;

    try {
      // Load journals
      const jRows = await queryPlain(
        `SELECT id, journal_name, journal_url, category, extra FROM leadero_bealls_journals`
      );
      for (const row of (jRows || [])) {
        const entry: JournalEntry = {
          id: row.id,
          name: (row.journal_name as string) || null,
          url: (row.journal_url as string) || null,
          domain: extractDomain(row.journal_url),
          abbr: null,
          abbrUpper: null,
          keywords: extractKeywords(row.journal_name || ""),
          category: (row.category || "standalone") as "standalone" | "hijacked",
          extra: (row.extra as string) || null,
        };

        // Parse abbr from extra field (standalone journals store abbr in extra)
        if (entry.category === "standalone" && entry.extra) {
          entry.abbr = entry.extra;
          entry.abbrUpper = normalizeJournalName(entry.extra);
        }

        if (entry.name) this.journalByName.set(entry.name, entry);
        if (entry.domain) this.journalByDomain.set(entry.domain, entry);
        if (entry.abbrUpper) this.journalByAbbr.set(entry.abbrUpper, entry);
        this.allJournals.push(entry);
      }

      // Load publishers
      const pRows = await queryPlain(
        `SELECT id, publisher_name, publisher_url FROM leadero_bealls_publishers`
      );
      for (const row of (pRows || [])) {
        const entry: PublisherEntry = {
          id: row.id,
          name: (row.publisher_name as string) || null,
          url: (row.publisher_url as string) || null,
          domain: extractDomain(row.publisher_url),
        };
        if (entry.name) this.publisherByName.set(entry.name, entry);
        if (entry.domain) this.publisherByDomain.set(entry.domain, entry);
      }

      // Load misleading metrics organizations
      const mRows = await queryPlain(
        `SELECT id, metric_name, metric_url FROM leadero_bealls_metrics`
      );
      for (const row of (mRows || [])) {
        const entry: MetricEntry = {
          id: row.id,
          name: (row.metric_name as string) || null,
          url: (row.metric_url as string) || null,
          domain: extractDomain(row.metric_url),
        };
        if (entry.name) this.metricByName.set(entry.name, entry);
        if (entry.domain) this.metricByDomain.set(entry.domain, entry);
      }
    } catch {
      this.indexLoaded = false;
    }
  }

  private toJournalRecord(entry: JournalEntry, layer: MatchLayer): BeallsJournalRecord & { layer: MatchLayer } {
    return {
      id: entry.id,
      journal_name: entry.name,
      journal_url: entry.url,
      category: entry.category,
      extra: entry.extra,
      layer,
    };
  }

  private toPublisherRecord(entry: PublisherEntry, layer: MatchLayer): BeallsPublisherRecord & { layer: MatchLayer } {
    return {
      id: entry.id,
      publisher_name: entry.name,
      publisher_url: entry.url,
      layer,
    };
  }

  private toMetricRecord(entry: MetricEntry, layer: MatchLayer): BeallsMetricRecord & { layer: MatchLayer } {
    return {
      id: entry.id,
      metric_name: entry.name,
      metric_url: entry.url,
      layer,
    };
  }

  // --- L1: URL domain match ---

  private matchByDomain(itemDomain: string): { entry: JournalEntry | PublisherEntry | MetricEntry; type: "journal" | "publisher" | "metric" } | null {
    const journal = this.journalByDomain.get(itemDomain);
    if (journal) return { entry: journal, type: "journal" };
    const publisher = this.publisherByDomain.get(itemDomain);
    if (publisher) return { entry: publisher, type: "publisher" };
    const metric = this.metricByDomain.get(itemDomain);
    if (metric) return { entry: metric, type: "metric" };
    return null;
  }

  // --- L2: Exact name match ---

  private matchByNameExact(name: string): JournalEntry | null {
    return this.journalByName.get(normalizeJournalName(name)) ?? null;
  }

  // --- L3: Abbreviation match ---
  // Beall's abbr (e.g. "AJRJETS") vs item name's stop-word-stripped acronym

  private matchByAbbr(itemName: string): JournalEntry | null {
    const itemKeywords = extractKeywords(itemName);
    if (itemKeywords.size === 0) return null;

    // Build acronym from item keywords
    const acronym = Array.from(itemKeywords).map(w => w[0]).join("");
    const match = this.journalByAbbr.get(acronym);
    if (match) return match;

    // Also try full keyword set comparison
    for (const entry of this.allJournals) {
      if (!entry.abbrUpper) continue;
      const overlap = keywordOverlap(itemKeywords, extractKeywords(entry.abbrUpper));
      if (overlap >= 1.0) return entry;
    }

    return null;
  }

  // --- L4: Keyword overlap ---

  private matchByKeywords(itemName: string, threshold: number = 0.6): JournalEntry | null {
    const itemKw = extractKeywords(itemName);
    if (itemKw.size < 2) return null;

    let bestEntry: JournalEntry | null = null;
    let bestScore = 0;

    for (const entry of this.allJournals) {
      if (!entry.name) continue;
      const score = keywordOverlap(itemKw, entry.keywords);
      if (score > bestScore && score >= threshold) {
        bestScore = score;
        bestEntry = entry;
      }
    }

    return bestEntry;
  }

  // --- Public API ---

  /**
   * Check a Zotero item against Beall's List using layered matching.
   *
   * @param publicationTitle - Zotero item's publicationTitle (journal name)
   * @param publisherName - Zotero item's publisher field
   * @param itemUrl - Zotero item's URL field
   * @returns Check result with best match layer and confidence
   */
  async checkItem(
    publicationTitle: string | null,
    publisherName?: string | null,
    itemUrl?: string | null,
  ): Promise<BeallsCheckResult> {
    const result: BeallsCheckResult = {
      isPredatory: false,
      bestLayer: null,
      confidence: 0,
      journals: [],
      publishers: [],
      metrics: [],
    };

    await this.ensureIndex();

    // L1: URL domain match
    if (itemUrl) {
      const domain = extractDomain(itemUrl);
      if (domain) {
        const hit = this.matchByDomain(domain);
        if (hit) {
          result.isPredatory = true;
          result.bestLayer = "url";
          result.confidence = 1.0;
          if (hit.type === "journal") {
            result.journals.push(this.toJournalRecord(hit.entry as JournalEntry, "url"));
          } else if (hit.type === "publisher") {
            result.publishers.push(this.toPublisherRecord(hit.entry as PublisherEntry, "url"));
          } else {
            result.metrics.push(this.toMetricRecord(hit.entry as MetricEntry, "url"));
          }
          return result;
        }
      }
    }

    // L2: Exact name match
    if (publicationTitle) {
      const jMatch = this.matchByNameExact(publicationTitle);
      if (jMatch) {
        result.isPredatory = true;
        result.bestLayer = "exact";
        result.confidence = 1.0;
        result.journals.push(this.toJournalRecord(jMatch, "exact"));
      }
    }

    // Also check publisher exact match
    if (publisherName && !result.isPredatory) {
      const pMatch = this.publisherByName.get(normalizeJournalName(publisherName));
      if (pMatch) {
        result.isPredatory = true;
        result.bestLayer = "exact";
        result.confidence = 1.0;
        result.publishers.push(this.toPublisherRecord(pMatch, "exact"));
      }
    }

    // Also check misleading metrics organization exact match
    // (publicationTitle or publisherName may itself be a misleading metrics provider)
    if (!result.isPredatory) {
      const candidates = [publicationTitle, publisherName].filter(Boolean) as string[];
      for (const candidate of candidates) {
        const mMatch = this.metricByName.get(normalizeJournalName(candidate));
        if (mMatch) {
          result.isPredatory = true;
          result.bestLayer = "exact";
          result.confidence = 1.0;
          result.metrics.push(this.toMetricRecord(mMatch, "exact"));
          break;
        }
      }
    }

    if (result.isPredatory) return result;

    // L3: Abbreviation match (journal names only)
    if (publicationTitle) {
      const abbrMatch = this.matchByAbbr(publicationTitle);
      if (abbrMatch) {
        result.isPredatory = true;
        result.bestLayer = "abbr";
        result.confidence = 0.9;
        result.journals.push(this.toJournalRecord(abbrMatch, "abbr"));
        return result;
      }
    }

    // L4: Keyword overlap (journal names only)
    if (publicationTitle) {
      const kwMatch = this.matchByKeywords(publicationTitle);
      if (kwMatch) {
        result.isPredatory = true;
        result.bestLayer = "keyword";
        result.confidence = 0.7;
        result.journals.push(this.toJournalRecord(kwMatch, "keyword"));
        return result;
      }
    }

    return result;
  }

  /**
   * Quick boolean check — is this item predatory at any confidence level?
   */
  async isPredatory(
    publicationTitle: string | null,
    publisherName?: string | null,
    itemUrl?: string | null,
  ): Promise<boolean> {
    const result = await this.checkItem(publicationTitle, publisherName, itemUrl);
    return result.isPredatory;
  }

  /**
   * Get index stats (for diagnostics).
   */
  async getStats(): Promise<{
    journals: number;
    publishers: number;
    metrics: number;
    withDomain: number;
    withAbbr: number;
  }> {
    await this.ensureIndex();
    return {
      journals: this.allJournals.length,
      publishers: this.publisherByName.size,
      metrics: this.metricByName.size,
      withDomain: this.journalByDomain.size + this.publisherByDomain.size + this.metricByDomain.size,
      withAbbr: this.journalByAbbr.size,
    };
  }

  /**
   * Load journal data from bundled JSON via DataLoader.
   */
  async importData(data: {
    standalone: (string | null)[][];
    publishers: (string | null)[][];
    hijacked: (string | null)[][];
    misleading: (string | null)[][];
  }): Promise<{ journals: number; publishers: number; metrics: number }> {
    let journalCount = 0;
    let publisherCount = 0;
    let metricCount = 0;

    await Zotero.DB.executeTransaction(async () => {
      const INSERT_CHUNK = 200; // Max 4 columns × 200 = 800 params (safe under 999)

      // Import standalone journals: [name, url, abbr]
      for (let i = 0; i < data.standalone.length; i += INSERT_CHUNK) {
        const batch = data.standalone.slice(i, i + INSERT_CHUNK);
        const rowPh = batch.map(() => '(?, ?, ?, ?)').join(',');
        const params = batch.flatMap(r => [r[0] ?? null, r[1] ?? null, 'standalone', r[2] ?? null]);
        try {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_bealls_journals (journal_name, journal_url, category, extra) VALUES ${rowPh}`,
            params,
          );
          journalCount += batch.length;
        } catch {
          for (const row of batch) {
            try {
              await Zotero.DB.queryAsync(
                `INSERT OR IGNORE INTO leadero_bealls_journals (journal_name, journal_url, category, extra) VALUES (?, ?, 'standalone', ?)`,
                [row[0] ?? null, row[1] ?? null, row[2] ?? null],
              );
              journalCount++;
            } catch { /* skip */ }
          }
        }
      }

      // Import hijacked journals: [name, url, authenticName, authenticUrl]
      for (let i = 0; i < data.hijacked.length; i += INSERT_CHUNK) {
        const batch = data.hijacked.slice(i, i + INSERT_CHUNK);
        const rowPh = batch.map(() => '(?, ?, ?, ?)').join(',');
        const params = batch.flatMap(r => [
          r[0] ?? null, r[1] ?? null, 'hijacked',
          (r[2] || r[3]) ? JSON.stringify({ authenticName: r[2], authenticUrl: r[3] }) : null,
        ]);
        try {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_bealls_journals (journal_name, journal_url, category, extra) VALUES ${rowPh}`,
            params,
          );
          journalCount += batch.length;
        } catch {
          for (const row of batch) {
            try {
              const extra = row[2] || row[3]
                ? JSON.stringify({ authenticName: row[2], authenticUrl: row[3] })
                : null;
              await Zotero.DB.queryAsync(
                `INSERT OR IGNORE INTO leadero_bealls_journals (journal_name, journal_url, category, extra) VALUES (?, ?, 'hijacked', ?)`,
                [row[0] ?? null, row[1] ?? null, extra],
              );
              journalCount++;
            } catch { /* skip */ }
          }
        }
      }

      // Import publishers: [name, url, abbr]
      for (let i = 0; i < data.publishers.length; i += INSERT_CHUNK) {
        const batch = data.publishers.slice(i, i + INSERT_CHUNK);
        const rowPh = batch.map(() => '(?, ?)').join(',');
        const params = batch.flatMap(r => [r[0] ?? null, r[1] ?? null]);
        try {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_bealls_publishers (publisher_name, publisher_url) VALUES ${rowPh}`,
            params,
          );
          publisherCount += batch.length;
        } catch {
          for (const row of batch) {
            try {
              await Zotero.DB.queryAsync(
                `INSERT OR IGNORE INTO leadero_bealls_publishers (publisher_name, publisher_url) VALUES (?, ?)`,
                [row[0] ?? null, row[1] ?? null],
              );
              publisherCount++;
            } catch { /* skip */ }
          }
        }
      }

      // Import misleading metrics: [name, url]
      for (let i = 0; i < data.misleading.length; i += INSERT_CHUNK) {
        const batch = data.misleading.slice(i, i + INSERT_CHUNK);
        const rowPh = batch.map(() => '(?, ?)').join(',');
        const params = batch.flatMap(r => [r[0] ?? null, r[1] ?? null]);
        try {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_bealls_metrics (metric_name, metric_url) VALUES ${rowPh}`,
            params,
          );
          metricCount += batch.length;
        } catch {
          for (const row of batch) {
            try {
              await Zotero.DB.queryAsync(
                `INSERT OR IGNORE INTO leadero_bealls_metrics (metric_name, metric_url) VALUES (?, ?)`,
                [row[0] ?? null, row[1] ?? null],
              );
              metricCount++;
            } catch { /* skip */ }
          }
        }
      }
    });

    // Invalidate memory index so it reloads on next query
    this.indexLoaded = false;

    return { journals: journalCount, publishers: publisherCount, metrics: metricCount };
  }

  /**
   * Get DB row counts.
   */
  async getCounts(): Promise<{ journals: number; publishers: number; metrics: number }> {
    try {
      const [jRows, pRows, mRows] = await Promise.all([
        queryPlain(`SELECT COUNT(*) AS cnt FROM leadero_bealls_journals`),
        queryPlain(`SELECT COUNT(*) AS cnt FROM leadero_bealls_publishers`),
        queryPlain(`SELECT COUNT(*) AS cnt FROM leadero_bealls_metrics`),
      ]);
      return {
        journals: jRows?.[0]?.cnt ?? 0,
        publishers: pRows?.[0]?.cnt ?? 0,
        metrics: mRows?.[0]?.cnt ?? 0,
      };
    } catch {
      return { journals: 0, publishers: 0, metrics: 0 };
    }
  }
}

export default new BeallsListStore();

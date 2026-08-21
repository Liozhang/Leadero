/**
 * CustomBackend + LlmBackend — phase 3 user-extensible tracking sources.
 *
 * CustomBackend: parameterized (url + CSS selector + built-in detector). The
 * user supplies DATA (source/identifier/selector/detector/schedule), never code.
 * Reuses the existing ScrapeBackend fetch path (DOMParser, not cheerio which is
 * not bundled). Security: URL must be http(s), no private IPs (SSRF guard),
 * selector syntax validated.
 *
 * LlmBackend: declarative semantic change detection. Runs ONLY after a content
 * hash already changed (two-stage: cheap hash gate, then LLM judgment of whether
 * the change is worth notifying). Uses modelRouter.resolve('tracking.detect') +
 * generateObject (no tools, no approval — safe for cron context). Cost control:
 * the hash gate means LLM cost is incurred only on actual content drift, not on
 * every scheduled check.
 *
 * @module core/tracking/registry/backends/CustomLlmBackends
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';
import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';

// ── Security: SSRF guard ───────────────────────────────────────────

/** Reject non-http(s) schemes and obvious private/loopback hosts. */
function isSafeUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    // Block loopback, private, link-local, and metadata endpoints.
    if (host === 'localhost' || host === '0.0.0.0') return false;
    if (host.endsWith('.localhost')) return false;
    if (host === '169.254.169.254') return false; // cloud metadata
    // Private IPv4 ranges.
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const octets = host.split('.').map(Number);
      if (octets[0] === 10) return false;
      if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return false;
      if (octets[0] === 192 && octets[1] === 168) return false;
      if (octets[0] === 127) return false;
    }
    return true;
  } catch (e) {
    Zotero.debug("[Leadero] CustomLlmBackends: " + e);
    return false;
  }
}

/** Validate a CSS selector is syntactically plausible (not a full validator). */
function isValidSelector(selector: string | undefined): boolean {
  if (!selector) return true; // empty = whole page
  // Reject obviously dangerous patterns; allow standard CSS selectors.
  if (/[<>]/.test(selector)) return false;
  if (selector.length > 500) return false;
  return true;
}

// ── HTML → text helpers (DOMParser, no cheerio) ────────────────────

/** Extract the selected region's text from HTML. Falls back to full body. */
function extractSelectedText(html: string, selector?: string): string {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    let root: Element = doc.body;
    if (selector) {
      const found = doc.querySelector(selector);
      if (found) root = found;
    }
    return (root.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20000);
  } catch (e) {
    Zotero.debug("[Leadero] CustomLlmBackends: " + e);
    return '';
  }
}

function md5(text: string): string {
  if (!text) return '';
  try {
    return (Zotero as any).Utilities.Internal.md5(text);
  } catch (e) {
    Zotero.debug("[Leadero] CustomLlmBackends: " + e);
    return '';
  }
}

// ── CustomBackend ──────────────────────────────────────────────────

/**
 * Parameterized custom backend. strategy.identifier = URL, strategy.selector =
 * CSS selector (optional). Uses content_hash detector by default. The user
 * supplies data only — the fetch + diff are this backend's own (audited) logic.
 */
export class CustomBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    // Security validation.
    if (!isSafeUrl(strategy.identifier)) return null;
    if (!isValidSelector(strategy.selector)) return null;

    try {
      const result = await httpJsonGet(strategy.identifier, undefined, 20000);
      if (!result.ok || !result.body) return null;

      const text = extractSelectedText(result.body, strategy.selector);
      if (!text) return null;
      const hash = md5(text);
      if (!hash) return null;

      const changed = oldCursor !== '' && hash !== oldCursor;
      return {
        changed,
        changeType: 'content',
        summary: changed
          ? `Custom source "${entity.name}" content changed`
          : '',
        snapshotContent: text.slice(0, 300),
        newCursor: hash,
      };
    } catch (e) {
      Zotero.debug("[Leadero] CustomLlmBackends: " + e);
      return null;
    }
  }
}

// ── LlmBackend ─────────────────────────────────────────────────────

/**
 * Declarative semantic detector. This is a POST-PROCESSOR, not a primary
 * fetcher: it is designed to run AFTER a CustomBackend/url backend already
 * detected a hash change, to judge whether the change is WORTH notifying the
 * user about (per strategy.detectorPrompt). It is invoked by the scheduler's
 * two-stage gate (T18 integration), not directly as a fetch backend.
 *
 * As a UnifiedBackend it fetches the URL itself (for standalone use), but the
 * cost-efficient path is the scheduler calling judge() after a hash change.
 */
export class LlmBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    // Stage 1: cheap hash gate (fetch + hash, same as CustomBackend).
    if (!isSafeUrl(strategy.identifier)) return null;
    if (!isValidSelector(strategy.selector)) return null;

    let text = '';
    let hash = '';
    try {
      const result = await httpJsonGet(strategy.identifier, undefined, 20000);
      if (!result.ok || !result.body) return null;
      text = extractSelectedText(result.body, strategy.selector);
      hash = md5(text);
      if (!hash) return null;
    } catch (e) {
      Zotero.debug("[Leadero] CustomLlmBackends: " + e);
      return null;
    }

    const hashChanged = oldCursor !== '' && hash !== oldCursor;
    if (!hashChanged) {
      return { changed: false, changeType: 'content', summary: '', newCursor: hash };
    }

    // Stage 2: LLM judgment — only on hash change (cost control).
    const judgment = await this.judgeChange(strategy, text);
    if (!judgment) {
      // LLM unavailable — fall back to reporting the raw change.
      return {
        changed: true,
        changeType: 'semantic',
        summary: `Content changed at "${entity.name}"`,
        newCursor: hash,
      };
    }
    return {
      changed: judgment.shouldNotify,
      changeType: 'semantic',
      summary: judgment.summary || `Content changed at "${entity.name}"`,
      importance: judgment.shouldNotify ? 'high' : undefined,
      newCursor: hash,
    } as any;
  }

  /**
   * Ask the LLM whether a content change is worth notifying. Uses
   * modelRouter.resolve('tracking.detect') + provider.execute (JSON hint), no
   * tools, no approval — safe in cron context. Returns null if AI unavailable.
   */
  private async judgeChange(
    strategy: TrackingStrategy,
    newText: string,
  ): Promise<{ shouldNotify: boolean; summary: string } | null> {
    try {
      const { default: modelRouter } = await import('../../../ai/ModelRouter');
      const provider = modelRouter.resolve('tracking.detect');
      if (!provider) return null;

      const prompt = strategy.detectorPrompt || 'Notify me only if there is a meaningful update worth my attention.';
      const sample = newText.slice(0, 2000);
      const userMsg = `A tracked page just changed. Based on the user's preference, decide if this change is worth a notification.\n\nUser preference: ${prompt}\n\nNew content (excerpt):\n${sample}\n\nRespond as JSON: {"shouldNotify": boolean, "summary": "one-line reason"}`;

      const result = await provider.execute({
        messages: [
          { role: 'system', content: 'You are a change-relevance judge. Output strict JSON only.' },
          { role: 'user', content: userMsg },
        ],
        // Cost attribution (required by AIRequest convention).
        feature: 'chat' as any,
      });

      const content = result.content || '';
      // Extract JSON from the response (providers may wrap it).
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        shouldNotify: !!parsed.shouldNotify,
        summary: String(parsed.summary || ''),
      };
    } catch (e) {
      Zotero.debug("[Leadero] CustomLlmBackends: " + e);
      return null;
    }
  }
}

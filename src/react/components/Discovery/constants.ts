/**
 * Discovery constants — Shared types, labels, colors, and tab definitions.
 *
 * Centralizes repeated constants from DomainList, DomainDetail, EntityCard,
 * ManualEntityForm, and DomainMap to eliminate duplication.
 *
 * @module react/components/Discovery/constants
 */

import type { EntityType } from '../../../types/discovery';
import { getString } from '../../utils/locale';

// ── Entity type definitions ────────────────────────────────────

export const ENTITY_TYPES: { value: EntityType; labelKey: string }[] = [
  { value: 'researcher', labelKey: 'discovery-type-researcher' },
  { value: 'journal', labelKey: 'discovery-type-journal' },
  { value: 'technology', labelKey: 'discovery-type-technology' },
  { value: 'lab', labelKey: 'discovery-type-lab' },
  { value: 'institution', labelKey: 'discovery-type-institution' },
  { value: 'company', labelKey: 'discovery-type-company' },
  { value: 'conference', labelKey: 'discovery-type-conference' },
  { value: 'funding_agency', labelKey: 'discovery-type-funding_agency' },
  { value: 'dataset', labelKey: 'discovery-type-dataset' },
  { value: 'opensource_project', labelKey: 'discovery-type-opensource_project' },
  { value: 'key_paper', labelKey: 'discovery-type-key_paper' },
  { value: 'patent', labelKey: 'discovery-type-patent' },
  { value: 'standard', labelKey: 'discovery-type-standard' },
  { value: 'regulation', labelKey: 'discovery-type-regulation' },
  { value: 'grant', labelKey: 'discovery-type-grant' },
];

/** Get localized label for an entity type */
export function getEntityTypeLabel(type: string): string {
  const entry = ENTITY_TYPES.find(t => t.value === type);
  return entry ? getString(entry.labelKey) : type;
}

/** @deprecated Use getEntityTypeLabel() instead */
export const ENTITY_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  ENTITY_TYPES.map(t => [t.value, t.labelKey]),
);

// ── Sidebar navigation groups ──────────────────────────────────

export const NAV_GROUPS: { id: string; labelKey: string; types: EntityType[] }[] = [
  { id: 'academic', labelKey: 'discovery-group-academic', types: ['researcher', 'journal', 'technology', 'lab', 'institution'] },
  { id: 'industry', labelKey: 'discovery-group-industry', types: ['company', 'conference', 'funding_agency', 'grant', 'regulation'] },
  { id: 'resources', labelKey: 'discovery-group-resources', types: ['dataset', 'opensource_project', 'key_paper', 'patent', 'standard'] },
];

/** @deprecated Use NAV_GROUPS + ENTITY_TYPES instead. Sidebar nav replaces horizontal tabs. */
export const ENTITY_TABS: { type: EntityType | 'overview'; labelKey: string }[] = [
  { type: 'overview', labelKey: 'discovery-tab-overview' },
  { type: 'researcher', labelKey: 'discovery-tab-researcher' },
  { type: 'journal', labelKey: 'discovery-tab-journal' },
  { type: 'technology', labelKey: 'discovery-tab-technology' },
  { type: 'lab', labelKey: 'discovery-tab-lab' },
  { type: 'institution', labelKey: 'discovery-tab-institution' },
  { type: 'company', labelKey: 'discovery-tab-company' },
  { type: 'conference', labelKey: 'discovery-tab-conference' },
  { type: 'funding_agency', labelKey: 'discovery-tab-funding_agency' },
  { type: 'dataset', labelKey: 'discovery-tab-dataset' },
  { type: 'opensource_project', labelKey: 'discovery-tab-opensource_project' },
  { type: 'key_paper', labelKey: 'discovery-tab-key_paper' },
  { type: 'patent', labelKey: 'discovery-tab-patent' },
  { type: 'standard', labelKey: 'discovery-tab-standard' },
  { type: 'regulation', labelKey: 'discovery-tab-regulation' },
  { type: 'grant', labelKey: 'discovery-tab-grant' },
];

// ── Domain status ────────────────────────────────────────────

/** Status i18n key mapping — use getString(statusKeyMap[status]) to get localized label */
export const STATUS_KEYS: Record<string, string> = {
  draft: 'discovery-status-draft',
  mining: 'discovery-status-mining',
  active: 'discovery-status-active',
  paused: 'discovery-status-paused',
  archived: 'discovery-status-archived',
};

/** Get localized status label */
export function getStatusLabel(status: string): string {
  const key = STATUS_KEYS[status];
  return key ? getString(key) : status;
}

/** @deprecated Use getStatusLabel() instead */
export const STATUS_LABELS: Record<string, string> = STATUS_KEYS;

export const STATUS_CLASSES: Record<string, string> = {
  draft: 'leadero-discovery-status-draft',
  mining: 'leadero-discovery-status-mining',
  active: 'leadero-discovery-status-active',
  paused: 'leadero-discovery-status-paused',
  archived: 'leadero-discovery-status-archived',
};

/**
 * @deprecated Use CSS class `.discovery-status-badge.{status}` instead.
 * Kept only for backward compatibility with DomainList and DomainDetail inline styles.
 */
export const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  active: { bg: 'rgba(34,197,94,0.10)', text: '#16a34a' },
  mining: { bg: 'rgba(245,158,11,0.10)', text: '#f59e0b' },
  draft: { bg: '#f3f4f6', text: '#6b7280' },
  paused: { bg: 'rgba(245,158,11,0.10)', text: '#f59e0b' },
  archived: { bg: '#f3f4f6', text: '#9ca3af' },
};

// ── Node graph colors ─────────────────────────────────────────

/** Fallback hex values (used when CSS variables are unavailable). */
const TYPE_COLORS_FALLBACK: Record<string, string> = {
  researcher: '#3b82f6',
  journal: '#8b5cf6',
  technology: '#10b981',
  lab: '#f59e0b',
  institution: '#ef4444',
  company: '#ec4899',
  conference: '#0d9488',
  funding_agency: '#ca8a04',
  dataset: '#f97316',
  opensource_project: '#14b8a6',
  key_paper: '#818cf8',
  patent: '#c026d3',
  standard: '#64748b',
  regulation: '#a8a29e',
  grant: '#ea580c',
};

// Per-session cache: CSS variables don't change at runtime.
const _colorCache = new Map<string, string>();

/** Read entity color from CSS variable --discovery-{type}, with fallback.
 *  Type names use underscores (e.g. key_paper) but CSS variables use hyphens
 *  (e.g. --discovery-key-paper), so we convert. */
export function getEntityColor(type: string): string {
  const cached = _colorCache.get(type);
  if (cached) return cached;
  try {
    const root = document.querySelector('.leadero-root') as HTMLElement | null;
    const el = root || document.documentElement;
    // CSS variables use kebab-case: funding_agency → funding-agency
    const cssName = `--discovery-${type.replace(/_/g, '-')}`;
    const val = getComputedStyle(el).getPropertyValue(cssName).trim();
    if (val) {
      _colorCache.set(type, val);
      return val;
    }
  } catch { /* ignore */ }
  const fallback = TYPE_COLORS_FALLBACK[type] || '#94a3b8';
  _colorCache.set(type, fallback);
  return fallback;
}

// ── Manual entity form extra fields ───────────────────────────

export const ENTITY_EXTRA_FIELDS: Record<string, { key: string; labelKey: string; type: 'text' | 'number' }[]> = {
  researcher: [
    { key: 'affiliation', labelKey: 'discovery-field-affiliation', type: 'text' },
    { key: 'hIndex', labelKey: 'discovery-field-h-index', type: 'number' },
  ],
  journal: [
    { key: 'publisher', labelKey: 'discovery-field-publisher', type: 'text' },
    { key: 'impactFactor', labelKey: 'discovery-field-impact-factor', type: 'number' },
  ],
  technology: [
    { key: 'category', labelKey: 'discovery-field-category', type: 'text' },
  ],
  lab: [
    { key: 'parentInstitution', labelKey: 'discovery-field-parent-institution', type: 'text' },
    { key: 'pi', labelKey: 'discovery-field-principal-investigator', type: 'text' },
  ],
  institution: [
    { key: 'country', labelKey: 'discovery-field-country', type: 'text' },
    { key: 'type', labelKey: 'discovery-field-type', type: 'text' },
  ],
  company: [
    { key: 'industry', labelKey: 'discovery-field-industry', type: 'text' },
  ],
  conference: [
    { key: 'location', labelKey: 'discovery-field-location', type: 'text' },
    { key: 'CCF', labelKey: 'discovery-field-ccf-level', type: 'text' },
  ],
  funding_agency: [
    { key: 'country', labelKey: 'discovery-field-country', type: 'text' },
  ],
  dataset: [
    { key: 'size', labelKey: 'discovery-field-size', type: 'text' },
    { key: 'format', labelKey: 'discovery-field-format', type: 'text' },
  ],
  opensource_project: [
    { key: 'language', labelKey: 'discovery-field-language', type: 'text' },
    { key: 'repoUrl', labelKey: 'discovery-field-repository-url', type: 'text' },
  ],
  key_paper: [
    { key: 'doi', labelKey: 'discovery-field-doi', type: 'text' },
    { key: 'year', labelKey: 'discovery-field-year', type: 'number' },
    { key: 'citations', labelKey: 'discovery-field-citations', type: 'number' },
  ],
  patent: [
    { key: 'patentNumber', labelKey: 'discovery-field-patent-number', type: 'text' },
    { key: 'jurisdiction', labelKey: 'discovery-field-jurisdiction', type: 'text' },
    { key: 'assignee', labelKey: 'discovery-field-assignee', type: 'text' },
  ],
  standard: [
    { key: 'organization', labelKey: 'discovery-field-organization', type: 'text' },
    { key: 'version', labelKey: 'discovery-field-version', type: 'text' },
    { key: 'status', labelKey: 'discovery-field-status', type: 'text' },
  ],
  regulation: [
    { key: 'jurisdiction', labelKey: 'discovery-field-jurisdiction', type: 'text' },
    { key: 'regulatoryBody', labelKey: 'discovery-field-regulatory-body', type: 'text' },
    { key: 'effectiveDate', labelKey: 'discovery-field-effective-date', type: 'text' },
  ],
  grant: [
    { key: 'deadline', labelKey: 'discovery-field-deadline', type: 'text' },
    { key: 'amount', labelKey: 'discovery-field-amount', type: 'text' },
    { key: 'programCode', labelKey: 'discovery-field-program-code', type: 'text' },
  ],
};

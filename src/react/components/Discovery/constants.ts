/**
 * Discovery constants — Shared types, labels, colors, and tab definitions.
 *
 * Centralizes repeated constants from DomainList, DomainDetail, EntityCard,
 * ManualEntityForm, and DomainMap to eliminate duplication.
 *
 * @module react/components/Discovery/constants
 */

import type { EntityType } from '../../../types/discovery';

// ── Entity type definitions ────────────────────────────────────

export const ENTITY_TYPES: { value: EntityType; label: string }[] = [
  { value: 'researcher', label: 'Researcher' },
  { value: 'journal', label: 'Journal' },
  { value: 'technology', label: 'Technology' },
  { value: 'lab', label: 'Lab' },
  { value: 'institution', label: 'Institution' },
  { value: 'company', label: 'Company' },
  { value: 'conference', label: 'Conference' },
  { value: 'funding_agency', label: 'Funding Agency' },
  { value: 'dataset', label: 'Dataset' },
  { value: 'opensource_project', label: 'Open Source Project' },
  { value: 'key_paper', label: 'Key Paper' },
];

export const ENTITY_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  ENTITY_TYPES.map(t => [t.value, t.label]),
);

// ── Domain tabs (Overview + 11 entity dimensions) ──────────────

export const ENTITY_TABS: { type: EntityType | 'overview'; labelKey: string }[] = [
  { type: 'overview', labelKey: 'Overview' },
  { type: 'researcher', labelKey: 'Researchers' },
  { type: 'journal', labelKey: 'Journals' },
  { type: 'technology', labelKey: 'Technologies' },
  { type: 'lab', labelKey: 'Labs' },
  { type: 'institution', labelKey: 'Institutions' },
  { type: 'company', labelKey: 'Companies' },
  { type: 'conference', labelKey: 'Conferences' },
  { type: 'funding_agency', labelKey: 'Funding' },
  { type: 'dataset', labelKey: 'Datasets' },
  { type: 'opensource_project', labelKey: 'Open Source' },
  { type: 'key_paper', labelKey: 'Key Papers' },
];

// ── Domain status ────────────────────────────────────────────

export const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  mining: 'Mining...',
  active: 'Active',
  paused: 'Paused',
  archived: 'Archived',
};

export const STATUS_CLASSES: Record<string, string> = {
  draft: 'leadero-discovery-status-draft',
  mining: 'leadero-discovery-status-mining',
  active: 'leadero-discovery-status-active',
  paused: 'leadero-discovery-status-paused',
  archived: 'leadero-discovery-status-archived',
};

export const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  active: { bg: '#dcfce7', text: '#166534' },
  mining: { bg: '#dbeafe', text: '#1e40af' },
  draft: { bg: '#f3f4f6', text: '#6b7280' },
  paused: { bg: '#fef3c7', text: '#92400e' },
  archived: { bg: '#fef3c7', text: '#92400e' },
};

// ── Node graph colors ─────────────────────────────────────────

export const TYPE_COLORS: Record<string, string> = {
  researcher: '#3b82f6',
  journal: '#8b5cf6',
  technology: '#10b981',
  lab: '#f59e0b',
  institution: '#ef4444',
  company: '#ec4899',
  conference: '#06b6d4',
  funding_agency: '#84cc16',
  dataset: '#f97316',
  opensource_project: '#14b8a6',
  key_paper: '#6366f1',
};

// ── Manual entity form extra fields ───────────────────────────

export const ENTITY_EXTRA_FIELDS: Record<string, { key: string; label: string; type: 'text' | 'number' }[]> = {
  researcher: [
    { key: 'affiliation', label: 'Affiliation', type: 'text' },
    { key: 'hIndex', label: 'h-Index', type: 'number' },
  ],
  journal: [
    { key: 'publisher', label: 'Publisher', type: 'text' },
    { key: 'impactFactor', label: 'Impact Factor', type: 'number' },
  ],
  technology: [
    { key: 'category', label: 'Category', type: 'text' },
  ],
  lab: [
    { key: 'parentInstitution', label: 'Parent Institution', type: 'text' },
    { key: 'pi', label: 'Principal Investigator', type: 'text' },
  ],
  institution: [
    { key: 'country', label: 'Country', type: 'text' },
    { key: 'type', label: 'Type', type: 'text' },
  ],
  company: [
    { key: 'industry', label: 'Industry', type: 'text' },
  ],
  conference: [
    { key: 'location', label: 'Location', type: 'text' },
    { key: 'CCF', label: 'CCF Level', type: 'text' },
  ],
  funding_agency: [
    { key: 'country', label: 'Country', type: 'text' },
  ],
  dataset: [
    { key: 'size', label: 'Size', type: 'text' },
    { key: 'format', label: 'Format', type: 'text' },
  ],
  opensource_project: [
    { key: 'language', label: 'Language', type: 'text' },
    { key: 'repoUrl', label: 'Repository URL', type: 'text' },
  ],
  key_paper: [
    { key: 'doi', label: 'DOI', type: 'text' },
    { key: 'year', label: 'Year', type: 'number' },
    { key: 'citations', label: 'Citations', type: 'number' },
  ],
};

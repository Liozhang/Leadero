/**
 * ToolIconMap — Maps tool names to icons + human-readable labels.
 * Supports pattern matching for tool categories.
 * Labels are i18n-aware via getString().
 */

import React from 'react';
import {
  SearchIcon, FileTextIcon, PlusIcon, EditIcon, TrashIcon, NoteIcon,
  CodeIcon, BookIcon, TagIcon, BrainIcon, BoltIcon, DownloadIcon,
  CheckIcon, TerminalIcon, RefreshIcon, CopyIcon, ChevronDownIcon,
} from '../../../utils/icons';
import { getString } from '../../../utils/locale';

/** Tool category icons */
const CATEGORY_ICONS: Record<string, React.FC<{ size?: number; className?: string }>> = {
  search: SearchIcon,
  read: FileTextIcon,
  write: PlusIcon,
  update: EditIcon,
  delete: TrashIcon,
  analysis: BrainIcon,
  batch: RefreshIcon,
  export: DownloadIcon,
  collection: BookIcon,
  annotation: NoteIcon,
  maintenance: TerminalIcon,
  memory: BrainIcon,
  task: CheckIcon,
  feed: CopyIcon,
  skill: CodeIcon,
};

/** Human-readable labels for common tool names */
function getToolLabels(): Record<string, string> {
  return {
    // Search
    'Search Library': getString('tool-label-search-library'),
    'List Missing PDFs': getString('tool-label-missing-pdfs'),
    'Search Academic Literature': getString('tool-label-search-papers'),
    'Search Web': getString('tool-label-web-search'),
    'Visit Webpage': getString('tool-label-visit-page'),
    'Get Citation Chain': getString('tool-label-citation-chain'),
    'Sort Items by Relevance': getString('tool-label-sort-relevance'),
    'Search Annotations Across Papers': getString('tool-label-search-annotations'),
    // Read
    'Get Item Details': getString('tool-label-item-details'),
    'Get Notes': getString('tool-label-get-notes'),
    'Get Annotations': getString('tool-label-get-annotations'),
    'Get PDF Text': getString('tool-label-pdf-text'),
    'Analyze PDF Layout': getString('tool-label-pdf-layout'),
    'Extract PDF Tables': getString('tool-label-pdf-tables'),
    'Get PDF Body Text': getString('tool-label-pdf-body'),
    'Parse Paper Structure': getString('tool-label-structure'),
    'Parse PDF to Markdown (MinerU)': getString('tool-label-parse-pdf'),
    'Extract Paper Images': getString('tool-label-images'),
    'Extract Paper Keywords': getString('tool-label-keywords'),
    'Extract Paper References': getString('tool-label-references'),
    // Write
    'Create Note': getString('tool-label-create-note'),
    'Update Note': getString('tool-label-update-note'),
    'Delete Note': getString('tool-label-delete-note'),
    'Delete Item': getString('tool-label-delete-item'),
    'Append to Note': getString('tool-label-append-note'),
    'Import Article': getString('tool-label-import-article'),
    'Find and Attach PDF': getString('tool-label-attach-pdf'),
    'Download PDF from URL': getString('tool-label-download-pdf'),
    'Attach Web Snapshot': getString('tool-label-web-snapshot'),
    'Update Item Field': getString('tool-label-update-field'),
    'Generate Image': getString('tool-label-generate-image'),
    'Edit Skill': getString('tool-label-edit-skill'),
    'Delete Skill': getString('tool-label-delete-skill'),
    // Collections
    'Update Tags': getString('tool-label-update-tags'),
    'Create Collection': getString('tool-label-create-collection'),
    'Add to Collection': getString('tool-label-add-collection'),
    'Get Collections': getString('tool-label-get-collections'),
    'Remove from Collection': getString('tool-label-remove-collection'),
    'Move to Collection': getString('tool-label-move-collection'),
    'Delete Collection': getString('tool-label-delete-collection'),
    // Analysis
    'Suggest Tags': getString('tool-label-suggest-tags'),
    'Find Backlinks': getString('tool-label-backlinks'),
    'Research Trends Analysis': getString('tool-label-trends'),
    'Recommend Papers': getString('tool-label-recommend-papers'),
    'Summarize Paper': getString('tool-label-summarize'),
    'Build Relationship Graph': getString('tool-label-graph'),
    'Full-text Q&A': getString('tool-label-fulltext-qa'),
    'Analyze Paper Figures': getString('tool-label-figures'),
    'Score Paper Quality': getString('tool-label-score'),
    // Synthesis
    'Draft Literature Review': getString('tool-label-review'),
    'Find Research Gaps': getString('tool-label-gaps'),
    'Generate Research Hypotheses': getString('tool-label-hypotheses'),
    'Cross-Paper Q&A': getString('tool-label-cross-qa'),
    'Compare Papers': getString('tool-label-compare'),
    'Cluster Annotations by Topic': getString('tool-label-cluster'),
    'Synthesize Notes from Annotations': getString('tool-label-synthesize'),
    // Reader
    'Explain Text in Context': getString('tool-label-explain'),
    'Summarize Paper Section': getString('tool-label-summarize-section'),
    'Read Clipboard': getString('tool-label-clipboard'),
    'Translate Text': getString('tool-label-translate'),
    'Execute Code': getString('tool-label-execute-code'),
    // Export
    'Export Notes': getString('tool-label-export-notes'),
    'Export to DOCX': getString('tool-label-export-docx'),
    'Format Citation': getString('tool-label-format-citation'),
    'Generate Bibliography': getString('tool-label-bibliography'),
    // Maintenance
    'Find Duplicate Items': getString('tool-label-duplicates'),
    'Merge Duplicate Items': getString('tool-label-merge-duplicates'),
    'Check Item for Retraction': getString('tool-label-retraction'),
    'Scan Library for Retracted Items': getString('tool-label-scan-retractions'),
    'Diagnose All Tools': getString('tool-label-diagnose'),
    // Memory
    'Update User Profile': getString('tool-label-update-profile'),
    'Extract User Profile': getString('tool-label-extract-profile'),
    'Remember User Fact': getString('tool-label-remember'),
    'Get User Memory': getString('tool-label-get-memory'),
    'Search User Memory': getString('tool-label-search-memory'),
    'Forget User Fact': getString('tool-label-forget'),
    'Set User Rule': getString('tool-label-set-rule'),
    'Remove User Rule': getString('tool-label-remove-rule'),
    'Get Recent Session Summaries': getString('tool-label-session-history'),
    // Feeds
    'Subscribe to RSS Feed': getString('tool-label-subscribe-rss'),
    'List RSS Subscriptions': getString('tool-label-rss-list'),
    'Update RSS Feed': getString('tool-label-rss-update'),
    'List RSS Feed Items': getString('tool-label-rss-items'),
    'Discover RSS Feed from URL': getString('tool-label-rss-discover'),
  };
}

/** Detect tool category from name */
function detectCategory(toolName: string): string {
  const lower = toolName.toLowerCase();
  if (/^(search|find|sort|list missing)/.test(lower)) return 'search';
  if (/^(get|read|extract|parse)/.test(lower)) return 'read';
  if (/^(create|append|import|generate|attach|download)/.test(lower)) return 'write';
  if (/^(update|edit|move|format|replace|rename)/.test(lower)) return 'update';
  if (/^(delete|remove|merge|forget)/.test(lower)) return 'delete';
  if (/^(suggest|recommend|summarize|analyze|score|build|explain)/.test(lower)) return 'analysis';
  if (/^batch/.test(lower)) return 'batch';
  if (/^export/.test(lower)) return 'export';
  if (/(collection|tag)/.test(lower)) return 'collection';
  if (/(annotation)/.test(lower)) return 'annotation';
  if (/(duplicate|retraction|diagnose|integrity)/.test(lower)) return 'maintenance';
  if (/(profile|memory|fact|rule|session)/.test(lower)) return 'memory';
  if (/(task|todo)/.test(lower)) return 'task';
  if (/(rss|feed|subscribe)/.test(lower)) return 'feed';
  if (/(skill|synthes|draft|compare|cluster|gap|hypothes|q&a|translate)/.test(lower)) return 'analysis';
  return 'read';
}

export interface ToolIconInfo {
  icon: React.FC<{ size?: number; className?: string }>;
  label: string;
}

/** Get icon and label for a tool name */
export function getToolInfo(toolName: string): ToolIconInfo {
  const labels = getToolLabels();
  const label = labels[toolName] || toolName;
  const category = detectCategory(toolName);
  const icon = CATEGORY_ICONS[category] || FileTextIcon;
  return { icon, label };
}

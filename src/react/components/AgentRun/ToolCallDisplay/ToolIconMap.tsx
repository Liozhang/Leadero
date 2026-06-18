/**
 * ToolIconMap — Maps tool names to icons + human-readable labels.
 * Supports pattern matching for tool categories.
 * Labels are i18n-aware via getString().
 */

import React from 'react';
import {
  SearchIcon, FileTextIcon, PlusIcon, EditIcon, TrashIcon, NoteIcon,
  CodeIcon, BookIcon, TagIcon, BrainIcon, BoltIcon, DownloadIcon,
  CheckIcon, TerminalIcon, RefreshIcon, RssIcon, ChevronDownIcon,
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
  memory: BookIcon,
  task: CheckIcon,
  feed: RssIcon,
  tool: CodeIcon,
};

/** i18n keys for common tool names — resolved lazily at render time */
const TOOL_LABEL_KEYS: Record<string, string> = {
  // Search
  'Search Library': 'tool-label-search-library',
  'List Missing PDFs': 'tool-label-missing-pdfs',
  'Search Academic Literature': 'tool-label-search-papers',
  'Search Web': 'tool-label-web-search',
  'Visit Webpage': 'tool-label-visit-page',
  'Get Citation Chain': 'tool-label-citation-chain',
  'Sort Items by Relevance': 'tool-label-sort-relevance',
  'Search Annotations Across Papers': 'tool-label-search-annotations',
  // Read
  'Get Item Details': 'tool-label-item-details',
  'Get Notes': 'tool-label-get-notes',
  'Get Annotations': 'tool-label-get-annotations',
  'Get PDF Text': 'tool-label-pdf-text',
  'Analyze PDF Layout': 'tool-label-pdf-layout',
  'Extract PDF Tables': 'tool-label-pdf-tables',
  'Get PDF Body Text': 'tool-label-pdf-body',
  'Parse Paper Structure': 'tool-label-structure',
  'Parse PDF to Markdown (MinerU)': 'tool-label-parse-pdf',
  'Extract Paper Images': 'tool-label-images',
  'Extract Paper Keywords': 'tool-label-keywords',
  'Extract Paper References': 'tool-label-references',
  // Write
  'Create Note': 'tool-label-create-note',
  'Replace Note Content': 'tool-label-replace-note-content',
  'Delete Note': 'tool-label-delete-note',
  'Delete Item': 'tool-label-delete-item',
  'Append to Note': 'tool-label-append-note',
  'Import Article': 'tool-label-import-article',
  'Find and Attach PDF': 'tool-label-attach-pdf',
  'Download PDF from URL': 'tool-label-download-pdf',
  'Attach Web Snapshot': 'tool-label-web-snapshot',
  'Update Item Field': 'tool-label-update-field',
  'Generate Image': 'tool-label-generate-image',
  'Replace Tool Content': 'tool-label-edit-tool',
  'Delete Tool': 'tool-label-delete-tool',
  // Collections
  'Update Tags': 'tool-label-update-tags',
  'Create Collection': 'tool-label-create-collection',
  'Add to Collection': 'tool-label-add-collection',
  'Get Collections': 'tool-label-get-collections',
  'Remove from Collection': 'tool-label-remove-collection',
  'Move Items to Collection': 'tool-label-move-items-collection',
  'Delete Collection': 'tool-label-delete-collection',
  // Analysis
  'Suggest Tags': 'tool-label-suggest-tags',
  'Find Backlinks': 'tool-label-backlinks',
  'Research Trends Analysis': 'tool-label-trends',
  'Recommend Papers': 'tool-label-recommend-papers',
  'Summarize Paper': 'tool-label-summarize',
  'Build Relationship Graph': 'tool-label-graph',
  'Full-text Q&A': 'tool-label-fulltext-qa',
  'Analyze Paper Figures': 'tool-label-figures',
  'Score Paper Quality': 'tool-label-score',
  // Synthesis
  'Draft Literature Review': 'tool-label-review',
  'Find Research Gaps': 'tool-label-gaps',
  'Generate Research Hypotheses': 'tool-label-hypotheses',
  'Cross-Paper Q&A': 'tool-label-cross-qa',
  'Compare Papers': 'tool-label-compare',
  'Cluster Annotations by Topic': 'tool-label-cluster',
  'Synthesize Notes from Annotations': 'tool-label-synthesize',
  // Reader
  'Explain Text in Context': 'tool-label-explain',
  'Summarize Paper Section': 'tool-label-summarize-section',
  'Read Clipboard': 'tool-label-clipboard',
  'Translate Text': 'tool-label-translate',
  'Execute Code': 'tool-label-execute-code',
  // Export
  'Export Notes': 'tool-label-export-notes',
  'Export to DOCX': 'tool-label-export-docx',
  'Format Citation': 'tool-label-format-citation',
  'Generate Bibliography': 'tool-label-bibliography',
  // Maintenance
  'Find Duplicate Items': 'tool-label-duplicates',
  'Merge Duplicate Items': 'tool-label-merge-duplicates',
  'Check Item Retraction': 'tool-label-retraction',
  'Scan Library for Retractions': 'tool-label-scan-retractions',
  'Smoke Test Builtin Tools': 'tool-label-diagnose',
  // Memory
  'Update User Profile': 'tool-label-update-profile',
  'Extract User Profile': 'tool-label-extract-profile',
  'Remember User Fact': 'tool-label-remember',
  'Get User Memory': 'tool-label-get-memory',
  'Search User Memory': 'tool-label-search-memory',
  'Forget User Fact': 'tool-label-forget',
  'Set User Rule': 'tool-label-set-rule',
  'Remove User Rule': 'tool-label-remove-rule',
  'Get Recent Session Summaries': 'tool-label-session-history',
  // Feeds
  'Subscribe to RSS Feed': 'tool-label-subscribe-rss',
  'List RSS Subscriptions': 'tool-label-rss-list',
  'Update RSS Feed': 'tool-label-rss-update',
  'List RSS Feed Items': 'tool-label-rss-items',
  'Discover RSS Feed from URL': 'tool-label-rss-discover',
  'Read RSS Article': 'tool-label-rss-read',
};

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
  if (/(prompt-tool|synthes|draft|compare|cluster|gap|hypothes|q&a|translate)/.test(lower)) return 'analysis';
  return 'read';
}

export interface ToolIconInfo {
  icon: React.FC<{ size?: number; className?: string }>;
  label: string;
}

/** Get icon and label for a tool name */
export function getToolInfo(toolName: string): ToolIconInfo {
  const labelKey = TOOL_LABEL_KEYS[toolName];
  const label = labelKey ? getString(labelKey as any) : toolName;
  const category = detectCategory(toolName);
  const icon = CATEGORY_ICONS[category] || FileTextIcon;
  return { icon, label };
}

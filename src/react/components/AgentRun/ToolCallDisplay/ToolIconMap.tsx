/**
 * ToolIconMap — Maps tool names to icons + human-readable labels.
 * Supports pattern matching for tool categories.
 */

import React from 'react';
import {
  SearchIcon, FileTextIcon, PlusIcon, EditIcon, TrashIcon, NoteIcon,
  CodeIcon, BookIcon, TagIcon, BrainIcon, BoltIcon, DownloadIcon,
  CheckIcon, TerminalIcon, RefreshIcon, CopyIcon, ChevronDownIcon,
} from '../../../utils/icons';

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
export const TOOL_LABELS: Record<string, string> = {
  // Search
  'Search Library': 'Search Library',
  'List Missing PDFs': 'Missing PDFs',
  'Search Academic Literature': 'Search Papers',
  'Search Web': 'Web Search',
  'Visit Webpage': 'Visit Page',
  'Get Citation Chain': 'Citation Chain',
  'Sort Items by Relevance': 'Sort by Relevance',
  'Search Annotations Across Papers': 'Search Annotations',
  // Read
  'Get Item Details': 'Item Details',
  'Get Notes': 'Get Notes',
  'Get Annotations': 'Get Annotations',
  'Get PDF Text': 'PDF Text',
  'Analyze PDF Layout': 'PDF Layout',
  'Extract PDF Tables': 'PDF Tables',
  'Get PDF Body Text': 'PDF Body',
  'Parse Paper Structure': 'Structure',
  'Parse PDF to Markdown (MinerU)': 'Parse PDF',
  'Extract Paper Images': 'Images',
  'Extract Paper Keywords': 'Keywords',
  'Extract Paper References': 'References',
  // Write
  'Create Note': 'Create Note',
  'Update Note': 'Update Note',
  'Delete Note': 'Delete Note',
  'Delete Item': 'Delete Item',
  'Append to Note': 'Append Note',
  'Import Article': 'Import Article',
  'Find and Attach PDF': 'Attach PDF',
  'Download PDF from URL': 'Download PDF',
  'Attach Web Snapshot': 'Web Snapshot',
  'Update Item Field': 'Update Field',
  'Generate Image': 'Generate Image',
  'Edit Skill': 'Edit Skill',
  'Delete Skill': 'Delete Skill',
  // Collections
  'Update Tags': 'Update Tags',
  'Create Collection': 'Create Collection',
  'Add to Collection': 'Add to Collection',
  'Get Collections': 'Get Collections',
  'Remove from Collection': 'Remove from Collection',
  'Move to Collection': 'Move to Collection',
  'Delete Collection': 'Delete Collection',
  // Analysis
  'Suggest Tags': 'Suggest Tags',
  'Find Backlinks': 'Find Backlinks',
  'Research Trends Analysis': 'Trends Analysis',
  'Recommend Papers': 'Recommend Papers',
  'Summarize Paper': 'Summarize',
  'Build Relationship Graph': 'Relationship Graph',
  'Full-text Q&A': 'Full-text Q&A',
  'Analyze Paper Figures': 'Figures',
  'Score Paper Quality': 'Score Quality',
  // Synthesis
  'Draft Literature Review': 'Literature Review',
  'Find Research Gaps': 'Research Gaps',
  'Generate Research Hypotheses': 'Research Hypotheses',
  'Cross-Paper Q&A': 'Cross-Paper Q&A',
  'Compare Papers': 'Compare Papers',
  'Cluster Annotations by Topic': 'Cluster Annotations',
  'Synthesize Notes from Annotations': 'Synthesize Notes',
  // Reader
  'Explain Text in Context': 'Explain Text',
  'Summarize Paper Section': 'Summarize Section',
  'Read Clipboard': 'Read Clipboard',
  'Translate Text': 'Translate',
  'Execute Code': 'Execute Code',
  // Export
  'Export Notes': 'Export Notes',
  'Export to DOCX': 'Export DOCX',
  'Format Citation': 'Format Citation',
  'Generate Bibliography': 'Bibliography',
  // Maintenance
  'Find Duplicate Items': 'Find Duplicates',
  'Merge Duplicate Items': 'Merge Duplicates',
  'Check Item for Retraction': 'Check Retraction',
  'Scan Library for Retracted Items': 'Scan Retractions',
  'Diagnose All Tools': 'Diagnose Tools',
  // Memory
  'Update User Profile': 'Update Profile',
  'Extract User Profile': 'Extract Profile',
  'Remember User Fact': 'Remember Fact',
  'Get User Memory': 'Get Memory',
  'Search User Memory': 'Search Memory',
  'Forget User Fact': 'Forget Fact',
  'Set User Rule': 'Set Rule',
  'Remove User Rule': 'Remove Rule',
  'Get Recent Session Summaries': 'Session History',
  // Feeds
  'Subscribe to RSS Feed': 'Subscribe RSS',
  'List RSS Subscriptions': 'RSS Subscriptions',
  'Update RSS Feed': 'Update RSS',
  'List RSS Feed Items': 'RSS Items',
  'Discover RSS Feed from URL': 'Discover RSS',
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
  if (/(skill|synthes|draft|compare|cluster|gap|hypothes|q&a|translate)/.test(lower)) return 'analysis';
  return 'read';
}

export interface ToolIconInfo {
  icon: React.FC<{ size?: number; className?: string }>;
  label: string;
}

/** Get icon and label for a tool name */
export function getToolInfo(toolName: string): ToolIconInfo {
  const label = TOOL_LABELS[toolName] || toolName;
  const category = detectCategory(toolName);
  const icon = CATEGORY_ICONS[category] || FileTextIcon;
  return { icon, label };
}

/**
 * Item Tracker tool definitions.
 *
 * @module core/tool/builtin/definitions/tracking
 */

import type { ToolConfig } from '../../../../types/tool';

const now = Date.now();

const definitions: ToolConfig[] = [
  {
    id: 'track-item',
    name: 'Track Item',
    description:
      'Track a Zotero Item\'s source page for changes. ' +
      'Use manage-feeds (action=subscribe) instead if you want to follow an RSS/Atom feed\'s new articles. ' +
      'Use track-item when you have a specific Item (e.g., a paper, a repo page) ' +
      'and want to be notified when its source page changes.',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Zotero Item ID',
        required: true,
      },
      {
        name: 'mode',
        type: 'string',
        description: 'active = scheduled checks; passive = manual only',
        required: false,
        enum: ['active', 'passive'],
        default: 'active',
      },
      {
        name: 'frequency',
        type: 'string',
        description: 'Check frequency (only when mode=active)',
        required: false,
        enum: ['hourly', 'daily', 'weekly', 'monthly'],
        default: 'daily',
      },
    ],
    handler: 'trackItem',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'untrack-item',
    name: 'Untrack Item',
    description: 'Stop tracking a Zotero Item. Removes its tracking state and change history.',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Zotero Item ID',
        required: true,
      },
    ],
    handler: 'untrackItem',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'list-tracked-items',
    name: 'List Tracked Items',
    description: 'List all Zotero Items currently being tracked by Leadero Item Tracker.',
    category: 'tracking',
    parameters: [
      {
        name: 'mode',
        type: 'string',
        description: 'Filter by monitoring mode',
        required: false,
        enum: ['active', 'passive'],
      },
      {
        name: 'itemType',
        type: 'string',
        description: 'Filter by Zotero ItemType (e.g., journalArticle, computerProgram)',
        required: false,
      },
      {
        name: 'hasUnreadChanges',
        type: 'boolean',
        description: 'Only show items with unread change events',
        required: false,
        default: false,
      },
      {
        name: 'limit',
        type: 'integer',
        description: 'Max items to return',
        required: false,
        default: 50,
        minimum: 1,
        maximum: 500,
      },
    ],
    handler: 'listTrackedItems',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'list-item-changes',
    name: 'List Item Changes',
    description: 'List change events for tracked Zotero Items.',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Filter to a specific Item',
        required: false,
      },
      {
        name: 'changeType',
        type: 'string',
        description: 'Filter by change type',
        required: false,
        enum: ['metadata', 'content', 'release'],
      },
      {
        name: 'unreadOnly',
        type: 'boolean',
        description: 'Only show unread events',
        required: false,
        default: false,
      },
      {
        name: 'limit',
        type: 'integer',
        description: 'Max events to return',
        required: false,
        default: 50,
        minimum: 1,
        maximum: 500,
      },
      {
        name: 'offset',
        type: 'integer',
        description: 'Pagination offset',
        required: false,
        default: 0,
      },
    ],
    handler: 'listItemChanges',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'check-item-now',
    name: 'Check Item Now',
    description: 'Manually trigger a change check for a tracked Item (bypasses schedule).',
    category: 'tracking',
    parameters: [
      {
        name: 'itemId',
        type: 'integer',
        description: 'Zotero Item ID',
        required: true,
      },
    ],
    handler: 'checkItemNow',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
];

export default definitions;

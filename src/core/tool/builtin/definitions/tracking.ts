/**
 * Item Tracker tool definitions.
 *
 * @module core/tool/builtin/definitions/tracking
 */

import type { ToolConfig } from '../../../../types/tool';

const now = Date.now();

const definitions: ToolConfig[] = [
  {
    id: 'track-entity',
    name: 'Track Entity',
    description:
      'Start tracking an external entity via the trackableTypes registry. Types: person (scholar name), venue (journal name), organization (institution name), work (paper title or DOI), topic (search query), custom (URL to watch), rss (feed URL), github (repo URL), retractions (no input — watches the local library against the retraction database), group (no input — digest of new items in group libraries), version (PyPI package or HuggingFace repo URL), clinical (NCT id or ClinicalTrials.gov URL), patent (patent search query). For name-based types the resolver disambiguates automatically. Returns the added entity and its tracking sources.',
    category: 'tracking',
    parameters: [
      // Keep this enum in sync with TRACKABLE_TYPES
      // (src/core/tracking/registry/trackableTypes.ts). core must not import
      // the registry into tool definitions (layering: definitions stay
      // static data), so this is a mirrored list guarded by the contract
      // test in tests/react/components/Hub/following/trackableTypes.test.ts.
      { name: 'type', type: 'string', required: true, description: 'Tracker type: person|venue|organization|work|topic|custom|rss|github|retractions|group|version|clinical|patent' },
      { name: 'identifier', type: 'string', required: true, description: 'Name, DOI, URL, or search query depending on type' },
      { name: 'name', type: 'string', required: false, description: 'Optional display label' },
      { name: 'schedule', type: 'string', required: false, enum: ['hourly', 'daily', 'weekly', 'monthly'], default: 'weekly', description: 'Check frequency' },
    ],
    handler: 'trackEntity',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'list-trackers',
    name: 'List Trackers',
    description:
      'List all active unified trackers (entities with at least one enabled strategy), with kind, status, and tracking sources. Use this before untracking or when the user asks what is being tracked.',
    category: 'tracking',
    parameters: [],
    handler: 'listTrackers',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'untrack-entity',
    name: 'Untrack Entity',
    description:
      'Stop tracking an entity (hard delete: removes the entity and its event history). Find the entityId via list-trackers.',
    category: 'tracking',
    parameters: [
      { name: 'entityId', type: 'integer', required: true, description: 'Entity id from list-trackers' },
    ],
    handler: 'untrackEntityTool',
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  },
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

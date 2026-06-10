/**
 * Type definitions for Zotero Feed/FeedItem modules
 * These types mirror Zotero's internal xpcom/data/feed*.js classes
 */

/**
 * RSS/Atom subscription source
 */
export interface ZoteroFeed {
  id: number;
  key: string;
  url: string;
  name: string;
  libraryID: number;
  refreshInterval: number; // hours between updates
  cleanupReadAfter: number; // days to keep read items
  cleanupUnreadAfter: number; // days to keep unread items
  lastUpdate: number; // timestamp of last successful update
  lastError: string; // error message if last update failed
  dateAdded: number;
  dateModified: number;
}

/**
 * Individual RSS/Atom entry (extends Zotero.Item)
 */
export interface ZoteroFeedItem {
  id: number;
  key: string;
  feedID: number;
  guid: string; // RSS GUID (unique identifier)
  title: string;
  url: string;
  authors: string[]; // parsed author names
  abstract: string;
  dateAdded: number;
  isRead: boolean;
  isTranslated: boolean; // whether content has been translated by Zotero
}

/**
 * Minimal feed info for list display
 */
export interface FeedSummary {
  key: string;
  name: string;
  url: string;
  itemCount: number;
  unreadCount: number;
  lastUpdate: number | null;
  lastError: string | null;
}

/**
 * Minimal feed item for list display
 */
export interface FeedItemSummary {
  key: string;
  title: string;
  url: string;
  abstract: string;
  isRead: boolean;
  isTranslated: boolean;
  dateAdded: number;
  authors: string[];
}

/**
 * Result of adding a new feed subscription
 */
export interface SubscribeResult {
  success: boolean;
  feed?: ZoteroFeed;
  error?: string;
}

/**
 * Result of updating a feed
 */
export interface UpdateResult {
  success: boolean;
  feedKey: string;
  newItems: number;
  error?: string;
}

/**
 * Result of listing feed items
 */
export interface ListItemsResult {
  success: boolean;
  items: FeedItemSummary[];
  total: number;
  feed?: { key: string; name: string };
  error?: string;
}

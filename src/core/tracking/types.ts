/**
 * Item Tracker — Type definitions
 *
 * Leadero 表只存「追踪状态」，资源元数据从 Zotero.Item 实时读。
 *
 * @module core/tracking/types
 */

export type TrackingFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';

export type MonitoringMode = 'active' | 'passive';

export type ChangeType = 'metadata' | 'content' | 'release';

export interface TrackedItem {
  itemId: number;              // PK，关联 Zotero items.itemID
  schedule: string;            // cron 表达式（5 字段）
  frequency: TrackingFrequency;
  lastHash: string;            // md5 指纹，空串表示未播种 baseline
  lastContent: string;         // ≤10k 截断快照
  lastSeenUrl: string;         // 上次检查时观察到的 item.url 快照
  lastChecked: number;         // ms timestamp，0 = 从未
  changeCount: number;
  monitoringMode: MonitoringMode;
  createdAt: number;
  updatedAt: number;
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface ItemChangeEvent {
  id: string;
  itemId: number;
  detectedAt: number;
  changeType: ChangeType;
  oldHash: string;
  newHash: string;
  fieldChanges?: FieldChange[];
  releaseTags?: string[];      // RepoBackend 新增 tag 列表
  read: boolean;
}

export interface TrackItemInput {
  itemId: number;
  mode?: MonitoringMode;
  frequency?: TrackingFrequency;
}

export interface ListTrackedItemsFilter {
  mode?: MonitoringMode;
  itemType?: string;
  hasUnreadChanges?: boolean;
  limit?: number;
}

export interface ListItemChangesFilter {
  itemId?: number;
  changeType?: ChangeType;
  unreadOnly?: boolean;
  limit?: number;
  offset?: number;
  from?: number;
  to?: number;
}

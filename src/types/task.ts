
export type TaskStatus = "pending" | "in_progress" | "completed" | "failed" | "cancelled";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface TaskData {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  soulId: string;
  /** Associated chat session ID (optional) */
  sessionId?: string;
  /** Parent task ID (for subtasks) */
  parentTaskId?: string;
  /** Sub-task IDs */
  subtaskIds?: string[];
  tags: string[];
  /** When the task was created */
  createdAt: number;
  /** When the task was last updated */
  updatedAt: number;
  /** When the task was completed/failed */
  completedAt?: number;
  /** Due date (optional) */
  dueDate?: number;
  /** Estimated effort in minutes */
  estimatedMinutes?: number;
  /** Actual time spent in minutes */
  actualMinutes?: number;
  /** Additional metadata */
  metadata?: Record<string, any>;
}

/**
 * Task filter options
 */
export interface TaskFilter {
  soulId?: string;  // Filter by soul ID
  status?: TaskStatus[];  // Filter by status
  priority?: TaskPriority[];
  sessionId?: string;
  /** Filter by parent task ID */
  parentTaskId?: string;
  /** Filter by tags */
  tags?: string[];
  /** Filter by due date range */
  dueBefore?: number;
  dueAfter?: number;
  /** Search in title and description */
  searchQuery?: string;
  /** Include completed tasks */
  includeCompleted?: boolean;
  /** Sort by field */
  sortBy?: "createdAt" | "updatedAt" | "dueDate" | "priority" | "title";
  /** Sort order */
  sortOrder?: "asc" | "desc";
  /** Pagination limit */
  limit?: number;
  /** Pagination offset */
  offset?: number;
}

export interface TaskStats {
  total: number;
  byStatus: Record<TaskStatus, number>;
  /** Count by priority */
  byPriority: Record<TaskPriority, number>;
  /** Overdue tasks count */
  overdue: number;
  dueToday: number;
  completedRecently: number;
}

export interface TaskCreateOptions {
  title: string;
  description?: string;
  priority?: TaskPriority;
  soulId?: string;
  sessionId?: string;
  parentTaskId?: string;
  tags?: string[];
  dueDate?: number;
  estimatedMinutes?: number;
  metadata?: Record<string, any>;
}

export interface TaskUpdateOptions {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  tags?: string[];
  dueDate?: number;
  estimatedMinutes?: number;
  actualMinutes?: number;
  metadata?: Record<string, any>;
}

export interface TaskBatchResult {
  /** Number of successful operations */
  success: number;
  /** Number of failed operations */
  failed: number;
  /** Detailed error messages for failed operations */
  errors?: Array<{ taskId: string; error: string }>;
}

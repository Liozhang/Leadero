/**
 * Task System Type Definitions
 *
 * @module types/task
 */

/**
 * Task status
 */
export type TaskStatus = "pending" | "in_progress" | "completed" | "failed" | "cancelled";

/**
 * Task priority
 */
export type TaskPriority = "low" | "medium" | "high" | "urgent";

/**
 * Task data structure
 */
export interface TaskData {
  /** Unique task ID */
  id: string;
  /** Task title */
  title: string;
  /** Detailed description */
  description?: string;
  /** Current status */
  status: TaskStatus;
  /** Priority level */
  priority: TaskPriority;
  /** Associated soul ID */
  soulId: string;
  /** Associated chat session ID (optional) */
  sessionId?: string;
  /** Parent task ID (for subtasks) */
  parentTaskId?: string;
  /** Subtask IDs */
  subtaskIds: string[];
  /** Tags for categorization */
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
  /** Filter by status */
  status?: TaskStatus[];
  /** Filter by priority */
  priority?: TaskPriority[];
  /** Filter by soul ID */
  soulId?: string;
  /** Filter by session ID */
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
  /** Limit results */
  limit?: number;
  /** Offset for pagination */
  offset?: number;
}

/**
 * Task statistics
 */
export interface TaskStats {
  /** Total number of tasks */
  total: number;
  /** Count by status */
  byStatus: Record<TaskStatus, number>;
  /** Count by priority */
  byPriority: Record<TaskPriority, number>;
  /** Overdue tasks count */
  overdue: number;
  /** Due today count */
  dueToday: number;
  /** Completed in last 7 days */
  completedRecently: number;
}

/**
 * Task create options
 */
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

/**
 * Task update options
 */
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

/**
 * Task batch operation result
 */
export interface TaskBatchResult {
  /** Number of successful operations */
  success: number;
  /** Number of failed operations */
  failed: number;
  /** Error messages for failed operations */
  errors: Array<{ taskId: string; error: string }>;
}

import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
  {
    id: "create-task",
    name: "Create Task",
    description: "Create a new task to track work items, research goals, or follow-ups. Use this when the user mentions something they need to do, a deadline, or a multi-step plan.",
    category: "task",
    parameters: [
      {
        name: "title",
        type: "string",
        description: "Short task title (max 200 chars)",
        required: true,
      },
      {
        name: "description",
        type: "string",
        description: "Detailed task description",
        required: false,
      },
      {
        name: "priority",
        type: "string",
        description: "Task priority level",
        required: false,
        enum: ["low", "medium", "high", "urgent"],
      },
      {
        name: "tags",
        type: "string",
        description: "Comma-separated tags for categorization (e.g., 'research,deadline,follow-up')",
        required: false,
      },
    ],
    handler: "createTask",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "update-task",
    name: "Update Task",
    description: "Update an existing task's status, title, description, or priority. Use this to mark tasks as completed, failed, or in progress, or to modify task details.",
    category: "task",
    parameters: [
      {
        name: "taskId",
        type: "string",
        description: "The ID of the task to update (obtained from list-tasks)",
        required: true,
      },
      {
        name: "status",
        type: "string",
        description: "New status for the task",
        required: false,
        enum: ["pending", "in_progress", "completed", "failed", "cancelled"],
      },
      {
        name: "title",
        type: "string",
        description: "Updated task title",
        required: false,
      },
      {
        name: "description",
        type: "string",
        description: "Updated task description",
        required: false,
      },
      ],
    handler: "updateTask",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "list-tasks",
    name: "List Tasks",
    description: "List and filter tasks. Use this to show the user their current task list, check pending work, or find tasks by tag/status.",
    category: "task",
    parameters: [
      {
        name: "status",
        type: "string",
        description: "Filter by status (comma-separated, e.g., 'pending,in_progress')",
        required: false,
      },
      {
        name: "searchQuery",
        type: "string",
        description: "Search in task titles and descriptions",
        required: false,
      },
      {
        name: "limit",
        type: "number",
        description: "Maximum tasks to return (default: 20)",
        required: false,
      },
    ],
    handler: "listTasks",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;

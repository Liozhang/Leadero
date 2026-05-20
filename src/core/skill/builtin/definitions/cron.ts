import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
  {
    id: "cron-list",
    name: "List Cron Jobs",
    description: "List all scheduled cron jobs. Returns job names, schedules, enabled status, and last run info.",
    category: "tasks",
    parameters: [],
    handler: "cronListJobs",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "cron-create",
    name: "Create Cron Job",
    description: "Create a new scheduled task. Supports interval-based ('every N minutes') or cron-expression schedules. The task will execute an agent turn with the specified message.",
    category: "tasks",
    parameters: [
      {
        name: "name",
        type: "string",
        description: "Human-readable name for the job",
        required: true,
      },
      {
        name: "schedule",
        type: "string",
        description: 'Schedule: either "every Ns/m/h" (e.g., "every 30m") or a 5-field cron expression (e.g., "0 9 * * *")',
        required: true,
      },
      {
        name: "message",
        type: "string",
        description: "Message to send to the agent when the job runs",
        required: true,
      },
      {
        name: "enabled",
        type: "boolean",
        description: "Whether the job is enabled (default true)",
        required: false,
      },
    ],
    handler: "cronCreateJob",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "cron-update",
    name: "Update Cron Job",
    description: "Update an existing cron job's name, schedule, message, or enabled status.",
    category: "tasks",
    parameters: [
      {
        name: "id",
        type: "string",
        description: "Job ID to update",
        required: true,
      },
      {
        name: "name",
        type: "string",
        description: "New name (optional)",
        required: false,
      },
      {
        name: "schedule",
        type: "string",
        description: "New schedule (optional)",
        required: false,
      },
      {
        name: "message",
        type: "string",
        description: "New message (optional)",
        required: false,
      },
      {
        name: "enabled",
        type: "boolean",
        description: "Enable or disable the job (optional)",
        required: false,
      },
    ],
    handler: "cronUpdateJob",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "cron-delete",
    name: "Delete Cron Job",
    description: "Delete a scheduled cron job by ID.",
    category: "tasks",
    parameters: [
      {
        name: "id",
        type: "string",
        description: "Job ID to delete",
        required: true,
      },
    ],
    handler: "cronDeleteJob",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "cron-run",
    name: "Run Cron Job Now",
    description: "Immediately execute a cron job regardless of its schedule.",
    category: "tasks",
    parameters: [
      {
        name: "id",
        type: "string",
        description: "Job ID to run",
        required: true,
      },
    ],
    handler: "cronRunJob",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;

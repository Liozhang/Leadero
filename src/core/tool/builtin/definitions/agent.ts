import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
  {
    id: "agent",
    name: "agent",
    description:
      "Dispatch a sub-agent to handle an independent subtask. The sub-agent runs with its own conversation context and tool allowlist, then returns its final text answer. Two mutually exclusive modes: (1) pass subagent_type to reference a preset agent registered in AgentRouter (e.g. 'peer-reviewer', 'writing-coach'); (2) pass system_prompt (plus optional tools and temperature) to build an ad-hoc custom agent inline. Do NOT use both subagent_type and system_prompt in the same call. Prefer preset agents when one fits — they have curated tool lists and permission profiles. Use inline mode only when no preset matches the subtask. The sub-agent cannot call the agent tool itself (recursion is blocked). The call blocks until the sub-agent finishes; long-running subtasks will queue behind other in-flight sub-agents.",
    category: "agent",
    parameters: [
      {
        name: "description",
        type: "string",
        description: "Short human-readable summary of the subtask (shown in task UI)",
        required: true,
      },
      {
        name: "prompt",
        type: "string",
        description: "The full instruction for the sub-agent. Be self-contained — the sub-agent does not inherit this conversation's history.",
        required: true,
      },
      {
        name: "subagent_type",
        type: "string",
        description: "Preset agent id to dispatch (e.g. 'peer-reviewer', 'writing-coach', 'synthesis-agent'). Mutually exclusive with system_prompt.",
        required: false,
      },
      {
        name: "system_prompt",
        type: "string",
        description: "Inline custom system prompt for the sub-agent. Mutually exclusive with subagent_type. Use this when no preset fits.",
        required: false,
      },
      {
        name: "tools",
        type: "array",
        description: "Inline mode only: tool id allowlist for the sub-agent. Omit to inherit default tools.",
        items: { type: "string" },
        required: false,
      },
      {
        name: "temperature",
        type: "number",
        description: "Inline mode only: sampling temperature for the sub-agent (0.0 - 2.0).",
        required: false,
        minimum: 0,
        maximum: 2,
      },
    ],
    handler: "agentDispatch",
    isPreset: true,
    noTimeout: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;

// Shared mutable state for the Agent configuration panel.
// Extracted from prefAgent.ts to allow cross-file access without circular deps.

let agentFormIsNew = false;
let currentAgentId: string | null = null;
let loadSeq = 0;

export function getAgentFormIsNew(): boolean {
  return agentFormIsNew;
}

export function setAgentFormIsNew(value: boolean) {
  agentFormIsNew = value;
}

export function getCurrentAgentId(): string | null {
  return currentAgentId;
}

export function setCurrentAgentId(value: string | null) {
  currentAgentId = value;
}

export function getLoadSeq(): number {
  return loadSeq;
}

/** Increment the load sequence counter and return the new value. */
export function nextLoadSeq(): number {
  return ++loadSeq;
}

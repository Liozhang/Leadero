/**
 * Undo support handlers — barrel re-export.
 *
 * Aggregates the two large undo functions (capturePreState, captureUndo) into
 * a single object so registry.ts can spread it alongside other handler groups.
 *
 * These are NOT regular tools: ToolManager calls them directly by name via
 * `executeTool.capturePreState(...)` / `executeTool.captureUndo(...)` (see
 * ToolManager.ts → executeTool chain). They never appear in tool definitions
 * and are never dispatched to the LLM.
 */

import { capturePreState } from "./capturePreState";
import { captureUndo } from "./captureUndo";

const handlers = {
  capturePreState,
  captureUndo,
};

export default handlers;

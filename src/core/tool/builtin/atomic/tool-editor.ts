/**
 * Skill Editor — getTool, editTool, deleteTool
 *
 * Allows the AI agent to read, modify, and delete custom skills.
 * Builtin skills can be read but not edited or deleted.
 *
 * File I/O uses FileManager (Zotero.File → IOUtils fallback).
 * Validation reuses ToolParser (parseWorkflow / parseToolMarkdown).
 */

import fileManager from "../../../files/FileManager";
import ToolManager from "../../ToolManager";
import { parseToolMarkdown, parseWorkflow } from "../../ToolParser";
import { getCustomToolPath } from "../../ToolPaths";

// ── getTool ────────────────────────────────────────────────────

export async function getTool(args: {
  toolId: string;
}): Promise<{
  success: boolean;
  toolId: string;
  content?: string;
  isBuiltin?: boolean;
  error?: string;
}> {
  const { toolId } = args;

  if (!toolId) {
    return { success: false, toolId: "", error: "toolId is required" };
  }

  // Check builtin first
  const builtinContent = ToolManager.getBuiltinWorkflowContent(toolId);
  if (builtinContent !== undefined) {
    return { success: true, toolId, content: builtinContent, isBuiltin: true };
  }

  // Check custom skill file
  const filePath = getCustomToolPath(toolId);
  if (!fileManager.exists(filePath)) {
    return { success: false, toolId, error: `Skill "${toolId}" not found` };
  }

  try {
    const content = await fileManager.getContentsAsync(filePath);
    return { success: true, toolId, content };
  } catch (e: any) {
    return { success: false, toolId, error: `Failed to read skill: ${e.message}` };
  }
}

// ── editTool ───────────────────────────────────────────────────

export async function editTool(args: {
  toolId: string;
  content: string;
}): Promise<{
  success: boolean;
  toolId: string;
  error?: string;
}> {
  const { toolId, content } = args;

  if (!toolId || !content) {
    return { success: false, toolId: toolId || "", error: "toolId and content are required" };
  }

  // Block builtin edits
  if (ToolManager.getBuiltinWorkflowContent(toolId) !== undefined) {
    return { success: false, toolId, error: "Cannot edit builtin skills" };
  }

  // Validate format before writing
  try {
    if (content.includes("allowed-tools")) {
      parseWorkflow(content, "custom");
    } else {
      parseToolMarkdown(content);
    }
  } catch (e: any) {
    return { success: false, toolId, error: `Invalid skill format: ${e.message}` };
  }

  // Write file
  const filePath = getCustomToolPath(toolId);
  try {
    await fileManager.putContentsAsync(filePath, content);
  } catch (e: any) {
    return { success: false, toolId, error: `Failed to write skill file: ${e.message}` };
  }

  // Reload tool manager to pick up changes
  try {
    await ToolManager.reload();
  } catch {
    // Non-fatal: file is saved, will load on next restart
  }

  return { success: true, toolId };
}

// ── deleteTool ─────────────────────────────────────────────────

export async function deleteTool(args: {
  toolId: string;
}): Promise<{
  success: boolean;
  toolId: string;
  error?: string;
}> {
  const { toolId } = args;

  if (!toolId) {
    return { success: false, toolId: "", error: "toolId is required" };
  }

  // Block builtin deletion
  if (ToolManager.getBuiltinWorkflowContent(toolId) !== undefined) {
    return { success: false, toolId, error: "Cannot delete builtin skills" };
  }

  const filePath = getCustomToolPath(toolId);
  const deleted = await fileManager.delete(filePath);

  if (!deleted) {
    return { success: false, toolId, error: `Skill "${toolId}" not found` };
  }

  // Reload
  try {
    await ToolManager.reload();
  } catch {
    // Non-fatal
  }

  return { success: true, toolId };
}

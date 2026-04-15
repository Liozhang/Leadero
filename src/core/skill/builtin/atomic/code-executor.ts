/**
 * execute-code skill handler.
 *
 * Orchestrates: PermissionManager check → CodeExecutor execution.
 * Used by both the execute-code builtin skill and code-based custom skills.
 */

import CodeExecutor, { type ExecutionResult } from "../../../security/CodeExecutor";
import PermissionManager from "../../../security/PermissionManager";
import { getPref } from "../../../../utils/prefs";

export interface ExecuteCodeArgs {
  language: string;
  code: string;
  timeout?: number;
  inputArgs?: Record<string, any>;
}

export async function executeCodeSkill(
  args: ExecuteCodeArgs,
): Promise<ExecutionResult & { displayCommand: string }> {
  const { language, code } = args;

  // 1. Master switch
  const enabled = getPref("security.codeExec.enabled") as boolean;
  if (!enabled) {
    return {
      success: false,
      stdout: "",
      stderr:
        "Code execution is disabled. Enable it in Leadero preferences (security.codeExec.enabled).",
      exitCode: -1,
      timedOut: false,
      language,
      displayCommand: "",
    };
  }

  // 2. Build display command (first line, truncated)
  const displayCommand = buildDisplayCommand(language, code);

  // 3. Permission check
  const { allowed, decision } = await PermissionManager.checkPermission(
    language,
    code,
    displayCommand,
  );

  if (!allowed) {
    return {
      success: false,
      stdout: "",
      stderr: "Execution blocked by user.",
      exitCode: -1,
      timedOut: false,
      language,
      displayCommand,
    };
  }

  // 4. Execute
  const timeout =
    args.timeout ||
    (getPref("security.codeExec.timeout") as number) ||
    300000;

  const result = await CodeExecutor.execute({
    language,
    code,
    timeout,
    inputArgs: args.inputArgs,
  });

  return { ...result, displayCommand };
}

function buildDisplayCommand(language: string, code: string): string {
  const firstLine = code.split("\n")[0].trim();
  const truncated =
    firstLine.length > 120 ? firstLine.substring(0, 120) + "..." : firstLine;

  switch (language) {
    case "python":
      return `python -c "${truncated}"`;
    case "node":
      return `node -e "${truncated}"`;
    case "powershell":
      return `powershell -Command "${truncated}"`;
    case "bash":
      return `bash -c "${truncated}"`;
    case "javascript":
      return `eval("${truncated}")`;
    default:
      return `${language}: ${truncated}`;
  }
}

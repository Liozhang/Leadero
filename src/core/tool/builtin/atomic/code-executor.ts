/**
 * execute-code skill handler.
 *
 * Orchestrates: CodeExecutor execution.
 * Permission is handled by AgentEngine via PermissionManager.checkToolApproval()
 * before this handler is called (inline approval card in chat).
 * Used by both the execute-code builtin skill and code-based custom skills.
 */

import CodeExecutor, { type ExecutionResult } from "../../../security/CodeExecutor";
import { getPref } from "../../../../utils/prefs";
import { truncate } from "../../../../utils/truncate";

export interface ExecuteCodeArgs {
  language: string;
  code: string;
  timeout?: number;
  inputArgs?: Record<string, any>;
}

export async function executeCodeSkill(
  args: ExecuteCodeArgs,
  signal?: AbortSignal,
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

  // 3. Execute (permission already checked by AgentEngine via inline approval card)
  // H-9: clamp the LLM-supplied timeout to a hard 10-minute ceiling — the
  // guard-timer kill dialog was previously delayable indefinitely (e.g.
  // timeout: 2e9) while the hidden process kept running with full OS rights.
  const HARD_TIMEOUT_CAP_MS = 600_000;
  const timeout = Math.min(
    args.timeout ||
      (getPref("security.codeExec.timeout") as number) ||
      300000,
    HARD_TIMEOUT_CAP_MS,
  );

  const result = await CodeExecutor.execute({
    language,
    code,
    timeout,
    inputArgs: args.inputArgs,
    signal,
  });

  return { ...result, displayCommand };
}

function buildDisplayCommand(language: string, code: string): string {
  const firstLine = code.split("\n")[0].trim();
  const truncated = truncate(firstLine, 120);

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

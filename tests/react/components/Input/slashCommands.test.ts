/**
 * slashCommands — single-source-of-truth contract test
 *
 * SLASH_COMMANDS (src/react/components/Input/slashCommands.ts) and the switch
 * in sessionManagerCommands.runSlashCommand are two sources that must stay in
 * sync: if a command appears in the menu, the handler must recognize it (and
 * vice versa). useSessionManager.handleSend delegates to runSlashCommand.
 *
 * This test reads sessionManagerCommands.ts source and extracts every
 * `case "/xxx":` label, then asserts the set matches SLASH_COMMANDS. Catches
 * the original bug where SlashMenu showed 5 commands but the handler
 * recognized 9.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SLASH_COMMANDS,
  findSlashCommand,
  getMenuCommands,
} from "../../../../src/react/components/Input/slashCommands";

const COMMANDS_PATH = join(
  process.cwd(),
  "src",
  "react",
  "hooks",
  "sessionManagerCommands.ts",
);

/** Extract `case "/xxx":` labels from sessionManagerCommands source. */
function extractHandlerCases(source: string): Set<string> {
  const cases = new Set<string>();
  // Match `case "/token":` or `case "/token":` (single/double quotes, optional whitespace)
  const re = /case\s+["']\/[a-z?-]*["']\s*:/g;
  for (const m of source.matchAll(re)) {
    const token = m[0].match(/["']\/[a-z?-]*["']/)?.[0]?.replace(/["']/g, "");
    if (token) cases.add(token);
  }
  return cases;
}

describe("SLASH_COMMANDS contract", () => {
  it("every command has unique command string", () => {
    const commands = SLASH_COMMANDS.map((c) => c.command);
    const unique = new Set(commands);
    expect(unique.size).toBe(commands.length);
  });

  it("every command has matching labelKey and descKey", () => {
    for (const c of SLASH_COMMANDS) {
      expect(c.labelKey).toMatch(/^slash-/);
      expect(c.descKey).toMatch(/^slash-/);
      expect(c.command.startsWith("/")).toBe(true);
    }
  });

  it("menu commands (showInMenu !== false) are non-empty", () => {
    const menu = getMenuCommands();
    expect(menu.length).toBeGreaterThan(0);
    for (const c of menu) {
      expect(c.showInMenu).not.toBe(false);
    }
  });

  it("SLASH_COMMANDS matches handleSend switch cases (single source of truth)", () => {
    const source = readFileSync(COMMANDS_PATH, "utf-8");
    const handlerCases = extractHandlerCases(source);
    const commandSet = new Set(SLASH_COMMANDS.map((c) => c.command));

    // Every case in handleSend must be declared in SLASH_COMMANDS
    const undeclared = [...handlerCases].filter((c) => !commandSet.has(c));
    expect(
      undeclared,
      `handleSend has cases not in SLASH_COMMANDS: ${undeclared.join(", ")}`,
    ).toEqual([]);

    // Every command in SLASH_COMMANDS must have a matching case (skip aliases
    // explicitly hidden from menu — those still need a case to be usable)
    const missingCases = [...commandSet].filter((c) => !handlerCases.has(c));
    expect(
      missingCases,
      `SLASH_COMMANDS has commands with no handleSend case: ${missingCases.join(", ")}`,
    ).toEqual([]);
  });
});

describe("findSlashCommand", () => {
  it("matches bare command", () => {
    expect(findSlashCommand("/clear")?.command).toBe("/clear");
    expect(findSlashCommand("/research")?.command).toBe("/research");
  });

  it("matches command followed by space and arguments", () => {
    expect(findSlashCommand("/clear ")?.command).toBe("/clear");
    expect(findSlashCommand("/research some question")?.command).toBe(
      "/research",
    );
  });

  it("does not match partial words (prefix-only)", () => {
    // `/clearing` is not `/clear` + `ing`
    expect(findSlashCommand("/clearing")).toBeUndefined();
    expect(findSlashCommand("/cleartool")).toBeUndefined();
  });

  it("returns undefined for non-slash input", () => {
    expect(findSlashCommand("hello")).toBeUndefined();
    expect(findSlashCommand("")).toBeUndefined();
  });

  it("returns undefined for unknown command", () => {
    expect(findSlashCommand("/unknown")).toBeUndefined();
    expect(findSlashCommand("/xyz ")).toBeUndefined();
  });

  it("resolves /? alias", () => {
    expect(findSlashCommand("/?")?.command).toBe("/?");
    expect(findSlashCommand("/? ")?.command).toBe("/?");
  });
});

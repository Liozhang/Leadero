/**
 * slashCommands — Single source of truth for slash command metadata.
 *
 * Keeps SlashMenu's command list and useSessionManager.handleSend's command
 * dispatch in sync. Adding a new slash command means adding one entry here
 * (plus the matching locale keys in addon.ftl) instead of touching two files.
 *
 * NOTE: handleSend keeps its switch statement because command handlers close
 * over active session state. This module only owns the *metadata* used to
 * render the SlashMenu and validate prefixes.
 */

/** Metadata describing a single slash command. */
export interface SlashCommandDef {
  /** The command string typed by the user, including leading slash. */
  command: string;
  /** Locale key for the menu label (without the `slash-` prefix convention). */
  labelKey: string;
  /** Locale key for the short description shown under the label. */
  descKey: string;
  /** Icon name resolved by <Icon name=... /> in SlashMenu. */
  icon: string;
  /**
   * True when the command accepts a free-form argument after the command
   * (e.g. `/research <question>`). The SlashMenu closes once the user types
   * a space, so argument-accepting commands still appear when only the bare
   * command is typed.
   */
  acceptsArgument?: boolean;
  /**
   * False to hide from the popup menu while still being recognized by
   * handleSend. Defaults to true. Use for aliases (e.g. `/?` for `/help`).
   */
  showInMenu?: boolean;
}

/**
 * Canonical command list. Order matters — it determines menu display order.
 * Keep in sync with addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl.
 *
 * Each `command` must also have a matching case in
 * `src/react/hooks/useSessionManager.ts:handleSend`.
 */
export const SLASH_COMMANDS: readonly SlashCommandDef[] = [
  {
    command: "/help",
    labelKey: "slash-help",
    descKey: "slash-help-desc",
    icon: "lightbulb",
  },
  {
    command: "/clear",
    labelKey: "slash-clear",
    descKey: "slash-clear-desc",
    icon: "broom",
  },
  {
    command: "/compact",
    labelKey: "slash-compact",
    descKey: "slash-compact-desc",
    icon: "minus",
  },
  {
    command: "/undo",
    labelKey: "slash-undo",
    descKey: "slash-undo-desc",
    icon: "undo",
  },
  {
    command: "/new",
    labelKey: "slash-new-thread",
    descKey: "slash-new-thread-desc",
    icon: "plus",
  },
  {
    command: "/export",
    labelKey: "slash-export",
    descKey: "slash-export-desc",
    icon: "fileDown",
  },
  {
    command: "/context",
    labelKey: "slash-context",
    descKey: "slash-context-desc",
    icon: "lightbulb",
  },
  {
    command: "/research",
    labelKey: "slash-research",
    descKey: "slash-research-desc",
    icon: "microscope",
    acceptsArgument: true,
  },
  {
    command: "/grill",
    labelKey: "slash-grill",
    descKey: "slash-grill-desc",
    icon: "microscope",
    acceptsArgument: true,
  },
  {
    command: "/grill-agent",
    labelKey: "slash-grill-agent",
    descKey: "slash-grill-agent-desc",
    icon: "microscope",
    acceptsArgument: true,
  },
  {
    command: "/grill-end",
    labelKey: "slash-grill-end",
    descKey: "slash-grill-end-desc",
    icon: "square",
  },
  {
    command: "/discuss",
    labelKey: "slash-discuss",
    descKey: "slash-discuss-desc",
    icon: "message",
  },
  /** Alias for /help — recognized by handleSend but hidden from the menu. */
  {
    command: "/?",
    labelKey: "slash-help",
    descKey: "slash-help-desc",
    icon: "lightbulb",
    showInMenu: false,
  },
] as const;

/**
 * Match a raw user input against known commands.
 *
 * Returns the command def when `text` starts with a known command token
 * followed by whitespace or end-of-string. e.g. `/clear` and `/clear abc`
 * both match `/clear`, but `/clearing` does not.
 *
 * Caller is responsible for lower-casing the input before calling.
 */
export function findSlashCommand(text: string): SlashCommandDef | undefined {
  if (!text.startsWith("/")) return undefined;
  // `\/[a-z?]*` covers bare commands (letters) plus the `/?` alias; the
  // trailing `(\s|$)` ensures we don't match partial words like `/clearing`.
  const match = text.match(/^\/([a-z?]*)(\s|$)/);
  if (!match) return undefined;
  const token = `/${match[1]}`;
  return SLASH_COMMANDS.find((c) => c.command === token);
}

/** Commands that should appear in the SlashMenu popup. */
export function getMenuCommands(): SlashCommandDef[] {
  return SLASH_COMMANDS.filter((c) => c.showInMenu !== false);
}

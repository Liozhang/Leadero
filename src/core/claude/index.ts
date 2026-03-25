/**
 * Claude Code integration module
 *
 * Exports claude-code configuration and adapter for importing
 * settings, skills, and souls from claude-code.
 *
 * @module core/claude
 */

export { default as ClaudeCodeConfig } from './ClaudeCodeConfig';
export { default as ClaudeCodeAdapter } from './ClaudeCodeAdapter';
export type { ClaudeCodeConfig, ClaudeMarkdownConfig } from './ClaudeCodeConfig';
export type { ImportStatus } from './ClaudeCodeAdapter';

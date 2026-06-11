/**
 * Shared HTTP headers constant for Leadero outbound requests.
 * Used by all HTTP request calls (web search, PDF finder, MCP, etc.).
 */

export const LEADERO_HTTP_HEADERS: Record<string, string> = {
  "X-Plugin-Name": "leadero",
  "X-Leadero-Version": __buildVersion__,
  "X-Addon-ID": "leadero@leadero.dev",
};

/**
 * Codex (ChatGPT) Authentication
 *
 * Reads ~/.codex/auth.json for access_token / refresh_token.
 * Handles token refresh via OpenAI's OAuth endpoint.
 * Uses Zotero.File for filesystem access (no native fs in sandbox).
 */

const REFRESH_TOKEN_URL = "https://auth.openai.com/oauth/token";
const CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";

type CodexTokenData = {
  access_token?: string;
  refresh_token?: string;
};

type CodexAuthJson = {
  tokens?: CodexTokenData;
  last_refresh?: string;
  [key: string]: unknown;
};

// ==================== File Path ====================

/**
 * Resolve path to ~/.codex/auth.json using Zotero's home directory.
 */
function resolveAuthPath(): string {
  const homeDir = Components.classes["@mozilla.org/file/directory-service;1"]
    .getService(Components.interfaces.nsIProperties)
    .get("Home", Components.interfaces.nsIFile);
  return PathUtils.join(homeDir.path, ".codex", "auth.json");
}

// ==================== File I/O ====================

async function readAuthJson(): Promise<CodexAuthJson | null> {
  const path = resolveAuthPath();
  try {
    const content = await Zotero.File.getContentsAsync(path);
    return JSON.parse(content as string) as CodexAuthJson;
  } catch {
    return null;
  }
}

async function writeAuthJson(data: CodexAuthJson): Promise<void> {
  const path = resolveAuthPath();
  // Ensure directory exists
  const dir = PathUtils.parent(path);
  try {
    await IOUtils.makeDirectory(dir, { createAncestors: true });
  } catch {
    // Directory may already exist
  }
  await Zotero.File.putContentsAsync(path, JSON.stringify(data, null, 2));
}

// ==================== Token Management ====================

function extractAccessToken(auth: CodexAuthJson | null): string | null {
  const token = auth?.tokens?.access_token;
  return typeof token === "string" && token.trim() ? token.trim() : null;
}

function extractRefreshToken(auth: CodexAuthJson | null): string | null {
  const token = auth?.tokens?.refresh_token;
  return typeof token === "string" && token.trim() ? token.trim() : null;
}

/**
 * Refresh access_token using refresh_token.
 */
async function refreshAccessToken(refreshToken: string): Promise<{ access_token: string; refresh_token: string }> {
  const response = await Zotero.HTTP.request(
    "POST" as any,
    REFRESH_TOKEN_URL,
    {
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: CODEX_CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
      responseType: "text",
      timeout: 30000,
    },
  );

  const payload = JSON.parse(response.response as string);
  const accessToken = typeof payload.access_token === "string" ? payload.access_token.trim() : "";
  if (!accessToken) {
    throw new Error("Codex token refresh returned empty access token");
  }

  const newRefresh =
    typeof payload.refresh_token === "string" && payload.refresh_token.trim()
      ? payload.refresh_token.trim()
      : refreshToken;

  return { access_token: accessToken, refresh_token: newRefresh };
}

// ==================== Public API ====================

/**
 * Check if Codex auth file exists.
 */
export async function isCodexAvailable(): Promise<boolean> {
  const path = resolveAuthPath();
  try {
    await IOUtils.stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get a valid access token, refreshing if needed.
 * Throws if not logged in (no ~/.codex/auth.json).
 */
export async function getValidAccessToken(): Promise<string> {
  const auth = await readAuthJson();
  const accessToken = extractAccessToken(auth);

  if (accessToken) {
    return accessToken;
  }

  const refreshToken = extractRefreshToken(auth);
  if (refreshToken) {
    const newTokens = await refreshAccessToken(refreshToken);
    // Write refreshed tokens back
    const current = (await readAuthJson()) || {};
    const updated: CodexAuthJson = {
      ...current,
      tokens: {
        ...(current.tokens || {}),
        access_token: newTokens.access_token,
        refresh_token: newTokens.refresh_token,
      },
      last_refresh: new Date().toISOString(),
    };
    await writeAuthJson(updated);
    return newTokens.access_token;
  }

  throw new Error(
    "Codex auth not found. Run `codex login` and ensure ~/.codex/auth.json is available.",
  );
}

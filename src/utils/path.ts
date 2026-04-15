/**
 * Path utilities for resolving home directory and cross-platform paths.
 */

/**
 * Resolve `~/` prefix to the user's home directory.
 * If no path is provided, returns the home directory itself.
 */
export function resolveHomeDir(path?: string): string {
  let home: string;
  try {
    home = (Components.classes as any)[
      "@mozilla.org/file/directory-service;1"
    ]
      .getService(Components.interfaces.nsIProperties)
      .get("Home", Components.interfaces.nsIFile).path;
  } catch {
    // Fallback: try Zotero's home dir
    home = (Zotero as any).getHomeDirectory?.()?.path || "";
  }

  if (!path) return home;
  if (path.startsWith("~/") || path.startsWith("~\\")) {
    return home + path.substring(1);
  }
  return path;
}

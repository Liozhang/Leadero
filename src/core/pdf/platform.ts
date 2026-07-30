/**
 * platform — Cross-platform OS detection + system font discovery, safe for
 * Zotero's chrome realm.
 *
 * WHY THIS EXISTS: the codebase had two copies of "find a CJK font on disk"
 * (opendataloaderSplitAdapter.ts, splitTranslateOrchestrator.ts), both using
 * `process.platform` to pick the OS. In Zotero's chrome realm `process` is a
 * polyfill whose `.platform` is NOT reliably "win32"/"darwin" — so on Windows
 * the system-font branch was silently skipped, no CJK font was found, and the
 * translated PDF rendered every Chinese glyph as '?'. Centralising the logic
 * here means that bug class can't recur: there is one OS check (triple-fallback)
 * and one font list, shared by every caller.
 *
 * OS detection uses three layered sources (mirrors JavaRuntimeManager.ts, the
 * most robust version in the codebase):
 *   1. Zotero.isWin / Zotero.isMac  (set by Zotero itself)
 *   2. Zotero.platform              ("win32" | "macosx" | "linux")
 *   3. nsIXULRuntime.OS             ("WINNT" | "Darwin" | "Linux")
 * Never `process.platform`.
 *
 * @module core/pdf/platform
 */

/** True on Windows. Triple-fallback so it's correct even if one source is off. */
export function isWindows(): boolean {
  const Z = Zotero as any;
  if (Z.isWin) return true;
  if (Z.platform === "win32" || Z.platform === "win") return true;
  try {
    const appinfo = (Components as any).classes[
      "@mozilla.org/xre/app-info;1"
    ]?.getService?.((Components as any).interfaces?.nsIXULRuntime);
    if (appinfo?.OS === "WINNT") return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** True on macOS. */
export function isMac(): boolean {
  const Z = Zotero as any;
  if (Z.isMac) return true;
  if (Z.platform === "macosx" || Z.platform === "mac") return true;
  try {
    const appinfo = (Components as any).classes[
      "@mozilla.org/xre/app-info;1"
    ]?.getService?.((Components as any).interfaces?.nsIXULRuntime);
    if (appinfo?.OS === "Darwin") return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** True on Linux (anything that isn't Windows or macOS). */
export function isLinux(): boolean {
  return !isWindows() && !isMac();
}

/** The Windows directory (where Fonts\ lives), e.g. "C:\Windows". */
function windowsDir(): string {
  // process.env.WINDIR happens to work in Zotero's chrome polyfill on Windows;
  // fall back to the canonical path. Only read this on Windows.
  try {
    const w = (process as any)?.env?.WINDIR;
    if (w) return w;
  } catch {
    /* ignore */
  }
  return "C:\\Windows";
}

/**
 * Well-known CJK font file paths on the three major desktop OSes. We enumerate
 * likely candidates; the caller's `IOUtils.exists` filter picks the first one
 * that actually exists on this machine. Covers Windows (雅黑/宋体/黑体), macOS
 * (PingFang/STHeiti), and Linux (文泉驿/Noto).
 *
 * `.ttc` (TrueType Collection) files are included — pdf-lib's fontkit reads the
 * first sub-face from a TTC, which is fine for glyph coverage.
 */
export function systemChineseFontPaths(): string[] {
  const paths: string[] = [];
  if (isWindows()) {
    const win = windowsDir();
    paths.push(
      `${win}\\Fonts\\msyh.ttc`, // Microsoft YaHei (微软雅黑)
      `${win}\\Fonts\\msyhbd.ttc`, // YaHei Bold
      `${win}\\Fonts\\simsun.ttc`, // SimSun (宋体)
      `${win}\\Fonts\\simhei.ttf`, // SimHei (黑体)
    );
  } else if (isMac()) {
    paths.push(
      "/System/Library/Fonts/PingFang.ttc",
      "/System/Library/Fonts/STHeiti Medium.ttc",
      "/Library/Fonts/Arial Unicode.ttf",
    );
  } else {
    paths.push(
      "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
      "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
      "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
      "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
      "/usr/share/fonts/truetype/noto/NotoSansSC-Regular.ttf",
    );
  }
  return paths;
}

/**
 * Register Sci-Hub mirrors into Zotero's BrowserRequest challenge URL registry,
 * enabling automatic captcha handling (HiddenBrowser → visible viewer escalation)
 * for PDF downloads that go through Zotero.Attachments.importFromURL.
 */

import { getPrefDynamic } from "../../utils/prefs";

const DEFAULT_MIRRORS = ["sci-hub.se", "sci-hub.st", "sci-hub.ru"];

let registered = false;

export function registerCaptchaHandlers(): void {
  if (registered) return;

  const browserRequest = (Zotero as any).BrowserRequest;
  if (!browserRequest?.CHALLENGE_URLS) {
    Zotero.debug("[Leadero] BrowserRequest.CHALLENGE_URLS not available, skipping captcha registration");
    return;
  }

  const mirrors = resolveMirrors();

  for (const mirror of mirrors) {
    if (!browserRequest.CHALLENGE_URLS.some((e: any) => e.match === mirror)) {
      browserRequest.CHALLENGE_URLS.push({
        match: `://${mirror}`,
        captchaLocator: "html",
      });
    }
  }

  const versionHeader = (Zotero as any).VersionHeader;
  if (versionHeader?.registerPlainUAHost) {
    for (const mirror of mirrors) {
      versionHeader.registerPlainUAHost(mirror);
    }
  }

  registered = true;
  Zotero.debug(`[Leadero] Registered captcha handlers for: ${mirrors.join(", ")}`);
}

function resolveMirrors(): string[] {
  const mirrorsStr = getPrefDynamic("scihub.mirrors") as string;
  if (mirrorsStr?.trim()) {
    const custom = mirrorsStr
      .split(",")
      .map(s => s.trim().replace(/^https?:\/\//, ""))
      .filter(Boolean);
    if (custom.length > 0) return custom;
  }
  return DEFAULT_MIRRORS;
}

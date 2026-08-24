import { safeDebug } from "../../../utils/logger";
/**
 * settingsNavigation — in-iframe deep-linking into a specific Settings
 * section.
 *
 * Why a module-level emitter instead of prop drilling: SettingsPane is
 * keep-alive mounted (HubMainArea keeps hidden slots alive), so a subscription
 * is live even while another func is displayed — callers can fire
 * focusSettingsSection() and switch funcs in either order.
 *
 * Mount-timing safety: the requested section is ALSO stored as a pending
 * slot, consumed by SettingsPane on its first mount. A focus fired before
 * SettingsPane ever mounted (e.g. first-run landing straight from HubRoot)
 * is therefore not lost.
 */

type SectionFocusListener = (sectionId: string) => void;

const listeners = new Set<SectionFocusListener>();
let pendingSection: string | null = null;

/** Switch SettingsPane to the given section id (e.g. "ai-models"). */
export function focusSettingsSection(sectionId: string): void {
  if (!sectionId) return;
  pendingSection = sectionId;
  listeners.forEach((l) => {
    try {
      l(sectionId);
    } catch (e) {
      safeDebug("[Leadero] settingsNavigation: " + e);
      /* one broken listener must not break the rest */
    }
  });
}

/**
 * Consume the pending focus request (SettingsPane calls this once on mount).
 * Returns the section id if one is pending, else null.
 */
export function consumePendingSectionFocus(): string | null {
  const s = pendingSection;
  pendingSection = null;
  return s;
}

/** Subscribe; returns unsubscribe. SettingsPane mounts one listener. */
export function onSettingsSectionFocus(l: SectionFocusListener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

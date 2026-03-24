import SoulManager from "../core/soul/SoulManager";
import { log } from "../utils/logger";

/**
 * Soul switcher component for the chat panel.
 */
class SoulSwitcher {
  private selectElement: HTMLSelectElement | null = null;
  private onChange?: (soulId: string) => void;

  attach(
    selectElement: HTMLSelectElement,
    onChange?: (soulId: string) => void,
  ): void {
    this.selectElement = selectElement;
    this.onChange = onChange;
    this.refresh();
  }

  refresh(): void {
    if (!this.selectElement) return;

    const souls = SoulManager.listSouls();
    const activeId = SoulManager.getActiveSoulId();

    this.selectElement.innerHTML = souls
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === activeId ? "selected" : ""}>${s.name}${s.isPreset ? "" : " (custom)"}</option>`,
      )
      .join("");
  }

  switchTo(soulId: string): boolean {
    const success = SoulManager.switchSoul(soulId);
    if (success) {
      this.refresh();
      this.onChange?.(soulId);
    }
    return success;
  }

  getSelectedSoulId(): string {
    return this.selectElement?.value || SoulManager.getActiveSoulId();
  }

  detach(): void {
    this.selectElement = null;
    this.onChange = undefined;
  }
}

export default new SoulSwitcher();

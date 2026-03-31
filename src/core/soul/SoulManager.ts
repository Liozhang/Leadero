import type { SoulConfig } from "../../types/soul";
import { parseSoulMarkdown, soulFromParsed } from "./SoulParser";
import { log, logError } from "../../utils/logger";
import { getPref, setPref } from "../../utils/prefs";
import appStateManager from "../state/AppStateManager";

class SoulManager {
  private souls: Map<string, SoulConfig> = new Map();
  private activeSoulId: string = "default";  // Keep local state for compatibility
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Load from Zotero.Prefs first
    this.activeSoulId = getPref("soul.active") || "default";

    // Sync with AppState
    const storedSoulId = appStateManager.getCurrentSoul();
    if (storedSoulId && storedSoulId !== "default") {
      this.activeSoulId = storedSoulId;
    }

    // Load preset souls from addon/content/souls/
    await this.loadPresetSouls();

    // Load custom souls from Zotero.DB
    await this.loadCustomSouls();

    // Ensure at least default soul exists
    if (!this.souls.has("default")) {
      log("No default soul found, creating one");
      this.souls.set("default", {
        id: "default",
        name: "Claw Assistant",
        personality: "Helpful, concise, and knowledgeable Zotero assistant",
        values: "Be accurate, provide useful references, respect the user's time",
        constraints: "Stay within the context of the user's Zotero library. Do not fabricate citations.",
        examples: "## Behavior Guidelines\n\n- When asked about items in the library, use search tools to find them first.\n- Provide concise answers with relevant citations when possible.\n- If unsure, say so rather than guessing.\n- Format responses in clear, readable markdown.\n- When generating notes, use proper academic formatting.\n- Respect the user's language preference and respond in the same language they use.",
        isPreset: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }

    this.initialized = true;
    log(`SoulManager initialized with ${this.souls.size} souls`);
  }

  private async loadPresetSouls(): Promise<void> {
    const presetFiles = ["default.md", "academic.md", "creative.md"];

    for (const filename of presetFiles) {
      try {
        const url = `chrome://zoteroclaw/content/souls/${filename}`;
        const response = await Zotero.HTTP.request("GET", url, {
          responseType: "text",
        });
        const content = response.response as string;
        const parsed = parseSoulMarkdown(content);
        const soul = soulFromParsed(parsed, true);
        this.souls.set(soul.id, soul);
        log(`Loaded preset soul: ${soul.id} (${soul.name})`);
      } catch (e) {
        logError(`Failed to load preset soul ${filename}: ${e}`);
      }
    }
  }

  private async loadCustomSouls(): Promise<void> {
    try {
      const sql =
        "SELECT soul_id, data FROM zotero_claw_souls WHERE deleted = 0";
      const rows = (await Zotero.DB.queryAsync(sql)) as Array<{
        soul_id: string;
        data: string;
      }>;
      for (const row of rows) {
        try {
          const soul = JSON.parse(row.data) as SoulConfig;
          this.souls.set(soul.id, soul);
          log(`Loaded custom soul: ${soul.id}`);
        } catch {
          logError(`Failed to parse custom soul data for ${row.soul_id}`);
        }
      }
    } catch (e) {
      // Table might not exist yet, that's OK
    }
  }

  getSoul(id: string): SoulConfig | undefined {
    return this.souls.get(id);
  }

  getActiveSoul(): SoulConfig {
    return this.souls.get(this.activeSoulId) || this.souls.get("default")!;
  }

  getActiveSoulId(): string {
    // During migration: local state is source of truth
    // TODO: Eventually read directly from AppState
    return this.activeSoulId;
  }

  /**
   * Sync active soul from AppState (for future migration)
   * Call this when AppState is the source of truth
   */
  syncFromAppState(): void {
    const appStateSoulId = appStateManager.getCurrentSoul();
    if (appStateSoulId && appStateSoulId !== this.activeSoulId) {
      this.activeSoulId = appStateSoulId;
    }
  }

  switchSoul(id: string): boolean {
    if (!this.souls.has(id)) {
      logError(`Soul not found: ${id}`);
      return false;
    }

    // Update local state
    this.activeSoulId = id;

    // Update Zotero.Prefs (legacy)
    setPref("soul.active", id);

    // Update AppState (new unified state)
    appStateManager.setCurrentSoul(id);

    log(`Switched to soul: ${id}`);
    return true;
  }

  listSouls(): SoulConfig[] {
    return Array.from(this.souls.values());
  }

  listPresetSouls(): SoulConfig[] {
    return Array.from(this.souls.values()).filter((s) => s.isPreset);
  }

  listCustomSouls(): SoulConfig[] {
    return Array.from(this.souls.values()).filter((s) => !s.isPreset);
  }

  async addCustomSoul(soul: SoulConfig): Promise<void> {
    soul.isPreset = false;
    soul.createdAt = Date.now();
    soul.updatedAt = Date.now();
    this.souls.set(soul.id, soul);

    // Persist to Zotero.DB
    await this.saveCustomSoul(soul);
    log(`Added custom soul: ${soul.id}`);
  }

  async removeCustomSoul(id: string): Promise<boolean> {
    const soul = this.souls.get(id);
    if (!soul || soul.isPreset) {
      logError(`Cannot remove preset or non-existent soul: ${id}`);
      return false;
    }

    this.souls.delete(id);

    // Mark as deleted in DB
    try {
      await Zotero.DB.queryAsync(
        "UPDATE zotero_claw_souls SET deleted = 1 WHERE soul_id = ?",
        [id],
      );
    } catch {
      // Ignore
    }

    if (this.activeSoulId === id) {
      this.switchSoul("default");
    }

    log(`Removed custom soul: ${id}`);
    return true;
  }

  private async saveCustomSoul(soul: SoulConfig): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        "INSERT OR REPLACE INTO zotero_claw_souls (soul_id, data, updated_at) VALUES (?, ?, ?)",
        [soul.id, JSON.stringify(soul), Date.now()],
      );
    } catch (e) {
      logError(`Failed to save custom soul: ${e}`);
    }
  }

  buildSystemPrompt(soulId?: string): string {
    const soul =
      (soulId ? this.souls.get(soulId) : this.getActiveSoul()) ||
      this.souls.get("default")!;

    let prompt = `You are ${soul.name}. ${soul.personality}.`;
    if (soul.values) {
      prompt += `\n\nValues: ${soul.values}`;
    }
    if (soul.constraints) {
      prompt += `\n\nConstraints: ${soul.constraints}`;
    }
    if (soul.examples) {
      prompt += `\n\nExamples and guidelines:\n${soul.examples}`;
    }

    prompt += `\n\nYou have access to the user's Zotero library. Use the available tools to search items, read notes, get annotations, and perform other Zotero operations.`;
    prompt += `\n\nCurrent date: ${new Date().toISOString().split("T")[0]}`;

    return prompt;
  }
}

export default new SoulManager();

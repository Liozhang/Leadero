import { log, logError } from "../../utils/logger";
import type { IAIProvider, AIModel } from "../../types/ai";
import appStateManager from "../state/AppStateManager";

class AIProviderRegistry {
  private providers: Map<string, IAIProvider> = new Map();
  private activeProviderId: string | null = null;  // Keep local state for compatibility

  register(provider: IAIProvider): void {
    this.providers.set(provider.id, provider);
    log(`Registered AI provider: ${provider.id}`);
  }

  get(id: string): IAIProvider | undefined {
    return this.providers.get(id);
  }

  setActive(id: string): void {
    if (!this.providers.has(id)) {
      logError(`Provider not found: ${id}`);
      return;
    }

    // Update local state
    this.activeProviderId = id;

    // Update AppState (new unified state)
    appStateManager.setAIProvider(id);

    // Auto-configure the provider to load API key from prefs
    const provider = this.providers.get(id)!;
    try {
      provider.configure({});
    } catch (e) {
      logError(`Failed to configure provider ${id}:`, e);
    }
    log(`Active AI provider set to: ${id}`);
  }

  getActive(): IAIProvider | undefined {
    // During migration: local state is source of truth
    if (!this.activeProviderId) return undefined;
    return this.providers.get(this.activeProviderId);
  }

  getActiveId(): string | null {
    // During migration: local state is source of truth
    return this.activeProviderId;
  }

  /**
   * Sync active provider from AppState (for future migration)
   * Call this when AppState is the source of truth
   */
  syncFromAppState(): void {
    const appStateProviderId = appStateManager.getAIProvider();
    if (appStateProviderId && appStateProviderId !== this.activeProviderId) {
      this.activeProviderId = appStateProviderId;
    }
  }

  listProviders(): Array<{ id: string; name: string; models: AIModel[] }> {
    return Array.from(this.providers.values()).map((p) => ({
      id: p.id,
      name: p.name,
      models: p.supportedModels,
    }));
  }

  listModels(providerId?: string): AIModel[] {
    const provider = providerId
      ? this.providers.get(providerId)
      : this.getActive();
    return provider?.supportedModels || [];
  }
}

export default new AIProviderRegistry();

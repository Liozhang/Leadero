import { log, logError } from "../../utils/logger";
import type { IAIProvider, AIModel } from "../../types/ai";

class AIProviderRegistry {
  private providers: Map<string, IAIProvider> = new Map();
  private activeProviderId: string | null = null;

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
    this.activeProviderId = id;
    log(`Active AI provider set to: ${id}`);
  }

  getActive(): IAIProvider | undefined {
    if (!this.activeProviderId) return undefined;
    return this.providers.get(this.activeProviderId);
  }

  getActiveId(): string | null {
    return this.activeProviderId;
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

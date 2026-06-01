/**
 * Profile Reader — get user profile summary
 *
 * Pure搬迁自 memory-observer.ts，逻辑零修改。
 */
import ProfileManager from "../../../memory/ProfileManager";
import { PROFILE_DIMENSIONS } from "../../../../types/memory";

export async function getProfileSummary(): Promise<Record<string, string[]>> {
  const model = await ProfileManager.getModel();
  if (!model) return {};

  const result: Record<string, string[]> = {};
  for (const dim of PROFILE_DIMENSIONS) {
    const obs = model.dimensions[dim]?.observations;
    if (obs && obs.length > 0) {
      result[dim] = obs;
    }
  }
  return result;
}

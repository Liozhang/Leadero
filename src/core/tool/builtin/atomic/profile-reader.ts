/**
 * Profile Reader — get user profile summary
 *
 * Extracted from memory-observer.ts — logic unchanged.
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

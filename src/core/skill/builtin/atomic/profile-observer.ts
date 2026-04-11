/**
 * Profile Observer Atomic Capability
 *
 * Record user profile observations (preferences, interests, emotions, comprehension).
 * Called by skill handlers and system extraction.
 *
 * Architecture: Atomic Capability → Used by update-user-profile skill
 */
import ProfileManager from "../../../memory/ProfileManager";
import type { ProfileDimension } from "../../../../types/memory";

export async function addObservation(
  dimension: ProfileDimension,
  observation: string,
): Promise<void> {
  await ProfileManager.addObservation(dimension, observation);
}

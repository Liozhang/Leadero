/**
 * ProfileManager.addObservation — regression tests.
 *
 * Bug history: observations were appended and trimmed with dead code
 * (slice(-10) — unreachable), while normalizeUserModel's
 * sanitizeObservationList keeps the FIRST MAX_OBSERVATIONS items on save.
 * Once a dimension was full, every new observation was silently dropped.
 * The fix prepends newest-first and caps at MAX_OBSERVATIONS so the oldest
 * entry is evicted instead.
 *
 * Persistence is faked by mocking MemoryStore with an in-memory table; the
 * real gatekeeper (sanitize/normalize/cap) runs unmocked, so each test
 * exercises the full addObservation → saveModel → normalizeUserModel →
 * getModel round trip.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock factories are hoisted above the imports, so the backing store
// must be created via vi.hoisted as well.
const store = vi.hoisted(() => {
  const rows: Array<Record<string, any>> = [];
  return { rows };
});

vi.mock("../../../src/core/memory/MemoryStore", () => ({
  default: {
    query: vi.fn(async (q: any) =>
      store.rows.filter((r) => r.tier === q.tier && r.key === q.key)),
    get: vi.fn(async (id: string) =>
      store.rows.find((r) => r.id === id) ?? null),
    update: vi.fn(async (id: string, patch: any) => {
      const row = store.rows.find((r) => r.id === id);
      if (row) Object.assign(row, patch);
    }),
    create: vi.fn(async (data: any) => {
      store.rows.push({ ...data });
    }),
  },
}));

import ProfileManager from "../../../src/core/memory/ProfileManager";
import { MAX_OBSERVATIONS } from "../../../src/core/memory/profile/gatekeeper";
import type { UserModelResult } from "../../../src/types/memory";

const MODEL_ID = "user_model";

function seedModel(
  dimensions: Record<string, { score?: number; summary?: string; observations: string[] }>,
): void {
  store.rows.length = 0;
  store.rows.push({
    id: MODEL_ID,
    soulId: "global",
    tier: "profile",
    key: MODEL_ID,
    content: JSON.stringify({
      dimensions,
      facts: [],
      overall_summary: "",
    }),
  });
}

async function readBack(): Promise<UserModelResult> {
  const m = await ProfileManager.getModel();
  if (!m) throw new Error("user model disappeared from the store");
  return m;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ProfileManager.addObservation", () => {
  it("new observation survives when the dimension is already at the cap", async () => {
    const full = Array.from({ length: MAX_OBSERVATIONS }, (_, i) => `obs-${i + 1}`);
    seedModel({
      research_domain: { score: 4, summary: "s", observations: full },
    });

    await ProfileManager.addObservation("research_domain", "obs-new");

    const obs = (await readBack()).dimensions.research_domain.observations;
    expect(obs).toHaveLength(MAX_OBSERVATIONS); // still capped, not 6
    expect(obs[0]).toBe("obs-new"); // newest first — survived the save-time cap
    expect(obs).not.toContain("obs-5"); // oldest entry (list tail) evicted
    expect(obs.slice(1)).toEqual(full.slice(0, MAX_OBSERVATIONS - 1));
  });

  it("fills a non-full dimension without evicting anything", async () => {
    seedModel({ reading_style: { observations: ["only-one"] } });

    await ProfileManager.addObservation("reading_style", "fresh");

    const obs = (await readBack()).dimensions.reading_style.observations;
    expect(obs).toEqual(["fresh", "only-one"]);
  });

  it("deduplicates post-normalization duplicates as a no-op", async () => {
    seedModel({ tool_preference: { observations: ["A B"] } });

    await ProfileManager.addObservation("tool_preference", "A   B");

    const obs = (await readBack()).dimensions.tool_preference.observations;
    expect(obs).toEqual(["A B"]);
  });

  it("ignores observations that sanitize to nothing", async () => {
    seedModel({ language_style: { observations: [] } });

    await ProfileManager.addObservation("language_style", "   ");

    const obs = (await readBack()).dimensions.language_style.observations;
    expect(obs).toEqual([]);
  });

  it("creates the model on first observation when none is stored", async () => {
    store.rows.length = 0;

    await ProfileManager.addObservation("interaction_style", "first");

    const obs = (await readBack()).dimensions.interaction_style.observations;
    expect(obs).toEqual(["first"]);
  });
});

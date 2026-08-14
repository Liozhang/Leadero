/**
 * createSerialPrefWriter — FIFO-serialized pref persistence.
 *
 * Structured list editors (McpSection, CustomPdfSourcesSection) persist the
 * WHOLE JSON blob on every field change via the async prefsSetDynamic bridge
 * round-trip. Fire-and-forget writes have no ordering guarantee: under rapid
 * typing, an older snapshot can land after a newer one and silently revert
 * the user's edit on next load (stress-audit finding H3). Chaining every
 * write onto one promise queue preserves call order — last write wins by
 * chronology, not by completion race.
 *
 * Usage (module scope, one editor instance per Hub):
 *   const writePref = createSerialPrefWriter();
 *   writePref("mcp.client.servers", JSON.stringify(next));
 */

import { prefsSetDynamic } from "./prefsHelpers";

export function createSerialPrefWriter() {
  let chain: Promise<void> = Promise.resolve();
  return (key: string, value: string): Promise<void> => {
    // Run after the previous write regardless of its outcome — a failed write
    // must not block (nor silently halt) the queue.
    const run = () => prefsSetDynamic(key, value);
    chain = chain.then(run, run);
    return chain;
  };
}

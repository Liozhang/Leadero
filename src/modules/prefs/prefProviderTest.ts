// ==================== Search Provider Connectivity Tests ====================

import providerHealthChecker from "../../core/search/ProviderHealthChecker";
import { PREFIX } from "./prefUtils";

/**
 * Test a single search provider and update UI status indicators.
 * Each provider row in the preferences UI has:
 *   - [statusEl]: shows ✓/✗/⏳
 *   - [messageEl]: shows detail text
 */
export async function testSingleProvider(
  doc: Document,
  providerId: string,
  statusElId: string,
  messageElId: string,
): Promise<void> {
  const statusEl = doc.getElementById(statusElId) as HTMLElement | null;
  const messageEl = doc.getElementById(messageElId) as HTMLElement | null;

  if (statusEl) {
    statusEl.textContent = "\u23F3";
    statusEl.className = "connection-status testing";
  }
  if (messageEl) {
    messageEl.textContent = "";
    messageEl.className = "connection-message";
  }

  const result = await providerHealthChecker.runSingleTest(providerId);

  if (statusEl) {
    statusEl.textContent = result === "ok" ? "\u2713" : "\u2717";
    statusEl.className = `connection-status ${result === "ok" ? "success" : "error"}`;
  }
  if (messageEl) {
    messageEl.textContent = result === "ok" ? "OK" : "Unreachable";
    messageEl.className = `connection-message ${result === "ok" ? "success" : "error"}`;
  }
}

/**
 * Test all providers in a given group (academic / patent / web-search).
 * Updates each provider row's status and the group-level summary.
 */
export async function testAllInGroup(
  doc: Document,
  groupStatusElId: string,
  groupMessageElId: string,
  category: "web" | "academic" | "patent",
  providerRows: Array<{ id: string; statusElId: string; messageElId: string }>,
): Promise<void> {
  const groupStatus = doc.getElementById(groupStatusElId) as HTMLElement | null;
  const groupMessage = doc.getElementById(groupMessageElId) as HTMLElement | null;

  if (groupStatus) { groupStatus.textContent = "\u23F3"; groupStatus.className = "connection-status testing"; }
  if (groupMessage) { groupMessage.textContent = ""; groupMessage.className = "connection-message"; }

  const results = await Promise.allSettled(
    providerRows.map(row => testSingleProvider(doc, row.id, row.statusElId, row.messageElId)),
  );

  const ok = results.filter(r => r.status === "fulfilled").length;
  const total = providerRows.length;

  if (groupStatus) {
    groupStatus.textContent = ok === total ? "\u2713" : ok > 0 ? "\u23F8" : "\u2717";
    groupStatus.className = `connection-status ${ok === total ? "success" : ok > 0 ? "testing" : "error"}`;
  }
  if (groupMessage) {
    groupMessage.textContent = `${ok}/${total}`;
    groupMessage.className = `connection-message ${ok === total ? "success" : "error"}`;
  }
}

/**
 * Bind "Test All" and per-provider test buttons for a search provider group.
 * Called from prefApiKeys.bindApiKeyEvents.
 */
export function bindProviderTestButtons(
  doc: Document,
  category: "web" | "academic" | "patent",
  groupContentEl: HTMLElement,
): void {
  const groupStatusElId = `${PREFIX}-provider-test-status-${category}`;
  const groupMessageElId = `${PREFIX}-provider-test-message-${category}`;

  // Collect all per-provider test buttons within this group
  const providerRows: Array<{ id: string; statusElId: string; messageElId: string }> = [];
  const singleBtns = groupContentEl.querySelectorAll<HTMLButtonElement>("[data-test-provider]");
  for (const btn of singleBtns) {
    const pid = btn.dataset.testProvider!;
    const statusElId = `${PREFIX}-provider-status-${pid}`;
    const messageElId = `${PREFIX}-provider-message-${pid}`;
    providerRows.push({ id: pid, statusElId, messageElId });

    btn.addEventListener("click", () => testSingleProvider(doc, pid, statusElId, messageElId));
  }

  // Bind "Test All" button
  const testAllBtn = groupContentEl.querySelector<HTMLButtonElement>(`[data-test-all="${category}"]`);
  if (testAllBtn) {
    testAllBtn.addEventListener("click", () =>
      testAllInGroup(doc, groupStatusElId, groupMessageElId, category, providerRows),
    );
  }
}

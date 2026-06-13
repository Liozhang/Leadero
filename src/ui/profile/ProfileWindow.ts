/**
 * @deprecated Use ProfileDashboard via UsageWindowBridge instead.
 * Profile UI has been migrated to src/react/components/Usage/ProfileDashboard.tsx
 * as the 'profile' tab in the unified Usage Dashboard.
 */
/**
 * ProfileWindow — User model card UI with SVG radar chart.
 *
 * Instantiated from hooks.ts after window.open(), receives the native window
 * reference and manipulates its DOM directly (same pattern as ChatWindow).
 */

import { DIMENSION_LABELS } from "../../types/memory";
import type { DimensionData, UserModelResult } from "../../types/memory";
import { getString } from "../../utils/locale";
import type { FluentMessageId } from "../../../typings/i10n";

const SVG_NS = "http://www.w3.org/2000/svg";
const RADAR_CX = 150;
const RADAR_CY = 150;
const RADAR_MAX_R = 110;

export class ProfileWindow {
  private win: Window;
  private container: HTMLElement | null = null;

  constructor(win: Window) {
    this.win = win;
  }

  async initialize(): Promise<void> {
    const container = this.win.document.getElementById("leadero-profile-container") as HTMLElement | null;
    if (!container) return;
    this.container = container;

    // Clear loading
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    // Try to load cached model
    await this.loadAndRender();
  }

  private async loadAndRender(): Promise<void> {
    if (!this.container) return;
    try {
      const ProfileManager = (await import("../../core/memory/ProfileManager")).default;
      const model = await ProfileManager.getModel();

      if (model) {
        this.renderModel(model);
      } else {
        this.renderEmptyState();
      }
    } catch {
      this.renderEmptyState();
    }
  }

  // ─── Render full model ──────────────────────────────────────

  private renderModel(model: UserModelResult): void {
    if (!this.container) return;
    this.clearContainer();

    const doc = this.win.document;
    const root = doc.createElement("div");
    root.className = "profile-root";

    // Header
    const header = doc.createElement("div");
    header.className = "profile-header";
    const title = doc.createElement("h1");
    title.textContent = getString("profile-title");
    const actions = doc.createElement("div");
    actions.className = "profile-header-actions";

    const refreshBtn = this.createButton(getString("profile-btn-refresh"), "primary", async () => {
      refreshBtn.disabled = true;
      refreshBtn.textContent = getString("profile-btn-extracting");
      await this.runExtraction();
      // After runExtraction the DOM is fully replaced, button no longer exists
    });
    actions.appendChild(refreshBtn);

    const clearBtn = this.createButton(getString("profile-btn-clear" as any), "danger", () => {
      const confirmed = this.win.confirm(getString("profile-clear-confirm" as any));
      if (!confirmed) return;
      (async () => {
        try {
          const ProfileManager = (await import("../../core/memory/ProfileManager")).default;
          await ProfileManager.clearProfile();
          this.loadAndRender();
        } catch { /* ignore */ }
      })();
    });
    actions.appendChild(clearBtn);

    header.appendChild(title);
    header.appendChild(actions);
    root.appendChild(header);

    // Content
    const content = doc.createElement("div");
    content.className = "profile-content";

    // Left: radar chart
    const left = doc.createElement("div");
    left.className = "profile-left";
    const radarContainer = doc.createElement("div");
    radarContainer.className = "profile-radar-container";
    this.renderRadarChart(radarContainer, model.dimensions);
    left.appendChild(radarContainer);
    content.appendChild(left);

    // Right: details
    const right = doc.createElement("div");
    right.className = "profile-right";

    // Overall summary
    if (model.overall_summary) {
      const summarySection = doc.createElement("div");
      summarySection.className = "profile-section";
      const summaryTitle = doc.createElement("div");
      summaryTitle.className = "profile-section-title";
      summaryTitle.textContent = getString("profile-section-summary");
      summarySection.appendChild(summaryTitle);
      const summaryBody = doc.createElement("div");
      summaryBody.className = "profile-overall";
      summaryBody.textContent = model.overall_summary;
      summarySection.appendChild(summaryBody);
      right.appendChild(summarySection);
    }

    // Dimensions
    const dimSection = doc.createElement("div");
    dimSection.className = "profile-section";
    const dimTitle = doc.createElement("div");
    dimTitle.className = "profile-section-title";
    dimTitle.textContent = getString("profile-section-dimensions");
    dimSection.appendChild(dimTitle);
    for (const [dimId, dimData] of Object.entries(model.dimensions)) {
      dimSection.appendChild(this.renderDimension(dimId, dimData));
    }
    right.appendChild(dimSection);

    // Facts
    if (model.facts.length > 0) {
      const factSection = doc.createElement("div");
      factSection.className = "profile-section";
      const factTitle = doc.createElement("div");
      factTitle.className = "profile-section-title";
      factTitle.textContent = getString("profile-section-facts");
      factSection.appendChild(factTitle);
      const factBody = doc.createElement("div");
      factBody.className = "profile-facts";
      for (const fact of model.facts) {
        const item = doc.createElement("div");
        item.className = "profile-fact-item";
        const keySpan = doc.createElement("span");
        keySpan.className = "profile-fact-key";
        keySpan.textContent = fact.key + ": ";
        item.appendChild(keySpan);
        item.appendChild(doc.createTextNode(fact.value));
        factBody.appendChild(item);
      }
      factSection.appendChild(factBody);
      right.appendChild(factSection);
    }

    content.appendChild(right);
    root.appendChild(content);

    // Status bar
    const status = doc.createElement("div");
    status.className = "profile-status";
    const date = model.extractedAt ? new Date(model.extractedAt).toLocaleString() : "Unknown";
    status.textContent = getString("profile-status-bar", { args: { sessions: model.sessionCount, chunks: model.chunkCount, date } });
    root.appendChild(status);

    this.container.appendChild(root);
  }

  private renderDimension(dimId: string, data: DimensionData): HTMLElement {
    const doc = this.win.document;
    const el = doc.createElement("div");
    el.className = "profile-dimension";

    const header = doc.createElement("div");
    header.className = "profile-dim-header";

    const name = doc.createElement("span");
    name.className = "profile-dim-name";
    name.textContent = getString((DIMENSION_LABELS[dimId] || dimId) as FluentMessageId);

    const scoreWrap = doc.createElement("span");
    const scoreText = doc.createElement("span");
    scoreText.className = "profile-dim-score";
    scoreText.textContent = data.score + "/5";
    const scoreBar = doc.createElement("span");
    scoreBar.className = "profile-score-bar";
    const scoreFill = doc.createElement("span");
    scoreFill.className = "profile-score-fill";
    scoreFill.style.width = (data.score * 20) + "%";
    scoreBar.appendChild(scoreFill);
    scoreWrap.appendChild(scoreText);
    scoreWrap.appendChild(scoreBar);

    header.appendChild(name);
    header.appendChild(scoreWrap);
    el.appendChild(header);

    if (data.summary) {
      const summary = doc.createElement("div");
      summary.className = "profile-dim-summary";
      summary.textContent = data.summary;
      el.appendChild(summary);
    }

    return el;
  }

  // ─── Empty state ────────────────────────────────────────────

  private renderEmptyState(): void {
    if (!this.container) return;
    this.clearContainer();

    const doc = this.win.document;
    const root = doc.createElement("div");
    root.className = "profile-root";

    const header = doc.createElement("div");
    header.className = "profile-header";
    const title = doc.createElement("h1");
    title.textContent = getString("profile-title");
    const actions = doc.createElement("div");
    actions.className = "profile-header-actions";
    header.appendChild(title);
    header.appendChild(actions);
    root.appendChild(header);

    const empty = doc.createElement("div");
    empty.className = "profile-empty";

    const icon = doc.createElement("div");
    icon.style.fontSize = "40px";
    icon.style.marginBottom = "8px";
    icon.textContent = "\u{1F3AF}";
    empty.appendChild(icon);

    const desc = doc.createElement("p");
    desc.textContent = getString("profile-empty-desc");
    empty.appendChild(desc);

    const hint = doc.createElement("p");
    hint.textContent = getString("profile-empty-hint");
    empty.appendChild(hint);

    const extractBtn = this.createButton(getString("profile-btn-extract"), "primary", async () => {
      extractBtn.disabled = true;
      extractBtn.textContent = getString("profile-btn-extracting");
      await this.runExtraction();
    });
    empty.appendChild(extractBtn);

    root.appendChild(empty);
    this.container.appendChild(root);
  }

  // ─── Extraction with progress ──────────────────────────────────

  private async runExtraction(): Promise<void> {
    if (!this.container) return;
    this.clearContainer();

    const doc = this.win.document;

    // Show phase label instead of progress bar (no chunk-level feedback available)
    const progress = doc.createElement("div");
    progress.className = "profile-progress";

    const label = doc.createElement("p");
    label.className = "profile-phase-label";
    label.textContent = getString("profile-phase-scanning");
    progress.appendChild(label);

    this.container.appendChild(progress);

    // Guard against closed window in async callback
    const checkAlive = (): boolean => {
      try { return !this.win.closed; } catch { return false; }
    };

    // Simple abort signal (AbortController may not exist in XUL context)
    const abortSignal = { aborted: false };
    const onWindowClose = () => { abortSignal.aborted = true; };
    this.win.addEventListener("beforeunload", onWindowClose);
    this.win.addEventListener("unload", onWindowClose);

    // Simulate phase transitions with timers (buildFromAllSessions is atomic)
    let phaseTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (checkAlive()) label.textContent = getString("profile-phase-analyzing");
    }, 2000);
    const phaseTimer2 = setTimeout(() => {
      if (checkAlive()) label.textContent = getString("profile-phase-generating");
    }, 5000);

    const cleanup = () => {
      if (phaseTimer) { clearTimeout(phaseTimer); phaseTimer = null; }
      clearTimeout(phaseTimer2);
      abortSignal.aborted = true;
      try {
        this.win.removeEventListener("beforeunload", onWindowClose);
        this.win.removeEventListener("unload", onWindowClose);
      } catch { /* window may already be closed */ }
    };

    try {
      const ProfileManager = (await import("../../core/memory/ProfileManager")).default;
      const result = await ProfileManager.buildFromAllSessions(abortSignal as AbortSignal);

      cleanup();
      if (!checkAlive()) return;
      this.renderModel(result);
    } catch (e: any) {
      cleanup();
      if (!checkAlive()) return;

      // If aborted due to window close, don't render error
      if (e.name === "AbortError") return;

      this.clearContainer();

      const errorEl = doc.createElement("div");
      errorEl.className = "profile-error";
      errorEl.textContent = getString("profile-extraction-failed", { args: { error: e.message || "Unknown error" } });
      this.container.appendChild(errorEl);
    }
  }

  // ─── SVG Radar Chart ──────────────────────────────────────────

  private renderRadarChart(container: HTMLElement, dimensions: Record<string, DimensionData>): void {
    const doc = this.win.document;
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", "320");
    svg.setAttribute("height", "320");
    svg.setAttribute("viewBox", "0 0 320 320");

    // Read CSS variables for radar colors (fallback to defaults)
    const cs = this.win.getComputedStyle(this.container);
    const gridColor = cs.getPropertyValue("--radar-grid").trim() || "#e5e7eb";
    const dataFill = cs.getPropertyValue("--radar-data-fill").trim() || "rgba(46, 168, 229, 0.15)";
    const dataStroke = cs.getPropertyValue("--radar-data-stroke").trim() || "#2ea8e5";
    const labelColor = cs.getPropertyValue("--radar-label").trim() || "#374151";

    const dims = Object.keys(dimensions);
    const n = dims.length;
    const step = (2 * Math.PI) / n;

    // Background grid (3 layers)
    for (const level of [0.33, 0.66, 1.0]) {
      const polygon = doc.createElementNS(SVG_NS, "polygon");
      const points: string[] = [];
      for (let i = 0; i < n; i++) {
        const a = i * step - Math.PI / 2;
        points.push(
          `${RADAR_CX + RADAR_MAX_R * level * Math.cos(a)},${RADAR_CY + RADAR_MAX_R * level * Math.sin(a)}`
        );
      }
      polygon.setAttribute("points", points.join(" "));
      polygon.setAttribute("fill", "none");
      polygon.setAttribute("stroke", gridColor);
      svg.appendChild(polygon);
    }

    // Axis lines
    for (let i = 0; i < n; i++) {
      const a = i * step - Math.PI / 2;
      const line = doc.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", String(RADAR_CX));
      line.setAttribute("y1", String(RADAR_CY));
      line.setAttribute("x2", String(RADAR_CX + RADAR_MAX_R * Math.cos(a)));
      line.setAttribute("y2", String(RADAR_CY + RADAR_MAX_R * Math.sin(a)));
      line.setAttribute("stroke", gridColor);
      svg.appendChild(line);
    }

    // Data polygon
    const dataPoly = doc.createElementNS(SVG_NS, "polygon");
    const dataPoints: string[] = [];
    for (let i = 0; i < n; i++) {
      const a = i * step - Math.PI / 2;
      const score = dimensions[dims[i]].score || 0;
      const r = (score / 5) * RADAR_MAX_R;
      dataPoints.push(
        `${RADAR_CX + r * Math.cos(a)},${RADAR_CY + r * Math.sin(a)}`
      );
    }
    dataPoly.setAttribute("points", dataPoints.join(" "));
    dataPoly.setAttribute("fill", dataFill);
    dataPoly.setAttribute("stroke", dataStroke);
    dataPoly.setAttribute("stroke-width", "2");
    svg.appendChild(dataPoly);

    // Data points (dots on vertices)
    for (let i = 0; i < n; i++) {
      const a = i * step - Math.PI / 2;
      const score = dimensions[dims[i]].score || 0;
      const r = (score / 5) * RADAR_MAX_R;
      const circle = doc.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", String(RADAR_CX + r * Math.cos(a)));
      circle.setAttribute("cy", String(RADAR_CY + r * Math.sin(a)));
      circle.setAttribute("r", "3");
      circle.setAttribute("fill", dataStroke);
      svg.appendChild(circle);
    }

    // Labels
    for (let i = 0; i < n; i++) {
      const a = i * step - Math.PI / 2;
      const text = doc.createElementNS(SVG_NS, "text");
      const labelR = RADAR_MAX_R + 22;
      const x = RADAR_CX + labelR * Math.cos(a);
      const y = RADAR_CY + labelR * Math.sin(a);
      text.setAttribute("x", String(x));
      text.setAttribute("y", String(y));
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("dominant-baseline", "middle");
      text.setAttribute("font-size", "11");
      text.setAttribute("fill", labelColor);
      text.textContent = getString((DIMENSION_LABELS[dims[i]] || dims[i]) as FluentMessageId);
      svg.appendChild(text);
    }

    container.appendChild(svg);
  }

  // ─── Helpers ──────────────────────────────────────────────────

  private clearContainer(): void {
    if (!this.container) return;
    while (this.container.firstChild) {
      this.container.removeChild(this.container.firstChild);
    }
  }

  private createButton(text: string, className: string, onClick: () => void): HTMLButtonElement {
    const btn = this.win.document.createElement("button");
    btn.className = "profile-btn" + (className ? " " + className : "");
    btn.textContent = text;
    btn.addEventListener("click", onClick);
    return btn;
  }
}

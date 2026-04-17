/**
 * SidebarController — sidebar rendering and interaction
 * extracted from ChatWindow.
 *
 * Manages:
 * - Session list rendering in sidebar
 * - Soul selector
 * - Skill and prompt template selectors
 * - Custom instructions panel
 * - Dropdown toggling
 */

import SoulManager from "../../core/soul/SoulManager";
import SkillManager from "../../core/skill/SkillManager";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import Icons, { IconName } from "../../utils/icons";
import { escapeHtml, formatTime } from "./utils";
import type { ChatWindowContext } from "./ChatWindowContext";
import type { SessionSearchResult } from "../../types/chat";

export class SidebarController {
  private ctx: ChatWindowContext;
  private sidebarVisible = false;

  constructor(ctx: ChatWindowContext) {
    this.ctx = ctx;
  }

  get isSidebarVisible(): boolean {
    return this.sidebarVisible;
  }

  // ── Sidebar Toggle ────────────────────────────────────────────

  toggleSidebar(): void {
    this.sidebarVisible = !this.sidebarVisible;
    const sidebar = this.ctx.container?.querySelector(".chat-sidebar") as HTMLElement;
    if (sidebar) {
      sidebar.classList.toggle("visible", this.sidebarVisible);
    }
  }

  // ── Session List Rendering ────────────────────────────────────

  renderSidebarSessions(filter: string = ""): void {
    const container = this.ctx.container?.querySelector(".sidebar-sessions");
    if (!container) return;

    const filteredSessions = filter
      ? this.ctx.sessions.filter((s) =>
          s.title.toLowerCase().includes(filter.toLowerCase())
        )
      : this.ctx.sessions;

    const htmlString = filteredSessions
      .map(
        (session) => `
      <div class="session-item ${session.id === this.ctx.sessionId ? "active" : ""}"
           data-session-id="${session.id}">
        <div class="session-icon">${session.pinned ? Icons.get(IconName.Pin, { size: 12 }) : Icons.get(IconName.Message, { size: 12 })}</div>
        <div class="session-info">
          <div class="session-title">${escapeHtml(session.title)}</div>
          <div class="session-time">${formatTime(session.updatedAt)}</div>
        </div>
        <div class="session-count">${session.messageCount}</div>
        <div class="session-actions">
          <div class="session-action-btn pin-btn" title="${session.pinned ? "Unpin" : "Pin"}">
            ${Icons.get(IconName.Pin, { size: 11 })}
          </div>
          ${session.id === this.ctx.sessionId ? `
            <div class="session-action-btn clear-btn" title="Clear chat">
              ${Icons.get(IconName.Trash, { size: 11 })}
            </div>
          ` : ""}
          <div class="session-action-btn delete-btn" title="Delete">
            ${Icons.get(IconName.Trash, { size: 11 })}
          </div>
        </div>
      </div>
    `
      )
      .join("");

    const doc = this.ctx.iframeDoc || container.ownerDocument;
    if (!doc || !doc.defaultView) return;

    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const parser = new doc.defaultView.DOMParser();
    const parsedDoc = parser.parseFromString(`<div>${htmlString}</div>`, "text/html");
    const sourceDiv = parsedDoc.body.firstChild as HTMLElement;
    if (sourceDiv) {
      const children = Array.from(sourceDiv.childNodes);
      for (const child of children) {
        const imported = doc.importNode(child, true);
        container.appendChild(imported);
      }
    }
  }

  filterSessions(query: string): void {
    this.renderSidebarSessions(query);
  }

  /** Render search results with message snippets (replaces normal session list). */
  renderSearchResults(results: SessionSearchResult[], query: string): void {
    const container = this.ctx.container?.querySelector(".sidebar-sessions");
    if (!container) return;

    const doc = this.ctx.iframeDoc || container.ownerDocument;
    if (!doc || !doc.defaultView) return;

    // Clear container safely (XUL)
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    if (results.length === 0) {
      const div = doc.createElement("div");
      div.className = "session-search-empty";
      div.textContent = `No results for "${query}"`;
      container.appendChild(div);
      return;
    }

    const htmlString = results
      .map(
        (r) => `
      <div class="session-item ${r.session.id === this.ctx.sessionId ? "active" : ""}"
           data-session-id="${r.session.id}">
        <div class="session-icon">${Icons.get(IconName.Search, { size: 12 })}</div>
        <div class="session-info">
          <div class="session-title">${this.highlightMatch(escapeHtml(r.session.title), query)}</div>
          <div class="session-search-snippet">${escapeHtml(r.matchSnippet)}</div>
          <div class="session-time">${formatTime(r.matchTimestamp)}</div>
        </div>
        <div class="session-count">${r.session.messageCount}</div>
      </div>
    `
      )
      .join("");

    const parser = new doc.defaultView.DOMParser();
    const parsedDoc = parser.parseFromString(`<div>${htmlString}</div>`, "text/html");
    const sourceDiv = parsedDoc.body.firstChild as HTMLElement;
    if (sourceDiv) {
      const children = Array.from(sourceDiv.childNodes);
      for (const child of children) {
        const imported = doc.importNode(child, true);
        container.appendChild(imported);
      }
    }
  }

  /** Highlight matched text in a string with <mark> tags. */
  highlightMatch(text: string, query: string): string {
    if (!query) return text;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return text.replace(new RegExp(`(${escaped})`, "gi"), "<mark>$1</mark>");
  }

  /** Restore normal session list (clear search state). */
  clearSearch(): void {
    this.renderSidebarSessions();
  }

  startEditSessionTitle(sessionId: string, titleEl: HTMLElement): void {
    const session = this.ctx.sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const doc = this.ctx.iframeDoc || this.ctx.nativeWindow?.document;
    if (!doc) return;

    const input = doc.createElement("input");
    input.type = "text";
    input.className = "session-title-input";
    input.value = session.title;

    const save = async () => {
      const newTitle = input.value.trim();
      if (newTitle && newTitle !== session.title) {
        await chatHistoryStore.updateSessionTitle(sessionId, newTitle);
        session.title = newTitle;
      }
      const span = doc.createElement("div");
      span.className = "session-title";
      span.textContent = newTitle || session.title;
      input.replaceWith(span);
      if (sessionId === this.ctx.sessionId) {
        this.ctx.updateTitle(newTitle || session.title);
      }
    };

    input.addEventListener("blur", save);
    input.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      } else if (e.key === "Escape") {
        const span = doc.createElement("div");
        span.className = "session-title";
        span.textContent = session.title;
        input.replaceWith(span);
      }
    });

    titleEl.replaceWith(input);
    input.focus();
    input.select();
  }

  updateActiveSessionInSidebar(): void {
    const sessionItems = this.ctx.container?.querySelectorAll(".session-item");
    sessionItems?.forEach((item: Element) => {
      const isActive = item.getAttribute("data-session-id") === this.ctx.sessionId;
      item.classList.toggle("active", isActive);
    });
  }

  // ── Soul Selector ─────────────────────────────────────────────

  updateSoulSelector(soulSelect: HTMLElement | null): void {
    if (!soulSelect) return;

    const souls = SoulManager.listSouls();
    const optionsContainer = soulSelect.querySelector(".custom-select-options") as HTMLElement;
    if (!optionsContainer) return;
    while (optionsContainer.firstChild) {
      optionsContainer.removeChild(optionsContainer.firstChild);
    }

    const doc = this.ctx.iframeDoc || soulSelect.ownerDocument || document;
    for (const soul of souls) {
      const option = doc.createElement("div");
      option.className = "custom-select-option";
      option.setAttribute("data-value", soul.id);
      option.textContent = soul.name;
      if (soul.id === this.ctx.soulId) {
        option.style.fontWeight = "600";
      }
      option.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        this.ctx.switchSoul(soul.id);
        this.closeAllDropdowns();
      });
      optionsContainer.appendChild(option);
    }

    const activeSoul = souls.find((s) => s.id === this.ctx.soulId);
    const textEl = soulSelect.querySelector(".custom-select-text") as HTMLElement;
    if (textEl) textEl.textContent = activeSoul?.name || "Soul";
  }

  // ── Skill Selector ────────────────────────────────────────────

  updateSkillSelector(): void {
    const selectEl = this.ctx.container?.querySelector("#leadero-skill-select") as HTMLElement;
    if (!selectEl) return;

    const skills = SkillManager.listSkills().sort((a, b) => {
      if (a.isPreset !== b.isPreset) return a.isPreset ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
    const optionsContainer = selectEl.querySelector(".custom-select-options") as HTMLElement;
    if (!optionsContainer) return;
    while (optionsContainer.firstChild) {
      optionsContainer.removeChild(optionsContainer.firstChild);
    }

    const doc = this.ctx.iframeDoc || selectEl.ownerDocument || document;

    const grouped = new Map<string, typeof skills>();
    for (const skill of skills) {
      const cat = skill.category || "other";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat)!.push(skill);
    }

    for (const [category, categorySkills] of grouped) {
      const header = doc.createElement("div");
      header.className = "custom-select-option skill-category-header";
      header.textContent = category;
      header.style.fontWeight = "600";
      header.style.fontSize = "11px";
      header.style.color = "var(--chat-fg-muted, #999)";
      header.style.textTransform = "uppercase";
      header.style.cursor = "default";
      header.style.pointerEvents = "none";
      optionsContainer.appendChild(header);

      for (const skill of categorySkills) {
        const option = doc.createElement("div");
        option.className = "custom-select-option";
        option.setAttribute("data-value", skill.id);
        option.textContent = skill.name;
        option.title = skill.description || "";
        option.addEventListener("click", (e: Event) => {
          e.stopPropagation();
          if (this.ctx.inputElement && skill.description) {
            this.ctx.inputElement.value = skill.description;
            this.ctx.inputElement.focus();
            this.ctx.inputElement.style.height = "auto";
            this.ctx.inputElement.style.height = Math.min(this.ctx.inputElement.scrollHeight, 120) + "px";
          }
          this.closeAllDropdowns();
        });
        optionsContainer.appendChild(option);
      }
    }

    const textEl = selectEl.querySelector(".custom-select-text") as HTMLElement;
    if (textEl) textEl.textContent = `Skills (${skills.length})`;
  }

  // ── Prompt Selector ───────────────────────────────────────────

  updatePromptSelector(): void {
    const selectEl = this.ctx.container?.querySelector("#leadero-prompt-select") as HTMLElement;
    if (!selectEl) return;

    const templates = promptTemplateManager.listTemplates().sort((a, b) => {
      if (a.source !== b.source) return a.source === "builtin" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    const optionsContainer = selectEl.querySelector(".custom-select-options") as HTMLElement;
    if (!optionsContainer) return;
    while (optionsContainer.firstChild) {
      optionsContainer.removeChild(optionsContainer.firstChild);
    }

    const doc = this.ctx.iframeDoc || selectEl.ownerDocument || document;

    // "None" option
    const noneOption = doc.createElement("div");
    noneOption.className = "custom-select-option";
    noneOption.setAttribute("data-value", "");
    noneOption.textContent = "(none)";
    noneOption.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      // Note: customInstructions is on ChatWindow, accessed via ctx
      (this.ctx as any).customInstructions = "";
      const instructionsInput = this.ctx.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
      if (instructionsInput) instructionsInput.value = "";
      chatHistoryStore.updateSessionContext(this.ctx.sessionId, { customInstructions: undefined });
      this.closeAllDropdowns();
    });
    optionsContainer.appendChild(noneOption);

    const grouped = new Map<string, typeof templates>();
    for (const tpl of templates) {
      const cat = tpl.category || "general";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat)!.push(tpl);
    }

    for (const [category, categoryTemplates] of grouped) {
      const header = doc.createElement("div");
      header.className = "custom-select-option skill-category-header";
      header.textContent = category;
      header.style.fontWeight = "600";
      header.style.fontSize = "11px";
      header.style.color = "var(--chat-fg-muted, #999)";
      header.style.textTransform = "uppercase";
      header.style.cursor = "default";
      header.style.pointerEvents = "none";
      optionsContainer.appendChild(header);

      for (const tpl of categoryTemplates) {
        const option = doc.createElement("div");
        option.className = "custom-select-option";
        option.setAttribute("data-value", tpl.id);
        option.textContent = tpl.name;
        option.title = tpl.description || "";
        option.addEventListener("click", (e: Event) => {
          e.stopPropagation();
          (this.ctx as any).customInstructions = tpl.content;
          const instructionsInput = this.ctx.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
          if (instructionsInput) instructionsInput.value = tpl.content;
          chatHistoryStore.updateSessionContext(this.ctx.sessionId, { customInstructions: tpl.content });
          const textSpan = selectEl.querySelector(".custom-select-text") as HTMLElement;
          if (textSpan) textSpan.textContent = tpl.name;
          this.closeAllDropdowns();
        });
        optionsContainer.appendChild(option);
      }
    }

    const textEl = selectEl.querySelector(".custom-select-text") as HTMLElement;
    if (textEl) textEl.textContent = `Prompts (${templates.length})`;
  }

  // ── Prompt Panel ──────────────────────────────────────────────

  togglePromptPanel(): void {
    const panel = this.ctx.container?.querySelector(".chat-prompt-panel") as HTMLElement;
    if (!panel) return;
    const isVisible = panel.style.display !== "none";
    panel.style.display = isVisible ? "none" : "flex";

    const btn = this.ctx.container?.querySelector(".prompt-toggle-btn");
    btn?.classList.toggle("active", !isVisible);

    if (!isVisible) {
      this.loadCustomInstructions();
    }
  }

  loadCustomInstructions(): void {
    const input = this.ctx.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
    if (input) {
      input.value = (this.ctx as any).customInstructions || "";
    }
  }

  // ── Dropdown Helpers ──────────────────────────────────────────

  toggleDropdown(selectEl: HTMLElement): void {
    const isOpen = selectEl.classList.contains("open");
    this.closeAllDropdowns();
    if (!isOpen) {
      selectEl.classList.add("open");
    }
  }

  closeAllDropdowns(): void {
    this.ctx.container?.querySelectorAll(".custom-select.open").forEach((el: Element) => {
      el.classList.remove("open");
    });
  }
}

export default SidebarController;

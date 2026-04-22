/**
 * EventBinder — binds all DOM event listeners for ChatWindow
 * Extracted from ChatWindow.bindEvents().
 *
 * Receives the ChatWindow instance via constructor and accesses
 * its properties/methods directly (same as original code).
 */

import AgentEngine from "../../core/agent/AgentEngine";
import ResearchOrchestrator from "../../core/research/ResearchOrchestrator";
import toastManager from "../../ui/notification/ToastManager";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import { jumpToCitation } from "../../utils/citationJump";
import { getString } from "../../utils/locale";
import { setPrefDynamic } from "../../utils/prefs";

export class EventBinder {
  constructor(private cw: any) {}

  /** Tracked listeners for cleanup: [element, eventType, handler] */
  private tracked: Array<{ el: EventTarget; type: string; handler: any }> = [];

  /** Register a listener for later cleanup */
  private on(el: EventTarget | null | undefined, type: string, handler: any): void {
    if (!el) return;
    el.addEventListener(type, handler);
    this.tracked.push({ el, type, handler });
  }

  /** Remove all tracked listeners (call in destroy) */
  unbindAll(): void {
    for (const { el, type, handler } of this.tracked) {
      try { el.removeEventListener(type, handler); } catch { /* already GC'd */ }
    }
    this.tracked.length = 0;
  }

  bindAll(): void {
    const cw = this.cw;
    if (!cw.container) return;

    // Send/Stop button (unified handler)
    const handleSendOrStop = () => {
      const action = cw.sendButton?.getAttribute("data-action");
      if (action === "stop") {
        cw.userCancelled = true;
        AgentEngine.cancelStream();
        if (cw.researchState?.phase === "executing") {
          ResearchOrchestrator.getInstance().cancel();
        } else {
          cw.updateState("idle");
        }
      } else if (cw.inputElement) {
        const pendingImages = cw.inputController.getPendingImages();
        const attachments = pendingImages.length > 0
          ? pendingImages.map((img: any) => ({ type: "image" as const, content: img.dataUrl, name: img.name }))
          : undefined;
        cw.sendMessage(cw.inputElement.value, { attachments });
        cw.clearPendingImages();
      }
    };
    cw.boundHandlers.set(".send-btn", handleSendOrStop);
    if (!cw.sendButton) {
      // sendButton not found - will be checked at runtime
    } else {
      this.on(cw.sendButton, "click", handleSendOrStop as EventListener);
    }

    // Attachment button - attach Zotero item
    const attachBtn = cw.container.querySelector(".attachment-btn");
    const handleAttach = () => {
      cw.attachSelectedItem();
    };
    cw.boundHandlers.set(".attachment-btn", handleAttach);
    this.on(attachBtn, "click", handleAttach as EventListener);

    // Image paste on textarea
    if (cw.inputElement) {
      this.on(cw.inputElement, "paste", (e: Event) => {
        const files = (e as ClipboardEvent).clipboardData?.files;
        if (!files?.length) return;
        for (const file of files) {
          if (file.type.startsWith("image/")) {
            e.preventDefault();
            cw.addImageFromFile(file);
          }
        }
      });

      // Image drop on textarea
      this.on(cw.inputElement, "drop", (e: Event) => {
        const files = (e as DragEvent).dataTransfer?.files;
        if (!files?.length) return;
        for (const file of files) {
          if (file.type.startsWith("image/")) {
            e.preventDefault();
            cw.addImageFromFile(file);
          }
        }
      });
    }

    // Mode selector (chat / agent)
    const modeSelector = cw.container.querySelector(".mode-selector");
    this.on(modeSelector, "click", (e: Event) => {
      const target = (e.target as HTMLElement).closest(".mode-btn");
      if (!target) return;
      const mode = target.getAttribute("data-mode") as "chat" | "agent";
      if (!mode) return;
      cw.chatMode = mode;
      modeSelector!.querySelectorAll(".mode-btn").forEach((btn: Element) => {
        btn.classList.toggle("active", btn === target);
      });
      cw.updateStatusBar();
    });

    // Input: Enter to send, Shift+Enter for newline, Up/Down for history
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSendOrStop();
        return;
      }
      if (e.key === "ArrowUp" && cw.inputElement) {
        const beforeCursor = cw.inputElement.value.substring(0, cw.inputElement.selectionStart);
        if (beforeCursor.indexOf("\n") === -1) {
          e.preventDefault();
          cw.navigateInputHistory("up");
        }
        return;
      }
      if (e.key === "ArrowDown" && cw.inputElement) {
        const afterCursor = cw.inputElement.value.substring(cw.inputElement.selectionEnd);
        if (afterCursor.indexOf("\n") === -1) {
          e.preventDefault();
          cw.navigateInputHistory("down");
        }
        return;
      }
    };
    cw.boundHandlers.set("textarea", handleKeyDown);
    this.on(cw.inputElement, "keydown", handleKeyDown);

    // Textarea auto-resize
    const handleTextareaInput = () => {
      if (cw.inputElement) {
        cw.inputElement.style.height = "auto";
        cw.inputElement.style.height =
          Math.min(cw.inputElement.scrollHeight, 120) + "px";
      }
    };
    cw.boundHandlers.set("textarea-resize", handleTextareaInput);
    this.on(cw.inputElement, "input", handleTextareaInput);

    // Soul select dropdown toggle
    const soulDropdown = cw.container?.querySelector("#leadero-soul-select") as HTMLElement;
    if (soulDropdown) {
      const soulTrigger = soulDropdown.querySelector(".custom-select-trigger") as HTMLElement;
      const handleSoulToggle = (e: Event) => {
        e.stopPropagation();
        cw.toggleDropdown(soulDropdown);
      };
      cw.boundHandlers.set("#leadero-soul-select", handleSoulToggle);
      this.on(soulTrigger, "click", handleSoulToggle);
    }

    // Titlebar buttons
    const titlebarButtons = cw.container.querySelectorAll(".titlebar-btn");
    titlebarButtons.forEach((btn: Element) => {
      const action = btn.getAttribute("data-action");
      if (action) {
        const handler = () => {
          switch (action) {
            case "export":
              cw.showExportDialog();
              break;
            case "minimize":
              cw.minimize();
              break;
            case "maximize":
              cw.maximize();
              break;
            case "close":
              cw.close();
              break;
          }
        };
        cw.boundHandlers.set(`.titlebar-btn[data-action="${action}"]`, handler);
        this.on(btn, "click", handler as EventListener);
      }
    });

    // Sidebar toggle button
    this.on(cw.sidebarToggle, "click", () => {
      cw.toggleSidebar();
    });

    // Close sidebar when clicking in chat area
    const chatArea = cw.container.querySelector(".chat-area");
    this.on(chatArea, "click", (e: Event) => {
      if (cw.sidebarController.isSidebarVisible) {
        const target = e.target as HTMLElement;
        if (!target.closest(".sidebar-toggle-btn")) {
          cw.sidebarController.toggleSidebar();
        }
      }
    });

    // Sidebar: Export button
    const exportBtn = cw.container.querySelector(".sidebar-btn[data-action='export']");
    if (exportBtn) {
      const handler = () => cw.showExportDialog();
      cw.boundHandlers.set(".sidebar-btn[data-action='export']", handler);
      this.on(exportBtn, "click", handler as EventListener);
    }

    // Sidebar: Import button
    const importBtn = cw.container.querySelector(".sidebar-btn[data-action='import']");
    if (importBtn) {
      const handler = () => cw.importHistory();
      cw.boundHandlers.set(".sidebar-btn[data-action='import']", handler);
      this.on(importBtn, "click", handler as EventListener);
    }

    // Sidebar: New session button
    const newSessionBtn = cw.container.querySelector(".new-session-btn");
    if (newSessionBtn) {
      const handler = () => cw.createNewSession();
      cw.boundHandlers.set(".new-session-btn", handler);
      this.on(newSessionBtn, "click", handler as EventListener);
    }

    // Sidebar: Session actions (delegation) - click, delete, pin, title edit
    const sessionsContainer = cw.container.querySelector(".sidebar-sessions");
    this.on(sessionsContainer, "click", (e: Event) => {
      const target = e.target as HTMLElement;

      // Delete button
      const deleteBtn = target.closest(".session-action-btn.delete-btn") as HTMLElement;
      if (deleteBtn) {
        e.stopPropagation();
        const sessionItem = deleteBtn.closest(".session-item") as HTMLElement;
        const sid = sessionItem?.dataset.sessionId;
        if (sid) cw.deleteSession(sid);
        return;
      }

      // Pin button
      const pinBtn = target.closest(".session-action-btn.pin-btn") as HTMLElement;
      if (pinBtn) {
        e.stopPropagation();
        const sessionItem = pinBtn.closest(".session-item") as HTMLElement;
        const sid = sessionItem?.dataset.sessionId;
        if (sid) cw.toggleSessionPin(sid);
        return;
      }

      // Clear button (clear messages, keep session)
      const clearBtn = target.closest(".session-action-btn.clear-btn") as HTMLElement;
      if (clearBtn) {
        e.stopPropagation();
        cw.clearMessages();
        return;
      }

      // Session click (load session)
      const sessionItem = target.closest(".session-item") as HTMLElement;
      if (sessionItem) {
        const sessionId = sessionItem.dataset.sessionId;
        if (sessionId) {
          cw.loadSession(sessionId);
          if (cw.sidebarController.isSidebarVisible) {
            cw.sidebarController.toggleSidebar();
          }
        }
      }
    });

    // Sidebar: Jump to session by ID
    const jumpInput = cw.container?.querySelector(".sidebar-jump-input") as HTMLInputElement;
    this.on(jumpInput, "keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const sessionId = jumpInput!.value.trim();
        jumpInput!.value = "";
        if (sessionId) {
          cw.loadSession(sessionId).then(() => {
            if (cw.sidebarController.isSidebarVisible) {
              cw.sidebarController.toggleSidebar();
            }
          }).catch(() => {
            toastManager.warning("Session not found: " + sessionId);
          });
        }
      }
    });

    // Sidebar: Session title double-click to edit
    this.on(sessionsContainer, "dblclick", (e: Event) => {
      const target = e.target as HTMLElement;
      if (target.classList.contains("session-title")) {
        const sessionItem = target.closest(".session-item") as HTMLElement;
        const sid = sessionItem?.dataset.sessionId;
        if (sid) cw.startEditSessionTitle(sid, target as HTMLElement);
      }
    });

    // Sidebar: Search input — debounced global search
    let searchTimer: ReturnType<typeof setTimeout> | null = null;
    this.on(cw.searchInput, "input", (e: Event) => {
      const query = (e.target as HTMLInputElement).value.trim();
      if (searchTimer) {
        globalThis.clearTimeout(searchTimer);
        searchTimer = null;
      }
      if (!query) {
        cw.sidebarController.clearSearch();
        return;
      }
      searchTimer = globalThis.setTimeout(() => {
        cw.executeGlobalSearch(query);
      }, 300);
    });

    // Quick skill cards in empty state
    this.on(cw.messagesContainer, "click", (e: Event) => {
      const quickSkillCard = (e.target as HTMLElement).closest(".quick-skill-card") as HTMLElement;
      if (quickSkillCard) {
        const prompt = quickSkillCard.dataset.prompt;
        if (prompt && cw.inputElement) {
          cw.inputElement.value = prompt;
          cw.sendMessage(prompt);
        }
        return;
      }
    });

    // Research clarification input persistence (VirtualList compatible)
    // Research clarification input persistence (VirtualList compatible)
    this.on(cw.messagesContainer, "input", (e: Event) => {
      const input = e.target as HTMLInputElement;
      const qid = input.getAttribute("data-qid");
      if (qid && cw.researchState) {
        cw.researchState.userAnswers.set(qid, input.value);
      }
    });

    // Message actions (delegation)
    this.on(cw.messagesContainer, "click", (e: Event) => {
      const target = e.target as HTMLElement;

      // Handle thinking/tools section toggle (outside .action-btn)
      const ttSection = target.closest(".thinking-tools-section") as HTMLElement;
      if (ttSection && !target.closest(".action-btn")) {
        ttSection.classList.toggle("expanded");
        return;
      }

      // Handle citation link clicks
      const citationLink = target.closest(".citation-link") as HTMLElement;
      if (citationLink) {
        e.preventDefault();
        e.stopPropagation();

        const messageContent = citationLink.closest(".message-content") as HTMLElement;
        const surroundingText = messageContent?.textContent?.slice(0, 200) || "";

        if (citationLink.classList.contains("citation-author-year")) {
          const author = citationLink.getAttribute("data-author") || "";
          const year = citationLink.getAttribute("data-year") || "";
          if (author && year) {
            jumpToCitation({ author, year, searchText: surroundingText })
              .then((ok: boolean) => {
                if (!ok) {
                  toastManager.error(getString("citation-not-found"));
                }
              })
              .catch(() => {
                toastManager.error(getString("citation-not-found"));
              });
          }
        } else {
          const itemId = parseInt(citationLink.getAttribute("data-item-id") || "", 10);
          if (itemId) {
            jumpToCitation({ itemId, searchText: surroundingText })
              .then((ok: boolean) => {
                if (!ok) {
                  toastManager.error(getString("citation-not-found"));
                }
              })
              .catch(() => {
                toastManager.error(getString("citation-not-found"));
              });
          }
        }
        return;
      }

      const actionBtn = target.closest(".action-btn") as HTMLElement;
      if (actionBtn) {
        const action = actionBtn.getAttribute("data-action");
        const messageEl = target.closest(".chat-message") as HTMLElement;
        const messageId = messageEl?.dataset.messageId;

        if (action && messageId) {
          e.preventDefault();
          e.stopPropagation();

          switch (action) {
            case "copy":
              cw.copyMessage(messageId);
              break;
            case "quote":
              cw.quoteMessage(messageId);
              break;
            case "edit":
              cw.startEditMessage(messageId);
              break;
            case "regenerate":
              cw.regenerateMessage(messageId);
              break;
            case "saveAsNote":
              cw.saveMessageAsNote(messageId);
              break;
            case "toggleSource":
              cw.toggleMessageSource(messageId);
              break;
            case "skip":
            case "confirm":
            case "start":
            case "research-edit": {
              const card = actionBtn.closest(".research-card, .chat-message");
              card?.querySelectorAll(".action-btn").forEach((b: Element) => b.classList.add("processing"));
              cw.handleResearchAction(action);
              break;
            }
            case "resume":
            case "discard":
            case "new-research": {
              const card = actionBtn.closest(".research-card, .chat-message");
              card?.querySelectorAll(".action-btn").forEach((b: Element) => b.classList.add("processing"));
              const sessionId = actionBtn.getAttribute("data-session-id");
              if (action === "resume" && sessionId) {
                cw._researchController.resumeResearchSession(sessionId);
              } else if (action === "discard" && sessionId) {
                ResearchOrchestrator.getInstance().deleteSession(sessionId);
                const q = actionBtn.getAttribute("data-question") || "";
                cw._researchController.handleResearchCommand(q);
              } else if (action === "new-research") {
                const q = actionBtn.getAttribute("data-question") || "";
                cw._researchController.handleResearchCommand(q);
              }
              break;
            }
          }
        }
      }

      // Research tag clicks (fill per-question input)
      const researchTag = (e.target as HTMLElement).closest(".research-tag") as HTMLElement;
      if (researchTag) {
        e.preventDefault();
        e.stopPropagation();
        const qid = researchTag.getAttribute("data-qid");
        const value = researchTag.getAttribute("data-value");
        if (qid && value && cw.researchState) {
          const input = cw.messagesContainer?.querySelector(`input[data-qid="${qid}"]`) as HTMLInputElement;
          if (input) {
            input.value = value;
            cw.researchState.userAnswers.set(qid, value);
          }
        }
      }
    });

    // Custom dropdown: Skill select toggle
    const skillDropdown = cw.container?.querySelector("#leadero-skill-select") as HTMLElement;
    if (skillDropdown) {
      const trigger = skillDropdown.querySelector(".custom-select-trigger") as HTMLElement;
      this.on(trigger, "click", (e: Event) => {
        e.stopPropagation();
        cw.toggleDropdown(skillDropdown);
      });
    }

    // Prompt template dropdown
    const promptDropdown = cw.container?.querySelector("#leadero-prompt-select") as HTMLElement;
    if (promptDropdown) {
      const promptTrigger = promptDropdown.querySelector(".custom-select-trigger") as HTMLElement;
      this.on(promptTrigger, "click", (e: Event) => {
        e.stopPropagation();
        cw.toggleDropdown(promptDropdown);
      });
    }

    // Close dropdowns when clicking outside
    this.on(cw.nativeWindow?.document, "click", () => {
      cw.closeAllDropdowns();
    });

    // Custom instructions toggle
    this.on(cw.container?.querySelector("[data-action='togglePrompt']"), "click", () => {
      cw.togglePromptPanel();
    });

    // Custom instructions save on blur
    const instructionsInput = cw.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
    this.on(instructionsInput, "blur", () => {
      cw.customInstructions = instructionsInput!.value.trim();
      chatHistoryStore.updateSessionContext(cw.sessionId, { customInstructions: cw.customInstructions || undefined });
    });

    // Scroll to bottom indicator
    this.on(cw.container?.querySelector("[data-action='scrollToBottom']"), "click", () => {
      cw.virtualList?.scrollToBottom();
      cw.hideScrollIndicator();
    });

    // Temperature control
    const handleTempChange = () => {
      if (cw.tempSlider && cw.tempValue) {
        const val = parseInt(cw.tempSlider.value, 10);
        const normalized = val / 100;
        cw.tempValue.textContent = `${val}%`;
        cw.tempSlider.title = `Temperature: ${normalized.toFixed(2)}`;
        setPrefDynamic("ai.temperature", normalized);
      }
    };
  }
}

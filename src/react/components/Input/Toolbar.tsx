/**
 * Toolbar — Agent selector + Tools/Templates accordion dropdown.
 *
 * Primary trigger shows the current Agent name (or "Auto").
 * Dropdown provides three accordion sections: Agents / Tools / Templates.
 * Only one section is expanded at a time (mutual exclusion).
 * Agents section is expanded by default (highest usage frequency).
 */

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  toolsAtom,
  promptTemplatesAtom,
  agentsAtom,
  selectedAgentIdAtom,
  selectedPromptIdAtom,
} from "../../atoms/sidebar";
import { inputTextAtom, activeSoulIdAtom } from "../../atoms/chat";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  SettingsIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getBridge } from "../../utils/bridge";
import { getString, getSoulName } from "../../utils/locale";
import { getSoulTags } from "../../utils/soulTags";
import { getStore } from "../../store";
import type { ToolInfo, PromptTemplate, AgentInfo } from "../../atoms/sidebar";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { useReuiPortal } from "@/components/ui/reui-portal";
import { safeDebug } from "../../../utils/logger";

/** Group items by their `category` field (defaults to 'General') */
function groupByCategory<T extends { category?: string }>(
  items: T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const cat = item.category || getString("toolbar-default-category");
    if (!map.has(cat)) map.set(cat, []);
    map.get(cat)!.push(item);
  }
  return map;
}

/** Accordion section identifiers */
type AccordionSection = "agents" | "tools" | "templates";

export interface ToolbarProps {
  onSendMessage?: (content: string) => void;
}

// ToolbarProps are accepted (callers pass onSendMessage) but currently unused
// inside — kept in signature so call sites stay type-correct.
export function Toolbar(_props: ToolbarProps) {
  const tools = useAtomValue(toolsAtom);
  const promptTemplates = useAtomValue(promptTemplatesAtom);
  const agents = useAtomValue(agentsAtom);
  const selectedAgentId = useAtomValue(selectedAgentIdAtom);
  const setSelectedAgentId = useSetAtom(selectedAgentIdAtom);
  const setActiveSoul = useSetAtom(activeSoulIdAtom);
  const selectedPromptId = useAtomValue(selectedPromptIdAtom);
  const setSelectedPromptId = useSetAtom(selectedPromptIdAtom);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [expandedSection, setExpandedSection] = useState<AccordionSection[]>([
    "agents",
  ]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const portalContainer = useReuiPortal();
  // Set when an option selection requests a close+refocus; consumed by the
  // MenuPopup finalFocus callback below (Base UI restores focus to the menu
  // trigger on close by default — we redirect it to the chat textarea).
  const refocusChatInputRef = useRef(false);

  // Load tools on mount (with cleanup guard)
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        let list: any[] = [];
        const bridge = getBridge();
        if (bridge) {
          const res = await bridge.request("tools.list");
          list = res?.data || [];
        } else {
          const api = (window as any).leaderoAPI;
          if (api?.tools?.list) {
            list = await api.tools.list();
          }
        }
        if (!cancelled && list.length > 0) {
          getStore().set(toolsAtom, list);
        }
      } catch (e) {
        safeDebug("[Leadero] Toolbar: " + e);
        // fire-and-forget load; store stays stale and retries on next mount
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load prompt templates on mount
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        let list: any[] = [];
        const bridge = getBridge();
        if (bridge) {
          const res = await bridge.request("prompts.list");
          list = res?.data || [];
        } else {
          const api = (window as any).leaderoAPI;
          if (api?.prompts?.list) {
            list = await api.prompts.list();
          }
        }
        if (!cancelled && list.length > 0) {
          getStore().set(promptTemplatesAtom, list);
        }
      } catch (e) {
        safeDebug("[Leadero] Toolbar: " + e);
        // fire-and-forget load; store stays stale and retries on next mount
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Close the dropdown and return focus to the chat textarea (pre-migration
  // behavior). Options are plain divs (accordion rows), so Base UI's
  // Menu.Item closeOnClick never fires — closing is manual here. Focus is
  // moved via MenuPopup's finalFocus because Base UI's FloatingFocusManager
  // would otherwise restore focus to the menu trigger after unmount.
  function closeAndRefocus() {
    refocusChatInputRef.current = true;
    setDropdownOpen(false);
  }

  function findChatTextarea(): HTMLTextAreaElement | null {
    const root = dropdownRef.current?.closest(".leadero-root");
    return (
      (root?.querySelector(".chat-input") as HTMLTextAreaElement | null) ||
      (document.querySelector(".chat-input") as HTMLTextAreaElement | null)
    );
  }

  function handleAgentSelect(agent: AgentInfo | null) {
    // null = auto-route (clear selection)
    setSelectedAgentId(agent?.id);
    // Keep activeSoulIdAtom in sync so AgentRail highlight stays consistent.
    // For preset/system agents agent.soulId === agent.id.
    setActiveSoul(agent?.soulId || agent?.id || "default");
    closeAndRefocus();
  }

  function handleToolSelect(tool: ToolInfo) {
    if (tool.enabled === false) return;
    closeAndRefocus();
    getStore().set(inputTextAtom, `/tool ${tool.id} `);
  }

  function handlePromptSelect(template: PromptTemplate) {
    closeAndRefocus();
    // Toggle: clicking selected template deselects it
    setSelectedPromptId(
      selectedPromptId === template.id ? undefined : template.id,
    );
  }

  const toggleSection = useCallback((section: AccordionSection) => {
    setExpandedSection((prev) =>
      prev.includes(section)
        ? prev.filter((s) => s !== section)
        : [...prev, section],
    );
  }, []);

  // Memoize groupBy — only recompute when tools/templates change
  const toolsByCategory = useMemo(() => groupByCategory(tools), [tools]);
  const promptsByCategory = useMemo(
    () => groupByCategory(promptTemplates),
    [promptTemplates],
  );

  // Display name for trigger button
  const selectedAgent = selectedAgentId
    ? agents.find((a) => a.id === selectedAgentId)
    : null;
  const triggerLabel = selectedAgent
    ? getSoulName(selectedAgent.soulId || selectedAgent.id, selectedAgent.name)
    : getString("toolbar-agent-auto");

  const hasTools = tools.length > 0;
  const hasTemplates = promptTemplates.length > 0;

  const triggerElement = (
    <div
      className={`toolbar-select-trigger${selectedAgentId ? " agent-selected" : ""}`}
      title={getString("toolbar-agent-trigger-desc", { name: triggerLabel })}
    >
      <SettingsIcon size={ICON.sm} />
      <span className="toolbar-agent-name">{triggerLabel}</span>
      <ChevronDownIcon size={ICON.xs} />
    </div>
  );

  return (
    <>
      <div className="leadero-toolbar">
        <div className="toolbar-select" ref={dropdownRef}>
          <MenuPrimitive.Root
            open={dropdownOpen}
            onOpenChange={setDropdownOpen}
          >
            <MenuPrimitive.Trigger render={triggerElement} />
            <MenuPrimitive.Portal
              container={portalContainer?.current ?? undefined}
            >
              <MenuPrimitive.Positioner
                side="top"
                align="start"
                sideOffset={4}
              >
                <MenuPrimitive.Popup
                  className="toolbar-select-dropdown"
                  finalFocus={() => {
                    // Redirect the close-time focus restore to the chat
                    // textarea when the close came from an option selection;
                    // otherwise keep Base UI's default (trigger) behavior.
                    if (!refocusChatInputRef.current) return true;
                    refocusChatInputRef.current = false;
                    return findChatTextarea() ?? false;
                  }}
                >
                  {/* ===== Agents Section ===== */}
                  <div
                    className={`toolbar-accordion-header${expandedSection.includes("agents") ? " expanded" : ""}`}
                    onClick={() => toggleSection("agents")}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.currentTarget.click();
                      }
                    }}
                  >
                    <span className="toolbar-accordion-chevron">
                      {expandedSection.includes("agents") ? (
                        <ChevronDownIcon size={ICON.xs} />
                      ) : (
                        <ChevronRightIcon size={ICON.xs} />
                      )}
                    </span>
                    <span className="toolbar-accordion-title">
                      {getString("toolbar-agents")}
                    </span>
                  </div>
                  {expandedSection.includes("agents") && (
                    <div className="toolbar-accordion-body">
                      {/* Auto-route option */}
                      <div
                        className={`toolbar-option${!selectedAgentId ? " active" : ""}`}
                        onClick={() => handleAgentSelect(null)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.currentTarget.click();
                          }
                        }}
                        title={getString("toolbar-agent-auto-desc")}
                      >
                        {getString("toolbar-agent-auto")}
                      </div>
                      {agents.map((agent) => (
                        <div
                          key={agent.id}
                          className={`toolbar-option${selectedAgentId === agent.id ? " active" : ""}`}
                          onClick={() => handleAgentSelect(agent)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.currentTarget.click();
                            }
                          }}
                          title={[
                            agent.description || agent.id,
                            agent.tools?.length
                              ? `(${agent.tools.length})`
                              : "",
                            getSoulTags(agent.id),
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {getSoulName(
                            agent.soulId || agent.id,
                            agent.name,
                          )}
                          {agent.default
                            ? ` (${getString("toolbar-agent-default")})`
                            : ""}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ===== Tools Section (hidden when empty) ===== */}
                  {hasTools && (
                    <>
                      <div className="toolbar-divider" />
                      <div
                        className={`toolbar-accordion-header${expandedSection.includes("tools") ? " expanded" : ""}`}
                        onClick={() => toggleSection("tools")}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.currentTarget.click();
                          }
                        }}
                      >
                        <span className="toolbar-accordion-chevron">
                          {expandedSection.includes("tools") ? (
                            <ChevronDownIcon size={ICON.xs} />
                          ) : (
                            <ChevronRightIcon size={ICON.xs} />
                          )}
                        </span>
                        <span className="toolbar-accordion-title">
                          {getString("toolbar-tools")}
                        </span>
                      </div>
                      {expandedSection.includes("tools") && (
                        <div className="toolbar-accordion-body">
                          {Array.from(toolsByCategory.entries()).map(
                            ([category, catTools]) => (
                              <React.Fragment key={category}>
                                <div className="toolbar-option-subgroup">
                                  {category}
                                </div>
                                {catTools.map((tool) => (
                                  <div
                                    key={tool.id}
                                    className={`toolbar-option${tool.enabled === false ? " disabled" : ""}`}
                                    onClick={() => handleToolSelect(tool)}
                                    role="button"
                                    tabIndex={0}
                                    /* 禁用工具对读屏器也要呈现禁用态
                                       （2026-08-25 审计批 C）。 */
                                    aria-disabled={tool.enabled === false}
                                    onKeyDown={(e) => {
                                      if (
                                        e.key === "Enter" ||
                                        e.key === " "
                                      ) {
                                        e.preventDefault();
                                        e.currentTarget.click();
                                      }
                                    }}
                                    title={
                                      tool.enabled === false
                                        ? `${tool.description} (${getString("toolbar-tool-disabled")})`
                                        : tool.description
                                    }
                                  >
                                    {tool.name}
                                    {tool.enabled === false && (
                                      <span className="toolbar-option-disabled-tag">
                                        {getString("toolbar-tool-disabled")}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </React.Fragment>
                            ),
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {/* ===== Templates Section (hidden when empty) ===== */}
                  {hasTemplates && (
                    <>
                      <div className="toolbar-divider" />
                      <div
                        className={`toolbar-accordion-header${expandedSection.includes("templates") ? " expanded" : ""}`}
                        onClick={() => toggleSection("templates")}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.currentTarget.click();
                          }
                        }}
                      >
                        <span className="toolbar-accordion-chevron">
                          {expandedSection.includes("templates") ? (
                            <ChevronDownIcon size={ICON.xs} />
                          ) : (
                            <ChevronRightIcon size={ICON.xs} />
                          )}
                        </span>
                        <span className="toolbar-accordion-title">
                          {getString("toolbar-templates")}
                        </span>
                      </div>
                      {expandedSection.includes("templates") && (
                        <div className="toolbar-accordion-body">
                          {Array.from(promptsByCategory.entries()).map(
                            ([category, catTemplates]) => (
                              <React.Fragment key={category}>
                                <div className="toolbar-option-subgroup">
                                  {category}
                                </div>
                                {catTemplates.map((tpl) => (
                                  <div
                                    key={tpl.id}
                                    className={`toolbar-option${selectedPromptId === tpl.id ? " active" : ""}`}
                                    onClick={() => handlePromptSelect(tpl)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                      if (
                                        e.key === "Enter" ||
                                        e.key === " "
                                      ) {
                                        e.preventDefault();
                                        e.currentTarget.click();
                                      }
                                    }}
                                    title={tpl.description}
                                  >
                                    {tpl.name}
                                  </div>
                                ))}
                              </React.Fragment>
                            ),
                          )}
                        </div>
                      )}
                    </>
                  )}
                </MenuPrimitive.Popup>
              </MenuPrimitive.Positioner>
            </MenuPrimitive.Portal>
          </MenuPrimitive.Root>
        </div>
      </div>
    </>
  );
}

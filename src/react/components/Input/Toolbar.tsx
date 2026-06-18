/**
 * Toolbar — Agent selector + Skills/Templates accordion dropdown.
 *
 * Primary trigger shows the current Agent name (or "Auto").
 * Dropdown provides three accordion sections: Agents / Skills / Templates.
 * Only one section is expanded at a time (mutual exclusion).
 * Agents section is expanded by default (highest usage frequency).
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { skillsAtom, promptTemplatesAtom, agentsAtom, selectedAgentIdAtom, selectedPromptIdAtom } from '../../atoms/sidebar';
import { inputTextAtom } from '../../atoms/chat';
import { ChevronDownIcon, ChevronRightIcon, SettingsIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { runningInIframe } from '../../utils/bridge';
import { getString, getSoulName } from '../../utils/locale';
import { getSoulTags } from '../../utils/soulTags';
import { getStore } from '../../store';
import type { SkillInfo, PromptTemplate, AgentInfo } from '../../atoms/sidebar';

/** Group items by their `category` field (defaults to 'General') */
function groupByCategory<T extends { category?: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const cat = item.category || getString('toolbar-default-category');
    if (!map.has(cat)) map.set(cat, []);
    map.get(cat)!.push(item);
  }
  return map;
}

/** Accordion section identifiers */
type AccordionSection = 'agents' | 'skills' | 'templates';

export interface ToolbarProps {
  onSendMessage?: (content: string) => void;
}

export function Toolbar({ onSendMessage }: ToolbarProps) {
  const skills = useAtomValue(skillsAtom);
  const promptTemplates = useAtomValue(promptTemplatesAtom);
  const agents = useAtomValue(agentsAtom);
  const selectedAgentId = useAtomValue(selectedAgentIdAtom);
  const setSelectedAgentId = useSetAtom(selectedAgentIdAtom);
  const selectedPromptId = useAtomValue(selectedPromptIdAtom);
  const setSelectedPromptId = useSetAtom(selectedPromptIdAtom);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [expandedSection, setExpandedSection] = useState<AccordionSection>('agents');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load skills on mount (with cleanup guard)
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        let list: any[] = [];
        if (runningInIframe()) {
          const bridge = (window as any).__bridge;
          if (bridge) {
            const res = await bridge.request('skill.list');
            list = res?.data || [];
          }
        } else {
          const api = (window as any).leaderoAPI;
          if (api?.skill?.list) {
            list = await api.skill.list();
          }
        }
        if (!cancelled && list.length > 0) {
          getStore().set(skillsAtom, list);
        }
      } catch {}
    }
    load();
    return () => { cancelled = true; };
  }, []);

  // Load prompt templates on mount
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        let list: any[] = [];
        if (runningInIframe()) {
          const bridge = (window as any).__bridge;
          if (bridge) {
            const res = await bridge.request('prompt.list');
            list = res?.data || [];
          }
        } else {
          const api = (window as any).leaderoAPI;
          if (api?.prompt?.list) {
            list = await api.prompt.list();
          }
        }
        if (!cancelled && list.length > 0) {
          getStore().set(promptTemplatesAtom, list);
        }
      } catch {}
    }
    load();
    return () => { cancelled = true; };
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function closeAndRefocus() {
    setDropdownOpen(false);
    // Return focus to textarea after toolbar interaction
    const textarea = dropdownRef.current?.closest('.leadero-root')?.querySelector<HTMLTextAreaElement>('.chat-input')
      || document.querySelector<HTMLTextAreaElement>('.chat-input');
    textarea?.focus();
  }

  function handleAgentSelect(agent: AgentInfo | null) {
    // null = auto-route (clear selection)
    setSelectedAgentId(agent?.id);
    closeAndRefocus();
  }

  function handleSkillSelect(skill: SkillInfo) {
    if (skill.enabled === false) return;
    closeAndRefocus();
    getStore().set(inputTextAtom, `/skill ${skill.id} `);
  }

  function handlePromptSelect(template: PromptTemplate) {
    closeAndRefocus();
    // Toggle: clicking selected template deselects it
    setSelectedPromptId(selectedPromptId === template.id ? undefined : template.id);
  }

  const toggleSection = useCallback((section: AccordionSection) => {
    setExpandedSection((prev) => prev === section ? prev : section);
  }, []);

  // Memoize groupBy — only recompute when skills/templates change
  const skillsByCategory = useMemo(() => groupByCategory(skills), [skills]);
  const promptsByCategory = useMemo(() => groupByCategory(promptTemplates), [promptTemplates]);

  // Display name for trigger button
  const selectedAgent = selectedAgentId
    ? agents.find((a) => a.id === selectedAgentId)
    : null;
  const triggerLabel = selectedAgent
    ? getSoulName(selectedAgent.soulId || selectedAgent.id, selectedAgent.name)
    : getString('toolbar-agent-auto');

  const hasSkills = skills.length > 0;
  const hasTemplates = promptTemplates.length > 0;

  return (
    <>
      <div className="leadero-toolbar">
        <div className="toolbar-select" ref={dropdownRef}>
          <div
            className={`toolbar-select-trigger${selectedAgentId ? ' agent-selected' : ''}`}
            onClick={(e) => { e.stopPropagation(); setDropdownOpen(!dropdownOpen); }}
            title={getString('toolbar-agent-trigger-desc', { name: triggerLabel })}
          >
            <SettingsIcon size={ICON.sm} />
            <span className="toolbar-agent-name">{triggerLabel}</span>
            <ChevronDownIcon size={ICON.xs} />
          </div>
          {dropdownOpen && (
            <div className="toolbar-select-dropdown dropdown-up">

              {/* ===== Agents Section ===== */}
              <div
                className={`toolbar-accordion-header${expandedSection === 'agents' ? ' expanded' : ''}`}
                onClick={() => toggleSection('agents')}
              >
                <span className="toolbar-accordion-chevron">
                  {expandedSection === 'agents' ? <ChevronDownIcon size={ICON.xs} /> : <ChevronRightIcon size={ICON.xs} />}
                </span>
                <span className="toolbar-accordion-title">{getString('toolbar-agents')}</span>
              </div>
              {expandedSection === 'agents' && (
                <div className="toolbar-accordion-body">
                  {/* Auto-route option */}
                  <div
                    className={`toolbar-option${!selectedAgentId ? ' active' : ''}`}
                    onClick={() => handleAgentSelect(null)}
                    title={getString('toolbar-agent-auto-desc')}
                  >
                    {getString('toolbar-agent-auto')}
                  </div>
                  {agents.map((agent) => (
                    <div
                      key={agent.id}
                      className={`toolbar-option${selectedAgentId === agent.id ? ' active' : ''}`}
                      onClick={() => handleAgentSelect(agent)}
                      title={[
                        agent.description || agent.id,
                        agent.skills?.length ? `(${agent.skills.length})` : '',
                        getSoulTags(agent.id),
                      ].filter(Boolean).join(' ')}
                    >
                      {getSoulName(agent.soulId || agent.id, agent.name)}
                      {agent.default ? ` (${getString('toolbar-agent-default')})` : ''}
                    </div>
                  ))}
                </div>
              )}

              {/* ===== Skills Section (hidden when empty) ===== */}
              {hasSkills && (
                <>
                  <div className="toolbar-divider" />
                  <div
                    className={`toolbar-accordion-header${expandedSection === 'skills' ? ' expanded' : ''}`}
                    onClick={() => toggleSection('skills')}
                  >
                    <span className="toolbar-accordion-chevron">
                      {expandedSection === 'skills' ? <ChevronDownIcon size={ICON.xs} /> : <ChevronRightIcon size={ICON.xs} />}
                    </span>
                    <span className="toolbar-accordion-title">{getString('toolbar-skills')}</span>
                  </div>
                  {expandedSection === 'skills' && (
                    <div className="toolbar-accordion-body">
                      {Array.from(skillsByCategory.entries()).map(([category, catSkills]) => (
                        <React.Fragment key={category}>
                          <div className="toolbar-option-subgroup">{category}</div>
                          {catSkills.map((skill) => (
                            <div
                              key={skill.id}
                              className={`toolbar-option${skill.enabled === false ? ' disabled' : ''}`}
                              onClick={() => handleSkillSelect(skill)}
                              title={skill.enabled === false
                                ? `${skill.description} (${getString('toolbar-skill-disabled')})`
                                : skill.description}
                            >
                              {skill.name}
                              {skill.enabled === false && (
                                <span className="toolbar-option-disabled-tag">
                                  {getString('toolbar-skill-disabled')}
                                </span>
                              )}
                            </div>
                          ))}
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* ===== Templates Section (hidden when empty) ===== */}
              {hasTemplates && (
                <>
                  <div className="toolbar-divider" />
                  <div
                    className={`toolbar-accordion-header${expandedSection === 'templates' ? ' expanded' : ''}`}
                    onClick={() => toggleSection('templates')}
                  >
                    <span className="toolbar-accordion-chevron">
                      {expandedSection === 'templates' ? <ChevronDownIcon size={ICON.xs} /> : <ChevronRightIcon size={ICON.xs} />}
                    </span>
                    <span className="toolbar-accordion-title">{getString('toolbar-templates')}</span>
                  </div>
                  {expandedSection === 'templates' && (
                    <div className="toolbar-accordion-body">
                      {Array.from(promptsByCategory.entries()).map(([category, catTemplates]) => (
                        <React.Fragment key={category}>
                          <div className="toolbar-option-subgroup">{category}</div>
                          {catTemplates.map((tpl) => (
                            <div
                              key={tpl.id}
                              className={`toolbar-option${selectedPromptId === tpl.id ? ' active' : ''}`}
                              onClick={() => handlePromptSelect(tpl)}
                              title={tpl.description}
                            >
                              {tpl.name}
                            </div>
                          ))}
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </>
              )}

            </div>
          )}
        </div>
      </div>
    </>
  );
}

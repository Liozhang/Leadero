/**
 * Toolbar — Agent selector + Skills/Templates dropdown.
 *
 * Primary trigger shows the current Agent name (or "Auto").
 * Dropdown provides: agent list + skills + templates.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { skillsAtom, promptTemplatesAtom, agentsAtom, selectedAgentIdAtom } from '../../atoms/sidebar';
import { inputTextAtom } from '../../atoms/chat';
import { ChevronDownIcon, SettingsIcon } from '../../utils/icons';
import { runningInIframe } from '../../utils/bridge';
import { getString } from '../../utils/locale';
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

export interface ToolbarProps {
  onSendMessage?: (content: string) => void;
  /** Refocus callback — return focus to textarea after toolbar interactions */
  onFocusInput?: () => void;
}

export function Toolbar({ onSendMessage, onFocusInput }: ToolbarProps) {
  const skills = useAtomValue(skillsAtom);
  const promptTemplates = useAtomValue(promptTemplatesAtom);
  const agents = useAtomValue(agentsAtom);
  const selectedAgentId = useAtomValue(selectedAgentIdAtom);
  const setSelectedAgentId = useSetAtom(selectedAgentIdAtom);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load skills on mount
  useEffect(() => {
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
        if (list.length > 0) {
          getStore().set(skillsAtom, list);
        }
      } catch {}
    }
    load();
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
    const textarea = document.querySelector<HTMLTextAreaElement>('.leadero-root .chat-input');
    textarea?.focus();
  }

  function handleAgentSelect(agent: AgentInfo | null) {
    // null = auto-route (clear selection)
    setSelectedAgentId(agent?.id);
    closeAndRefocus();
  }

  function handleSkillSelect(skill: SkillInfo) {
    closeAndRefocus();
    onSendMessage?.(`/skill ${skill.id}`);
  }

  function handlePromptSelect(template: PromptTemplate) {
    closeAndRefocus();
    if (template.content) {
      getStore().set(inputTextAtom, template.content);
    }
  }

  // Group skills and prompts by category
  const skillsByCategory = groupByCategory(skills);
  const promptsByCategory = groupByCategory(promptTemplates);

  // Display name for trigger button
  const selectedAgent = selectedAgentId
    ? agents.find((a) => a.id === selectedAgentId)
    : null;
  const triggerLabel = selectedAgent
    ? selectedAgent.name
    : getString('toolbar-agent-auto');

  const hasExtra = skills.length > 0 || promptTemplates.length > 0;

  return (
    <>
      <div className="leadero-toolbar">
        <div className="toolbar-select" ref={dropdownRef}>
          <div
            className={`toolbar-select-trigger${selectedAgentId ? ' agent-selected' : ''}`}
            onClick={() => { setDropdownOpen(!dropdownOpen); }}
          >
            <SettingsIcon size={13} />
            <span className="toolbar-agent-name">{triggerLabel}</span>
            <ChevronDownIcon size={10} />
          </div>
          {dropdownOpen && (
            <div className="toolbar-select-dropdown dropdown-up">
              {/* Agent list */}
              <div className="toolbar-option-group">{getString('toolbar-agents')}</div>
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
                  title={agent.description || agent.id}
                >
                  {agent.name}
                  {agent.default ? ` (${getString('toolbar-agent-default')})` : ''}
                </div>
              ))}

              {/* Skills section */}
              {hasExtra && (
                <>
                  <div className="toolbar-divider" />
                  {skillsByCategory.size > 0 && Array.from(skillsByCategory.entries()).map(([category, catSkills]) => (
                    <React.Fragment key={category}>
                      <div className="toolbar-option-group">{getString('toolbar-skills')}</div>
                      {catSkills.map((skill) => (
                        <div
                          key={skill.id}
                          className="toolbar-option"
                          onClick={() => handleSkillSelect(skill)}
                          title={skill.description}
                        >
                          {skill.name}
                        </div>
                      ))}
                    </React.Fragment>
                  ))}
                  {promptsByCategory.size > 0 && Array.from(promptsByCategory.entries()).map(([category, catTemplates]) => (
                    <React.Fragment key={category}>
                      <div className="toolbar-option-group">{getString('toolbar-templates')}</div>
                      {catTemplates.map((tpl) => (
                        <div
                          key={tpl.id}
                          className="toolbar-option"
                          onClick={() => handlePromptSelect(tpl)}
                          title={tpl.description}
                        >
                          {tpl.name}
                        </div>
                      ))}
                    </React.Fragment>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

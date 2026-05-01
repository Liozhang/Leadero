/**
 * Toolbar — Mode selector, Skill/Prompt selectors, custom instructions toggle.
 * Matches the original chatWindowTemplate's .chat-toolbar section.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { chatModeAtom } from '../../atoms/agent';
import { skillsAtom, promptTemplatesAtom, customInstructionsAtom } from '../../atoms/sidebar';
import { activeSoulIdAtom, inputTextAtom } from '../../atoms/chat';
import { ChevronDownIcon, EditIcon } from '../../utils/icons';
import { sendToBackend, runningInIframe } from '../../utils/bridge';
import { getStore } from '../../store';
import type { SkillInfo, PromptTemplate } from '../../atoms/sidebar';

export interface ToolbarProps {
  onSendMessage?: (content: string) => void;
}

export function Toolbar({ onSendMessage }: ToolbarProps) {
  const chatMode = useAtomValue(chatModeAtom);
  const skills = useAtomValue(skillsAtom);
  const promptTemplates = useAtomValue(promptTemplatesAtom);
  const customInstructions = useAtomValue(customInstructionsAtom);
  const setCustomInstructions = useSetAtom(customInstructionsAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);

  const [skillDropdownOpen, setSkillDropdownOpen] = useState(false);
  const [promptDropdownOpen, setPromptDropdownOpen] = useState(false);
  const [showPromptPanel, setShowPromptPanel] = useState(false);

  const skillRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLDivElement>(null);

  // Load skills and prompt templates on mount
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
          const { getStore } = await import('../../store');
          getStore().set(skillsAtom, list);
        }
      } catch {}
    }
    load();
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (skillRef.current && !skillRef.current.contains(e.target as Node)) {
        setSkillDropdownOpen(false);
      }
      if (promptRef.current && !promptRef.current.contains(e.target as Node)) {
        setPromptDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleSkillSelect(skill: SkillInfo) {
    setSkillDropdownOpen(false);
    // Send skill as a command
    onSendMessage?.(`/skill ${skill.id}`);
  }

  function handlePromptSelect(template: PromptTemplate) {
    setPromptDropdownOpen(false);
    // Insert prompt content into input
    if (template.content) {
      getStore().set(inputTextAtom, template.content);
    }
  }

  function handleCustomInstructionsChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setCustomInstructions(e.target.value);
  }

  // Group skills by category
  const skillsByCategory = new Map<string, SkillInfo[]>();
  for (const skill of skills) {
    const cat = skill.category || 'General';
    if (!skillsByCategory.has(cat)) skillsByCategory.set(cat, []);
    skillsByCategory.get(cat)!.push(skill);
  }

  // Group prompts by category
  const promptsByCategory = new Map<string, PromptTemplate[]>();
  for (const tpl of promptTemplates) {
    const cat = tpl.category || 'General';
    if (!promptsByCategory.has(cat)) promptsByCategory.set(cat, []);
    promptsByCategory.get(cat)!.push(tpl);
  }

  return (
    <>
      <div className="leadero-toolbar">
        {/* Skill Selector */}
        {skills.length > 0 && (
          <div className="toolbar-select" ref={skillRef}>
            <div
              className="toolbar-select-trigger"
              onClick={() => { setSkillDropdownOpen(!skillDropdownOpen); setPromptDropdownOpen(false); }}
            >
              <span>Skills...</span>
              <ChevronDownIcon size={10} />
            </div>
            {skillDropdownOpen && (
              <div className="toolbar-select-dropdown dropdown-up">
                {Array.from(skillsByCategory.entries()).map(([category, catSkills]) => (
                  <React.Fragment key={category}>
                    <div className="toolbar-option-group">{category}</div>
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
              </div>
            )}
          </div>
        )}

        {/* Prompt Template Selector */}
        {promptTemplates.length > 0 && (
          <div className="toolbar-select" ref={promptRef}>
            <div
              className="toolbar-select-trigger"
              onClick={() => { setPromptDropdownOpen(!promptDropdownOpen); setSkillDropdownOpen(false); }}
            >
              <span>Prompts...</span>
              <ChevronDownIcon size={10} />
            </div>
            {promptDropdownOpen && (
              <div className="toolbar-select-dropdown dropdown-up">
                {Array.from(promptsByCategory.entries()).map(([category, catTemplates]) => (
                  <React.Fragment key={category}>
                    <div className="toolbar-option-group">{category}</div>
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
              </div>
            )}
          </div>
        )}

        {/* Custom Instructions Toggle */}
        <div
          className={`toolbar-icon-btn ${showPromptPanel ? 'active' : ''}`}
          onClick={() => setShowPromptPanel(!showPromptPanel)}
          title="Custom Instructions"
        >
          <EditIcon size={13} />
        </div>
      </div>

      {/* Custom Instructions Panel (collapsible) */}
      {showPromptPanel && (
        <div className="leadero-prompt-panel">
          <textarea
            className="custom-instructions-input"
            placeholder="Custom instructions for this session..."
            rows={3}
            value={customInstructions}
            onChange={handleCustomInstructionsChange}
          />
        </div>
      )}
    </>
  );
}

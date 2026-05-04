/**
 * Toolbar — Tools dropdown (Skills + Templates merged), custom instructions chip.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { chatModeAtom } from '../../atoms/agent';
import { skillsAtom, promptTemplatesAtom, customInstructionsAtom } from '../../atoms/sidebar';
import { activeSoulIdAtom, inputTextAtom } from '../../atoms/chat';
import { ChevronDownIcon, EditIcon, SettingsIcon, CloseIcon } from '../../utils/icons';
import { sendToBackend, runningInIframe } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import { getStore } from '../../store';
import type { SkillInfo, PromptTemplate } from '../../atoms/sidebar';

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
}

export function Toolbar({ onSendMessage }: ToolbarProps) {
  const chatMode = useAtomValue(chatModeAtom);
  const skills = useAtomValue(skillsAtom);
  const promptTemplates = useAtomValue(promptTemplatesAtom);
  const customInstructions = useAtomValue(customInstructionsAtom);
  const setCustomInstructions = useSetAtom(customInstructionsAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);

  const [toolDropdownOpen, setToolDropdownOpen] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  const toolRef = useRef<HTMLDivElement>(null);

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

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (toolRef.current && !toolRef.current.contains(e.target as Node)) {
        setToolDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleSkillSelect(skill: SkillInfo) {
    setToolDropdownOpen(false);
    // Send skill as a command
    onSendMessage?.(`/skill ${skill.id}`);
  }

  function handlePromptSelect(template: PromptTemplate) {
    setToolDropdownOpen(false);
    // Insert prompt content into input
    if (template.content) {
      getStore().set(inputTextAtom, template.content);
    }
  }

  function handleCustomInstructionsChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setCustomInstructions(e.target.value);
  }

  // Group skills and prompts by category
  const skillsByCategory = groupByCategory(skills);
  const promptsByCategory = groupByCategory(promptTemplates);

  return (
    <>
      <div className="leadero-toolbar">
        {/* Single Tools dropdown (Skills + Templates merged) */}
        {(skills.length > 0 || promptTemplates.length > 0) && (
          <div className="toolbar-select" ref={toolRef}>
            <div
              className="toolbar-select-trigger"
              onClick={() => { setToolDropdownOpen(!toolDropdownOpen); }}
            >
              <SettingsIcon size={13} />
              <span>{getString('toolbar-tools')}</span>
              <ChevronDownIcon size={10} />
            </div>
            {toolDropdownOpen && (
              <div className="toolbar-select-dropdown dropdown-up">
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
              </div>
            )}
          </div>
        )}

        {/* Custom Instructions chip or editor */}
        {customInstructions && !showEditor && (
          <div className="custom-instructions-chip" onClick={() => setShowEditor(true)}>
            <EditIcon size={12} />
            <span className="custom-instructions-chip-label">{customInstructions}</span>
            <span className="custom-instructions-chip-remove" onClick={(e) => { e.stopPropagation(); setCustomInstructions(''); }}>
              <CloseIcon size={10} />
            </span>
          </div>
        )}
        {showEditor && (
          <div className="custom-instructions-editor">
            <textarea
              className="custom-instructions-input"
              placeholder={getString('chat-custom-instructions-placeholder')}
              rows={3}
              value={customInstructions}
              onChange={handleCustomInstructionsChange}
              autoFocus
              onBlur={() => { if (!customInstructions) setShowEditor(false); }}
            />
          </div>
        )}

        {/* Add custom instructions button (when no instructions set) */}
        {!customInstructions && !showEditor && (
          <div className="toolbar-icon-btn" onClick={() => setShowEditor(true)} title={getString('chat-prompt-toggle')}>
            <EditIcon size={14} />
          </div>
        )}
      </div>
    </>
  );
}

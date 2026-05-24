/**
 * CommandSuggestions — Quick-access command chips shown above the input when empty.
 */

import React from 'react';
import { Icon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';
import { getString } from '../../utils/locale';

export interface CommandSuggestion {
  command: string;
  labelKey: string;
  descKey: string;
  icon: string;
  prompt: string;
}

const COMMAND_SUGGESTIONS: CommandSuggestion[] = [
  { command: '/research', labelKey: 'cmd-suggest-research', descKey: 'slash-research-desc', icon: 'flask', prompt: '/research ' },
  { command: '/summarize', labelKey: 'cmd-suggest-summarize', descKey: 'slash-summarize-desc', icon: 'search', prompt: '/summarize ' },
  { command: '/translate', labelKey: 'cmd-suggest-translate', descKey: 'slash-translate-desc', icon: 'globe', prompt: 'Translate the following text: ' },
  { command: '/help', labelKey: 'cmd-suggest-help', descKey: 'slash-help-desc', icon: 'alertCircle', prompt: '/help' },
];

export function CommandSuggestions({ onSelect }: { onSelect: (prompt: string) => void }) {
  return (
    <div className="cmd-suggest-row">
      {COMMAND_SUGGESTIONS.map((cmd) => (
        <div
          key={cmd.command}
          className="cmd-suggest-chip"
          role="button"
          tabIndex={0}
          onClick={() => onSelect(cmd.prompt)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(cmd.prompt); } }}
          title={getString(cmd.descKey)}
        >
          <span className="cmd-suggest-icon"><Icon name={cmd.icon} size={ICON.sm} /></span>
          <span className="cmd-suggest-label">{getString(cmd.labelKey)}</span>
        </div>
      ))}
    </div>
  );
}

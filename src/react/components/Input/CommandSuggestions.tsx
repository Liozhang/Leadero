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

const COMMAND_SUGGESTIONS: CommandSuggestion[] = [];

export function CommandSuggestions({ onSelect }: { onSelect: (prompt: string) => void }) {
  if (COMMAND_SUGGESTIONS.length === 0) return null;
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

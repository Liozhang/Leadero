/**
 * mermaidShared — helpers shared by MermaidBlock and SvgBlock.
 *
 * Extracted from components.tsx to break the import cycle
 * (components → blocks/MermaidBlock → components). Both block renderers
 * and components.tsx now import these from here instead.
 */

import React from 'react';
import { getString } from '../../utils/locale';

/** Mermaid/SVG error display: shows source code + error message */
export function MermaidErrorDisplay({ code, error }: { code: string; error: string }): React.ReactElement {
  return (
    <div className="mermaid-error">
      <pre><code>{code}</code></pre>
      <div className="mermaid-error-msg">{getString('markdown-mermaid-error')} {error}</div>
    </div>
  );
}

/** Mermaid/SVG toolbar label: shows copied feedback */
export function mermaidToolbarLabel(copied: string | null, key: string, text: string): string {
  return copied === key ? getString('markdown-copied') : text;
}

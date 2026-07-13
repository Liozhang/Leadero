/**
 * CodeBlock — Enhanced code block for MarkdownRenderer.
 * Features: language label, copy button, collapsible for long blocks.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { CopyIcon, CheckIcon, ChevronDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { getString } from '../../utils/locale';
import { getStore } from '../../store';
import { addToastAtom } from '../../atoms/chat';

interface CodeBlockProps {
  children: string;
  className?: string;
  language?: string;
}

const COLLAPSE_THRESHOLD = 20;

export const CodeBlock: React.FC<CodeBlockProps> = ({ children, className, language }) => {
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const lang = useMemo(() => {
    if (!className) return language || '';
    const match = className.match(/language-(\w+)/);
    return match ? match[1] : language || '';
  }, [className, language]);

  const lines = useMemo(() => children.split('\n'), [children]);
  const isLong = lines.length > COLLAPSE_THRESHOLD;

  const visibleCode = useMemo(() => {
    if (!isLong || !collapsed) return children;
    return lines.slice(0, COLLAPSE_THRESHOLD).join('\n');
  }, [children, lines, isLong, collapsed]);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(children).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {
      getStore().set(addToastAtom, { message: getString('copy-failed'), severity: 'error' });
    });
  }, [children]);

  return (
    <div className="md-code-block">
      {(lang || isLong) && (
        <div className="md-code-block-header">
          {lang && <span className="md-code-block-lang">{lang}</span>}
          <div className="md-code-block-actions">
            {isLong && (
              <button
                className="md-code-block-btn"
                onClick={() => setCollapsed(!collapsed)}
              >
                <ChevronDownIcon
                  size={ICON.xs}
                  className={`chevron-toggle${collapsed ? '' : ' expanded'}`}
                />
                {collapsed ? getString('codeblock-show-all', { count: lines.length }) : getString('codeblock-collapse')}
              </button>
            )}
            <button className="md-code-block-btn" onClick={handleCopy}>
              {copied ? <CheckIcon size={ICON.xs} /> : <CopyIcon size={ICON.xs} />}
              {copied ? getString('common-copied') : getString('btn-copy')}
            </button>
          </div>
        </div>
      )}
      <pre className="md-code-block-pre">
        <code>{visibleCode}</code>
        {collapsed && isLong && <span className="md-code-block-fade" />}
      </pre>
    </div>
  );
};

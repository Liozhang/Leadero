/**
 * DiffDisplay — Renders before/after diff for note and annotation editing tools.
 *
 * MVP: no external diff library. Type-specific rendering based on toolName.
 */

import React from 'react';
import { escapeHtml } from '../../../../utils/escapeHtml';
import { getString } from '../../../utils/locale';

interface DiffDisplayProps {
  toolName: string;
  args: Record<string, any>;
  result: Record<string, any>;
  preState?: any;
}

/** Truncate text for compact display */
function truncate(text: string, maxLen: number): string {
  if (!text) return '';
  // Strip HTML tags for display
  const stripped = text.replace(/<[^>]+>/g, '').trim();
  return stripped.length > maxLen ? stripped.slice(0, maxLen) + '...' : stripped;
}

/* ==================== replace-in-note ==================== */

function ReplaceDiff({ args }: { args: Record<string, any> }) {
  const search = truncate(args.search || '', 200);
  const replace = truncate(args.replace || '', 200);

  return (
    <div className="diff-display diff-type-replace">
      <div className="diff-replace-row">
        <span className="diff-deleted">{escapeHtml(search) || '(empty)'}</span>
        <span className="diff-arrow">&rarr;</span>
        <span className="diff-added">{escapeHtml(replace) || '(empty)'}</span>
      </div>
    </div>
  );
}

/* ==================== replace-note-content ==================== */

function UpdateNoteDiff({ preState, result }: { preState: any; result: Record<string, any> }) {
  const before = typeof preState === 'string' ? preState : '';
  const afterContent = result?.body || result?.content || result?.noteBody || '';
  const beforeShort = truncate(before, 200);
  const afterShort = truncate(afterContent, 200);
  const beforeLen = before.replace(/<[^>]+>/g, '').length;
  const afterLen = afterContent.replace(/<[^>]+>/g, '').length;
  const delta = afterLen - beforeLen;
  const deltaStr = delta >= 0 ? `+${delta}` : `${delta}`;

  return (
    <div className="diff-display diff-type-update">
      <div className="diff-update-header">
        <span className="diff-label">{getString('diff-before')}</span>
        <span className="diff-char-count">{getString('diff-chars-count', { args: { count: beforeLen } })}</span>
      </div>
      <div className="diff-deleted-block">{escapeHtml(beforeShort) || `(${getString('diff-empty')})`}</div>
      <div className="diff-update-header">
        <span className="diff-label">{getString('diff-after')}</span>
        <span className="diff-char-count">{getString('diff-chars-delta', { args: { count: afterLen, delta: deltaStr } })}</span>
      </div>
      <div className="diff-added-block">{escapeHtml(afterShort) || `(${getString('diff-empty')})`}</div>
    </div>
  );
}

/* ==================== append-to-note ==================== */

function AppendDiff({ args }: { args: Record<string, any> }) {
  const content = truncate(args.content || '', 300);
  const charCount = (args.content || '').length;

  return (
    <div className="diff-display diff-type-append">
      <div className="diff-append-header">
        <span className="diff-label">{getString('diff-appended')}</span>
        <span className="diff-char-count">+{getString('diff-chars-count', { args: { count: charCount } })}</span>
      </div>
      <div className="diff-added-block">{escapeHtml(content) || `(${getString('diff-empty')})`}</div>
    </div>
  );
}

/* ==================== insert-at-heading ==================== */

function InsertAtHeadingDiff({ args }: { args: Record<string, any> }) {
  const heading = args.heading || '(untitled)';
  const content = truncate(args.content || '', 200);
  const position = args.position || 'after';

  return (
    <div className="diff-display diff-type-insert">
      <div className="diff-insert-header">
        <span className="diff-label">{getString('diff-heading')}</span>
        <span className="diff-heading-name">{escapeHtml(heading)}</span>
      </div>
      <div className="diff-insert-meta">
        {getString('diff-insert-position', { args: { position, count: content.length } })}
      </div>
      <div className="diff-added-block">{escapeHtml(content) || '(empty)'}</div>
    </div>
  );
}

/* ==================== create-annotation ==================== */

function CreateAnnotationDiff({ args, result }: { args: Record<string, any>; result: Record<string, any> }) {
  const type = args.type || result?.type || 'note';
  const page = args.page || result?.page;
  const text = truncate(args.text || result?.text || '', 200);
  const comment = truncate(args.comment || result?.comment || '', 200);

  return (
    <div className="diff-display diff-card-created">
      <div className="diff-card-label">{getString('diff-new-annotation')}</div>
      <div className="diff-annotation-meta">
        <span className="diff-annotation-type">{type}</span>
        {page != null && <span className="diff-annotation-page">p.{page}</span>}
      </div>
      {text && <div className="diff-annotation-text">{escapeHtml(text)}</div>}
      {comment && <div className="diff-annotation-comment">{escapeHtml(comment)}</div>}
    </div>
  );
}

/* ==================== update-annotation ==================== */

function UpdateAnnotationDiff({ args, preState }: { args: Record<string, any>; preState: any }) {
  if (!preState || typeof preState !== 'object') {
    return <div className="diff-display">{getString('diff-annotation-updated')}</div>;
  }

  const fields = ['color', 'comment', 'text'] as const;
  const changes: Array<{ field: string; before: string; after: string }> = [];

  for (const field of fields) {
    const before = String(preState[field] ?? '');
    const after = String(args[field] ?? '');
    if (before !== after) {
      changes.push({ field, before, after });
    }
  }

  if (changes.length === 0) {
    return <div className="diff-display">{getString('diff-no-changes')}</div>;
  }

  return (
    <div className="diff-display diff-type-update-annotation">
      {changes.map(({ field, before, after }) => (
        <div key={field} className="diff-field-change">
          <span className="diff-field-name">{field}</span>
          {field === 'color' ? (
            <>
              <span className="diff-color-swatch" style={{ backgroundColor: before || 'var(--material-sidepane, #ffffff)' }} />
              <span className="diff-arrow">&rarr;</span>
              <span className="diff-color-swatch" style={{ backgroundColor: after || 'var(--material-sidepane, #ffffff)' }} />
            </>
          ) : (
            <>
              <span className="diff-deleted">{escapeHtml(truncate(before, 80)) || '(empty)'}</span>
              <span className="diff-arrow">&rarr;</span>
              <span className="diff-added">{escapeHtml(truncate(after, 80)) || '(empty)'}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/* ==================== delete-annotation ==================== */

function DeleteAnnotationDiff({ preState }: { preState: any }) {
  const items: Array<{ id: number; text?: string; comment?: string }> = Array.isArray(preState) ? preState : [];

  if (items.length === 0) {
    return (
      <div className="diff-display diff-card-deleted">
        <div className="diff-card-label">{getString('diff-annotation-deleted')}</div>
      </div>
    );
  }

  return (
    <div className="diff-display diff-card-deleted">
      <div className="diff-card-label">{getString('diff-annotations-deleted', { args: { count: items.length } })}</div>
      {items.map((item) => (
        <div key={item.id} className="diff-deleted-item">
          {item.text && <div className="diff-annotation-text">{escapeHtml(truncate(item.text, 100))}</div>}
          {item.comment && <div className="diff-annotation-comment">{escapeHtml(truncate(item.comment, 100))}</div>}
        </div>
      ))}
    </div>
  );
}

/* ==================== Main DiffDisplay ==================== */

export const DiffDisplay: React.FC<DiffDisplayProps> = ({ toolName, args, result, preState }) => {
  switch (toolName) {
    case 'replace-in-note':
      return <ReplaceDiff args={args} />;

    case 'replace-note-content':
      return <UpdateNoteDiff preState={preState} result={result} />;

    case 'append-to-note':
      return <AppendDiff args={args} />;

    case 'insert-at-heading':
      return <InsertAtHeadingDiff args={args} />;

    case 'create-annotation':
      return <CreateAnnotationDiff args={args} result={result} />;

    case 'update-annotation':
      return <UpdateAnnotationDiff args={args} preState={preState} />;

    case 'delete-annotation':
      return <DeleteAnnotationDiff preState={preState} />;

    default:
      return null;
  }
};

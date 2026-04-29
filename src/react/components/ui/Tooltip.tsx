/**
 * Tooltip — Hover tooltip with arrow (beaver-zotero pattern).
 * Renders inline (no portal) for simplicity in Zotero's iframe context.
 */

import React, { useState, useRef, useCallback } from 'react';

export interface TooltipProps {
  children: React.ReactNode;
  content: React.ReactNode;
  secondaryContent?: React.ReactNode;
  showArrow?: boolean;
  singleLine?: boolean;
  placement?: 'top' | 'bottom';
  disabled?: boolean;
  classNames?: string;
}

const Tooltip: React.FC<TooltipProps> = ({
  children,
  content,
  secondaryContent,
  showArrow = true,
  singleLine = false,
  placement = 'top',
  disabled = false,
  classNames = '',
}) => {
  const [visible, setVisible] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(() => {
    if (disabled) return;
    timeoutRef.current = setTimeout(() => setVisible(true), 300);
  }, [disabled]);

  const hide = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setVisible(false);
  }, []);

  if (!content) return <>{children}</>;

  return (
    <div
      ref={wrapperRef}
      className={`leadero-tooltip-wrapper ${classNames}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {visible && (
        <div
          className={`leadero-tooltip ${singleLine ? 'leadero-tooltip-single-line' : ''}`}
          style={{
            bottom: placement === 'top' ? 'calc(100% + 6px)' : undefined,
            top: placement === 'bottom' ? 'calc(100% + 6px)' : undefined,
          }}
        >
          {content}
          {secondaryContent && (
            <span className="leadero-tooltip-secondary">{secondaryContent}</span>
          )}
          {showArrow && (
            <div
              className={`leadero-tooltip-arrow leadero-tooltip-arrow-${placement}`}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default Tooltip;

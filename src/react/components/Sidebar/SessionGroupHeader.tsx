/**
 * SessionGroupHeader — Uppercase group label for sidebar session grouping.
 */

import React from 'react';

export interface SessionGroupHeaderProps {
  label: string;
}

export function SessionGroupHeader({ label }: SessionGroupHeaderProps) {
  return <div className="session-group-label">{label}</div>;
}

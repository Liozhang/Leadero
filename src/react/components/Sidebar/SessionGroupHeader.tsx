/**
 * SessionGroupHeader — Uppercase group label for sidebar session grouping.
 */


export interface SessionGroupHeaderProps {
  label: string;
}

export function SessionGroupHeader({ label }: SessionGroupHeaderProps) {
  return <div className="session-group-label">{label}</div>;
}

/**
 * SVG icon React components.
 * Uses React JSX <svg> elements directly — NOT dangerouslySetInnerHTML.
 * Required for XUL environment where innerHTML strips SVG elements.
 */

import React from "react";

/** Common SVG props for all Lucide-style icons */
type SvgProps = React.SVGProps<SVGSVGElement> & {
  /** Icon pixel size (sets width/height). Default 16. */
  size?: number;
};

/** Base SVG wrapper with Lucide defaults */
const Svg: React.FC<SvgProps> = ({
  size = 16,
  color,
  className,
  style,
  ...rest
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color || "currentColor"}
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{
      display: "inline-block",
      verticalAlign: "middle",
      flexShrink: 0,
      ...style,
    }}
    {...rest}
  />
);

// --- Individual icon components (React JSX, XUL-safe) ---

export const HomeIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M3 9.5 12 3l9 6.5" />
    <path d="M5 9v11a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9" />
  </Svg>
);
export const MessageIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </Svg>
);
export const SendIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M22 2L11 13M22 2L15 22L11 13L2 9L22 2Z" />
  </Svg>
);
export const UserIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="7" r="4" />
    <path d="M5.5 21a9 9 0 0 1 13-5.5A6.5 6.5 0 0 1 18 10.5a1 1 0 0 1-1 1 8.5 8.5 0 0 1-7.5 5 8.5 8.5 0 0 1-4.5-9.5Z" />
  </Svg>
);
export const SettingsIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 0 .9 1.67l.45.26a2 2 0 0 1 0 3.78l-.45.26a2 2 0 0 0-.9 1.67V18a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 .9-1.67l.45-.26a2 2 0 0 1 0-3.78l-.45-.26a2 2 0 0 1-.9-1.67V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </Svg>
);
export const RefreshIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
    <path d="M3 12a9 9 0 0 1 9 9 9.75 9.75 0 0 1-6.74-2.74L21 16" />
    <path d="M16 16h5v5" />
  </Svg>
);
export const PaperclipIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l1.06 1.06a1 1 0 0 0 1.41 0l5.66-5.66a1 1 0 0 0-1.41-1.41l-1.06-1.06a2 2 0 0 0-2.83 0l-4.24 4.24" />
  </Svg>
);
export const DownloadIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" x2="12" y1="15" y2="3" />
  </Svg>
);
export const CopyIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </Svg>
);
export const TrashIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
  </Svg>
);
export const PencilIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    <path d="m15 5 4 4" />
  </Svg>
);
export const NoteIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" x2="8" y1="13" y2="13" />
    <line x1="16" x2="8" y1="17" y2="17" />
    <line x1="10" x2="8" y1="9" y2="9" />
  </Svg>
);
export const CheckIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polyline points="20 6 9 17 4 12" />
  </Svg>
);
export const AlertCircleIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" x2="12" y1="8" y2="12" />
    <line x1="12" x2="12.01" y1="16" y2="16" />
  </Svg>
);
export const ChevronDownIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polyline points="6 9 12 15 18 9" />
  </Svg>
);
export const ChevronUpIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polyline points="18 15 12 9 6 15" />
  </Svg>
);
export const MoreVerticalIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="1" />
    <circle cx="12" cy="5" r="1" />
    <circle cx="12" cy="19" r="1" />
  </Svg>
);
export const MoreHorizontalIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="1" />
    <circle cx="5" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </Svg>
);
export const CodeIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 4 12 8 18" />
  </Svg>
);
export const TerminalIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polyline points="4 17 10 11 4 5" />
    <line x1="12" x2="20" y1="19" y2="19" />
    <rect width="20" height="16" x="2" y="4" rx="2" />
  </Svg>
);
export const BotIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M12 8V4H8" />
    <rect width="16" height="12" x="4" y="8" rx="2" />
    <path d="M2 14h2" />
    <path d="M20 14h2" />
    <path d="M15 13v2" />
    <path d="M9 13v2" />
  </Svg>
);
export const MaskIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M2 12a5 5 0 0 0 5 5 8 8 0 0 0 5-5 8 8 0 0 0-5-5 5 5 0 0 0-5-5 8 8 0 0 0 5 5 8 8 0 0 0-5-5" />
    <path d="M8 14s1.5 2 4 2 4-2 4-2" />
    <line x1="9" x2="9.01" y1="9" y2="9" />
    <line x1="15" x2="15.01" y1="9" y2="9" />
  </Svg>
);
export const BoltIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
  </Svg>
);
export const PlayIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polygon points="5 3 19 12 5 21 5 3" />
  </Svg>
);
export const PauseIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect x="6" y="4" width="4" height="16" />
    <rect x="14" y="4" width="4" height="16" />
  </Svg>
);
export const SearchIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </Svg>
);
export const XIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="18" x2="6" y1="6" y2="18" />
    <line x1="6" x2="18" y1="6" y2="18" />
  </Svg>
);
export const MinusIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="5" x2="19" y1="12" y2="12" />
  </Svg>
);
export const SquareIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect width="18" height="18" x="3" y="3" rx="2" />
  </Svg>
);
export const PanelLeftIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M9 3v18" />
  </Svg>
);
export const PanelRightIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M15 3v18" />
  </Svg>
);
export const PlusIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="12" x2="12" y1="5" y2="19" />
    <line x1="5" x2="19" y1="12" y2="12" />
  </Svg>
);
export const PinIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="12" x2="12" y1="17" y2="22" />
    <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
  </Svg>
);
export const QuoteIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21z" />
    <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3z" />
  </Svg>
);
export const ChatBubbleIconSvg = MessageIconSvg;
export const ClockIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </Svg>
);
export const ArrowDownIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="12" x2="12" y1="5" y2="19" />
    <polyline points="19 12 12 19 5 12" />
  </Svg>
);
export const ArrowLeftIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="19" x2="5" y1="12" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </Svg>
);
export const ChevronRightIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polyline points="9 6 15 12 9 18" />
  </Svg>
);
export const FileTextIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" x2="8" y1="13" y2="13" />
    <line x1="16" x2="8" y1="17" y2="17" />
    <line x1="10" x2="8" y1="9" y2="9" />
  </Svg>
);
export const BrainIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z" />
    <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z" />
  </Svg>
);
export const BookIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
  </Svg>
);
export const TagIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
    <circle cx="7.5" cy="7.5" r=".5" fill="currentColor" />
  </Svg>
);
export const CircleDollarIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v12" />
    <path d="M8 12h8" />
  </Svg>
);

// --- New icons for button consistency ---

export const UndoIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M3 7v6h6" />
    <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
  </Svg>
);
export const ShieldIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
  </Svg>
);
export const ShieldCheckIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    <path d="m9 12 2 2 4-4" />
  </Svg>
);
export const CheckCircleIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="10" />
    <path d="m9 12 2 2 4-4" />
  </Svg>
);
export const FolderIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z" />
  </Svg>
);
export const ImportIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" x2="12" y1="3" y2="15" />
  </Svg>
);
export const FileDownIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    <path d="M12 18v-6" />
    <path d="m9 15 3 3 3-3" />
  </Svg>
);
export const FlaskIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M9 3h6" />
    <path d="M10 9V3h4v6l5 8.5a2 2 0 0 1-1.7 3H6.7a2 2 0 0 1-1.7-3Z" />
  </Svg>
);
export const MicroscopeIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M6 18h8" />
    <path d="M3 22h18" />
    <path d="M14 22a7 7 0 1 0 0-14h-1" />
    <path d="M9 14h2" />
    <path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" />
    <path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3" />
  </Svg>
);
export const GlobeIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
    <path d="M2 12h20" />
  </Svg>
);
export const NewspaperIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
    <path d="M18 14h-8" />
    <path d="M15 18h-5" />
    <path d="M10 6h8v4h-8V6Z" />
  </Svg>
);
export const RssIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M4 11a9 9 0 0 1 9 9" />
    <path d="M4 4a16 16 0 0 1 16 16" />
    <circle cx="5" cy="19" r="1" />
  </Svg>
);
export const SparklesIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
    <path d="M5 3v4" />
    <path d="M19 17v4" />
    <path d="M3 5h4" />
    <path d="M17 19h4" />
  </Svg>
);
export const ImageIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
  </Svg>
);
export const FileUpIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    <path d="M12 12v6" />
    <path d="m15 15-3-3-3 3" />
  </Svg>
);
export const BroomIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="m18 7 4 2-4 2" />
    <path d="m18 13 4-2-4-2" />
    <path d="m3 7 4 2-4 2" />
    <path d="m3 13 4-2-4-2" />
    <path d="M7 5v14" />
    <path d="M3 9a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h0a2 2 0 0 1-2-2Z" />
    <path d="M3 15a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h0a2 2 0 0 1-2-2Z" />
  </Svg>
);
export const PlayCircleIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="10" />
    <polygon points="10 8 16 12 10 16 10 8" />
  </Svg>
);
export const TrashCanIconSvg = TrashIconSvg;
export const FunnelIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
  </Svg>
);
export const CopyPlusIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    <line x1="11" x2="17" y1="14" y2="14" />
    <line x1="14" x2="14" y1="11" y2="17" />
  </Svg>
);
export const BookOpenIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M12 7v14" />
    <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
  </Svg>
);
export const LayersIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </Svg>
);

// --- Brain dashboard icons ---

export const BarChartIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="12" x2="12" y1="20" y2="10" />
    <line x1="18" x2="18" y1="20" y2="4" />
    <line x1="6" x2="6" y1="20" y2="16" />
  </Svg>
);
export const LightbulbIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
    <path d="M9 18h6" />
    <path d="M10 22h4" />
  </Svg>
);
export const ShareNetworkIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
    <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
  </Svg>
);
export const GridViewIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <rect width="7" height="7" x="3" y="3" rx="1" />
    <rect width="7" height="7" x="14" y="3" rx="1" />
    <rect width="7" height="7" x="3" y="14" rx="1" />
    <rect width="7" height="7" x="14" y="14" rx="1" />
  </Svg>
);
export const ListViewIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <line x1="8" x2="21" y1="6" y2="6" />
    <line x1="8" x2="21" y1="12" y2="12" />
    <line x1="8" x2="21" y1="18" y2="18" />
    <line x1="3" x2="3.01" y1="6" y2="6" />
    <line x1="3" x2="3.01" y1="12" y2="12" />
    <line x1="3" x2="3.01" y1="18" y2="18" />
  </Svg>
);
export const CheckSmallIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p} strokeWidth={3}>
    <polyline points="20 6 9 17 4 12" />
  </Svg>
);
export const PlayFillIconSvg: React.FC<SvgProps> = ({
  size = 16,
  color,
  className,
  style,
  ...rest
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={color || "currentColor"}
    stroke="none"
    className={className}
    style={{
      display: "inline-block",
      verticalAlign: "middle",
      flexShrink: 0,
      ...style,
    }}
    {...rest}
  >
    <polygon points="5 3 19 12 5 21 5 3" />
  </svg>
);
export const StopCircleIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="10" />
    <rect x="9" y="9" width="6" height="6" />
  </Svg>
);
export const EyeIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
export const EyeOffIconSvg: React.FC<SvgProps> = (p) => (
  <Svg {...p}>
    <path d="M10.733 5.076a10.944 10.944 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.947 10.947 0 0 1-1.444 2.49" />
    <path d="M14.484 14.329A3 3 0 0 1 9.67 9.516" />
    <path d="M17.355 19.6A10.944 10.944 0 0 1 12 21c-5.05 0-9.423-3.434-10.938-8.304a1 1 0 0 1 0-.696A10.947 10.947 0 0 1 4.84 5.16" />
    <path d="m2 2 20 20" />
  </Svg>
);

// --- Icon name → component registry ---

const iconRegistry: Record<string, React.FC<SvgProps>> = {
  message: MessageIconSvg,
  send: SendIconSvg,
  user: UserIconSvg,
  settings: SettingsIconSvg,
  refresh: RefreshIconSvg,
  paperclip: PaperclipIconSvg,
  download: DownloadIconSvg,
  copy: CopyIconSvg,
  trash: TrashIconSvg,
  pencil: PencilIconSvg,
  note: NoteIconSvg,
  check: CheckIconSvg,
  alertCircle: AlertCircleIconSvg,
  chevronDown: ChevronDownIconSvg,
  chevronUp: ChevronUpIconSvg,
  moreVertical: MoreVerticalIconSvg,
  moreHorizontal: MoreHorizontalIconSvg,
  code: CodeIconSvg,
  terminal: TerminalIconSvg,
  bot: BotIconSvg,
  mask: MaskIconSvg,

  bolt: BoltIconSvg,
  play: PlayIconSvg,
  pause: PauseIconSvg,
  search: SearchIconSvg,
  x: XIconSvg,
  minus: MinusIconSvg,
  square: SquareIconSvg,
  panelLeft: PanelLeftIconSvg,
  panelRight: PanelRightIconSvg,

  plus: PlusIconSvg,
  pin: PinIconSvg,
  quote: QuoteIconSvg,
  chatBubble: ChatBubbleIconSvg,
  clock: ClockIconSvg,
  arrowDown: ArrowDownIconSvg,
  arrowLeft: ArrowLeftIconSvg,
  chevronRight: ChevronRightIconSvg,
  fileText: FileTextIconSvg,
  brain: BrainIconSvg,
  book: BookIconSvg,
  tag: TagIconSvg,
  circleDollar: CircleDollarIconSvg,
  undo: UndoIconSvg,
  shield: ShieldIconSvg,
  shieldCheck: ShieldCheckIconSvg,
  checkCircle: CheckCircleIconSvg,
  import: ImportIconSvg,
  fileDown: FileDownIconSvg,
  flask: FlaskIconSvg,
  microscope: MicroscopeIconSvg,
  globe: GlobeIconSvg,
  newspaper: NewspaperIconSvg,
  rss: RssIconSvg,
  sparkles: SparklesIconSvg,
  image: ImageIconSvg,
  fileUp: FileUpIconSvg,
  broom: BroomIconSvg,
  playCircle: PlayCircleIconSvg,
  trashCan: TrashCanIconSvg,
  folder: FolderIconSvg,
  barChart: BarChartIconSvg,
  lightbulb: LightbulbIconSvg,
  shareNetwork: ShareNetworkIconSvg,
  gridView: GridViewIconSvg,
  listView: ListViewIconSvg,
  checkSmall: CheckSmallIconSvg,
  playFill: PlayFillIconSvg,
  stopCircle: StopCircleIconSvg,
  funnel: FunnelIconSvg,
  copyPlus: CopyPlusIconSvg,
  bookOpen: BookOpenIconSvg,
  layers: LayersIconSvg,
};

// --- Public API ---

export interface IconProps {
  name: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
  color?: string;
}

/**
 * Render an icon by name. Uses React JSX SVG — safe for XUL.
 */
export function Icon({ name, size = 16, className, style, color }: IconProps) {
  const Component = iconRegistry[name] || MessageIconSvg;
  return (
    <Component size={size} color={color} className={className} style={style} />
  );
}

// --- Convenience components (same API as before) ---

type ConvenienceProps = Omit<IconProps, "name">;

export function UserIcon(p: ConvenienceProps) {
  return <Icon name="user" {...p} />;
}
export function BotIcon(p: ConvenienceProps) {
  return <Icon name="bot" {...p} />;
}
export function AlertIcon(p: ConvenienceProps) {
  return <Icon name="alertCircle" {...p} />;
}
export function SendIcon(p: ConvenienceProps) {
  return <Icon name="send" {...p} />;
}
export function StopIcon(p: ConvenienceProps) {
  return <Icon name="square" {...p} />;
}
export function CopyIcon(p: ConvenienceProps) {
  return <Icon name="copy" {...p} />;
}
export function EditIcon(p: ConvenienceProps) {
  return <Icon name="pencil" {...p} />;
}
export function TrashIcon(p: ConvenienceProps) {
  return <Icon name="trash" {...p} />;
}
export function SearchIcon(p: ConvenienceProps) {
  return <Icon name="search" {...p} />;
}
export function PaperclipIcon(p: ConvenienceProps) {
  return <Icon name="paperclip" {...p} />;
}
export function CloseIcon(p: ConvenienceProps) {
  return <Icon name="x" {...p} />;
}
export function ChevronDownIcon(p: ConvenienceProps) {
  return <Icon name="chevronDown" {...p} />;
}
export function ChevronUpIcon(p: ConvenienceProps) {
  return <Icon name="chevronUp" {...p} />;
}
export function SettingsIcon(p: ConvenienceProps) {
  return <Icon name="settings" {...p} />;
}
export function PlusIcon(p: ConvenienceProps) {
  return <Icon name="plus" {...p} />;
}
export function PinIcon(p: ConvenienceProps) {
  return <Icon name="pin" {...p} />;
}
export function NoteIcon(p: ConvenienceProps) {
  return <Icon name="note" {...p} />;
}
export function QuoteIcon(p: ConvenienceProps) {
  return <Icon name="quote" {...p} />;
}
export function RefreshIcon(p: ConvenienceProps) {
  return <Icon name="refresh" {...p} />;
}
export function PanelLeftIcon(p: ConvenienceProps) {
  return <Icon name="panelLeft" {...p} />;
}
export function PanelRightIcon(p: ConvenienceProps) {
  return <Icon name="panelRight" {...p} />;
}
export function CheckIcon(p: ConvenienceProps) {
  return <Icon name="check" {...p} />;
}
export function DownloadIcon(p: ConvenienceProps) {
  return <Icon name="download" {...p} />;
}
export function BoltIcon(p: ConvenienceProps) {
  return <Icon name="bolt" {...p} />;
}
export function CodeIcon(p: ConvenienceProps) {
  return <Icon name="code" {...p} />;
}
export function MoreVerticalIcon(p: ConvenienceProps) {
  return <Icon name="moreVertical" {...p} />;
}
export function MoreHorizontalIcon(p: ConvenienceProps) {
  return <Icon name="moreHorizontal" {...p} />;
}
export function TerminalIcon(p: ConvenienceProps) {
  return <Icon name="terminal" {...p} />;
}
export function MinusIcon(p: ConvenienceProps) {
  return <Icon name="minus" {...p} />;
}
export function PlayIcon(p: ConvenienceProps) {
  return <Icon name="play" {...p} />;
}
export function PauseIcon(p: ConvenienceProps) {
  return <Icon name="pause" {...p} />;
}
export function MaskIcon(p: ConvenienceProps) {
  return <Icon name="mask" {...p} />;
}

export function ChatBubbleIcon(p: ConvenienceProps) {
  return <Icon name="chatBubble" {...p} />;
}
export function ClockIcon(p: ConvenienceProps) {
  return <Icon name="clock" {...p} />;
}
export function ArrowDownIcon(p: ConvenienceProps) {
  return <Icon name="arrowDown" {...p} />;
}
export function ArrowLeftIcon(p: ConvenienceProps) {
  return <Icon name="arrowLeft" {...p} />;
}
export function ChevronRightIcon(p: ConvenienceProps) {
  return <Icon name="chevronRight" {...p} />;
}
export function CancelIcon(p: ConvenienceProps) {
  return <Icon name="x" {...p} />;
}
export function TickIcon(p: ConvenienceProps) {
  return <Icon name="check" {...p} />;
}
export function FileTextIcon(p: ConvenienceProps) {
  return <Icon name="fileText" {...p} />;
}
export function BrainIcon(p: ConvenienceProps) {
  return <Icon name="brain" {...p} />;
}
export function BookIcon(p: ConvenienceProps) {
  return <Icon name="book" {...p} />;
}
export function TagIcon(p: ConvenienceProps) {
  return <Icon name="tag" {...p} />;
}
export function SpeedIcon(p: ConvenienceProps) {
  return <Icon name="bolt" {...p} />;
}
export function CircleDollarIcon(p: ConvenienceProps) {
  return <Icon name="circleDollar" {...p} />;
}
export function UndoIcon(p: ConvenienceProps) {
  return <Icon name="undo" {...p} />;
}
export function ShieldIcon(p: ConvenienceProps) {
  return <Icon name="shield" {...p} />;
}
export function ShieldCheckIcon(p: ConvenienceProps) {
  return <Icon name="shieldCheck" {...p} />;
}
export function CheckCircleIcon(p: ConvenienceProps) {
  return <Icon name="checkCircle" {...p} />;
}
export function ImportIcon(p: ConvenienceProps) {
  return <Icon name="import" {...p} />;
}
export function FileDownIcon(p: ConvenienceProps) {
  return <Icon name="fileDown" {...p} />;
}
export function FlaskIcon(p: ConvenienceProps) {
  return <Icon name="flask" {...p} />;
}
export function MicroscopeIcon(p: ConvenienceProps) {
  return <Icon name="microscope" {...p} />;
}
export function GlobeIcon(p: ConvenienceProps) {
  return <Icon name="globe" {...p} />;
}
export function NewspaperIcon(p: ConvenienceProps) {
  return <Icon name="newspaper" {...p} />;
}
export function RssIcon(p: ConvenienceProps) {
  return <Icon name="rss" {...p} />;
}
export function SparklesIcon(p: ConvenienceProps) {
  return <Icon name="sparkles" {...p} />;
}
export function ImageIcon(p: ConvenienceProps) {
  return <Icon name="image" {...p} />;
}
export function FileUpIcon(p: ConvenienceProps) {
  return <Icon name="fileUp" {...p} />;
}
export function BroomIcon(p: ConvenienceProps) {
  return <Icon name="broom" {...p} />;
}
export function PlayCircleIcon(p: ConvenienceProps) {
  return <Icon name="playCircle" {...p} />;
}
export function TrashCanIcon(p: ConvenienceProps) {
  return <Icon name="trashCan" {...p} />;
}
export function FolderIcon(p: ConvenienceProps) {
  return <Icon name="folder" {...p} />;
}
export function BarChartIcon(p: ConvenienceProps) {
  return <Icon name="barChart" {...p} />;
}
export function LightbulbIcon(p: ConvenienceProps) {
  return <Icon name="lightbulb" {...p} />;
}
export function ShareNetworkIcon(p: ConvenienceProps) {
  return <Icon name="shareNetwork" {...p} />;
}
export function GridViewIcon(p: ConvenienceProps) {
  return <Icon name="gridView" {...p} />;
}
export function ListViewIcon(p: ConvenienceProps) {
  return <Icon name="listView" {...p} />;
}
export function CheckSmallIcon(p: ConvenienceProps) {
  return <Icon name="checkSmall" {...p} />;
}
export function PlayFillIcon(p: ConvenienceProps) {
  return <Icon name="playFill" {...p} />;
}
export function StopCircleIcon(p: ConvenienceProps) {
  return <Icon name="stopCircle" {...p} />;
}
export function FunnelIcon(p: ConvenienceProps) {
  return <Icon name="funnel" {...p} />;
}
export function CopyPlusIcon(p: ConvenienceProps) {
  return <Icon name="copyPlus" {...p} />;
}
export function BookOpenIcon(p: ConvenienceProps) {
  return <Icon name="bookOpen" {...p} />;
}
export function LayersIcon(p: ConvenienceProps) {
  return <Icon name="layers" {...p} />;
}

/**
 * SVG icon React components.
 * Wraps the existing Icons utility from src/utils/icons.ts.
 * Uses dangerouslySetInnerHTML since Icons.get() returns SVG strings.
 */

import React from 'react';
import { Icons, IconName } from '../../utils/icons';

export interface IconProps {
  name: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
  color?: string;
}

/**
 * Render an icon by name from the Icons utility.
 * Falls back to 'message' icon if name not found.
 */
export function Icon({ name, size = 16, className, style, color }: IconProps) {
  const svg = Icons.get(name, { size, class: className, color });
  return (
    <span
      className={`leadero-icon ${className || ''}`}
      style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0, ...style }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** Convenience: user avatar icon */
export function UserIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.User} {...props} />;
}

/** Convenience: bot/assistant avatar icon */
export function BotIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Bot} {...props} />;
}

/** Convenience: error icon */
export function AlertIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.AlertCircle} {...props} />;
}

/** Convenience: send icon */
export function SendIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Send} {...props} />;
}

/** Convenience: stop icon */
export function StopIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Square} {...props} />;
}

/** Convenience: copy icon */
export function CopyIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Copy} {...props} />;
}

/** Convenience: edit icon */
export function EditIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Pencil} {...props} />;
}

/** Convenience: trash icon */
export function TrashIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Trash} {...props} />;
}

/** Convenience: search icon */
export function SearchIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Search} {...props} />;
}

/** Convenience: attachment icon */
export function PaperclipIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Paperclip} {...props} />;
}

/** Convenience: close icon */
export function CloseIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.X} {...props} />;
}

/** Convenience: chevron down icon */
export function ChevronDownIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.ChevronDown} {...props} />;
}

/** Convenience: settings icon */
export function SettingsIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Settings} {...props} />;
}

/** Convenience: plus icon */
export function PlusIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Plus} {...props} />;
}

/** Convenience: pin icon */
export function PinIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Pin} {...props} />;
}

/** Convenience: note icon */
export function NoteIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Note} {...props} />;
}

/** Convenience: quote icon */
export function QuoteIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Quote} {...props} />;
}

/** Convenience: refresh icon */
export function RefreshIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Refresh} {...props} />;
}

/** Convenience: panel left icon */
export function PanelLeftIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.PanelLeft} {...props} />;
}

/** Convenience: check icon */
export function CheckIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Check} {...props} />;
}

/** Convenience: download icon */
export function DownloadIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Download} {...props} />;
}

/** Convenience: bolt icon */
export function BoltIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Bolt} {...props} />;
}

/** Convenience: code icon */
export function CodeIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Code} {...props} />;
}

/** Convenience: more vertical icon */
export function MoreVerticalIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.MoreVertical} {...props} />;
}

/** Convenience: terminal icon */
export function TerminalIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Terminal} {...props} />;
}

/** Convenience: minus icon */
export function MinusIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Minus} {...props} />;
}

/** Convenience: play icon */
export function PlayIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Play} {...props} />;
}

/** Convenience: mask icon (soul) */
export function MaskIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Mask} {...props} />;
}

/** Convenience: chat bubble icon */
export function ChatBubbleIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.ChatBubble} {...props} />;
}

/** Convenience: arrow down icon */
export function ArrowDownIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.ArrowDown} {...props} />;
}

/** Convenience: arrow left icon (back navigation) */
export function ArrowLeftIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.ArrowLeft} {...props} />;
}

/** Convenience: chevron right icon */
export function ChevronRightIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.ChevronRight} {...props} />;
}

/** Convenience: cancel icon (X circle) */
export function CancelIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.X} {...props} />;
}

/** Convenience: tick/check icon */
export function TickIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Check} {...props} />;
}

/** Convenience: file text icon */
export function FileTextIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.FileText} {...props} />;
}

/** Convenience: brain icon */
export function BrainIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Brain} {...props} />;
}

/** Convenience: book icon */
export function BookIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Book} {...props} />;
}

/** Convenience: tag icon */
export function TagIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Tag} {...props} />;
}

/** Convenience: speed/zap icon */
export function SpeedIcon(props: Omit<IconProps, 'name'>) {
  return <Icon name={IconName.Bolt} {...props} />;
}

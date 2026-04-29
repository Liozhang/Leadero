/**
 * Lucide Icons Utility for Leadero
 *
 * This module provides access to Lucide icons as SVG strings.
 * Lucide Icons: https://lucide.dev/
 *
 * Usage:
 *   import { Icons } from '../../utils/icons';
 *   const iconHTML = Icons.get('send');
 */

// SVG icon definitions (selected Lucide icons)
const iconDefinitions: Record<string, string> = {
  // Chat & Communication
  message: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4z"/><path d="m3 7 4 3"/></svg>',
  send: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" x2="11" y1="2" y2="13"/><polygon points="22 2 15 22 11 13"/></svg>',
  user: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="4"/><path d="M5.5 21a9 9 0 0 1 13-5.5A6.5 6.5 0 0 1 18 10.5a1 1 0 0 1-1 1 8.5 8.5 0 0 1-7.5 5 8.5 8.5 0 0 1-4.5-9.5Z"/></svg>',

  // Settings & Controls
  settings: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.24 2 2 0 0 1-1.8 1.24l-.15.08a2 2 0 0 1-1.72-.56 2 2 0 0 1-1.8-2.08v-.13a2 2 0 0 1 .68-1.86 2 2 0 0 1 1.94-.37l.15.08a2 2 0 0 1 1.72.56 2 2 0 0 1 1.8 2.08v.13a2 2 0 0 1-.68 1.86 2 2 0 0 1-1.94.37l-.15-.08a2 2 0 0 1-1.72-.56 2 2 0 0 1-1.8 2.08v.13a2 2 0 0 1-1.24.68 2 2 0 0 1-1.86.68H8.22a2 2 0 0 1-2-2v-.18a2 2 0 0 1-1-1.24 2 2 0 0 1-1.8-1.24l-.15-.08a2 2 0 0 1-1.72.56 2 2 0 0 1-1.8 2.08v.13a2 2 0 0 1-.68 1.86 2 2 0 0 1-1.94.37l-.15-.08a2 2 0 0 1-1.72-.56 2 2 0 0 1-1.8-2.08v-.13a2 2 0 0 1 .68-1.86 2 2 0 0 1 1.94-.37l.15.08a2 2 0 0 1 1.72.56 2 2 0 0 1 1.8-2.08v-.13a2 2 0 0 1 .68-1.86 2 2 0 0 1-1.94-.37l-.15-.08a2 2 0 0 1-1.72-.56 2 2 0 0 1-1.8 2.08v-.13a2 2 0 0 1-1.24-.68 2 2 0 0 1-1.86-.68z"/><circle cx="12" cy="12" r="3"/></svg>',
  refresh: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 1 9 9 9.75 9.75 0 0 1 6.74 2.74L21 16"/><path d="M16 16h5v-5"/></svg>',

  // File & Attachment
  paperclip: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l1.06 1.06a1 1 0 0 0 1.41 0l5.66-5.66a1 1 0 0 0-1.41-1.41l-1.06-1.06a2 2 0 0 0-2.83 0l-4.24 4.24"/></svg>',
  download: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>',

  // Copy & Edit
  copy: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2"/></svg>',
  trash: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
  pencil: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>',
  note: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/><line x1="10" x2="8" y1="9" y2="9"/></svg>',

  // Status & Feedback
  check: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  alertCircle: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>',

  chevronDown: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
  moreVertical: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>',

  code: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 4 12 8 18"/></svg>',
  terminal: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 17"/><line x1="12" x2="20" y1="19" y2="19"/><rect width="20" height="16" x="2" y="4" rx="2"/></svg>',

  // Robot / AI
  bot: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>',

  // Soul / Personality
  mask: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12a5 5 0 0 0 5 5 8 8 0 0 0 5-5 8 8 0 0 0-5-5 5 5 0 0 0-5-5 8 8 0 0 0 5 5 8 8 0 0 0-5-5"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/></svg>',

  // Command / Action
  bolt: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12z"/><path d="M13 2l3 4"/></svg>',
  play: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  pause: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',

  search: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',

  // Close / Cancel
  x: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/></svg>',

  minus: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" x2="19" y1="12" y2="12"/></svg>',
  square: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/></svg>',

  panelLeft: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>',
  panelRight: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/></svg>',

  plus: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/></svg>',
  pin: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="17" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/></svg>',

  // Quote
  quote: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3z"/></svg>',

  // Chat Bubble (for header history icon)
  chatBubble: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4z"/><path d="m3 7 4 3"/></svg>',

  // Arrow Down (for scroll button)
  arrowDown: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="5" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>',

  // Arrow Left (for back navigation)
  arrowLeft: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" x2="5" y1="12" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>',

  // Chevron Right (for thinking expand)
  chevronRight: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>',

  // File Text (for notes/documents)
  fileText: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/><line x1="10" x2="8" y1="9" y2="9"/></svg>',

  // Brain (for model selection)
  brain: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z"/></svg>',

  // Book (for literature)
  book: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',

  // Tag (for tagging)
  tag: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>',
};

export class Icons {
  /**
   * Get an icon SVG string
   * @param iconName - Name of the icon
   * @param options - Optional configuration
   * @returns SVG string
   */
  static get(iconName: string, options: {
    size?: number;
    class?: string;
    color?: string;
  } = {}): string {
    const svg = iconDefinitions[iconName];
    if (!svg) {
      // Icon not found, use fallback (message icon)
      return iconDefinitions.message || '';
    }

    // Use simple string replacement instead of DOMParser
    // DOMParser + outerHTML can produce namespace-serialized SVG
    // that innerHTML doesn't render correctly in chrome HTML windows
    let result = svg;

    // Remove xmlns for HTML context — unnecessary in HTML5 (parsers recognize <svg> by tag name)
    // and triggers "Removed unsafe attribute" warnings in Zotero's security layer
    result = result.replace(/\s+xmlns="[^"]*"/, '');

    // Apply size - replace width/height attributes via regex
    if (options.size) {
      result = result.replace(
        /(<svg[^>]*?)\bwidth="[^"]*"/,
        `$1width="${options.size}"`
      );
      result = result.replace(
        /(<svg[^>]*?)\bheight="[^"]*"/,
        `$1height="${options.size}"`
      );
    }

    if (options.class) {
      if (result.includes('class="')) {
        result = result.replace(
          /(<svg[^>]*?)class="([^"]*)"/,
          `$1class="$2 ${options.class}"`
        );
      } else {
        result = result.replace('<svg ', `<svg class="${options.class}" `);
      }
    }

    // Apply color (stroke)
    if (options.color) {
      result = result.replace(
        /(<svg[^>]*?)stroke="[^"]*"/,
        `$1stroke="${options.color}"`
      );
    }

    return result;
  }

  /**
   * Get icon as HTML element
   * @param iconName - Name of the icon
   * @returns SVG element
   */
  static getElement(iconName: string): SVGSVGElement | null {
    const svgString = this.get(iconName);
    if (!svgString) return null;

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const element = doc.documentElement;
    return element as unknown as SVGSVGElement || null;
  }

  /**
   * Check if an icon exists
   * @param iconName - Name of the icon
   * @returns true if icon exists
   */
  static has(iconName: string): boolean {
    return iconName in iconDefinitions;
  }

  /**
   * List all available icons
   * @returns Array of icon names
   */
  static list(): string[] {
    return Object.keys(iconDefinitions);
  }

  /**
   * Add a custom icon
   * @param name - Icon name
   * @param svg - SVG string
   */
  static add(name: string, svg: string): void {
    iconDefinitions[name] = svg;
  }
}

export enum IconName {
  // Chat & Communication
  Message = 'message',
  Send = 'send',
  User = 'user',

  // Settings & Controls
  Settings = 'settings',
  Refresh = 'refresh',

  // File & Attachment
  Paperclip = 'paperclip',
  Download = 'download',

  // Copy & Edit
  Copy = 'copy',
  Trash = 'trash',
  Pencil = 'pencil',
  Note = 'note',

  // Status & Feedback
  Check = 'check',
  AlertCircle = 'alertCircle',

  ChevronDown = 'chevronDown',
  MoreVertical = 'moreVertical',

  Code = 'code',
  Terminal = 'terminal',

  // Robot / AI
  Bot = 'bot',

  // Soul / Personality
  Mask = 'mask',

  // Command / Action
  Bolt = 'bolt',
  Play = 'play',
  Pause = 'pause',

  Search = 'search',

  // Close / Cancel
  X = 'x',

  Minus = 'minus',
  Square = 'square',

  PanelLeft = 'panelLeft',
  PanelRight = 'panelRight',

  Plus = 'plus',
  Pin = 'pin',

  Quote = 'quote',

  // Navigation
  ChatBubble = 'chatBubble',
  ArrowDown = 'arrowDown',
  ArrowLeft = 'arrowLeft',
  ChevronRight = 'chevronRight',

  // File Text (notes)
  FileText = 'fileText',

  // Brain (AI/model)
  Brain = 'brain',

  // Book (literature)
  Book = 'book',

  // Tag
  Tag = 'tag',
}

export default Icons;

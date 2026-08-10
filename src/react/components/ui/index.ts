/**
 * UI component barrel export.
 *
 * Centralizes all UI primitives so consumers import from one path:
 *   import { Button, Badge, Toggle, useToast } from "../ui";
 * instead of 4+ separate relative imports. New components should be added here.
 *
 * @module react/components/ui
 */

export { default as Button } from './button';
export { Badge } from './Badge';
export { Banner } from './Banner';
export { Toggle } from './switch';
export { default as Spinner } from './Spinner';
export { default as GlobeSpinner } from './GlobeSpinner';
export { OrbitRings } from './OrbitRings';
export { default as EmptyState } from './EmptyState';
export { default as ErrorBanner } from './ErrorBanner';
export { default as ErrorBoundary } from './ErrorBoundary';
export { TabBar, type TabConfig } from './tabs';
export { Chip } from './Chip';
export { Donut } from './Donut';
export { default as DetailPanel } from './DetailPanel';
export { TagInput } from './TagInput';
export { SearchableSelect } from './SearchableSelect';
export { default as SidebarPane } from './SidebarPane';
export { TintedIcon } from './TintedIcon';
export { default as ConfirmButton } from './ConfirmButton';
export { ConfirmDialog, ConfirmProvider, useConfirm } from './ConfirmDialog';
export { ToastProvider, useToast } from './Toast';
export { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from './tooltip';

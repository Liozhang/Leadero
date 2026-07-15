/**
 * Tone System — unified semantic color architecture for UI components.
 *
 * The design system uses a single conceptual "tone" (semantic color role), but
 * each component exposes only the subset relevant to its use case:
 *
 * ┌─────────────┬──────────────────────────────────┬──────────────────────────────┐
 * │ Component   │ Tone type                        │ Values                       │
 * ├─────────────┼──────────────────────────────────┼──────────────────────────────┤
 * │ Badge       │ BadgeTone                        │ neutral info success warning │
 * │             │                                  │ danger brand                 │
 * │ Button      │ ButtonTone                       │ default danger success       │
 * │ Toast       │ ToastTone                        │ success error info warning   │
 * │ StatCard    │ StatTone (value color)           │ default brand blue green     │
 * │             │                                  │ purple                       │
 * │ StatCard    │ change.tone (trend sentiment)    │ positive negative neutral    │
 * └─────────────┴──────────────────────────────────┴──────────────────────────────┘
 *
 * Color → token mapping (all adapt to Zotero light/dark via injection):
 *   neutral  → fill-tertiary (gray)
 *   info     → accent-blue
 *   success  → accent-green
 *   warning  → accent-yellow
 *   danger   → accent-red
 *   brand    → leadero-brand (red)
 *   positive → accent-green
 *   negative → accent-red
 *
 * Why not a single Tone union for all components?
 *   - Button never needs 'info'/'warning'/'brand' (buttons are for actions,
 *     not status display).
 *   - Toast uses 'error' (not 'danger') to match common notification naming.
 *   - StatCard's value tone is decorative (brand/blue/green/purple), not
 *     semantic — it represents data categories, not states.
 *
 * Future unification: if a 5th component needs tone, extract a shared
 * `SemanticTone` base and have each component's tone extend/restrict it.
 */

// This file is documentation-only (no runtime values). The actual tone types
// are exported from each component file. Importing from here is optional.
export const TONE_DOCUMENTATION = true;

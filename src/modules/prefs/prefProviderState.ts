// ==================== Shared Mutable UI State ====================
// All module-level state for the provider/model preference panel.
// Do NOT destructure — mutations must target the object property directly.

export const providerModelState = {
  /** Whether the model form is in "add new" mode */
  modelFormIsNew: false,
  /** Whether the provider form is in "add new" mode */
  providerFormIsNew: false,
  /** Currently selected model ID in the unified list */
  currentSelectedModelId: null as string | null,
  /** Debounce timer for renderUnifiedModelList to avoid flicker on fast typing */
  renderTimer: null as ReturnType<typeof setTimeout> | null,
};

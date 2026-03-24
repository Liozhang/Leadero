export function registerShortcuts() {
  ztoolkit.Keyboard.register((ev, keyOptions) => {
    // Ctrl/Cmd + Shift + C: Open chat
    if (keyOptions.keyboard?.equals("control,shift,c")) {
      addon.hooks.onShortcuts("openChat");
    }
  });
}

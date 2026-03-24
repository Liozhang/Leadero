import { log } from "../utils/logger";

/**
 * Register reader event listeners for text selection and annotation context.
 * This provides integration with the Zotero PDF reader.
 */
export function registerReaderListeners(): void {
  try {
    Zotero.Reader.registerEventListener(
      "renderTextSelectionPopup",
      (event: any) => {
        const { doc, selectedText, position } = event;
        log("Reader text selection:", selectedText);

        // Add "Ask Claw" option to text selection popup
        // Note: This depends on Z8 API availability
        const popup = doc.querySelector("#selection-popup");
        if (popup) {
          const menuItem = doc.createElement("div");
          menuItem.textContent = "Ask Claw";
          menuItem.className = "zoteroclaw-reader-action";
          menuItem.addEventListener("click", () => {
            log(`Ask Claw about selected text: ${selectedText}`);
          });
          popup.appendChild(menuItem);
        }
      },
    );
  } catch (e) {
    log("Reader event listener registration not available:", e);
  }
}

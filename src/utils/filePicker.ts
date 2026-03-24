/**
 * Zotero 8 FilePicker Integration
 *
 * Improved file picker wrapper for export/import operations
 */

import { log } from "./logger";

/**
 * File filter definition
 */
export interface FileFilter {
  name: string;
  extensions: string[];
}

/**
 * File picker options
 */
export interface FilePickerOptions {
  title: string;
  mode?: "open" | "save" | "folder";
  defaultName?: string;
  defaultPath?: string;
  filters?: FileFilter[];
  multiple?: boolean;
}

/**
 * Common file filters
 */
export const FileFilters = {
  Markdown: { name: "Markdown", extensions: ["md", "markdown"] },
  PDF: { name: "PDF", extensions: ["pdf"] },
  Text: { name: "Text", extensions: ["txt", "text"] },
  JSON: { name: "JSON", extensions: ["json"] },
  CSV: { name: "CSV", extensions: ["csv"] },
  Word: { name: "Word", extensions: ["doc", "docx"] },
  AllFiles: { name: "All Files", extensions: ["*"] },
};

/**
 * Open file picker for opening file(s)
 */
export async function openFile(options: FilePickerOptions): Promise<string | string[] | null> {
  const FilePicker = (Zotero as any).FilePicker;

  if (!FilePicker) {
    log("FilePicker not available, using fallback");
    return openFallback(options);
  }

  const pickerOptions: any = {
    mode: "open",
    title: options.title,
    multiple: options.multiple || false,
  };

  if (options.filters && options.filters.length > 0) {
    pickerOptions.filters = options.filters.map((f) => ({
      label: f.name,
      extensions: f.extensions.join(","),
    }));
  }

  try {
    const result = await FilePicker.open(pickerOptions);
    return result;
  } catch (e) {
    log("FilePicker.open failed:", e);
    return null;
  }
}

/**
 * Open file picker for saving file
 */
export async function saveFile(options: FilePickerOptions): Promise<string | null> {
  const FilePicker = (Zotero as any).FilePicker;

  if (!FilePicker) {
    log("FilePicker not available, using fallback");
    return saveFallback(options);
  }

  const pickerOptions: any = {
    mode: "save",
    title: options.title,
    defaultName: options.defaultName || "untitled",
  };

  if (options.filters && options.filters.length > 0) {
    pickerOptions.filters = options.filters.map((f) => ({
      label: f.name,
      extensions: f.extensions.join(","),
    }));
  }

  try {
    const result = await FilePicker.save(pickerOptions);
    return result;
  } catch (e) {
    log("FilePicker.save failed:", e);
    return null;
  }
}

/**
 * Open folder picker
 */
export async function selectFolder(title: string = "Select Folder"): Promise<string | null> {
  const FilePicker = (Zotero as any).FilePicker;

  if (!FilePicker) {
    log("FilePicker not available");
    return null;
  }

  try {
    const result = await FilePicker.open({
      mode: "folder",
      title,
    });
    return result;
  } catch (e) {
    log("Folder picker failed:", e);
    return null;
  }
}

/**
 * Export content to file with file picker
 */
export async function exportToFile(
  content: string,
  defaultName: string,
  filters: FileFilter[] = [FileFilters.Markdown, FileFilters.Text, FileFilters.PDF]
): Promise<boolean> {
  const filePath = await saveFile({
    title: "Export to File",
    defaultName,
    filters,
  });

  if (!filePath) {
    return false; // User cancelled
  }

  try {
    // Use Zotero.File.putContentsAsync if available
    const File = (Zotero as any).File;
    if (File && File.putContentsAsync) {
      await File.putContentsAsync(filePath, content);
    } else {
      // Fallback to traditional method
      const IOUtils = (globalThis as any).IOUtils;
      if (IOUtils && IOUtils.writeUTF8File) {
        IOUtils.writeUTF8File(filePath, content);
      } else {
        throw new Error("No file writing method available");
      }
    }

    log(`Exported to: ${filePath}`);
    return true;
  } catch (e) {
    log("Failed to export file:", e);
    return false;
  }
}

/**
 * Import content from file with file picker
 */
export async function importFromFile(
  filters: FileFilter[] = [FileFilters.Markdown, FileFilters.Text, FileFilters.JSON]
): Promise<string | null> {
  const filePath = await openFile({
    title: "Import from File",
    filters,
  });

  if (!filePath) {
    return null; // User cancelled
  }

  try {
    // Use Zotero.File.getContentsAsync if available
    const File = (Zotero as any).File;
    if (File && File.getContentsAsync) {
      const content = await File.getContentsAsync(filePath);
      return content;
    } else {
      // Fallback to traditional method
      const IOUtils = (globalThis as any).IOUtils;
      if (IOUtils && IOUtils.readUTF8File) {
        return IOUtils.readUTF8File(filePath);
      } else {
        throw new Error("No file reading method available");
      }
    }
  } catch (e) {
    log("Failed to import file:", e);
    return null;
  }
}

/**
 * Fallback for opening files (when FilePicker is not available)
 */
function openFallback(options: FilePickerOptions): string | string[] | null {
  const nsIFilePicker = (globalThis as any).Ci.nsIFilePicker;
  if (!nsIFilePicker) {
    log("nsIFilePicker not available");
    return null;
  }

  const fp = (globalThis as any).Classes["@mozilla.org/filepicker;1"].createInstance(
    nsIFilePicker
  );

  fp.init(
    Zotero.getMainWindow(),
    options.title,
    options.multiple ? nsIFilePicker.modeOpenMultiple : nsIFilePicker.modeOpen
  );

  if (options.filters) {
    for (const filter of options.filters) {
      fp.appendFilter(filter.name, filter.extensions.map((e) => `*.${e}`).join("; "));
    }
  }

  const result = fp.show();
  if (result === nsIFilePicker.returnOK || result === nsIFilePicker.returnReplace) {
    if (options.multiple) {
      const files = fp.files;
      const paths: string[] = [];
      while (files.hasMoreElements()) {
        const file = files.getNext().QueryInterface((globalThis as any).Ci.nsIFile);
        paths.push(file.path);
      }
      return paths;
    } else {
      return fp.file.path;
    }
  }

  return null;
}

/**
 * Fallback for saving files (when FilePicker is not available)
 */
function saveFallback(options: FilePickerOptions): string | null {
  const nsIFilePicker = (globalThis as any).Ci.nsIFilePicker;
  if (!nsIFilePicker) {
    log("nsIFilePicker not available");
    return null;
  }

  const fp = (globalThis as any).Classes["@mozilla.org/filepicker;1"].createInstance(
    nsIFilePicker
  );

  fp.init(
    Zotero.getMainWindow(),
    options.title,
    nsIFilePicker.modeSave
  );

  if (options.defaultName) {
    fp.defaultString = options.defaultName;
  }

  if (options.filters) {
    for (const filter of options.filters) {
      fp.appendFilter(filter.name, filter.extensions.map((e) => `*.${e}`).join("; "));
    }
  }

  const result = fp.show();
  if (result === nsIFilePicker.returnOK || result === nsIFilePicker.returnReplace) {
    return fp.file.path;
  }

  return null;
}

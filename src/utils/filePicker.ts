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
  Images: { name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"] },
  PNG: { name: "PNG", extensions: ["png"] },
  JPEG: { name: "JPEG", extensions: ["jpg", "jpeg"] },
  GIF: { name: "GIF", extensions: ["gif"] },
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

/**
 * Open image picker for selecting an image file
 */
export async function pickImage(
  options: {
    title?: string;
    multiple?: boolean;
    maxSize?: number; // Max file size in bytes
  } = {}
): Promise<string | string[] | null> {
  const FilePicker = (Zotero as any).FilePicker;

  const pickerOptions: FilePickerOptions = {
    title: options.title || "Select Image",
    filters: [FileFilters.Images, FileFilters.PNG, FileFilters.JPEG, FileFilters.GIF, FileFilters.AllFiles],
    multiple: options.multiple || false,
  };

  // Try Zotero 8's pickImage if available
  if (FilePicker && FilePicker.pickImage) {
    try {
      log("Using Zotero 8 FilePicker.pickImage");
      const result = await FilePicker.pickImage({
        title: options.title || "Select Image",
      });
      return result;
    } catch (e) {
      log("FilePicker.pickImage failed, falling back to open:", e);
    }
  }

  // Fallback to regular file picker with image filters
  const result = await openFile(pickerOptions);

  // Validate file size if maxSize is specified
  if (result && options.maxSize) {
    const paths = Array.isArray(result) ? result : [result];
    const validPaths: string[] = [];

    for (const path of paths) {
      try {
        const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
          .createInstance((globalThis as any).Ci.nsIFile);
        file.initWithPath(path);

        if (file.fileSize <= options.maxSize) {
          validPaths.push(path);
        } else {
          log(`Image file too large: ${path} (${file.fileSize} > ${options.maxSize})`);
        }
      } catch (e) {
        log(`Failed to check file size for ${path}:`, e);
      }
    }

    if (validPaths.length === 0) {
      return null;
    }

    return options.multiple ? validPaths : validPaths[0];
  }

  return result;
}

/**
 * Pick an image and return its data URI
 */
export async function pickImageAsDataURI(
  options: {
    title?: string;
    maxSize?: number;
    maxWidth?: number;
    maxHeight?: number;
  } = {}
): Promise<string | null> {
  const filePath = await pickImage(options);

  if (!filePath) {
    return null;
  }

  if (Array.isArray(filePath)) {
    log("pickImageAsDataURI expects single image, using first result");
    if (filePath.length === 0) return null;
  }

  const path = Array.isArray(filePath) ? filePath[0] : filePath;

  try {
    // Read file as base64
    const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
      .createInstance((globalThis as any).Ci.nsIFile);
    file.initWithPath(path);

    const FileInputStream = (globalThis as any).Cc["@mozilla.org/network/file-input-stream;1"]
      .createInstance((globalThis as any).Ci.nsIFileInputStream);
    FileInputStream.init(file, 0x01, 0o444, null);

    const BinaryInputStream = (globalThis as any).Cc["@mozilla.org/binaryinputstream;1"]
      .createInstance((globalThis as any).Ci.nsIBinaryInputStream);
    BinaryInputStream.setInputStream(FileInputStream);

    const bytes = BinaryInputStream.readBytes(BinaryInputStream.available());
    BinaryInputStream.close();
    FileInputStream.close();

    // Convert to base64
    const base64 = btoa(Array.from(bytes, (byte: number) => String.fromCharCode(byte)).join(""));

    // Detect MIME type from extension
    const ext = path.split(".").pop()?.toLowerCase() || "png";
    const mimeTypes: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      bmp: "image/bmp",
      svg: "image/svg+xml",
    };
    const mimeType = mimeTypes[ext] || "image/png";

    return `data:${mimeType};base64,${base64}`;
  } catch (e) {
    log("Failed to read image as data URI:", e);
    return null;
  }
}

/**
 * Get image file info
 */
export async function getImageInfo(filePath: string): Promise<{
  width?: number;
  height?: number;
  size?: number;
  mimeType?: string;
} | null> {
  try {
    const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
      .createInstance((globalThis as any).Ci.nsIFile);
    file.initWithPath(filePath);

    const ext = filePath.split(".").pop()?.toLowerCase() || "png";
    const mimeTypes: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      bmp: "image/bmp",
      svg: "image/svg+xml",
    };

    return {
      size: file.fileSize,
      mimeType: mimeTypes[ext] || "image/png",
    };
  } catch (e) {
    log("Failed to get image info:", e);
    return null;
  }
}

/**
 * Validate if file is an image
 */
export function isImageFile(filePath: string): boolean {
  const ext = filePath.split(".").pop()?.toLowerCase() || "";
  return ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(ext);
}

/**
 * Zotero 8 FilePicker Integration
 *
 * Improved file picker wrapper for export/import operations
 */

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface FilePickerOptions {
  title: string;
  mode?: "open" | "save" | "folder";
  defaultName?: string;
  defaultPath?: string;
  filters?: FileFilter[];
  multiple?: boolean;
}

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

export async function openFile(options: FilePickerOptions): Promise<string | string[] | null> {
  const FilePicker = (Zotero as any).FilePicker;

  if (!FilePicker) {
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
    return null;
  }
}

export async function saveFile(options: FilePickerOptions): Promise<string | null> {
  const FilePicker = (Zotero as any).FilePicker;

  if (!FilePicker) {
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
    return null;
  }
}

export async function selectFolder(title: string = "Select Folder"): Promise<string | null> {
  const FilePicker = (Zotero as any).FilePicker;

  if (!FilePicker) {
    return null;
  }

  try {
    const result = await FilePicker.open({
      mode: "folder",
      title,
    });
    return result;
  } catch (e) {
    return null;
  }
}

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

    return true;
  } catch (e) {
    return false;
  }
}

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
    return null;
  }
}

function openFallback(options: FilePickerOptions): string | string[] | null {
  const nsIFilePicker = (globalThis as any).Ci.nsIFilePicker;
  if (!nsIFilePicker) {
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

function saveFallback(options: FilePickerOptions): string | null {
  const nsIFilePicker = (globalThis as any).Ci.nsIFilePicker;
  if (!nsIFilePicker) {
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
      const result = await FilePicker.pickImage({
        title: options.title || "Select Image",
      });
      return result;
    } catch (e) {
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
        }
      } catch (e) {
      }
    }

    if (validPaths.length === 0) {
      return null;
    }

    return options.multiple ? validPaths : validPaths[0];
  }

  return result;
}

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
    if (filePath.length === 0) return null;
  }

  const path = Array.isArray(filePath) ? filePath[0] : filePath;

  try {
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
    return null;
  }
}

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
    return null;
  }
}

export function isImageFile(filePath: string): boolean {
  const ext = filePath.split(".").pop()?.toLowerCase() || "";
  return ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(ext);
}

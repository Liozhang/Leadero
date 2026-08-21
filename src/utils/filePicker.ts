/**
 * File Picker Integration for Zotero 8
 *
 * Wraps Zotero's FilePicker class (chrome://zotero/content/modules/filePicker.mjs).
 * Zotero.FilePicker is a class — use `new` + `init()` + `show()`, not static methods.
 * The wrapper exposes async functions returning string paths.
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

// Cache the FilePicker class once loaded
let _FPClass: any = null;
let _FPLoaded = false;

/**
 * Get Zotero's FilePicker class.
 * Zotero 8 exposes it via ChromeUtils.importESModule.
 * It is a class with prototype constants (modeOpen, returnOK, etc.)
 * and an async show() method that returns a promise.
 */
async function getFPClass(): Promise<any | null> {
  if (_FPLoaded) return _FPClass;
  _FPLoaded = true;

  try {
    const mod = ChromeUtils.importESModule(
      "chrome://zotero/content/modules/filePicker.mjs",
    );
    _FPClass = mod.FilePicker;
    return _FPClass;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return null;
  }
}

function getMainWindow(): any {
  return Zotero.getMainWindow?.() ?? (Zotero as any).getMainWindow?.();
}

export async function openFile(options: FilePickerOptions): Promise<string | string[] | null> {
  const FP = await getFPClass();
  if (!FP) return null;

  try {
    const fp = new FP();
    fp.init(
      getMainWindow(),
      options.title,
      options.multiple ? FP.modeOpenMultiple : FP.modeOpen,
    );

    if (options.filters) {
      for (const filter of options.filters) {
        fp.appendFilter(filter.name, filter.extensions.map((e) => `*.${e}`).join("; "));
      }
    }
    fp.appendFilters(FP.filterAll);

    const result = await fp.show();
    if (result === FP.returnOK || result === FP.returnReplace) {
      if (options.multiple) return fp.files;
      return fp.file;
    }
    return null;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return null;
  }
}

export async function saveFile(options: FilePickerOptions): Promise<string | null> {
  const FP = await getFPClass();
  if (!FP) return null;

  try {
    const fp = new FP();
    fp.init(getMainWindow(), options.title, FP.modeSave);

    if (options.defaultName) {
      fp.defaultString = options.defaultName;
    }

    if (options.filters) {
      for (const filter of options.filters) {
        fp.appendFilter(filter.name, filter.extensions.map((e) => `*.${e}`).join("; "));
      }
    }
    fp.appendFilters(FP.filterAll);

    const result = await fp.show();
    if (result === FP.returnOK || result === FP.returnReplace) {
      return fp.file;
    }
    return null;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return null;
  }
}

export async function selectFolder(title: string = "Select Folder"): Promise<string | null> {
  const FP = await getFPClass();
  if (!FP) return null;

  try {
    const fp = new FP();
    fp.init(getMainWindow(), title, FP.modeGetFolder);

    const result = await fp.show();
    if (result === FP.returnOK) {
      return fp.file;
    }
    return null;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return null;
  }
}

export async function exportToFile(
  content: string,
  defaultName: string,
  filters: FileFilter[] = [FileFilters.Markdown, FileFilters.Text, FileFilters.PDF],
): Promise<boolean> {
  const filePath = await saveFile({
    title: "Export to File",
    defaultName,
    filters,
  });

  if (!filePath) return false;

  try {
    const File = (Zotero as any).File;
    if (File && File.putContentsAsync) {
      await File.putContentsAsync(filePath, content);
    } else {
      const IOUtils = (globalThis as any).IOUtils;
      if (IOUtils && IOUtils.writeUTF8) {
        await IOUtils.writeUTF8(filePath, content);
      } else {
        throw new Error("No file writing method available");
      }
    }
    return true;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return false;
  }
}

export async function importFromFile(
  filters: FileFilter[] = [FileFilters.Markdown, FileFilters.Text, FileFilters.JSON],
): Promise<string | null> {
  const filePath = await openFile({
    title: "Import from File",
    filters,
  });

  if (!filePath) return null;

  try {
    const File = (Zotero as any).File;
    if (File && File.getContentsAsync) {
      const content = await File.getContentsAsync(filePath);
      return content;
    } else {
      const IOUtils = (globalThis as any).IOUtils;
      if (IOUtils && IOUtils.readUTF8) {
        return await IOUtils.readUTF8(filePath);
      } else {
        throw new Error("No file reading method available");
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return null;
  }
}

export async function pickImage(
  options: {
    title?: string;
    multiple?: boolean;
    maxSize?: number;
  } = {},
): Promise<string | string[] | null> {
  const result = await openFile({
    title: options.title || "Select Image",
    filters: [FileFilters.Images, FileFilters.PNG, FileFilters.JPEG, FileFilters.GIF, FileFilters.AllFiles],
    multiple: options.multiple || false,
  });

  if (result && options.maxSize) {
    const paths = Array.isArray(result) ? result : [result];
    const validPaths: string[] = [];

    for (const path of paths) {
      try {
        const IOUtils = (globalThis as any).IOUtils;
        if (IOUtils && IOUtils.stat) {
          const info = await IOUtils.stat(path);
          if (info.size <= options.maxSize) {
            validPaths.push(path);
          }
        }
      } catch (e) {
        Zotero.debug('[Leadero] filePicker: stat file ' + path + ' failed: ' + e);
      }
    }

    if (validPaths.length === 0) return null;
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
  } = {},
): Promise<string | null> {
  const filePath = await pickImage(options);
  if (!filePath) return null;
  if (Array.isArray(filePath) && filePath.length === 0) return null;

  const path = Array.isArray(filePath) ? filePath[0] : filePath;

  try {
    const IOUtils = (globalThis as any).IOUtils;
    if (IOUtils && IOUtils.read) {
      const bytes = new Uint8Array(await IOUtils.read(path));
      const base64 = btoa(Array.from(bytes, (byte: number) => String.fromCharCode(byte)).join(""));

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
    }
    return null;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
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
    const IOUtils = (globalThis as any).IOUtils;
    if (IOUtils && IOUtils.stat) {
      const info = await IOUtils.stat(filePath);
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
        size: info.size,
        mimeType: mimeTypes[ext] || "image/png",
      };
    }
    return null;
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
    return null;
  }
}

export function isImageFile(filePath: string): boolean {
  const ext = filePath.split(".").pop()?.toLowerCase() || "";
  return ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(ext);
}

/**
 * Save binary data (Uint8Array) to a file via file picker.
 * Uses IOUtils.write() for binary file writing.
 */
export async function exportBinaryToFile(
  content: Uint8Array,
  defaultName: string,
  filters: FileFilter[] = [FileFilters.Word],
): Promise<string | null> {
  const filePath = await saveFile({
    title: "Save Document",
    defaultName,
    filters,
  });
  if (!filePath) return null;

  const IOUtils = (globalThis as any).IOUtils;
  if (IOUtils && IOUtils.write) {
    await IOUtils.write(filePath, content);
    return filePath;
  }
  throw new Error("IOUtils.write not available");
}

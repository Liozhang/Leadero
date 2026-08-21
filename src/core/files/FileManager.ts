/**
 * Zotero 8 File API Integration
 *
 * Comprehensive file operations including reading, writing, file dialogs,
 * attachment management, and import/export functionality
 */

import {
  openFile,
  saveFile,
  exportToFile,
  FileFilters,
  type FileFilter,
} from "../../utils/filePicker";

export interface OpenFileDialogOptions {
  title?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
  multiple?: boolean;
}

export interface FileImportResult {
  filePath: string;
  content: string;
}

export interface FileStats {
  path: string;
  exists: boolean;
  size?: number;
  isFile?: boolean;
  isDirectory?: boolean;
  lastModified?: number;
}

/**
 * FileManager class
 *
 * Provides comprehensive file operations for Zotero 8 plugin
 */
class FileManager {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  // ========================================
  // ========================================

  async getContentsAsync(filePath: string): Promise<string> {
    const File = (Zotero as any).File;

    if (File && File.getContentsAsync) {
      return await File.getContentsAsync(filePath);
    }

    const IOUtils = (globalThis as any).IOUtils;
    if (IOUtils && IOUtils.readUTF8File) {
      return await IOUtils.readUTF8File(filePath);
    }

    // Fallback to traditional method
    return await this.readContentsLegacy(filePath);
  }

  async getBinaryContentsAsync(filePath: string): Promise<ArrayBuffer> {
    const File = (Zotero as any).File;

    if (File && File.getBinaryContentsAsync) {
      return await File.getBinaryContentsAsync(filePath);
    }

    return await this.readBinaryContentsLegacy(filePath);
  }

  pathToFile(path: string): nsIFile | null {
    if (!path || typeof path !== "string" || !path.trim()) {
      return null;
    }
    const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
      .createInstance((globalThis as any).Ci.nsIFile);
    file.initWithPath(path);
    return file;
  }

  // ========================================
  // ========================================

  async putContentsAsync(filePath: string, content: string): Promise<void> {
    const File = (Zotero as any).File;

    if (File && File.putContentsAsync) {
      await File.putContentsAsync(filePath, content);
    } else {
      const IOUtils = (globalThis as any).IOUtils;
      if (IOUtils && IOUtils.writeUTF8File) {
        await IOUtils.writeUTF8File(filePath, content);
      } else {
        throw new Error("No file writing method available");
      }
    }
  }

  async saveToAttachments(
    itemID: number,
    fileName: string,
    content: string
  ): Promise<number> {
    const item = Zotero.Items.get(itemID);
    if (!item) {
      throw new Error(`Item ${itemID} not found`);
    }

    const tmpDir = (Zotero as any).getTempDirectory();
    const tmpFile = tmpDir.clone();
    tmpFile.append(fileName);

    try {
      await this.putContentsAsync(tmpFile.path, content);

      const attachment = await Zotero.Attachments.importFromFile({
        file: tmpFile,
        parentItemID: itemID,
      });

      const attachmentID = attachment.id;
      return attachmentID;
    } finally {
      try {
        if (tmpFile.exists()) {
          tmpFile.remove(false);
        }
      } catch (e) {
        Zotero.debug("[Leadero] FileManager temp file cleanup error: " + e);
      }
    }
  }

  // ========================================
  // ========================================

  exists(filePath: string): boolean {
    try {
      const file = this.pathToFile(filePath);
      if (!file) return false;
      return file.exists();
    } catch (_e) {
      return false;
    }
  }

  async delete(filePath: string): Promise<boolean> {
    try {
      const file = this.pathToFile(filePath);
      if (!file) return false;

      if (!file.exists()) {
        return false;
      }

      file.remove(false);

      return true;
    } catch (_e) {
      return false;
    }
  }

  getAttachmentPath(itemID: number): string | null {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.isAttachment()) {
        return null;
      }

      const path = item.getFilePath();
      if (path) {
        return path;
      }

      // If sync fails, return null (async would require different API usage)
      return null;
    } catch (_e) {
      return null;
    }
  }

  async getAttachmentPathAsync(itemID: number): Promise<string | null> {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.isAttachment()) {
        return null;
      }

      if (item.getFilePathAsync) {
        const path = await item.getFilePathAsync();
        return path || null;
      }

      return item.getFilePath() || null;
    } catch (_e) {
      return null;
    }
  }

  async getFileStats(filePath: string): Promise<FileStats> {
    try {
      const file = this.pathToFile(filePath);
      if (!file) {
        return {
          path: filePath,
          exists: false,
        };
      }

      return {
        path: filePath,
        exists: file.exists(),
        isFile: file.isFile(),
        isDirectory: file.isDirectory(),
        size: file.fileSize ?? 0,
        lastModified: file.lastModifiedTime ?? 0,
      };
    } catch (_e) {
      return {
        path: filePath,
        exists: false,
      };
    }
  }

  async createDirectory(dirPath: string): Promise<boolean> {
    try {
      const dir = this.pathToFile(dirPath);
      if (!dir) return false;

      if (dir.exists()) {
        return dir.isDirectory();
      }

      dir.create((globalThis as any).Ci.nsIFile.DIRECTORY_TYPE, 0o755);

      return true;
    } catch (_e) {
      return false;
    }
  }

  // ========================================
  // ========================================

  async openFileDialog(options: OpenFileDialogOptions = {}): Promise<string | null> {
    try {
      const result = await openFile({
        title: options.title || "Select File",
        filters: options.filters,
        multiple: false,
      });

      if (Array.isArray(result)) {
        return result.length > 0 ? result[0] : null;
      }

      return result;
    } catch (_e) {
      return null;
    }
  }

  async openMultipleFilesDialog(options: OpenFileDialogOptions = {}): Promise<string[]> {
    try {
      const result = await openFile({
        title: options.title || "Select Files",
        filters: options.filters,
        multiple: true,
      });

      if (!result) return [];
      if (Array.isArray(result)) return result;
      return [result];
    } catch (_e) {
      return [];
    }
  }

  async saveFileDialog(
    defaultName: string,
    content: string,
    filters?: FileFilter[]
  ): Promise<boolean> {
    try {
      return await exportToFile(
        content,
        defaultName,
        filters || [FileFilters.Text, FileFilters.Markdown, FileFilters.JSON]
      );
    } catch (_e) {
      return false;
    }
  }

  async selectFolderDialog(title: string = "Select Folder"): Promise<string | null> {
    try {
      const { selectFolder } = await import("../../utils/filePicker");
      return await selectFolder(title);
    } catch (_e) {
      return null;
    }
  }

  // ========================================
  // Import/Export Operations
  // ========================================

  async importFromFile(filters?: FileFilter[]): Promise<FileImportResult | null> {
    try {
      const result = await this.openFileDialog({ filters });

      if (!result) {
        return null; // User cancelled
      }

      const content = await this.getContentsAsync(result);

      return {
        filePath: result,
        content,
      };
    } catch (_e) {
      return null;
    }
  }

  async exportToFile(
    content: string,
    defaultName: string,
    filters?: FileFilter[]
  ): Promise<string | null> {
    try {
      const result = await saveFile({
        title: "Export to File",
        defaultName,
        filters: filters || [FileFilters.Text, FileFilters.Markdown],
      });

      if (!result) {
        return null; // User cancelled
      }

      await this.putContentsAsync(result, content);

      return result;
    } catch (_e) {
      return null;
    }
  }

  async importJSON<T = any>(filters?: FileFilter[]): Promise<T | null> {
    const result = await this.importFromFile(
      filters || [FileFilters.JSON, FileFilters.Text]
    );

    if (!result) {
      return null;
    }

    try {
      return JSON.parse(result.content) as T;
    } catch (_e) {
      return null;
    }
  }

  async exportJSON(
    data: any,
    defaultName: string,
    pretty: boolean = true
  ): Promise<string | null> {
    const content = JSON.stringify(data, null, pretty ? 2 : 0);
    return await this.exportToFile(content, defaultName, [FileFilters.JSON]);
  }

  // ========================================
  // ========================================

  private async readContentsLegacy(filePath: string): Promise<string> {
    const file = this.pathToFile(filePath);
    if (!file) throw new Error(`Invalid file path: "${filePath}"`);

    const FileInputStream = (globalThis as any).Cc[
      "@mozilla.org/network/file-input-stream;1"
    ].createInstance((globalThis as any).Ci.nsIFileInputStream);

    FileInputStream.init(file, 0x01, 0o444, null);

    const BinaryInputStream = (globalThis as any).Cc[
      "@mozilla.org/binaryinputstream;1"
    ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);

    BinaryInputStream.setInputStream(FileInputStream);

    try {
      const bytes = BinaryInputStream.readBytes(BinaryInputStream.available());

      const decoder = new TextDecoder();
      return decoder.decode(
        new Uint8Array(Array.from(bytes, (byte: string) => byte.charCodeAt(0)))
      );
    } finally {
      BinaryInputStream.close();
      FileInputStream.close();
    }
  }

  private async readBinaryContentsLegacy(filePath: string): Promise<ArrayBuffer> {
    const file = this.pathToFile(filePath);
    if (!file) throw new Error(`Invalid file path: "${filePath}"`);

    const FileInputStream = (globalThis as any).Cc[
      "@mozilla.org/network/file-input-stream;1"
    ].createInstance((globalThis as any).Ci.nsIFileInputStream);

    FileInputStream.init(file, 0x01, 0o444, null);

    const BinaryInputStream = (globalThis as any).Cc[
      "@mozilla.org/binaryinputstream;1"
    ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);

    BinaryInputStream.setInputStream(FileInputStream);

    try {
      const bytes = BinaryInputStream.readBytes(BinaryInputStream.available());

      const array = new Uint8Array(Array.from(bytes, (byte: string) => byte.charCodeAt(0)));
      return array.buffer;
    } finally {
      BinaryInputStream.close();
      FileInputStream.close();
    }
  }

  getFileExtension(filePath: string): string {
    const parts = filePath.split(".");
    return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "";
  }

  getFileName(filePath: string): string {
    const parts = filePath.split(/[/\\]/);
    return parts[parts.length - 1] || "";
  }

  getDirectory(filePath: string): string {
    const parts = filePath.split(/[/\\]/);
    parts.pop();
    return parts.join("/") || ".";
  }

  joinPath(...segments: string[]): string {
    return segments
      .join("/")
      .replace(/\/+/g, "/")
      .replace(/^\//, "");
  }

  getTempDirectory(): string {
    const tmpDir = (Zotero as any).getTempDirectory();
    return tmpDir.path;
  }

  getTempFile(fileName: string): string {
    const tmpDir = this.getTempDirectory();
    return this.joinPath(tmpDir, fileName);
  }

  async readFileInChunks(
    filePath: string,
    chunkSize: number = 1024 * 1024, // 1MB default
    onChunk: (chunk: string, offset: number) => void
  ): Promise<void> {
    const file = this.pathToFile(filePath);
    if (!file) throw new Error(`Invalid file path: "${filePath}"`);
    const totalSize = file.fileSize ?? 0;

    const FileInputStream = (globalThis as any).Cc[
      "@mozilla.org/network/file-input-stream;1"
    ].createInstance((globalThis as any).Ci.nsIFileInputStream);

    FileInputStream.init(file, 0x01, 0o444, null);

    const BinaryInputStream = (globalThis as any).Cc[
      "@mozilla.org/binaryinputstream;1"
    ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);

    BinaryInputStream.setInputStream(FileInputStream);

    try {
      let offset = 0;
      while (offset < totalSize) {
        const bytesToRead = Math.min(chunkSize, totalSize - offset);
        const bytes = BinaryInputStream.readBytes(bytesToRead);

        const chunk = new TextDecoder().decode(
          new Uint8Array(Array.from(bytes, (byte: string) => byte.charCodeAt(0)))
        );

        onChunk(chunk, offset);
        offset += bytesToRead;
      }
    } finally {
      BinaryInputStream.close();
      FileInputStream.close();
    }
  }

  async watchFile(
    filePath: string,
    callback: (path: string) => void,
    interval: number = 1000
  ): Promise<() => void> {
    let lastModified = 0;
    let running = true;

    const check = async () => {
      if (!running) return;

      const stats = await this.getFileStats(filePath);
      if (stats.exists && stats.lastModified && stats.lastModified !== lastModified) {
        lastModified = stats.lastModified;
        callback(filePath);
      }

      if (running) {
        (globalThis as any).setTimeout(check, interval);
      }
    };

    const initialStats = await this.getFileStats(filePath);
    if (initialStats.lastModified) {
      lastModified = initialStats.lastModified;
    }

    check();

    return () => {
      running = false;
    };
  }

  async batchRead(filePaths: string[]): Promise<Map<string, string>> {
    const results = new Map<string, string>();

    await Promise.all(
      filePaths.map(async (path) => {
        try {
          const content = await this.getContentsAsync(path);
          results.set(path, content);
        } catch (e) {
          Zotero.debug("[Leadero] FileManager batchRead file error: " + e);
        }
      })
    );

    return results;
  }

  async batchWrite(files: Map<string, string>): Promise<number> {
    let written = 0;

    for (const [path, content] of files.entries()) {
      try {
        await this.putContentsAsync(path, content);
        written++;
      } catch (e) {
        Zotero.debug("[Leadero] FileManager batchWrite file error: " + e);
      }
    }

    return written;
  }

  async findFiles(
    directory: string,
    pattern: string,
    recursive: boolean = true
  ): Promise<string[]> {
    const results: string[] = [];

    try {
      const dir = this.pathToFile(directory);
      if (!dir) return results;

      if (!dir.exists() || !dir.isDirectory()) {
        return results;
      }

      const entries = dir.directoryEntries;
      const regex = new RegExp(pattern);

      while (entries.hasMoreElements()) {
        const next = entries.getNext();
        if (!next) continue;
        const QueryInterface = next.QueryInterface;
        if (!QueryInterface) continue;
        const entry = QueryInterface((globalThis as any).Ci.nsIFile) as nsIFile;

        if (entry.isFile()) {
          if (regex.test(entry.leafName)) {
            results.push(entry.path);
          }
        } else if (entry.isDirectory() && recursive) {
          const subResults = await this.findFiles(entry.path, pattern, true);
          results.push(...subResults);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] FileManager findFiles error: " + e);
    }

    return results;
  }

  formatFileSize(bytes: number): string {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(1)} ${units[unitIndex]}`;
  }

  isValidPath(filePath: string): boolean {
    try {
      this.pathToFile(filePath);
      return true;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\files\FileManager: " + e);
      return false;
    }
  }

  sanitizeFileName(fileName: string): string {
    return fileName
      .replace(/[<>:"/\\|?*]/g, "_")
      .replace(/\s+/g, "_")
      .slice(0, 255); // Limit length
  }

  createUniqueFileName(baseName: string, extension: string): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).slice(2, 8);
    return `${this.sanitizeFileName(baseName)}_${timestamp}_${random}.${extension}`;
  }
}

const fileManager = new FileManager();

export default fileManager;
export { FileManager };

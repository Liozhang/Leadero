/**
 * Zotero 8 File API Integration
 *
 * Comprehensive file operations including reading, writing, file dialogs,
 * attachment management, and import/export functionality
 */

import { log } from "../../utils/logger";
import {
  openFile,
  saveFile,
  exportToFile,
  importFromFile,
  FileFilters,
  type FileFilter,
} from "../../utils/filePicker";

/**
 * File dialog options
 */
export interface OpenFileDialogOptions {
  title?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
  multiple?: boolean;
}

/**
 * File import result
 */
export interface FileImportResult {
  filePath: string;
  content: string;
}

/**
 * File statistics
 */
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

  /**
   * Initialize the FileManager
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    log("FileManager initialized");
  }

  // ========================================
  // File Reading Operations
  // ========================================

  /**
   * Read file contents as text
   */
  async getContentsAsync(filePath: string): Promise<string> {
    try {
      const File = (Zotero as any).File;

      if (File && File.getContentsAsync) {
        return await File.getContentsAsync(filePath);
      }

      // Fallback to IOUtils
      const IOUtils = (globalThis as any).IOUtils;
      if (IOUtils && IOUtils.readUTF8File) {
        return await IOUtils.readUTF8File(filePath);
      }

      // Fallback to traditional method
      return await this.readContentsLegacy(filePath);
    } catch (e) {
      log(`Failed to read file ${filePath}:`, e);
      throw e;
    }
  }

  /**
   * Read file contents as binary (ArrayBuffer)
   */
  async getBinaryContentsAsync(filePath: string): Promise<ArrayBuffer> {
    try {
      const File = (Zotero as any).File;

      if (File && File.getBinaryContentsAsync) {
        return await File.getBinaryContentsAsync(filePath);
      }

      // Fallback implementation
      return await this.readBinaryContentsLegacy(filePath);
    } catch (e) {
      log(`Failed to read binary file ${filePath}:`, e);
      throw e;
    }
  }

  /**
   * Convert path string to nsIFile object
   */
  pathToFile(path: string): nsIFile {
    try {
      const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
        .createInstance((globalThis as any).Ci.nsIFile);
      file.initWithPath(path);
      return file;
    } catch (e) {
      log(`Failed to convert path to file: ${path}`, e);
      throw e;
    }
  }

  // ========================================
  // File Writing Operations
  // ========================================

  /**
   * Write content to a file
   */
  async putContentsAsync(filePath: string, content: string): Promise<void> {
    try {
      const File = (Zotero as any).File;

      if (File && File.putContentsAsync) {
        await File.putContentsAsync(filePath, content);
      } else {
        // Fallback to IOUtils
        const IOUtils = (globalThis as any).IOUtils;
        if (IOUtils && IOUtils.writeUTF8File) {
          await IOUtils.writeUTF8File(filePath, content);
        } else {
          throw new Error("No file writing method available");
        }
      }

      log(`Wrote content to file: ${filePath}`);
    } catch (e) {
      log(`Failed to write file ${filePath}:`, e);
      throw e;
    }
  }

  /**
   * Save content as an attachment to a Zotero item
   */
  async saveToAttachments(
    itemID: number,
    fileName: string,
    content: string
  ): Promise<number> {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item) {
        throw new Error(`Item ${itemID} not found`);
      }

      // Create temporary file
      const tmpDir = (Zotero as any).getTempDirectory();
      const tmpFile = tmpDir.clone();
      tmpFile.append(fileName);

      // Write content to temp file
      await this.putContentsAsync(tmpFile.path, content);

      // Import as attachment
      const attachment = await Zotero.Attachments.importFromFile({
        file: tmpFile,
        parentItemID: itemID,
      });

      // Clean up temp file
      try {
        if (tmpFile.exists()) {
          tmpFile.remove(false);
        }
      } catch (e) {
        log("Failed to remove temp file:", e);
      }

      const attachmentID = attachment.id;
      log(`Saved attachment "${fileName}" to item ${itemID}, attachment ID: ${attachmentID}`);
      return attachmentID;
    } catch (e) {
      log(`Failed to save attachment to item ${itemID}:`, e);
      throw e;
    }
  }

  // ========================================
  // File Management Operations
  // ========================================

  /**
   * Check if a file exists
   */
  exists(filePath: string): boolean {
    try {
      const file = this.pathToFile(filePath);
      return file.exists();
    } catch (e) {
      log(`Failed to check file existence: ${filePath}`, e);
      return false;
    }
  }

  /**
   * Delete a file
   */
  async delete(filePath: string): Promise<boolean> {
    try {
      const file = this.pathToFile(filePath);

      if (!file.exists()) {
        log(`File does not exist: ${filePath}`);
        return false;
      }

      // Remove file
      file.remove(false);

      log(`Deleted file: ${filePath}`);
      return true;
    } catch (e) {
      log(`Failed to delete file ${filePath}:`, e);
      return false;
    }
  }

  /**
   * Get the file path for an attachment
   */
  getAttachmentPath(itemID: number): string | null {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.isAttachment()) {
        return null;
      }

      // Try synchronous method first
      const path = item.getFilePath();
      if (path) {
        return path;
      }

      // If sync fails, return null (async would require different API usage)
      return null;
    } catch (e) {
      log(`Failed to get attachment path for item ${itemID}:`, e);
      return null;
    }
  }

  /**
   * Get attachment path asynchronously
   */
  async getAttachmentPathAsync(itemID: number): Promise<string | null> {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item || !item.isAttachment()) {
        return null;
      }

      // Try async method
      if (item.getFilePathAsync) {
        const path = await item.getFilePathAsync();
        return path || null;
      }

      // Fallback to sync
      return item.getFilePath() || null;
    } catch (e) {
      log(`Failed to get attachment path for item ${itemID}:`, e);
      return null;
    }
  }

  /**
   * Get file statistics
   */
  async getFileStats(filePath: string): Promise<FileStats> {
    try {
      const file = this.pathToFile(filePath);

      return {
        path: filePath,
        exists: file.exists(),
        isFile: file.isFile(),
        isDirectory: file.isDirectory(),
        size: file.fileSize || 0,
        lastModified: file.lastModifiedTime || 0,
      };
    } catch (e) {
      log(`Failed to get file stats for ${filePath}:`, e);
      return {
        path: filePath,
        exists: false,
      };
    }
  }

  /**
   * Create directory if it doesn't exist
   */
  async createDirectory(dirPath: string): Promise<boolean> {
    try {
      const dir = this.pathToFile(dirPath);

      if (dir.exists()) {
        return dir.isDirectory();
      }

      // Create directory with parents
      dir.create((globalThis as any).Ci.nsIFile.DIRECTORY_TYPE, 0o755);

      log(`Created directory: ${dirPath}`);
      return true;
    } catch (e) {
      log(`Failed to create directory ${dirPath}:`, e);
      return false;
    }
  }

  // ========================================
  // File Dialog Operations
  // ========================================

  /**
   * Open file dialog
   */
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
    } catch (e) {
      log("Failed to open file dialog:", e);
      return null;
    }
  }

  /**
   * Open multiple files dialog
   */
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
    } catch (e) {
      log("Failed to open multiple files dialog:", e);
      return [];
    }
  }

  /**
   * Save file dialog
   */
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
    } catch (e) {
      log("Failed to save file dialog:", e);
      return false;
    }
  }

  /**
   * Select folder dialog
   */
  async selectFolderDialog(title: string = "Select Folder"): Promise<string | null> {
    try {
      const { selectFolder } = await import("../../utils/filePicker");
      return await selectFolder(title);
    } catch (e) {
      log("Failed to select folder:", e);
      return null;
    }
  }

  // ========================================
  // Import/Export Operations
  // ========================================

  /**
   * Import content from file
   */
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
    } catch (e) {
      log("Failed to import from file:", e);
      return null;
    }
  }

  /**
   * Export content to file
   */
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

      log(`Exported content to: ${result}`);
      return result;
    } catch (e) {
      log("Failed to export to file:", e);
      return null;
    }
  }

  /**
   * Import JSON from file
   */
  async importJSON<T = any>(filters?: FileFilter[]): Promise<T | null> {
    const result = await this.importFromFile(
      filters || [FileFilters.JSON, FileFilters.Text]
    );

    if (!result) {
      return null;
    }

    try {
      return JSON.parse(result.content) as T;
    } catch (e) {
      log(`Failed to parse JSON from ${result.filePath}:`, e);
      return null;
    }
  }

  /**
   * Export JSON to file
   */
  async exportJSON(
    data: any,
    defaultName: string,
    pretty: boolean = true
  ): Promise<string | null> {
    const content = JSON.stringify(data, null, pretty ? 2 : 0);
    return await this.exportToFile(content, defaultName, [FileFilters.JSON]);
  }

  // ========================================
  // Helper Methods
  // ========================================

  /**
   * Legacy method to read file contents
   */
  private async readContentsLegacy(filePath: string): Promise<string> {
    const file = this.pathToFile(filePath);

    const FileInputStream = (globalThis as any).Cc[
      "@mozilla.org/network/file-input-stream;1"
    ].createInstance((globalThis as any).Ci.nsIFileInputStream);

    FileInputStream.init(file, 0x01, 0o444, null);

    const BinaryInputStream = (globalThis as any).Cc[
      "@mozilla.org/binaryinputstream;1"
    ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);

    BinaryInputStream.setInputStream(FileInputStream);

    const bytes = BinaryInputStream.readBytes(BinaryInputStream.available());
    BinaryInputStream.close();
    FileInputStream.close();

    // Decode bytes to string
    const decoder = new TextDecoder();
    return decoder.decode(
      new Uint8Array(Array.from(bytes, (byte: string) => byte.charCodeAt(0)))
    );
  }

  /**
   * Legacy method to read binary contents
   */
  private async readBinaryContentsLegacy(filePath: string): Promise<ArrayBuffer> {
    const file = this.pathToFile(filePath);

    const FileInputStream = (globalThis as any).Cc[
      "@mozilla.org/network/file-input-stream;1"
    ].createInstance((globalThis as any).Ci.nsIFileInputStream);

    FileInputStream.init(file, 0x01, 0o444, null);

    const BinaryInputStream = (globalThis as any).Cc[
      "@mozilla.org/binaryinputstream;1"
    ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);

    BinaryInputStream.setInputStream(FileInputStream);

    const bytes = BinaryInputStream.readBytes(BinaryInputStream.available());
    BinaryInputStream.close();
    FileInputStream.close();

    // Convert to ArrayBuffer
    const array = new Uint8Array(Array.from(bytes, (byte: string) => byte.charCodeAt(0)));
    return array.buffer;
  }

  /**
   * Get file extension
   */
  getFileExtension(filePath: string): string {
    const parts = filePath.split(".");
    return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "";
  }

  /**
   * Get file name from path
   */
  getFileName(filePath: string): string {
    const parts = filePath.split(/[/\\]/);
    return parts[parts.length - 1] || "";
  }

  /**
   * Get directory from path
   */
  getDirectory(filePath: string): string {
    const parts = filePath.split(/[/\\]/);
    parts.pop();
    return parts.join("/") || ".";
  }

  /**
   * Join path segments
   */
  joinPath(...segments: string[]): string {
    return segments
      .join("/")
      .replace(/\/+/g, "/")
      .replace(/^\//, "");
  }

  /**
   * Get temp directory path
   */
  getTempDirectory(): string {
    const tmpDir = (Zotero as any).getTempDirectory();
    return tmpDir.path;
  }

  /**
   * Get temp file path
   */
  getTempFile(fileName: string): string {
    const tmpDir = this.getTempDirectory();
    return this.joinPath(tmpDir, fileName);
  }

  /**
   * Read file in chunks (for large files)
   */
  async readFileInChunks(
    filePath: string,
    chunkSize: number = 1024 * 1024, // 1MB default
    onChunk: (chunk: string, offset: number) => void
  ): Promise<void> {
    const file = this.pathToFile(filePath);
    const totalSize = file.fileSize || 0;

    const FileInputStream = (globalThis as any).Cc[
      "@mozilla.org/network/file-input-stream;1"
    ].createInstance((globalThis as any).Ci.nsIFileInputStream);

    FileInputStream.init(file, 0x01, 0o444, null);

    const BinaryInputStream = (globalThis as any).Cc[
      "@mozilla.org/binaryinputstream;1"
    ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);

    BinaryInputStream.setInputStream(FileInputStream);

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

    BinaryInputStream.close();
    FileInputStream.close();
  }

  /**
   * Watch file for changes (basic implementation)
   */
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

    // Get initial modification time
    const initialStats = await this.getFileStats(filePath);
    if (initialStats.lastModified) {
      lastModified = initialStats.lastModified;
    }

    // Start watching
    check();

    // Return stop function
    return () => {
      running = false;
    };
  }

  /**
   * Batch file operations
   */
  async batchRead(filePaths: string[]): Promise<Map<string, string>> {
    const results = new Map<string, string>();

    await Promise.all(
      filePaths.map(async (path) => {
        try {
          const content = await this.getContentsAsync(path);
          results.set(path, content);
        } catch (e) {
          log(`Failed to read ${path} in batch:`, e);
        }
      })
    );

    return results;
  }

  /**
   * Batch write operations
   */
  async batchWrite(files: Map<string, string>): Promise<number> {
    let written = 0;

    for (const [path, content] of files.entries()) {
      try {
        await this.putContentsAsync(path, content);
        written++;
      } catch (e) {
        log(`Failed to write ${path} in batch:`, e);
      }
    }

    return written;
  }

  /**
   * Search files by pattern in directory
   */
  async findFiles(
    directory: string,
    pattern: string,
    recursive: boolean = true
  ): Promise<string[]> {
    const results: string[] = [];

    try {
      const dir = this.pathToFile(directory);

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
      log(`Failed to find files in ${directory}:`, e);
    }

    return results;
  }

  /**
   * Format file size for display
   */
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

  /**
   * Validate file path
   */
  isValidPath(filePath: string): boolean {
    try {
      this.pathToFile(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Sanitize filename
   */
  sanitizeFileName(fileName: string): string {
    // Remove invalid characters
    return fileName
      .replace(/[<>:"/\\|?*]/g, "_")
      .replace(/\s+/g, "_")
      .slice(0, 255); // Limit length
  }

  /**
   * Create unique filename
   */
  createUniqueFileName(baseName: string, extension: string): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).slice(2, 8);
    return `${this.sanitizeFileName(baseName)}_${timestamp}_${random}.${extension}`;
  }
}

// Singleton instance
const fileManager = new FileManager();

// Export
export default fileManager;
export { FileManager };

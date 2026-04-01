/**
 * Zotero 8 Attachment Conversion Integration
 *
 * Convert embedded PDF attachments to linked attachments to save space
 */

export interface ConversionOptions {
  saveOriginal?: boolean; // Save original before conversion
  moveToLinkBase?: boolean; // Move to linked attachment base directory
  verifyAfterConversion?: boolean; // Verify file is accessible after conversion
  createBackup?: boolean; // Create backup of embedded file
}

export interface ConversionResult {
  attachmentID: number;
  success: boolean;
  wasConverted: boolean;
  newPath?: string;
  oldPath?: string;
  savedSpace?: number; // bytes
  error?: string;
}

export interface BatchConversionResult {
  total: number;
  converted: number;
  skipped: number;
  failed: number;
  totalSavedSpace: number;
  results: ConversionResult[];
}

class AttachmentConverter {
  private conversionQueue: Map<number, Promise<ConversionResult>> = new Map();
  private defaultOptions: ConversionOptions = {
    saveOriginal: false,
    moveToLinkBase: true,
    verifyAfterConversion: true,
    createBackup: false,
  };

  async convertToLinked(
    attachmentID: number,
    options: ConversionOptions = {}
  ): Promise<ConversionResult> {
    const opts = { ...this.defaultOptions, ...options };

    if (this.conversionQueue.has(attachmentID)) {
      return await this.conversionQueue.get(attachmentID)!;
    }


    const conversionPromise = this.doConversion(attachmentID, opts);
    this.conversionQueue.set(attachmentID, conversionPromise);

    try {
      const result = await conversionPromise;
      return result;
    } finally {
      this.conversionQueue.delete(attachmentID);
    }
  }

  private async doConversion(
    attachmentID: number,
    options: ConversionOptions
  ): Promise<ConversionResult> {
    const attachment = Zotero.Items.get(attachmentID);
    if (!attachment) {
      return {
        attachmentID,
        success: false,
        wasConverted: false,
        error: "Attachment not found",
      };
    }

    // Check if it's an attachment
    if (!attachment.isAttachment()) {
      return {
        attachmentID,
        success: false,
        wasConverted: false,
        error: "Item is not an attachment",
      };
    }

    // Check if it's a PDF
    if (attachment.attachmentContentType !== "application/pdf") {
      return {
        attachmentID,
        success: false,
        wasConverted: false,
        error: "Attachment is not a PDF",
      };
    }

    // Check if it's already linked
    if (attachment.attachmentLinkMode === Zotero.Attachments.LINK_MODE_LINKED_FILE) {
      return {
        attachmentID,
        success: true,
        wasConverted: false,
        error: "Already a linked attachment",
      };
    }

    try {
      // Try Zotero 8's convertToLinked API
      const Attachments = (Zotero as any).Attachments;
      if (Attachments && Attachments.convertToLinked) {
        return await this.convertWithZotero8(attachmentID, Attachments, options);
      }

      // Fallback: manual conversion
      return await this.convertManually(attachmentID, options);
    } catch (e) {
      return {
        attachmentID,
        success: false,
        wasConverted: false,
        error: (e as Error).message,
      };
    }
  }

  private async convertWithZotero8(
    attachmentID: number,
    Attachments: any,
    options: ConversionOptions
  ): Promise<ConversionResult> {
    try {

      const attachment = Zotero.Items.get(attachmentID);
      if (!attachment) {
        throw new Error("Attachment not found");
      }

      // Get the original file path before conversion
      const oldPath = await attachment.getFilePathAsync() || undefined;

      if (options.createBackup && oldPath) {
        await this.createBackup(oldPath);
      }

      const result = await Attachments.convertToLinked(attachmentID);

      if (!result) {
        return {
          attachmentID,
          success: false,
          wasConverted: false,
          error: "Conversion returned no result",
        };
      }

      const newPath = await attachment.getFilePathAsync() || undefined;

      let savedSpace = 0;
      if (oldPath && newPath) {
        const oldSize = await this.getFileSize(oldPath);
        // Linked files don't take space in Zotero storage
        savedSpace = oldSize;
      }

      if (options.verifyAfterConversion && newPath) {
        const exists = await this.fileExists(newPath);
        if (!exists) {
          return {
            attachmentID,
            success: false,
            wasConverted: true,
            error: "Converted file not accessible",
          };
        }
      }

      return {
        attachmentID,
        success: true,
        wasConverted: true,
        oldPath,
        newPath,
        savedSpace,
      };
    } catch (e) {
      throw e;
    }
  }

  private async convertManually(
    attachmentID: number,
    options: ConversionOptions
  ): Promise<ConversionResult> {

    const attachment = Zotero.Items.get(attachmentID);
    if (!attachment) {
      throw new Error("Attachment not found");
    }

    const oldPath = await attachment.getFilePathAsync();
    if (!oldPath) {
      return {
        attachmentID,
        success: false,
        wasConverted: false,
        error: "Could not get file path",
      };
    }

    // For manual conversion, we would need to:
    // 1. Copy the file to a location outside Zotero storage
    // 2. Update the attachment to be linked
    // This is complex and may not be fully supported

    return {
      attachmentID,
      success: false,
      wasConverted: false,
      error: "Manual conversion not supported - requires Zotero 8",
    };
  }

  async convertBatch(
    attachmentIDs: number[],
    options: ConversionOptions = {}
  ): Promise<BatchConversionResult> {

    const results: ConversionResult[] = [];
    const batchSize = 5; // Convert 5 at a time

    for (let i = 0; i < attachmentIDs.length; i += batchSize) {
      const batch = attachmentIDs.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map((id) => this.convertToLinked(id, options))
      );
      results.push(...batchResults);

      if (i + batchSize < attachmentIDs.length) {
        await new Promise((resolve) => (globalThis as any).setTimeout(resolve, 100));
      }
    }

    const converted = results.filter((r) => r.wasConverted).length;
    const skipped = results.filter((r) => !r.wasConverted && r.success).length;
    const failed = results.filter((r) => !r.success).length;
    const totalSavedSpace = results.reduce(
      (sum, r) => sum + (r.savedSpace || 0),
      0
    );

    return {
      total: attachmentIDs.length,
      converted,
      skipped,
      failed,
      totalSavedSpace,
      results,
    };
  }

  async findEmbeddedPDFs(
    libraryID: number = Zotero.Libraries.userLibraryID
  ): Promise<number[]> {
    try {
      const embeddedIDs: number[] = [];

      // Query for embedded PDF attachments
      const rows = await Zotero.DB.queryAsync(
        `SELECT itemID FROM itemAttachments
         JOIN items USING (itemID)
         WHERE libraryID = ?
         AND linkMode = ?
         AND contentType = 'application/pdf'`,
        [libraryID, Zotero.Attachments.LINK_MODE_IMPORTED_FILE]
      ) as Array<{ itemID: number }>;

      for (const row of rows) {
        embeddedIDs.push(row.itemID);
      }

      return embeddedIDs;
    } catch (e) {
      return [];
    }
  }

  async getEmbeddedStorageSize(
    attachmentIDs: number[]
  ): Promise<{ totalSize: number; count: number }> {
    let totalSize = 0;

    for (const id of attachmentIDs) {
      const attachment = Zotero.Items.get(id);
      if (!attachment) continue;

      try {
        const path = await attachment.getFilePathAsync();
        if (path) {
          const size = await this.getFileSize(path);
          totalSize += size;
        }
      } catch (e) {
        // Skip files we can't access
      }
    }

    return {
      totalSize,
      count: attachmentIDs.length,
    };
  }

  private async createBackup(filePath: string): Promise<void> {
    try {
      const backupPath = filePath + ".bak";

      const IOUtils = (globalThis as any).IOUtils || (globalThis as any).FileUtils;
      if (IOUtils && IOUtils.copy) {
        await IOUtils.copy(filePath, backupPath, false);
      }
    } catch (e) {
    }
  }

  private async getFileSize(filePath: string): Promise<number> {
    try {
      const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
        .createInstance((globalThis as any).Ci.nsIFile);
      file.initWithPath(filePath);
      return file.fileSize || 0;
    } catch {
      return 0;
    }
  }

  private async fileExists(filePath: string): Promise<boolean> {
    try {
      const file = (globalThis as any).Cc["@mozilla.org/file/local;1"]
        .createInstance((globalThis as any).Ci.nsIFile);
      file.initWithPath(filePath);
      return file.exists();
    } catch {
      return false;
    }
  }

  formatBytes(bytes: number): string {
    const units = ["B", "KB", "MB", "GB"];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(1)} ${units[unitIndex]}`;
  }

  cancelConversion(attachmentID: number): boolean {
    return this.conversionQueue.delete(attachmentID);
  }

  cancelAll(): void {
    this.conversionQueue.clear();
  }

  getPendingCount(): number {
    return this.conversionQueue.size;
  }
}

const attachmentConverter = new AttachmentConverter();

export default attachmentConverter;
export { AttachmentConverter };

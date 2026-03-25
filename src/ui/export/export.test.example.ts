/**
 * Export Functionality Test Example
 *
 * This file demonstrates how to use the export functionality.
 * It can be used for manual testing or as a reference for integration.
 */

import exportManager from "./ExportManager";
import exportDialog from "./ExportDialog";

/**
 * Test basic export functionality
 */
export async function testBasicExport() {
  console.log("Testing basic export functionality...");

  try {
    // Get available sessions
    const sessions = await exportManager.getAvailableSessions();
    console.log(`Found ${sessions.length} sessions`);

    if (sessions.length > 0) {
      const session = sessions[0];

      // Test different export formats
      const formats: Array<"json" | "markdown" | "txt" | "html"> = ["json", "markdown", "txt", "html"];

      for (const format of formats) {
        console.log(`Exporting to ${format}...`);

        const content = await exportManager.exportSession(
          session.id,
          format,
          {
            includeMetadata: true,
            includeTimestamps: true,
          }
        );

        console.log(`Exported ${content.length} characters`);

        // Get filename
        const filename = exportManager.getSuggestedFilename(session.id, format);
        console.log(`Suggested filename: ${filename}`);

        // Get MIME type
        const mimeType = exportManager.getMimeType(format);
        console.log(`MIME type: ${mimeType}`);
      }

      console.log("✓ Basic export test passed");
    } else {
      console.log("No sessions to export");
    }
  } catch (error) {
    console.error("✗ Basic export test failed:", error);
  }
}

/**
 * Test export all sessions
 */
export async function testExportAllSessions() {
  console.log("Testing export all sessions...");

  try {
    // Export with progress tracking
    const content = await exportManager.exportAllSessions(
      undefined, // All souls
      "json",
      {
        includeMetadata: true,
        includeTimestamps: true,
      },
      (progress) => {
        console.log(`Progress: ${progress.current}/${progress.total} - ${progress.message}`);
      }
    );

    console.log(`Exported ${content.length} characters`);
    console.log("✓ Export all sessions test passed");
  } catch (error) {
    console.error("✗ Export all sessions test failed:", error);
  }
}

/**
 * Test export dialog
 */
export function testExportDialog() {
  console.log("Testing export dialog...");

  // Show export dialog
  exportDialog.show({
    onExportComplete: (filename) => {
      console.log(`Export completed: ${filename}`);
    },
    onClose: () => {
      console.log("Export dialog closed");
    },
  });
}

/**
 * Test download functionality
 */
export function testDownload() {
  console.log("Testing download functionality...");

  const testContent = "Test export content\nThis is a test file.";
  const filename = "test-export.txt";
  const mimeType = "text/plain";

  exportManager.downloadFile(testContent, filename, mimeType);
  console.log(`Download initiated: ${filename}`);
}

/**
 * Run all tests
 */
export async function runAllTests() {
  console.log("=== Running Export Functionality Tests ===\n");

  await testBasicExport();
  console.log();

  await testExportAllSessions();
  console.log();

  // Uncomment to test dialog (requires UI)
  // testExportDialog();
  // console.log();

  // Uncomment to test download (triggers browser download)
  // testDownload();
  // console.log();

  console.log("=== All Tests Complete ===");
}

// Export test functions for manual testing
export default {
  testBasicExport,
  testExportAllSessions,
  testExportDialog,
  testDownload,
  runAllTests,
};

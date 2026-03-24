/**
 * Standalone test runner for AI Provider System
 * Runs without requiring Zotero installation
 */

import { register } from "ts-node/esm";
import { mocha } from "mocha";
import Mocha from "mocha";
import { glob } from "glob";
import { fileURLToPath } from "url";
import path from "path";

// Register TypeScript support
register({
  transpileOnly: true,
  compilerOptions: {
    module: "ESNext",
    target: "ES2020",
  },
});

// Create Mocha instance
const mochaInstance = new Mocha({
  ui: "bdd",
  timeout: 5000,
  bail: false,
  reporter: "spec",
});

// Get test files
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testPattern = path.join(__dirname, "unit", "**", "*.test.ts");

async function runTests() {
  try {
    const files = await glob(testPattern);

    if (files.length === 0) {
      console.log("No test files found");
      process.exit(1);
    }

    console.log(`Found ${files.length} test file(s)`);

    files.forEach((file) => {
      mochaInstance.addFile(file);
    });

    // Run tests
    const failures = await new Promise<number>((resolve) => {
      mochaInstance.run((failures) => {
        resolve(failures);
      });
    });

    process.exitCode = failures > 0 ? 1 : 0;
    process.exit(process.exitCode);
  } catch (error) {
    console.error("Error running tests:", error);
    process.exit(1);
  }
}

runTests();

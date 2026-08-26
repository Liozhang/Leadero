import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const ADDON_ID = "leadero@leadero.dev";
const BUILD_DIR = ".scaffold/build/addon";
const ZOTERO_PROFILE =
  process.env.USERPROFILE +
  "/AppData/Roaming/Zotero/Zotero/Profiles/lel4974k.default";
const TARGET_DIR = path.join(ZOTERO_PROFILE, "extensions", ADDON_ID);
const EXTENSIONS_DIR = path.join(ZOTERO_PROFILE, "extensions");
const ZOTERO_LOCAL = process.env.USERPROFILE + "/AppData/Local/Zotero/Zotero";
const LOCAL_PROFILE =
  process.env.USERPROFILE +
  "/AppData/Local/Zotero/Zotero/Profiles/lel4974k.default";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function deploy() {
  console.log("📦 Deploying Leadero...");

  // 0. Pre-flight: refuse to wipe a working deployment with an incomplete
  //    build (2026-08-21 incident: deploy without reactBundle.js shipped a
  //    dead plugin — chat.html fell back to "reactBundle.js failed to execute").
  const REQUIRED = [
    "content/reactBundle.js",
    "manifest.json",
  ];
  const missing = REQUIRED.filter(
    (rel) => !fs.existsSync(path.join(BUILD_DIR, rel)),
  );
  if (missing.length > 0) {
    console.error(
      `❌ deploy aborted: build incomplete, missing from ${BUILD_DIR}:`,
    );
    for (const m of missing) console.error(`     - ${m}`);
    console.error(
      `    → run the full build first (npm run build, or at least: npm run build:react && npx zotero-plugin build --dev)`,
    );
    process.exit(1);
  }

  // 0b. Size guard: reactBundle over 10MB means a dev artifact shipped
  // (2026-08-26 incident: 21MB inline-source-map dev bundle collapsed the
  // Hub layout in chrome://; prod bundle is ~2.4MB, deploy-safe dev ~5MB).
  const bundleSize = fs.statSync(path.join(BUILD_DIR, "content/reactBundle.js")).size;
  if (bundleSize > 10 * 1024 * 1024) {
    console.error(
      `❌ deploy aborted: reactBundle.js is ${(bundleSize / 1024 / 1024).toFixed(1)}MB (>10MB) — looks like a dev artifact (inline source map?).`,
    );
    console.error(`    → rebuild with production settings (npm run build) or fix webpack devtool`);
    process.exit(1);
  }

  // 1. Copy build files to extension directory (clean slate to avoid stale files)
  console.log("  → Copying build files...");
  if (fs.existsSync(TARGET_DIR)) {
    fs.rmSync(TARGET_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(TARGET_DIR, { recursive: true });

  function copyRecursive(srcDir, destDir) {
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }

    const entries = fs.readdirSync(srcDir, { withFileTypes: true });

    for (const entry of entries) {
      const srcPath = path.join(srcDir, entry.name);
      const destPath = path.join(destDir, entry.name);

      if (entry.isDirectory()) {
        copyRecursive(srcPath, destPath);
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }

  copyRecursive(BUILD_DIR, TARGET_DIR);
  console.log("  ✓ Build files copied");

  // 2. Remove stale locale files (old scaffold used unprefixed names like preferences.ftl)
  console.log("  → Cleaning stale locale files...");
  const localeDir = path.join(TARGET_DIR, "locale");
  if (fs.existsSync(localeDir)) {
    for (const locale of fs.readdirSync(localeDir)) {
      const localePath = path.join(localeDir, locale);
      if (!fs.statSync(localePath).isDirectory()) continue;
      for (const file of fs.readdirSync(localePath)) {
        // Old scaffold output: preferences.ftl, mainWindow.ftl, addon.ftl (no leadero- prefix)
        // New scaffold output: leadero-preferences.ftl, leadero-mainWindow.ftl, leadero-addon.ftl
        if (file.endsWith(".ftl") && !file.startsWith("leadero-")) {
          try {
            fs.unlinkSync(path.join(localePath, file));
            console.log(`  ✓ Removed stale: locale/${locale}/${file}`);
          } catch (e) {
            console.log(
              `  ⚠ Could not remove: locale/${locale}/${file} (${e.message})`,
            );
          }
        }
      }
    }
  }

  // 3. Remove stale extension files from extensions/ root (old deploy location)
  console.log("  → Cleaning stale extension files...");
  const staleEntries = [
    "content",
    "locale",
    "icons",
    "manifest.json",
    "bootstrap.js",
    "prefs.js",
    "souls",
    "skills",
    "chat",
    "css",
  ];
  for (const entry of staleEntries) {
    const stalePath = path.join(EXTENSIONS_DIR, entry);
    if (fs.existsSync(stalePath)) {
      try {
        fs.rmSync(stalePath, { recursive: true, force: true });
        console.log(`  ✓ Removed stale: ${entry}`);
      } catch (e) {
        console.log(`  ⚠ Could not remove stale: ${entry} (${e.message})`);
      }
    }
  }

  // 3. Clear ALL Zotero caches (comprehensive cleanup)
  console.log("  → Clearing Zotero caches...");
  const cacheDirs = [
    // Startup cache (Roaming)
    path.join(ZOTERO_PROFILE, "startupCache"),
    // HTTP cache
    path.join(ZOTERO_PROFILE, "cache2"),
    // XUL cache
    path.join(ZOTERO_PROFILE, "xul.cache"),
    // Addon startup cache (critical - caches chrome registration)
    path.join(ZOTERO_PROFILE, "addonStartup.json.lz4"),
    // Additional cache directories
    path.join(ZOTERO_PROFILE, "permissions"),
    // Startup cache (Local - THIS is where Zotero actually caches compiled JS)
    path.join(LOCAL_PROFILE, "startupCache"),
    // Debugger profile cache
    path.join(LOCAL_PROFILE, "chrome_debugger_profile", "startupCache"),
    // JIT compilation cache
    path.join(ZOTERO_LOCAL, "profile.makefile"),
  ];

  let clearedCount = 0;
  for (const dir of cacheDirs) {
    if (fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        console.log(`  ✓ Removed: ${path.basename(dir)}`);
        clearedCount++;
      } catch (e) {
        console.log(`  ⚠ Could not remove: ${dir} (${e.message})`);
      }
    }
  }

  if (clearedCount === 0) {
    console.log("  ℹ No caches found (already clean)");
  }

  // 4. Kill Zotero completely
  console.log("  → Stopping Zotero...");
  try {
    execSync("taskkill /F /IM zotero.exe", { stdio: "ignore" });
    console.log("  ✓ Zotero stopped");
  } catch {
    console.log("  ℹ Zotero was not running");
  }

  // Wait for file handles to release
  await sleep(1500);

  // 5. Start Zotero with debug console
  console.log("  → Starting Zotero with console...");
  const zoteroPath = "D:/zotero8/zotero.exe";
  execSync(`start "" "${zoteroPath}" -jsconsole`, { stdio: "ignore" });

  console.log("  ✓ Zotero started");
  console.log("");
  console.log("✅ Deployment complete! Caches cleared, Zotero restarted.");
  console.log("");
  console.log("📌 Next: Test the chat window and check console for errors.");
}

deploy().catch((err) => {
  console.error("❌ Deployment failed:", err);
  process.exit(1);
});

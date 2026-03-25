# Zotero-Claw Uninstallation Guide

Complete guide for safely removing the zotero-claw plugin from Zotero 8 and cleaning up all related data.

## Table of Contents
- [Quick Uninstallation](#quick-uninstallation)
- [Complete Removal (Including Data)](#complete-removal-including-data)
- [Platform-Specific Cleanup](#platform-specific-cleanup)
- [Removing Plugin Data](#removing-plugin-data)
- [Clean Reinstallation](#clean-reinstallation)
- [Troubleshooting Removal Issues](#troubleshooting-removal-issues)

---

## Quick Uninstallation

Use this method to simply disable/remove the plugin while keeping your data.

### Method 1: Disable Plugin (Recommended First Step)

Disabling allows you to easily re-enable later without losing settings.

1. **Open Zotero**
2. Navigate to `Tools → Add-ons`
3. Find "Zotero Claw" in the extensions list
4. Click the "Disable" button
5. Restart Zotero when prompted

**Result:** Plugin is disabled but all data (preferences, memories, etc.) are preserved.

**Screenshot Description:**
- Add-ons Manager showing Zotero Claw with Disable button

### Method 2: Remove Plugin (Permanent)

Use this if you want to completely remove the plugin.

1. **Open Zotero**
2. Navigate to `Tools → Add-ons`
3. Find "Zotero Claw" in the extensions list
4. Click the "Remove" button (three dots menu → Remove)
5. Confirm removal when prompted
6. Restart Zotero

**Result:** Plugin is removed but some data may remain in preferences.

**Screenshot Description:**
- Add-ons Manager with context menu showing Remove option

---

## Complete Removal (Including Data)

Use this method to completely remove the plugin and all associated data.

### Step 1: Remove Plugin

Follow Method 2 from Quick Uninstallation above.

### Step 2: Remove Plugin Files

#### Windows
1. **Close Zotero completely**
2. Navigate to profile directory:
   - Usually: `C:\Users\YOUR_NAME\AppData\Roaming\Zotero\Zotero\Profiles\YOUR_PROFILE.default`
3. Delete the following files/folders:
   ```
   extensions.json.backup* (any backups)
   ```
4. Look for plugin-specific data folders and delete them

#### macOS
1. **Close Zotero completely**
2. Navigate to profile directory:
   - Usually: `~/Library/Application Support/Zotero/Zotero/Profiles/YOUR_PROFILE.default/`
3. Delete plugin-related files:
   ```
   extensions.json.backup*
   ```

#### Linux
1. **Close Zotero completely**
2. Navigate to profile directory:
   - Usually: `~/.zotero/zotero/YOUR_PROFILE.default/`
3. Delete plugin-related files:
   ```
   extensions.json.backup*
   ```

### Step 3: Remove Preferences

#### Automatic Method (Recommended)

1. **Open Zotero** (plugin should be removed already)
2. Navigate to `Tools → Developer → Run JavaScript`
3. Run the following script:
```javascript
// Remove all Claw preferences
const prefs = Zotero.Prefs.getPrefKeys('extensions.zotero.zoteroclaw');
prefs.forEach(pref => {
  Zotero.Prefs.clear(pref);
});
console.log('Removed ' + prefs.length + ' preferences');
```

4. Restart Zotero

#### Manual Method (Advanced)

**⚠️ WARNING: Only use this if the automatic method fails**

1. **Close Zotero completely**
2. Navigate to profile directory
3. Open `prefs.js` in a text editor
4. Search for lines containing: `extensions.zotero.zoteroclaw`
5. Delete those lines
6. Save the file
7. Restart Zotero

**Example lines to remove:**
```javascript
user_pref("extensions.zotero.zoteroclaw.ai.provider", "openai");
user_pref("extensions.zotero.zoteroclaw.ai.apiKey", "sk-...");
user_pref("extensions.zotero.zoteroclaw.ai.model", "gpt-4o");
```

### Step 4: Remove Plugin Data

If the plugin stored data in Zotero's database:

1. **Open Zotero**
2. Navigate to `Tools → Developer → Run JavaScript`
3. Run this script to identify Claw data:
```javascript
// Check for Claw tables
const db = Zotero.getZoteroDatabase();
const tables = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%claw%'");
console.log('Found tables:', tables);
```

4. If tables exist, you can drop them:
```javascript
// ⚠️ WARNING: This permanently deletes data
db.query("DROP TABLE IF EXISTS claw_facts");
db.query("DROP TABLE IF EXISTS claw_history");
console.log('Claw data tables removed');
```

---

## Platform-Specific Cleanup

### Windows

#### Remove Build Artifacts (For Developers)
If you cloned the repository and want to remove all build artifacts:

```batch
REM Navigate to project directory
cd D:\github_code\zotero-claw

REM Remove build artifacts
rmdir /s /q .scaffold
rmdir /s /q node_modules
del package-lock.json

REM Remove environment configuration
del .env
```

#### Remove Zotero Extension Cache
1. Close Zotero
2. Navigate to: `%TEMP%\zotero\`
3. Delete any folders related to the plugin

### macOS

#### Remove Build Artifacts
```bash
# Navigate to project directory
cd ~/projects/zotero-claw

# Remove build artifacts
rm -rf .scaffold
rm -rf node_modules
rm -f package-lock.json

# Remove environment configuration
rm -f .env
```

#### Remove Zotero Extension Cache
1. Close Zotero
2. Navigate to: `/tmp/zotero/`
3. Delete plugin-related folders

### Linux

#### Remove Build Artifacts
```bash
# Navigate to project directory
cd ~/projects/zotero-claw

# Remove build artifacts
rm -rf .scaffold
rm -rf node_modules
rm -f package-lock.json

# Remove environment configuration
rm -f .env
```

#### Remove Zotero Extension Cache
1. Close Zotero
2. Navigate to: `/tmp/zotero/`
3. Delete plugin-related folders

---

## Removing Plugin Data

### Understanding What Data is Stored

The plugin stores several types of data:

1. **Preferences:** API keys, model selection, debug settings
2. **Facts:** Long-term memories stored in database
3. **History:** Conversation logs (may be purged automatically)
4. **Cache:** Temporary files and cached responses

### Selective Data Removal

#### Remove Only AI Keys (Keep Other Data)

```javascript
// In Developer Console
Zotero.Prefs.set('extensions.zotero.zoteroclaw.ai.apiKey', '');
console.log('API Key cleared');
```

#### Remove Only Memories (Keep Preferences)

```javascript
// In Developer Console
// This requires direct database access
const db = Zotero.getZoteroDatabase();
db.query("DELETE FROM claw_facts");
db.query("DELETE FROM claw_history");
console.log('Memories cleared');
```

#### Remove Only Conversation History

```javascript
// In Developer Console
const db = Zotero.getZoteroDatabase();
db.query("DELETE FROM claw_history");
console.log('Conversation history cleared');
```

---

## Clean Reinstallation

Use this procedure when you need to completely reinstall the plugin.

### Scenario 1: Plugin Not Working Properly

1. **Disable the plugin:**
   - `Tools → Add-ons → Zotero Claw → Disable`
   - Restart Zotero

2. **Clear plugin cache:**
   ```javascript
   // In Developer Console
   Zotero.ZoteroClaw?.clearCache?.();
   ```

3. **Re-enable the plugin:**
   - `Tools → Add-ons → Zotero Claw → Enable`
   - Restart Zotero

### Scenario 2: Complete Reinstall

1. **Remove the plugin** (see Quick Uninstallation)

2. **Remove all data** (see Complete Removal)

3. **Rebuild from source** (for developers):
   ```bash
   cd /path/to/zotero-claw
   rm -rf .scaffold node_modules
   npm install
   npm run build
   ```

4. **Reinstall the plugin** (see [Loading Guide](LOADING_GUIDE.md))

### Scenario 3: Version Downgrade/Upgrade

1. **Export your data** (if you want to keep it):
   ```javascript
   // In Developer Console
   const facts = MemoryManager.getAllFacts();
   const history = MemoryManager.getHistory(1000);
   const data = JSON.stringify({ facts, history });
   console.log(data); // Copy and save this output
   ```

2. **Remove current version** (see Quick Uninstallation)

3. **Install desired version**:
   - For developers: `git checkout TAG_NAME && npm run build`
   - For users: Download specific XPI version

4. **Import your data** (if you exported it):
   ```javascript
   // In Developer Console
   const data = JSON.parse(/* paste exported data */);
   // Import logic...
   ```

---

## Troubleshooting Removal Issues

### Problem 1: Plugin Won't Disable

**Symptoms:**
- Disable button is greyed out
- Clicking Disable has no effect

**Solutions:**
1. Close Zotero completely
2. End all Zotero processes in Task Manager
3. Restart Zotero
4. Try disabling again
5. If still fails, use Safe Mode: `Help → Restart with Add-ons Disabled`

### Problem 2: Plugin Won't Remove

**Symptoms:**
- Remove button is greyed out
- Clicking Remove has no effect
- Plugin reappears after restart

**Solutions:**
1. Close Zotero completely
2. Navigate to profile directory
3. Open `extensions.json` in a text editor
4. Find and remove the entry for `zoteroclaw@claw.dev`
5. Save and restart Zotero

**Example entry to remove:**
```json
{
  "id": "zoteroclaw@claw.dev",
  "version": "0.1.0",
  ...
}
```

### Problem 3: Preferences Won't Clear

**Symptoms:**
- Preferences reappear after clearing
- API key persists

**Solutions:**
1. Close Zotero completely
2. Open `prefs.js` in profile directory
3. Manually delete lines containing `extensions.zotero.zoteroclaw`
4. Save and restart Zotero

### Problem 4: Data Tables Won't Delete

**Symptoms:**
- Database operations fail
- Tables locked

**Solutions:**
1. Close Zotero completely
2. Check for Zotero processes still running
3. Ensure no other Zotero instances are open
4. Try deleting tables again
5. If still fails, Zotero will clean up on next startup

### Problem 5: Reinstall Fails

**Symptoms:**
- Installation won't complete
- Same errors persist

**Solutions:**
1. Perform Complete Removal
2. Check for leftover files in profile directory
3. Verify Zotero version compatibility
4. Try installing in a new profile:
   - `Zotero -ProfileManager` (Windows/Linux)
   - `Zotero -profilemanager` (macOS)
   - Create new profile
   - Install plugin there

---

## Post-Uninstallation Verification

### Verify Plugin is Removed

1. **Check Add-ons Manager:**
   - `Tools → Add-ons`
   - Search for "Claw"
   - Should not appear in list

2. **Check Developer Console:**
   - `Tools → Developer → Run JavaScript`
   - Run: `typeof Zotero.ZoteroClaw`
   - Should return `"undefined"`

3. **Check Preferences:**
   - `Edit → Preferences`
   - Should not see "Claw" tab

4. **Check Context Menus:**
   - Right-click on an item
   - Should not see "Claw" submenu

### Verify Data is Removed

```javascript
// In Developer Console
// Check for remaining preferences
const prefs = Zotero.Prefs.getPrefKeys('extensions.zotero.zoteroclaw');
console.log('Remaining preferences:', prefs.length);
// Should be: 0

// Check for remaining database tables
const db = Zotero.getZoteroDatabase();
const tables = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%claw%'");
console.log('Remaining tables:', tables);
// Should be: []
```

---

## Emergency Removal (Last Resort)

If the plugin is causing Zotero to crash or become unusable:

### Windows
1. Close Zotero
2. Open Task Manager (Ctrl+Shift+Esc)
3. End all Zotero processes
4. Navigate to profile directory
5. Delete `extensions.json`
6. Restart Zotero
7. Plugin will be removed

### macOS
1. Force Quit Zotero (Cmd+Option+Esc)
2. Open Terminal
3. Run: `killall zotero`
4. Navigate to profile directory
5. Delete `extensions.json`
6. Restart Zotero

### Linux
1. Close Zotero
2. Run: `killall zotero`
3. Navigate to profile directory
4. Delete `extensions.json`
5. Restart Zotero

**Note:** This removes ALL extensions. You'll need to reinstall other extensions afterward.

---

## Data Backup Before Removal

If you want to preserve your data before uninstalling:

### Export Memories
```javascript
// In Developer Console
const facts = MemoryManager.getAllFacts();
const history = MemoryManager.getHistory(1000);
const backup = JSON.stringify({ facts, history }, null, 2);
console.log(backup); // Copy and save this
```

### Export Preferences
```javascript
// In Developer Console
const prefs = {};
Zotero.Prefs.getPrefKeys('extensions.zotero.zoteroclaw').forEach(key => {
  prefs[key] = Zotero.Prefs.get(key);
});
console.log(JSON.stringify(prefs, null, 2)); // Copy and save this
```

### Export to File
```javascript
// In Developer Console
const data = {
  facts: MemoryManager.getAllFacts(),
  history: MemoryManager.getHistory(1000),
  prefs: {}
};
Zotero.Prefs.getPrefKeys('extensions.zotero.zoteroclaw').forEach(key => {
  data.prefs[key] = Zotero.Prefs.get(key);
});

// Save to file
const file = Zotero.getTempDirectory();
file.append('claw-backup.json');
Zotero.File.putContentsAsync(file, JSON.stringify(data, null, 2));
console.log('Backup saved to:', file.path);
```

---

## Reinstallation After Removal

After removing the plugin, you can reinstall it:

### From Pre-built XPI
1. Download the latest XPI from [GitHub Releases](https://github.com/user/zotero-claw/releases)
2. Follow the [Loading Guide](LOADING_GUIDE.md) - Method 2

### From Source (Development)
1. Clone repository: `git clone https://github.com/user/zotero-claw.git`
2. Install dependencies: `npm install`
3. Build: `npm run build`
4. Follow [Loading Guide](LOADING_GUIDE.md) - Method 1

### Restore Backup Data
If you created a backup:
```javascript
// In Developer Console after reinstalling
const data = JSON.parse(/* paste your backup data */);
// Restore facts, history, preferences...
```

---

## Need Help?

If you encounter issues uninstalling:

1. **Check the Issues:** [GitHub Issues](https://github.com/user/zotero-claw/issues)
2. **Ask the Community:** [Zotero Forums](https://forums.zotero.org/)
3. **Report a Bug:** Create a new issue with details

When reporting uninstallation issues, include:
- Zotero version
- Operating system
- Plugin version
- Steps you've already tried
- Error messages (if any)

---

**Thank you for trying zotero-claw!** If you're leaving because of an issue, please consider reporting it so we can improve the plugin.

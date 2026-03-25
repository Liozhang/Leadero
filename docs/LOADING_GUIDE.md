# Zotero-Claw Plugin Loading Guide

Complete guide for loading and installing the zotero-claw plugin in Zotero 8.

## Table of Contents
- [Prerequisites](#prerequisites)
- [Method 1: Development Mode (Recommended for Developers)](#method-1-development-mode-recommended-for-developers)
- [Method 2: XPI Installation (For Distribution)](#method-2-xpi-installation-for-distribution)
- [Platform-Specific Instructions](#platform-specific-instructions)
- [Troubleshooting](#troubleshooting)
- [Post-Installation Steps](#post-installation-steps)

---

## Prerequisites

### System Requirements
- **Zotero Version**: 8.0 or later (check with `Help → About Zotero`)
- **Operating System**: Windows 10+, macOS 10.15+, or Linux
- **Disk Space**: ~50MB for plugin and dependencies
- **Memory**: 4GB RAM minimum (8GB recommended for AI features)

### Developer Requirements (for Development Mode only)
- **Node.js**: Version 18.0 or higher
- **npm**: Version 9.0 or higher (comes with Node.js)
- **Git**: For cloning the repository

### Verify Zotero Version
1. Open Zotero
2. Go to `Help → About Zotero`
3. Verify version is 8.x (e.g., "Zotero 8.0.30")
4. If using Zotero 6 or 7, upgrade to Zotero 8 first

---

## Method 1: Development Mode (Recommended for Developers)

Development mode provides hot-reload capabilities, automatic rebuilding, and easier debugging.

### Step 1: Clone and Setup Repository

```bash
# Clone the repository
git clone https://github.com/user/zotero-claw.git
cd zotero-claw

# Install dependencies
npm install

# Verify build works
npm run build
```

### Step 2: Configure Environment

#### Windows
1. Create a `.env` file in the project root:
```env
# Path to Zotero executable (adjust as needed)
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=D:/Zotero/zotero.exe

# Zotero profile directory (find via Help → Debug Output Logging → Profile Directory)
ZOTERO_PLUGIN_PROFILE_PATH=C:/Users/YOUR_NAME/AppData/Roaming/Zotero/Zotero/Profiles/YOUR_PROFILE.default

# Zotero data directory
ZOTERO_PLUGIN_DATA_DIR=C:/Users/YOUR_NAME/Zotero

# GitHub token (optional, for releases)
GITHUB_TOKEN=

# Critical: Enable remote debugging server
ZOTERO_PLUGIN_ZOTERO_ARGS=-purgecaches -jsconsole -start-debugger-server
```

#### macOS
```env
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/Applications/Zotero.app/Contents/MacOS/zotero
ZOTERO_PLUGIN_PROFILE_PATH=/Users/YOUR_NAME/Library/Application Support/Zotero/Profiles/YOUR_PROFILE.default
ZOTERO_PLUGIN_DATA_DIR=/Users/YOUR_NAME/Zotero
GITHUB_TOKEN=
ZOTERO_PLUGIN_ZOTERO_ARGS=-purgecaches -jsconsole -start-debugger-server
```

#### Linux
```env
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/usr/lib/zotero/zotero
ZOTERO_PLUGIN_PROFILE_PATH=/home/YOUR_NAME/.zotero/zotero/YOUR_PROFILE.default
ZOTERO_PLUGIN_DATA_DIR=/home/YOUR_NAME/Zotero
GITHUB_TOKEN=
ZOTERO_PLUGIN_ZOTERO_ARGS=-purgecaches -jsconsole -start-debugger-server
```

### Step 3: Start Development Mode

```bash
npm start
```

**Expected Output:**
```
✔ Build finished in 0.219 s.
✔ Installed /path/to/zotero-claw/.scaffold/build/addon as a temporary add-on
✔ Server Ready!
```

### What Development Mode Does
1. Builds the plugin in development mode
2. Launches Zotero with remote debugging enabled
3. Automatically installs the plugin as a temporary extension
4. Watches for file changes and automatically rebuilds
5. Hot-reloads the plugin when code changes

### Stopping Development Mode
Press `Ctrl+C` in the terminal running `npm start`

---

## Method 2: XPI Installation (For Distribution)

Use this method for distribution or installing pre-built plugins.

### Step 1: Build the Plugin

```bash
# Navigate to project directory
cd zotero-claw

# Install dependencies (if not already done)
npm install

# Build the XPI package
npm run build
```

**Build Output:**
- XPI location: `.scaffold/build/zotero-claw.xpi`
- Unpacked addon: `.scaffold/build/addon/`

### Step 2: Install in Zotero

#### Option A: Drag and Drop (Easiest)
1. Open Zotero 8
2. Locate the file: `.scaffold/build/zotero-claw.xpi`
3. Drag the `.xpi` file into the Zotero window
4. Click "Install" when prompted
5. Restart Zotero

**Screenshot Description:**
- Zotero window with drag-and-drop overlay showing "Drop to install"
- Confirmation dialog asking to install "Zotero Claw"

#### Option B: Menu Installation
1. Open Zotero 8
2. Go to `Tools → Add-ons`
3. Click the gear icon (⚙️) in the top-right
4. Select "Install Add-on from File..."
5. Navigate to and select `zotero-claw.xpi`
6. Confirm installation
7. Restart Zotero

**Screenshot Description:**
- Add-ons Manager window showing gear icon menu
- File picker dialog for selecting XPI file

### Step 3: Verify Installation

After restart:
1. Go to `Tools → Add-ons`
2. Look for "Zotero Claw" in the extensions list
3. Verify it shows "Enabled" next to the plugin name

**Screenshot Description:**
- Add-ons Manager showing "Zotero Claw" with enabled status

---

## Platform-Specific Instructions

### Windows

#### Finding Zotero Paths
1. **Executable**: Usually `C:\Program Files\Zotero\zotero.exe`
2. **Profile Directory**:
   - Open Zotero
   - Go to `Help → Debug Output Logging → Profile Directory`
   - Click "Reveal" to open in Explorer
3. **Data Directory**:
   - Usually `C:\Users\YOUR_NAME\Zotero`
   - Check `Edit → Preferences → Advanced → Files and Folders`

#### Common Windows Issues
- **Path Separators**: Use forward slashes `/` in `.env` files
- **Permissions**: Run terminal as Administrator if needed
- **Firewall**: Allow Zotero to accept connections for development mode

### macOS

#### Finding Zotero Paths
1. **Executable**: `/Applications/Zotero.app/Contents/MacOS/zotero`
2. **Profile Directory**:
   - Open Zotero
   - Go to `Zotero → About Debugging → Profile Directory`
   - Or use Finder: `~/Library/Application Support/Zotero/Profiles/`
3. **Data Directory**: Usually `~/Zotero`

#### Common macOS Issues
- **Permissions**: You may need to grant Zotero accessibility permissions
- **Gatekeeper**: If XPI is blocked, right-click and select "Open"
- **Paths**: Use `~` for home directory in paths

### Linux

#### Finding Zotero Paths
1. **Executable**: Usually `/usr/lib/zotero/zotero` or `/opt/zotero/zotero`
2. **Profile Directory**:
   - Open Zotero
   - Go to `Help → Debug Output Logging → Profile Directory`
   - Usually `~/.zotero/zotero/*.default/`
3. **Data Directory**: Usually `~/Zotero`

#### Common Linux Issues
- **Installation**: Use official `.tar.bz2` from zotero.org, not repository version
- **Dependencies**: Ensure all required libraries are installed
- **AppImage**: If using AppImage, paths differ significantly

---

## Troubleshooting

### Problem 1: "Invalid Add-on" Error

**Symptoms:**
- Installation fails with "This add-on cannot be installed"
- Add-on shows as incompatible

**Solutions:**
1. Verify Zotero version is 8.x
2. Check manifest.json compatibility settings:
   ```json
   "strict_min_version": "6.999",
   "strict_max_version": "8.*"
   ```
3. Rebuild the plugin: `npm run build`
4. Try development mode instead

### Problem 2: Development Mode Connection Refused

**Symptoms:**
```
Error: connect ECONNREFUSED 127.0.0.1:xxxxx
```

**Solutions:**
1. Verify `.env` contains: `ZOTERO_PLUGIN_ZOTERO_ARGS=-purgecaches -jsconsole -start-debugger-server`
2. Close all Zotero instances completely
3. Restart development mode: `npm start`
4. Check firewall/antivirus settings

### Problem 3: Add-on Not Loading

**Symptoms:**
- Plugin appears in Add-ons Manager but shows as disabled
- No Claw options in menus
- Browser Console shows errors

**Solutions:**
1. Open Browser Console (`Ctrl+Shift+J` or `Cmd+Shift+J`)
2. Check for JavaScript errors
3. Look for `[ZoteroClaw]` log entries
4. Try disabling and re-enabling the plugin
5. Restart Zotero completely

### Problem 4: Build Errors

**Symptoms:**
- `npm run build` fails with TypeScript errors
- Missing module errors

**Solutions:**
1. Clear node_modules and reinstall:
   ```bash
   rm -rf node_modules package-lock.json
   npm install
   ```
2. Check TypeScript version matches package.json
3. Verify all dependencies are installed
4. Try: `npm run build` with verbose output

### Problem 5: Hot Reload Not Working

**Symptoms:**
- Code changes don't reflect in Zotero
- Need to manually restart

**Solutions:**
1. Ensure `npm start` is still running
2. Check that modified files are in `src/` or `addon/` directories
3. Verify file watcher is working (check terminal output)
4. Manual reload: `Tools → Developer → Disable Extension → Enable Extension`

### Problem 6: Profile Path Issues

**Symptoms:**
```
Error: Profile directory not found
```

**Solutions:**
1. In Zotero: `Help → Debug Output Logging → Profile Directory`
2. Copy that exact path to `.env`
3. Ensure path uses forward slashes
4. Include the profile directory name (e.g., `*.default`)

---

## Post-Installation Steps

### 1. Initial Verification

Run this in Zotero's Developer Console (`Tools → Developer → Run JavaScript`):

```javascript
// Check if plugin is loaded
Zotero.ZoteroClaw

// Expected output: Object { addon: {...}, hooks: {...}, data: {...} }

// Check plugin version
Zotero.ZoteroClaw.version

// Expected output: "0.1.0" (or current version)

// Check if initialized
Zotero.ZoteroClaw.data.initialized

// Expected output: true
```

### 2. Configure AI Provider

1. Go to `Edit → Preferences → Claw`
2. Select an AI Provider (OpenAI, Claude, Zhipu, or Local)
3. Enter your API Key (except for Local provider)
4. Select a model
5. Click "OK"

**Screenshot Description:**
- Preferences window with Claw tab selected
- AI Provider dropdown and configuration fields

### 3. Test Basic Functionality

1. Select any item in your Zotero library
2. Look for "Claw Chat" panel in the right sidebar
3. Send a test message: "Hello, can you hear me?"

**Screenshot Description:**
- Zotero main window with item selected
- Claw Chat panel visible in right sidebar

### 4. Enable Debug Logging (Optional)

1. Go to `Edit → Preferences → Claw → Advanced`
2. Check "Enable Debug Log"
3. View logs: `Help → Debug Output Logging → View Output`

---

## Advanced Troubleshooting

### Clean Reinstallation

If all else fails, perform a clean reinstall:

1. **Uninstall Plugin:**
   - Go to `Tools → Add-ons`
   - Find "Zotero Claw"
   - Click "Remove" button
   - Restart Zotero

2. **Clear Plugin Data:**
   - Close Zotero completely
   - Navigate to profile directory
   - Delete `extensions.json` backup (if needed)
   - Remove plugin preferences from `prefs.js`

3. **Reinstall:**
   - Rebuild: `npm run build`
   - Reinstall using preferred method
   - Restart Zotero

### Check Zotero Startup Logs

1. Enable debug logging: `Help → Debug Output Logging → Enable`
2. Restart Zotero
3. Check logs for `[ZoteroClaw]` entries
4. Look for errors during bootstrap

### Browser Console Debugging

1. Open Browser Console: `Ctrl+Shift+J` (Windows/Linux) or `Cmd+Shift+J` (macOS)
2. Filter for `[ZoteroClaw]` to see plugin-specific logs
3. Look for red error messages
4. Common errors:
   - `TypeError: Zotero.ZoteroClaw is undefined` → Plugin not loaded
   - `SyntaxError` → Build error, rebuild needed
   - `NetworkError` → API configuration issue

---

## Next Steps

After successful installation:

1. **Configure AI Provider**: See [Configuration Guide](../README.md#configuration)
2. **Test Features**: See [Testing Guide](../TESTING_GUIDE.md)
3. **Enable Debug Logging**: See [Verify Setup Guide](VERIFY_SETUP.md)
4. **Report Issues**: Use [GitHub Issues](https://github.com/user/zotero-claw/issues)

---

## Additional Resources

- **Zotero 8 Developer Guide**: https://www.zotero.org/support/dev/zotero_8_for_developers
- **Plugin Template**: https://github.com/windingwind/zotero-plugin-template
- **Build Tool Docs**: https://github.com/zotero-plugin-dev/zotero-plugin-scaffold
- **Community Forum**: https://forums.zotero.org/

---

## Quick Reference

### Development Commands

```bash
# Start development mode
npm start

# Build for production
npm run build

# Run tests
npm test

# Watch mode
npm run test:watch
```

### Zotero Shortcuts

- **Developer Console**: `Ctrl+Shift+J` (Win/Linux) / `Cmd+Shift+J` (Mac)
- **Error Console**: `Tools → Developer → Error Console`
- **Run JavaScript**: `Tools → Developer → Run JavaScript`
- **Restart Zotero**: `Ctrl+Shift+R` (Win/Linux) / `Cmd+Shift+R` (Mac)

### Important Files

- **XPI Package**: `.scaffold/build/zotero-claw.xpi`
- **Unpacked Build**: `.scaffold/build/addon/`
- **Environment Config**: `.env`
- **Plugin Manifest**: `addon/manifest.json`
- **Main Script**: `src/index.ts`

---

**Still having issues?** Check the [Verify Setup Guide](VERIFY_SETUP.md) for detailed verification steps and error recovery procedures.

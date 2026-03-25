# Zotero-Claw Setup Verification Guide

Comprehensive guide for verifying that zotero-claw is correctly installed, configured, and functioning properly.

## Table of Contents
- [Quick Verification Checklist](#quick-verification-checklist)
- [Detailed Verification Steps](#detailed-verification-steps)
- [Console Log Interpretation](#console-log-interpretation)
- [Enabling Debug Logging](#enabling-debug-logging)
- [Testing Core Systems](#testing-core-systems)
- [Common Error Messages](#common-error-messages-and-solutions)
- [Performance Verification](#performance-verification)

---

## Quick Verification Checklist

Use this checklist to quickly verify your installation:

### Installation Status
- [ ] Plugin appears in `Tools → Add-ons`
- [ ] Plugin shows as "Enabled"
- [ ] Plugin version matches expected version (0.1.0)
- [ ] No errors in Browser Console on startup

### UI Integration
- [ ] "Claw" tab appears in `Edit → Preferences`
- [ ] "Claw Chat" panel appears in ItemPane (when item selected)
- [ ] Right-click menu shows "Claw" submenu
- [ ] Claw submenu contains: Ask Claw, Summarize, Generate Notes, Find Related

### Core Systems
- [ ] `Zotero.ZoteroClaw` object exists in console
- [ ] `Zotero.ZoteroClaw.data.initialized` returns `true`
- [ ] SoulManager lists 3 souls: default, academic, creative
- [ ] MemoryManager is accessible
- [ ] AgentEngine is accessible

### Configuration
- [ ] AI Provider is selected
- [ ] API Key is configured (if not using Local)
- [ ] Model is selected
- [ ] Preferences are saved

---

## Detailed Verification Steps

### Step 1: Verify Plugin Installation

#### Visual Check
1. Open Zotero
2. Navigate to `Tools → Add-ons`
3. Look for "Zotero Claw" in the extensions list
4. Verify it shows "Enabled" with a blue/colored badge

**Expected Result:**
```
Extensions Manager:
├── Zotero Claw [Enabled] v0.1.0
└── ...other extensions
```

#### Console Check
1. Open Developer Console: `Tools → Developer → Run JavaScript`
2. Enter and run:
```javascript
Zotero.ZoteroClaw
```

**Expected Output:**
```javascript
Object {
  addon: Object { ... },
  hooks: Object { ... },
  data: Object { ... },
  version: "0.1.0"
}
```

**Error Indications:**
- `undefined` → Plugin not loaded
- `ReferenceError` → Bootstrap failed
- `null` → Initialization error

### Step 2: Verify Plugin Initialization

#### Check Initialization Status
```javascript
// In Developer Console
Zotero.ZoteroClaw.data.initialized
```

**Expected Output:**
```javascript
true
```

**If `false`:**
- Check Browser Console for errors
- Verify Zotero version is 8.x
- Try disabling and re-enabling plugin

#### Check Plugin Data
```javascript
// View plugin configuration
console.log(Zotero.ZoteroClaw.data.config)

// Expected to show:
// - addonName: "Zotero Claw"
// - addonID: "zoteroclaw@claw.dev"
// - prefsPrefix: "extensions.zotero.zoteroclaw"
```

### Step 3: Verify UI Components

#### Check Preferences Panel
1. Go to `Edit → Preferences`
2. Look for "Claw" tab in the left sidebar
3. Click on it
4. Verify you see:
   - AI Provider dropdown
   - API Key input field
   - Model selection
   - Advanced section

**Screenshot Description:**
- Preferences window with Claw tab selected
- Configuration fields visible and accessible

#### Check ItemPane Integration
1. Select any item in your Zotero library
2. Look at the right sidebar (ItemPane)
3. You should see a "Claw Chat" tab/panel
4. Click on it
5. Verify you see:
   - Soul selector dropdown
   - Chat message area
   - Status indicator
   - Message input field
   - Send button

**Screenshot Description:**
- ItemPane with Claw Chat panel selected
- UI elements properly rendered

#### Check Context Menu
1. Right-click on any item
2. Look for "Claw" submenu
3. Expand it
4. Verify menu items:
   - Ask Claw
   - Summarize this item
   - Generate Notes
   - Find Related items

**Screenshot Description:**
- Context menu showing Claw submenu with all options

### Step 4: Verify Core Systems

#### Check Soul Manager
```javascript
// In Developer Console
SoulManager.listSouls()
```

**Expected Output:**
```javascript
[
  { id: "default", name: "Default", ... },
  { id: "academic", name: "Academic", ... },
  { id: "creative", name: "Creative", ... }
]
```

**If `SoulManager is undefined`:**
- Core systems not loaded
- Check build output for errors
- Verify TypeScript compilation

#### Check Memory Manager
```javascript
// Check if MemoryManager exists
MemoryManager

// Try to access it
typeof MemoryManager
```

**Expected Output:**
```javascript
"object"
```

#### Check Agent Engine
```javascript
// Check if AgentEngine exists
AgentEngine

// Verify it has necessary methods
typeof AgentEngine.process
```

**Expected Output:**
```javascript
"function"
```

---

## Console Log Interpretation

### Understanding Log Levels

The plugin uses several log levels:

```
[ZoteroClaw]         - General information
[ZoteroClaw ERROR]   - Errors that need attention
[ZoteroClaw WARN]    - Warnings that don't prevent functionality
[ZoteroClaw DEBUG]   - Detailed debugging info (when enabled)
```

### Startup Sequence Logs

When Zotero starts with the plugin, you should see:

```
[ZoteroClaw] Bootstrap: Starting Zotero Claw v0.1.0
[ZoteroClaw] Loading configuration
[ZoteroClaw] Initializing Soul system
[ZoteroClaw] Loaded 3 souls: default, academic, creative
[ZoteroClaw] Initializing Memory system
[ZoteroClaw] Initializing Skill system
[ZoteroClaw] Loaded 20+ skills
[ZoteroClaw] Initializing Agent engine
[ZoteroClaw] Plugin initialized successfully
```

**What to Look For:**
- All systems show "Initialized" or "Loaded"
- No ERROR messages
- Version number matches expected

### Error Log Patterns

#### Bootstrap Errors
```
[ZoteroClaw ERROR] Bootstrap failed: TypeError: ...
```
**Action:** Check manifest.json and dependencies

#### System Initialization Errors
```
[ZoteroClaw ERROR] Failed to initialize Soul system: ...
```
**Action:** Check soul definitions in addon/content/souls/

#### Configuration Errors
```
[ZoteroClaw ERROR] Invalid AI Provider configuration
```
**Action:** Verify preferences settings

#### Runtime Errors
```
[ZoteroClaw ERROR] Error in Agent.process: ...
```
**Action:** Check AI provider configuration and API key

---

## Enabling Debug Logging

### Method 1: Through Preferences UI
1. Go to `Edit → Preferences → Claw → Advanced`
2. Check "Enable Debug Log"
3. Set "Log Level" to "Debug"
4. Click "OK"

### Method 2: Through preferences.js
```javascript
// In Developer Console
Zotero.Prefs.set("extensions.zotero.zoteroclaw.debug.enabled", true);
Zotero.Prefs.set("extensions.zotero.zoteroclaw.debug.level", "debug");
```

### Method 3: Through prefs.js File
1. Close Zotero completely
2. Navigate to profile directory
3. Open `prefs.js` in a text editor
4. Add:
```javascript
user_pref("extensions.zotero.zoteroclaw.debug.enabled", true);
user_pref("extensions.zotero.zoteroclaw.debug.level", "debug");
```
5. Save and restart Zotero

### Viewing Debug Logs

#### Zotero Debug Output
1. Go to `Help → Debug Output Logging → View Output`
2. Filter for `[ZoteroClaw]`
3. Look for DEBUG level messages

#### Browser Console
1. Open Browser Console: `Ctrl+Shift+J`
2. Filter: `[ZoteroClaw]`
3. All plugin logs appear here

#### File Logging (Advanced)
```javascript
// Enable file logging
Zotero.Prefs.set("extensions.zotero.zoteroclaw.debug.logToFile", true);

// Log file location:
// Windows: %APPDATA%\Zotero\Zotero\Profiles\PROFILE\zoteroclaw-debug.log
// macOS: ~/Library/Application Support/Zotero/Zotero/Profiles/PROFILE/zoteroclaw-debug.log
// Linux: ~/.zotero/zotero/PROFILE/zoteroclaw-debug.log
```

---

## Testing Core Systems

### Test 1: Soul System
```javascript
// Test loading souls
const souls = SoulManager.listSouls();
console.log(`Loaded ${souls.length} souls`);

// Test switching souls
SoulManager.switchSoul('academic');
const current = SoulManager.getCurrentSoul();
console.log(`Current soul: ${current.id}`);

// Expected: "Current soul: academic"
```

### Test 2: Memory System
```javascript
// Test storing a fact
MemoryManager.storeFact('test', 'This is a test fact');

// Test retrieving facts
const facts = MemoryManager.getFacts();
console.log(`Stored facts: ${facts.length}`);

// Expected: "Stored facts: 1" (or more)
```

### Test 3: Skill System
```javascript
// Test loading skills
const skills = SkillManager.listSkills();
console.log(`Loaded ${skills.length} skills`);

// Test getting a specific skill
const searchSkill = SkillManager.getSkill('search-items');
console.log(`Search skill: ${searchSkill ? 'found' : 'not found'}`);

// Expected: "Loaded 20+ skills", "Search skill: found"
```

### Test 4: AI Provider
```javascript
// Test AI provider initialization
const provider = await Zotero.ZoteroClaw.getAIProvider();
console.log(`Provider: ${provider?.type}`);

// Test simple query (requires valid API key)
try {
  const response = await provider.generateResponse('test');
  console.log('AI response received');
} catch (error) {
  console.error('AI test failed:', error.message);
}
```

---

## Common Error Messages and Solutions

### Error: "Zotero.ZoteroClaw is undefined"

**Cause:** Plugin not loaded or bootstrap failed

**Solutions:**
1. Check Add-ons Manager to see if plugin is enabled
2. Look for errors in Browser Console on startup
3. Verify Zotero version is 8.x
4. Try reinstalling the plugin

### Error: "Failed to initialize Soul system"

**Cause:** Soul definitions missing or malformed

**Solutions:**
1. Check `addon/content/souls/` directory exists
2. Verify soul markdown files have correct format
3. Check for YAML frontmatter errors
4. Rebuild plugin: `npm run build`

### Error: "Invalid API Key"

**Cause:** API key not configured or incorrect

**Solutions:**
1. Go to `Edit → Preferences → Claw`
2. Enter correct API Key for selected provider
3. Verify API key is valid and has credits
4. Test API key with provider's tools

### Error: "Network request failed"

**Cause:** Network connectivity or API endpoint issue

**Solutions:**
1. Check internet connection
2. Verify Base URL in preferences
3. Check firewall/proxy settings
4. Try different AI provider

### Error: "Model not found"

**Cause:** Model name incorrect or not available

**Solutions:**
1. Verify model name is correct for provider
2. Check provider documentation for available models
3. Ensure API key has access to selected model
4. Try a different model

### Error: "Soul not found: xxx"

**Cause:** Referenced soul doesn't exist

**Solutions:**
1. Check available souls: `SoulManager.listSouls()`
2. Verify soul ID is correct
3. Check soul files are present
4. Rebuild plugin if needed

### Error: "Memory store failed"

**Cause:** Database write error

**Solutions:**
1. Check Zotero database is not locked
2. Verify disk space available
3. Check database permissions
4. Restart Zotero

---

## Performance Verification

### Measure Plugin Load Time

```javascript
// In Developer Console, at startup
const startTime = Date.now();
// Wait for plugin to load
// Then run:
const loadTime = Date.now() - startTime;
console.log(`Plugin load time: ${loadTime}ms`);
```

**Expected:** < 1000ms for cold start

### Measure Memory Usage

1. Open Task Manager/Activity Monitor
2. Find Zotero process
3. Note memory usage before and after plugin load
4. Check for memory leaks over time

**Expected:** < 50MB additional memory usage

### Measure AI Response Time

```javascript
// In Developer Console
const start = Date.now();
await AgentEngine.process('test query', 'default');
const duration = Date.now() - start;
console.log(`Response time: ${duration}ms`);
```

**Expected:**
- OpenAI GPT-4: 2-10 seconds
- Claude Sonnet: 3-15 seconds
- Local models: 5-30 seconds (varies widely)

---

## Automated Verification Script

Copy this script into the Developer Console to run automated checks:

```javascript
// Automated Verification Script
const results = [];

function check(name, condition, error = '') {
  const passed = Boolean(condition);
  results.push({ name, passed, error });
  console.log(`${passed ? '✓' : '✗'} ${name}${error ? ': ' + error : ''}`);
}

// Check 1: Plugin loaded
check('Plugin loaded', typeof Zotero.ZoteroClaw !== 'undefined');

// Check 2: Plugin initialized
check('Plugin initialized', Zotero.ZoteroClaw?.data?.initialized);

// Check 3: Soul system
check('Soul system', typeof SoulManager !== 'undefined');

// Check 4: Memory system
check('Memory system', typeof MemoryManager !== 'undefined');

// Check 5: Agent engine
check('Agent engine', typeof AgentEngine !== 'undefined');

// Check 6: Souls loaded
const souls = SoulManager?.listSouls?.();
check('Souls loaded', souls && souls.length >= 3, `Found ${souls?.length || 0}`);

// Check 7: Preferences accessible
const prefs = Zotero.Prefs.get('extensions.zotero.zoteroclaw.ai.provider');
check('Preferences', prefs !== null);

// Check 8: UI elements
check('Preferences panel', document.querySelector('[data-pane="claw"]') !== null);

// Summary
const passed = results.filter(r => r.passed).length;
const total = results.length;
console.log(`\nVerification Results: ${passed}/${total} checks passed`);

// Show failures
if (passed < total) {
  console.log('\nFailed checks:');
  results.filter(r => !r.passed).forEach(r => {
    console.log(`- ${r.name}: ${r.error}`);
  });
}
```

---

## Next Steps After Verification

### If All Checks Pass
1. Configure your AI provider
2. Test basic chat functionality
3. Explore different souls and skills
4. Start using the plugin for your research

### If Some Checks Fail
1. Review error messages carefully
2. Check the [Troubleshooting Guide](LOADING_GUIDE.md#troubleshooting)
3. Search [GitHub Issues](https://github.com/user/zotero-claw/issues)
4. Ask for help in the community forum

### Report Issues
When reporting issues, include:
- Zotero version
- Operating system
- Plugin version
- Console error messages
- Steps to reproduce
- Verification results

---

## Additional Verification Tools

### Browser Console Commands
```javascript
// Show all Claw-related objects
Object.keys(window).filter(k => k.includes('Claw') || k.includes('claw'))

// Show all Claw-related preferences
Zotero.Prefs.getPrefKeys('extensions.zotero.zoteroclaw')

// Show plugin hooks
Zotero.ZoteroClaw.hooks

// Check plugin version
Zotero.ZoteroClaw.version
```

### Diagnostic Information
```javascript
// Gather diagnostic info
const diagnostics = {
  zoteroVersion: Zotero.version,
  platform: Zotero.platform,
  locale: Zotero.locale,
  pluginVersion: Zotero.ZoteroClaw?.version,
  pluginInitialized: Zotero.ZoteroClaw?.data?.initialized,
  soulsCount: SoulManager?.listSouls?.()?.length,
  aiProvider: Zotero.Prefs.get('extensions.zotero.zoteroclaw.ai.provider'),
  debugEnabled: Zotero.Prefs.get('extensions.zotero.zoteroclaw.debug.enabled')
};
console.log('Diagnostics:', JSON.stringify(diagnostics, null, 2));
```

---

**Verification Complete!** Your zotero-claw plugin is ready to use. Proceed to [User Guide](../README.md) for usage instructions or [Testing Guide](../TESTING_GUIDE.md) for advanced testing.

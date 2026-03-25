# Zotero-Claw Menu Integration Test Plan

**Version:** 1.0
**Last Updated:** 2025-03-25
**Target:** Zotero 8 Plugin
**Component:** Context Menu and Reader Integration

---

## Table of Contents

1. [Test Environment Setup](#test-environment-setup)
2. [Section 1: Item Context Menu Tests](#section-1-item-context-menu-tests)
3. [Section 2: Reader Text Selection Tests](#section-2-reader-text-selection-tests)
4. [Section 3: Reader Annotation Tests](#section-3-reader-annotation-tests)
5. [Section 4: Keyboard Shortcuts](#section-4-keyboard-shortcuts)
6. [Section 5: Integration Scenarios](#section-5-integration-scenarios)
7. [Section 6: Edge Cases](#section-6-edge-cases)
8. [Troubleshooting Guide](#troubleshooting-guide)

---

## Test Environment Setup

### Prerequisites

1. **Zotero Version:** Zotero 8.x or later
2. **Plugin Installation:** Development mode or installed build
3. **Test Library:** At least 5-10 items with:
   - Journal articles with abstracts
   - Books
   - PDF attachments
   - Notes

### Preparation Steps

1. Open Zotero with development console enabled (Tools → Developer → Error Console)
2. Check plugin is loaded: Look for "Zotero-Claw" in the console
3. Verify no errors on startup
4. Have a test item selected in the library

### Console Commands for Verification

```javascript
// Check if plugin is loaded
Zotero.ZoteroClaw

// Check menu registration
Zotero.MenuManager

// Check Reader API
Zotero.Reader
```

---

## Section 1: Item Context Menu Tests

### Test 1.1: Right-Click on Item in Item Tree

**Objective:** Verify context menu appears on right-click

**Steps:**
1. Open Zotero main window
2. Navigate to library view
3. Select any item (journal article, book, etc.)
4. Right-click on the item
5. Observe the context menu

**Expected Result:**
- Context menu appears smoothly
- Menu contains standard Zotero options
- Zotero-Claw menu items are visible (see Test 1.2)
- No console errors appear

**Troubleshooting:**
- **Menu doesn't appear:** Check Zotero version compatibility (requires Zotero 8+)
- **Console error:** Look for "MenuRegistration" errors in console
- **Plugin not loaded:** Check `Zotero.ZoteroClaw` is defined in console
- **Menu items missing:** Verify `registerContextMenu()` was called during startup

---

### Test 1.2: Verify "Ask Claw" Menu Item Exists

**Objective:** Confirm all Claw menu items are present

**Steps:**
1. Right-click on any library item
2. Scroll through context menu
3. Verify presence of Claw menu items

**Expected Result:**
- "Ask Claw" with robot emoji (🤖) icon
- Separator line
- "Summarize with Claw" with memo emoji (📝)
- "Generate Notes with Claw" with pencil emoji (✏️)
- "Find Related with Claw" with link emoji (🔗)
- Separator line
- "Copy Citation (Claw Format)" with clipboard emoji (📋)

**Troubleshooting:**
- **Menu items not showing:**
  - Check console for "Failed to register context menu" error
  - Verify Zotero.MenuManager.registerMenu exists
  - Try restarting Zotero
- **Icons not displaying:** Check emoji support in your system
- **Wrong order:** Menu registration order in MenuRegistration.ts (lines 20-77)

---

### Test 1.3: Click "Ask Claw" → Chat Window Opens with Item Context

**Objective:** Verify chat window opens with proper item context

**Steps:**
1. Select a test item with title and authors
2. Right-click → "Ask Claw"
3. Observe chat window behavior

**Expected Result:**
- Chat window opens or focuses
- Chat window shows context message with item title and first author
- Message format: `我正在查看"[Title]"（作者：[Author]），有什么可以帮您的？`
- Item ID is captured in context
- No console errors

**Troubleshooting:**
- **Window doesn't open:** Check ChatWindowManager is initialized
- **Context missing:** Verify item.getId() returns valid ID
- **Chinese text appears:** This is expected (plugin uses Chinese interface)
- **Error: "item is undefined":** Check event.data.itemId is passed correctly

---

### Test 1.4: Click "Summarize with Claw" → Generates Summary

**Objective:** Verify summary generation functionality

**Steps:**
1. Select an item with an abstract
2. Right-click → "Summarize with Claw"
3. Wait for AI response

**Expected Result:**
- Chat window opens
- Summary request is auto-sent
- Prompt includes item title and abstract text
- Response generates within reasonable time
- Summary is relevant to the item

**Troubleshooting:**
- **No response:** Check AI provider configuration (API key, model)
- **Abstract missing:** Plugin should still work with title only
- **Timeout error:** Check network connectivity and API status
- **Summary not relevant:** Verify prompt formatting in MenuRegistration.ts:274

---

### Test 1.5: Click "Generate Notes with Claw" → Creates Note with Content

**Objective:** Verify note generation functionality

**Steps:**
1. Select an item (preferably with PDF content)
2. Right-click → "Generate Notes with Claw"
3. Wait for generation
4. Check if note is created in Zotero

**Expected Result:**
- Chat window opens
- Request to generate notes is sent
- AI analyzes content and generates structured notes
- Notes include main points and key information
- Notes may be saved to Zotero item

**Troubleshooting:**
- **No note created:** This feature may be under development (check executeSkill.getNotes)
- **Empty response:** Check if PDF content is accessible
- **Error "getNotes not defined":** Skill registry may not be initialized
- **Generic response:** AI may not have access to full text content

---

### Test 1.6: Click "Find Related with Claw" → Searches Related Items

**Objective:** Verify related items search functionality

**Steps:**
1. Select an item with a distinctive title
2. Right-click → "Find Related with Claw"
3. Observe results

**Expected Result:**
- Chat window opens
- Message includes current item title
- Related items are listed (if found)
- Format: `我正在查看"[Title]"，有没有相关文献？相关文献有：[titles]`
- Shows "无" if no related items found

**Troubleshooting:**
- **No results:** May need more items in library for better matching
- **Error in search:** Check executeSkill.searchItems implementation
- **Empty related info:** Search algorithm may need tuning
- **All items shown:** Search may be too broad

---

### Test 1.7: Click "Copy Citation (Claw Format)" → Copies to Clipboard

**Objective:** Verify citation copying functionality

**Steps:**
1. Select an item with multiple authors
2. Right-click → "Copy Citation (Claw Format)"
3. Paste into text editor (Ctrl+V)
4. Verify format

**Expected Result:**
- Citation is copied to clipboard
- Format: `LastName, F. Year; LastName, F. Year. "Title".`
- Chat window opens confirming what was copied
- Message: `引用已复制到剪贴板：[citation]`
- Paste works correctly

**Troubleshooting:**
- **Clipboard not working:** Check Zotero.Clipboard.copy availability
- **Fallback used:** Navigator.clipboard.writeText is used if Zotero API unavailable
- **Wrong format:** Check creator parsing in MenuRegistration.ts:326-333
- **Missing authors:** Verify item.getCreators() returns array
- **No confirmation:** Chat window open may have failed silently

---

## Section 2: Reader Text Selection Tests

### Test 2.1: Open PDF in Reader

**Objective:** Verify PDF Reader integration works

**Steps:**
1. Select an item with PDF attachment
2. Double-click PDF to open in Reader
3. Wait for full rendering

**Expected Result:**
- PDF opens in Zotero Reader tab
- Reader loads completely
- No console errors related to Reader
- Text selection is possible

**Troubleshooting:**
- **PDF won't open:** Check PDF is not corrupted
- **Reader errors:** Verify Zotero.Reader API is available
- **Selection not working:** PDF may be image-based (not selectable)
- **Console shows "Reader API not available":** Zotero version may be too old

---

### Test 2.2: Select Text in PDF

**Objective:** Verify text selection triggers popup

**Steps:**
1. Open PDF in Reader
2. Select a portion of text (at least 3 characters)
3. Observe popup menu appearance

**Expected Result:**
- Text is highlighted/selected
- Small popup menu appears near selection
- Default Zotero options appear (highlight, note, etc.)
- Claw options appear (see Test 2.3)
- Popup positioning is reasonable

**Troubleshooting:**
- **No popup appears:** Text may be too short (<3 characters)
- **Popup appears but no Claw options:** See Test 2.3
- **Popup positioning wrong:** May be CSS issue with #selection-popup
- **Selection not working:** PDF may be scanned image without OCR

---

### Test 2.3: Verify "问 Claw" Option Appears

**Objective:** Confirm Claw menu items in text selection popup

**Steps:**
1. Select text in PDF (at least 3 chars)
2. Examine popup menu
3. Check for Claw options

**Expected Result:**
- Separator line appears
- "问 Claw" with robot emoji (🤖)
- "解释" (Explain) with lightbulb emoji (💡)
- "翻译" (Translate) with globe emoji (🌐)
- All options are clickable
- Icons display correctly

**Troubleshooting:**
- **Options not appearing:**
  - Check console for "Reader text selection:" log
  - Verify ReaderIntegration.registerAll() was called
  - Check if selectedText is being captured
- **Chinese text:** This is expected behavior
- **Icons missing:** Check emoji support
- **Wrong position:** May need CSS adjustment for z-index

---

### Test 2.4: Click "问 Claw" → Chat Opens with Selected Text

**Objective:** Verify chat opens with text context

**Steps:**
1. Select text in PDF
2. Click "问 Claw" in popup
3. Observe chat window

**Expected Result:**
- Chat window opens
- Context includes selected text
- Initial prompt: `关于这段文字："[text...]"，请帮我解释：`
- Text is truncated if long (first 200 chars)
- Item ID is captured

**Troubleshooting:**
- **Window doesn't open:** Check ChatWindowManager
- **Missing text context:** Verify selectedText parameter passed correctly
- **Text truncated:** This is expected for long selections
- **No item context:** Check if readerWindow._item is available
- **Error "readerWindow undefined":** Reader API may have changed

---

### Test 2.5: Click "解释" (Explain) → Sends Explanation Request

**Objective:** Verify quick action for explanation

**Steps:**
1. Select text in PDF
2. Click "解释" option
3. Wait for response

**Expected Result:**
- Chat window opens (or focuses if already open)
- Prompt is auto-sent: `简要解释这段文字："[text...]"`
- AI provides explanation
- Explanation is in Chinese
- Response is relevant to selected text

**Troubleshooting:**
- **Wrong language:** Check prompt language in MenuRegistration.ts:183
- **No response:** Check AI provider and API key
- **Explanation too brief:** Adjust prompt to request more detail
- **English response:** AI may ignore language instruction in prompt

---

### Test 2.6: Click "翻译" (Translate) → Sends Translation Request

**Objective:** Verify translation quick action

**Steps:**
1. Select English text in PDF
2. Click "翻译" option
3. Wait for response

**Expected Result:**
- Chat window opens
- Prompt is auto-sent: `将这段文字翻译成中文："[text...]"`
- AI provides Chinese translation
- Translation is accurate
- Original text is preserved in context

**Troubleshooting:**
- **Translation not working:** Check AI model's translation capability
- **Wrong direction:** Prompt specifies translate TO Chinese
- **Partial translation:** Text may be too long, check truncation
- **No translation:** Verify API supports translation

---

## Section 3: Reader Annotation Tests

### Test 3.1: Create Annotation in PDF (Highlight/Note)

**Objective:** Create test annotations for context menu testing

**Steps:**
1. Open PDF in Reader
2. Select text
3. Click highlight button or add note
4. Create at least one highlight and one note annotation
5. Note the annotation ID if visible

**Expected Result:**
- Annotation is created and visible
- Annotation has ID
- Annotation is associated with parent item
- Annotation can be right-clicked

**Troubleshooting:**
- **Can't create annotation:** Standard Zotero feature, check Zotero documentation
- **No annotation ID:** May need to inspect via console
- **Annotation not saving:** Check PDF permissions

---

### Test 3.2: Right-Click Annotation

**Objective:** Access annotation context menu

**Steps:**
1. Open PDF with annotations
2. Right-click on an existing annotation
3. Observe context menu

**Expected Result:**
- Annotation context menu appears
- Standard Zotero annotation options present
- Claw option appears (see Test 3.3)
- Menu is properly positioned

**Troubleshooting:**
- **No menu on right-click:** Check if annotation is properly created
- **Menu different from expected:** Zotero may have different menu types
- **Console error:** Check "createAnnotationContextMenu" listener

---

### Test 3.3: Verify "让 Claw 解释此标注" Option

**Objective:** Confirm annotation menu integration

**Steps:**
1. Right-click on annotation
2. Look for Claw option
3. Verify label and icon

**Expected Result:**
- "让 Claw 解释此标注" with robot emoji (🤖)
- Option appears after separator
- Option is clickable
- Icon displays correctly

**Troubleshooting:**
- **Option not appearing:**
  - Check console for "Claw annotation menu added" log
  - Verify annotation.parentItemID exists
  - Check createAnnotationContextMenu event listener
- **Wrong text:** Localization may differ
- **No separator:** Menu may need explicit separator element

---

### Test 3.4: Click → Chat Opens with Annotation Context

**Objective:** Verify annotation context passed to chat

**Steps:**
1. Right-click annotation with text/note
2. Click "让 Claw 解释此标注"
3. Observe chat window

**Expected Result:**
- Chat window opens
- Context includes annotation text/comment
- Initial prompt references annotation type
- Format: `关于这条"[annotationType]"，请帮我分析：`
- Annotation text is included if available

**Troubleshooting:**
- **No context:** Check annotation.annotationText extraction
- **Missing text:** Annotation may be highlight-only without text
- **Type not shown:** Check annotation.annotationType field
- **Error "parentItemID undefined":** Verify annotation structure

---

## Section 4: Keyboard Shortcuts

### Test 4.1: Ctrl+Shift+C → Open Chat

**Objective:** Verify global chat shortcut

**Steps:**
1. Press Ctrl+Shift+C (Cmd+Shift+C on Mac)
2. Observe chat window behavior

**Expected Result:**
- Chat window opens if not visible
- Existing chat window focuses if already open
- No interference with other Zotero shortcuts
- Console logs "Opening chat window..." or similar

**Troubleshooting:**
- **Nothing happens:**
  - Check ShortcutManager.initialize() was called
  - Verify keyboard event listener is registered
  - Check console for keyboard events
- **Wrong action:** Another plugin may be using the shortcut
- **Modifier keys not working:** Check OS-specific key codes
- **Mac issues:** Use Cmd+Shift+C instead of Ctrl+Shift+C

---

### Test 4.2: Ctrl+Shift+N → New Session

**Objective:** Verify new session shortcut

**Steps:**
1. With chat window open, press Ctrl+Shift+N
2. Observe session behavior

**Expected Result:**
- New chat session is created
- Previous session is preserved
- Chat window shows fresh interface
- No data loss from previous session

**Troubleshooting:**
- **Does nothing:** Check if "chat.newSession" shortcut is registered
- **Closes current session:** Should create new, not replace
- **Error:** ChatWindowManager may not implement new session yet
- **Wrong shortcut:** Default is "control,n" (Ctrl+N), not Ctrl+Shift+N

---

### Test 4.3: Ctrl+Shift+K → Search

**Objective:** Verify chat search shortcut

**Steps:**
1. With chat open, press Ctrl+K (or Ctrl+Shift+K)
2. Observe search interface

**Expected Result:**
- Search box appears or focuses
- Can search through chat history
- Search results highlight matches
- Keyboard shortcut is context-specific (chat only)

**Troubleshooting:**
- **Nothing happens:** Check if chat window has focus (context-sensitive)
- **Search box not appearing:** Feature may not be implemented
- **Searches everywhere:** Should be context-aware (chat history only)
- **Wrong shortcut:** Default is "control,k", not Ctrl+Shift+K

---

### Test 4.4: Ctrl+Shift+S → Switch Soul

**Objective:** Verify soul switcher shortcut

**Steps:**
1. With chat open, press Ctrl+S (or Ctrl+Shift+S)
2. Observe soul switcher

**Expected Result:**
- Soul switcher dialog/popup appears
- Lists available souls
- Can select different soul
- Current soul is highlighted
- Switching changes chat context

**Troubleshooting:**
- **Nothing appears:** Soul system may not be initialized
- **No souls listed:** Check SoulManager for available souls
- **Error after switch:** Verify soul switching logic
- **Wrong shortcut:** Default is "control,s", not Ctrl+Shift+S

---

### Test 4.5: Ctrl+Shift+L → Clear Chat

**Objective:** Verify clear chat shortcut

**Steps:**
1. With chat open and messages, press Ctrl+L
2. Observe chat clearing

**Expected Result:**
- Current chat messages are cleared
- Session remains active
- Confirmation may appear (if implemented)
- Can't be undone (typically)

**Troubleshooting:**
- **Nothing happens:** Check "chat.clear" shortcut registration
- **Wrong context:** Must be in chat context
- **Accidental clearing:** Consider adding confirmation dialog
- **Messages return:** May not be persisting clear action

---

## Section 5: Integration Scenarios

### Test 5.1: Select Item → Ask Claw → Send Question → Verify Context

**Objective:** End-to-end test with item context

**Steps:**
1. Select an item with title, authors, and abstract
2. Right-click → "Ask Claw"
3. Wait for chat window with intro message
4. Type a question about the item
5. Send message
6. Verify AI response references item

**Expected Result:**
- Chat opens with item context message
- Question is sent successfully
- AI response shows awareness of the item
- Response references title, authors, or content
- Context persists through conversation

**Troubleshooting:**
- **No context in response:** Check if context is being passed to AI
- **Context lost after first message:** Verify context persistence
- **AI unaware of item:** Check ChatSessionContext structure
- **Generic response:** Context may not be reaching the AI engine

---

### Test 5.2: Select Text in Reader → Explain → Verify Text in Chat

**Objective:** End-to-end test with text selection

**Steps:**
1. Open PDF in Reader
2. Select specific text passage
3. Click "问 Claw" or "解释"
4. Verify chat shows selected text
5. Check AI explanation references text

**Expected Result:**
- Selected text appears in chat
- Text is quoted properly
- Explanation is specific to selection
- Response includes relevant context
- Text is not corrupted or truncated excessively

**Troubleshooting:**
- **Text not in chat:** Check selectedText parameter passing
- **Too truncated:** Adjust text length limit (currently 200 chars)
- **Encoding issues:** Special characters may be garbled
- **No explanation:** AI request may have failed

---

### Test 5.3: Create Annotation → Ask Claw → Verify Annotation Context

**Objective:** End-to-end test with annotation

**Steps:**
1. Create highlight or note annotation in PDF
2. Right-click annotation
3. Click "让 Claw 解释此标注"
4. Verify chat shows annotation details

**Expected Result:**
- Annotation text/comment appears in chat
- Annotation type is mentioned
- Analysis is specific to annotation
- Context includes parent item
- AI provides relevant insights

**Troubleshooting:**
- **No annotation details:** Check annotation data extraction
- **Type not shown:** Verify annotationType field
- **Empty analysis:** Annotation may have no text content
- **Wrong item:** Check parentItemID reference

---

## Section 6: Edge Cases

### Test 6.1: No Item Selected → Ask Claw → Should Show Prompt

**Objective:** Verify graceful handling of no selection

**Steps:**
1. Click in blank space of library (deselect all items)
2. Try to right-click in blank space (if menu appears)
3. Or attempt keyboard shortcut
4. Observe behavior

**Expected Result:**
- Either menu option is disabled
- Or user-friendly prompt appears: "Please select an item first"
- Or no Claw options appear in context menu
- No crash or error

**Troubleshooting:**
- **Crash occurs:** Check null handling in openChatForItem
- **Ugly error:** Add proper error handling
- **Menu still appears:** Check item selection detection
- **Silent failure:** Should provide user feedback

---

### Test 6.2: Multiple Items Selected → Handle First Item

**Objective:** Verify multi-selection behavior

**Steps:**
1. Select multiple items (Ctrl+click)
2. Right-click → "Ask Claw"
3. Observe behavior

**Expected Result:**
- Either processes first item
- Or shows prompt: "Please select only one item"
- Or processes all items (if implemented)
- Consistent, predictable behavior
- No crash or errors

**Troubleshooting:**
- **Crash:** Check for array vs single item handling
- **Confusing behavior:** Document expected behavior
- **Processes wrong item:** Check how first item is determined
- **No feedback:** Should inform user about multi-selection

---

### Test 6.3: Item with No Abstract → Summarize Still Works

**Objective:** Verify handling of missing abstract

**Steps:**
1. Find or create item without abstract
2. Right-click → "Summarize with Claw"
3. Wait for response

**Expected Result:**
- Chat window opens normally
- Request is sent (with title only)
- AI provides general summary based on title
- No error about missing abstract
- Response is still useful

**Troubleshooting:**
- **Error about null abstract:** Check for null handling
- **Fails silently:** Should still work with title
- **Very generic response:** This is expected without abstract
- **No response:** Check if prompt is empty when no abstract

---

### Test 6.4: Very Long Text Selection → Handle Properly

**Objective:** Verify handling of large text selections

**Steps:**
1. Select a large portion of PDF (several paragraphs)
2. Click "问 Claw"
3. Observe behavior

**Expected Result:**
- Text is truncated to reasonable length (200-500 chars)
- Ellipsis (...) indicates truncation
- Chat window opens normally
- No performance issues
- AI response is still relevant

**Troubleshooting:**
- **Crash or hang:** Text may be too long, check truncation
- **No truncation:** All text passed (may be too long for API)
- **Text cut off mid-word:** Adjust truncation logic
- **Performance issues:** Implement hard limit on text length
- **API error:** Text may exceed API token limit

---

## Troubleshooting Guide

### Common Issues and Solutions

#### 1. Menu Items Not Appearing

**Symptoms:** Right-click shows no Claw options

**Possible Causes:**
- Plugin not loaded
- Zotero version incompatible (needs Zotero 8+)
- Menu registration failed

**Solutions:**
1. Check console for errors: `Tools → Developer → Error Console`
2. Verify plugin loaded: Type `Zotero.ZoteroClaw` in console
3. Check Zotero version: `Zotero.version`
4. Look for "Failed to register context menu" error
5. Restart Zotero
6. Reinstall plugin in development mode

**Console Commands:**
```javascript
// Check menu manager
Zotero.MenuManager

// Manually trigger registration
if (Zotero.ZoteroClaw?.hooks?.onStartup) {
  Zotero.ZoteroClaw.hooks.onStartup()
}
```

---

#### 2. Chat Window Not Opening

**Symptoms:** Clicking menu items does nothing

**Possible Causes:**
- ChatWindowManager not initialized
- Window creation failed
- Context not passed correctly

**Solutions:**
1. Check console for ChatWindowManager errors
2. Verify chat window exists in DOM
3. Check if window is opening off-screen
4. Look for "openChat" errors

**Console Commands:**
```javascript
// Check if manager exists
Zotero.ZoteroClaw?.chatWindowManager

// Try opening manually
Zotero.ZoteroClaw?.chatWindowManager?.openChat({})

// Check for existing windows
document.querySelectorAll('#zoteroclaw-chat')
```

---

#### 3. Reader Integration Not Working

**Symptoms:** No Claw options when selecting text in PDF

**Possible Causes:**
- Reader API not available
- Event listeners not registered
- PDF is image-based (no selectable text)

**Solutions:**
1. Verify Zotero.Reader exists: `Zotero.Reader`
2. Check if PDF has selectable text (try selecting)
3. Look for "Reader text selection:" log in console
4. Check ReaderIntegrationManager initialization

**Console Commands:**
```javascript
// Check Reader API
Zotero.Reader

// Check registered listeners
Zotero.Reader._listeners

// Test text selection event
Zotero.Reader._selectedReader
```

---

#### 4. AI Not Responding

**Symptoms:** Chat opens but no AI response

**Possible Causes:**
- API key missing or invalid
- Network connectivity issues
- AI service down
- Model not configured

**Solutions:**
1. Check API key in preferences
2. Test network connectivity
3. Verify AI provider status
4. Check console for API errors
5. Review timeout settings

**Console Commands:**
```javascript
// Check preferences
Zotero.Prefs.get('extensions.zotero.zoteroclay.ai.apiKey')

// Check agent engine
Zotero.ZoteroClaw?.agentEngine

// Test API (if available)
fetch('https://api.example.com/test')
```

---

#### 5. Keyboard Shortcuts Not Working

**Symptoms:** Pressing shortcut keys does nothing

**Possible Causes:**
- ShortcutManager not initialized
- Wrong key combination for OS
- Conflicts with other plugins
- Context not active

**Solutions:**
1. Check ShortcutManager initialization
2. Verify correct keys for your OS (Ctrl vs Cmd)
3. Try different shortcuts
4. Check context requirements (some require chat focus)

**Console Commands:**
```javascript
// Check shortcut manager
Zotero.ZoteroClaw?.shortcutManager

// List all shortcuts
Zotero.ZoteroClaw?.shortcutManager?.getAllShortcuts()

// Show help
Zotero.ZoteroClaw?.shortcutManager?.showHelp()

// Test trigger
Zotero.ZoteroClaw?.shortcutManager?.trigger('chat.open')
```

---

#### 6. Context Not Passed to AI

**Symptoms:** AI doesn't know about selected item/text

**Possible Causes:**
- Context object not created
- Item ID not captured
- Context not sent to AI engine

**Solutions:**
1. Check ChatWindowOptions in calls
2. Verify itemId is valid number
3. Check AgentEngine context handling
4. Look for context-related console logs

**Console Commands:**
```javascript
// Check current context
Zotero.ZoteroClaw?.chatWindowManager?.currentContext

// Get item by ID
Zotero.Items.get(123)

// Check item fields
const item = Zotero.Items.get(123)
item.getField('title')
```

---

### Console Error Messages to Look For

#### During Menu Registration
- `"Failed to register context menu:"` - Menu registration failed
- `"MenuManager is not defined"` - Zotero version too old
- `"Cannot read property 'registerMenu' of undefined"` - API not available

#### During Chat Window Operations
- `"ChatWindowManager not initialized"` - Manager not loaded
- `"Failed to open chat:"` - Window creation failed
- `"Cannot read property 'sendMessage' of undefined"` - Window interface wrong

#### During Reader Integration
- `"Reader API not available"` - Zotero version issue
- `"Reader event listener registration not available:"` - Reader not loaded
- `"No text in annotation"` - Annotation has no content

#### During AI Operations
- `"API key not configured"` - Missing API key
- `"Request timeout"` - Network or API issue
- `"Failed to execute skill:"` - Skill execution error
- `"AgentEngine not available"` - Engine not loaded

---

### Debugging Tips

1. **Enable Debug Logging**
   ```javascript
   Zotero.Prefs.set('extensions.zotero.zoteroclaw.debug.enabled', true)
   ```

2. **Clear Plugin Cache**
   - Delete Zotero cache folder
   - Restart Zotero

3. **Test in Safe Mode**
   - Disable other plugins
   - Check for conflicts

4. **Check DOM Structure**
   ```javascript
   // Inspect chat window
   document.querySelector('#zoteroclaw-chat')

   // Check menus
   document.querySelectorAll('[data-l10n-id*="claw"]')
   ```

5. **Monitor Event Flow**
   ```javascript
   // Add debug listener
   document.addEventListener('contextmenu', (e) => {
     console.log('Context menu:', e.target)
   })
   ```

---

## Test Results Template

Use this template to document test results:

```
### Test X.X: [Test Name]

**Date:** YYYY-MM-DD
**Tester:** [Name]
**Zotero Version:** X.X.X
**Plugin Version:** X.X.X

**Status:** [PASS / FAIL / PARTIAL]

**Observations:**
- [What happened during test]

**Issues Found:**
- [Any bugs or unexpected behavior]

**Console Errors:**
- [Any error messages from console]

**Screenshots:**
- [Attach if relevant]

**Notes:**
- [Additional information]
```

---

## Summary Checklist

### Pre-Test Setup
- [ ] Zotero 8+ installed
- [ ] Development console accessible
- [ ] Plugin loaded without errors
- [ ] Test library with items prepared
- [ ] PDF with annotations ready

### Item Context Menu Tests
- [ ] 1.1: Right-click works
- [ ] 1.2: All menu items visible
- [ ] 1.3: Ask Claw opens chat
- [ ] 1.4: Summarize generates summary
- [ ] 1.5: Generate notes works
- [ ] 1.6: Find related works
- [ ] 1.7: Copy citation works

### Reader Text Selection Tests
- [ ] 2.1: PDF opens in Reader
- [ ] 2.2: Text selection works
- [ ] 2.3: Claw options appear
- [ ] 2.4: 问 Claw opens chat
- [ ] 2.5: 解释 works
- [ ] 2.6: 翻译 works

### Reader Annotation Tests
- [ ] 3.1: Annotations can be created
- [ ] 3.2: Right-click works on annotations
- [ ] 3.3: Claw option appears
- [ ] 3.4: Chat opens with annotation context

### Keyboard Shortcuts
- [ ] 4.1: Ctrl+Shift+C opens chat
- [ ] 4.2: Ctrl+Shift+N new session
- [ ] 4.3: Ctrl+Shift+K search
- [ ] 4.4: Ctrl+Shift+S switch soul
- [ ] 4.5: Ctrl+Shift+L clear chat

### Integration Scenarios
- [ ] 5.1: Item context works end-to-end
- [ ] 5.2: Text selection context works
- [ ] 5.3: Annotation context works

### Edge Cases
- [ ] 6.1: No selection handled
- [ ] 6.2: Multiple items handled
- [ ] 6.3: No abstract handled
- [ ] 6.4: Long text handled

---

**Document Version:** 1.0
**Last Review:** 2025-03-25
**Next Review:** After significant code changes

# Zotero Claw - Chat Functionality Tests

**Version:** 1.0
**Date:** 2025-03-25
**Zotero Version:** 8.x
**Plugin:** zotero-claw
**Test Status:** 206/206 unit tests passing

---

## Table of Contents

1. [Test Environment Setup](#test-environment-setup)
2. [Section 1: Chat Window Tests](#section-1-chat-window-tests)
3. [Section 2: Messaging Tests](#section-2-messaging-tests)
4. [Section 3: Session Management](#section-3-session-management)
5. [Section 4: Soul System](#section-4-soul-system)
6. [Section 5: Data Persistence](#section-5-data-persistence)
7. [Section 6: Keyboard Shortcuts](#section-6-keyboard-shortcuts)
8. [Section 7: Error Handling](#section-7-error-handling)
9. [Debug Mode & Console Commands](#debug-mode--console-commands)
10. [Test Report Template](#test-report-template)

---

## Test Environment Setup

### Prerequisites

1. **Zotero 8.x installed**
   - Verify version: Help → About Zotero
   - Minimum version: 8.0.0

2. **Plugin built and installed**
   ```bash
   cd D:/github_code/zotero-claw
   npm run build
   # Install .scaffold/build/zotero-claw.xpi in Zotero
   ```

3. **AI Provider configured**
   - Zotero → Edit → Preferences → Claw
   - Configure at least one AI provider (OpenAI, Claude, Zhipu, or Local)
   - Verify API key is valid

4. **Test data prepared**
   - Create at least 3 test items in Zotero library
   - Include items with: PDF attachments, notes, tags

### Enable Debug Logging

1. **Zotero → Edit → Preferences → Claw → Advanced**
2. **Check "Enable Debug Log"**
3. **View logs:** Help → Debug Output Logging → View Output
4. **Search for:** `[ZoteroClaw]`

---

## Section 1: Chat Window Tests

### Test 1.1: Open Chat Window via Keyboard Shortcut

**Objective:** Verify chat window opens using Ctrl+Shift+C

**Steps:**
1. Ensure Zotero is open and focused
2. Press `Ctrl+Shift+C` (Windows/Linux) or `Cmd+Shift+C` (Mac)
3. Observe chat window behavior

**Expected Results:**
- New independent chat window opens OR
- Existing chat window is focused if already open
- Window title displays "Zotero Claw" or current session title
- Window is in focus and ready for input

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Notes:**
```
Window opened: Yes/No
Window focused: Yes/No
Time to open: _____ seconds
```

---

### Test 1.2: Verify Window UI Loads Correctly

**Objective:** Confirm all UI components render properly

**Steps:**
1. Open chat window (Test 1.1)
2. Visually inspect each component listed below

**Expected Results:**

| Component | Location | Expected State |
|-----------|----------|----------------|
| **Title Bar** | Top | Shows icon + "Zotero Claw" + controls |
| **Soul Quick Select** | Title bar center | Dropdown with 3+ souls |
| **Minimize Button** | Title bar right | `-` icon, clickable |
| **Maximize Button** | Title bar right | `□` icon, clickable |
| **Close Button** | Title bar right | `×` icon, clickable |
| **Sidebar** | Left side | Visible by default, shows search + sessions |
| **Search Input** | Sidebar top | Placeholder: "Search sessions..." |
| **New Chat Button** | Sidebar | `+` icon + "New Chat" text |
| **Session List** | Sidebar middle | Shows existing sessions or "No sessions" |
| **Messages Area** | Center | Scrollable, shows messages or welcome |
| **Status Bar** | Above input | Shows status dot + text (e.g., "Ready") |
| **Input Textarea** | Bottom | Placeholder: "Type a message..." |
| **Send Button** | Input right | `→` or paper plane icon |
| **Attachment Button** | Input left | `📎` icon |
| **Clear Button** | Input toolbar | `🗑️` icon |

**Actual Results:**
- [ ] All components rendered
- [ ] Some components missing: _________________

**Visual Inspection:**
```
Layout correct: Yes/No
Components aligned: Yes/No
No overlapping elements: Yes/No
Scroll bars work: Yes/No
```

---

### Test 1.3: Window Controls (Minimize, Maximize, Close)

**Objective:** Test window state management

#### Test 1.3.1: Minimize

**Steps:**
1. Open chat window
2. Click minimize button in titlebar

**Expected Results:**
- Window minimizes to taskbar/dock
- Window is not closed (session preserved)
- Can restore by clicking taskbar icon

**Actual Results:**
- [ ] Pass
- [ ] Fail

#### Test 1.3.2: Maximize/Restore

**Steps:**
1. Open chat window (not maximized)
2. Click maximize button
3. Click maximize button again (should restore)

**Expected Results:**
- First click: Window fills available screen space
- Second click: Window returns to previous size
- Content and layout adapt to size changes

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Notes:**
```
Maximized dimensions: _____ x _____
Restored dimensions: _____ x _____
Content reflow: Yes/No
```

#### Test 1.3.3: Close Window

**Steps:**
1. Open chat window with active session
2. Click close button
3. Reopen chat window

**Expected Results:**
- Window closes cleanly
- Session is preserved (not deleted)
- Reopening restores the same session
- Messages are intact

**Actual Results:**
- [ ] Pass
- [ ] Fail

---

### Test 1.4: Sidebar Toggle

**Objective:** Test sidebar visibility toggle with Ctrl+Shift+B

**Steps:**
1. Open chat window (sidebar should be visible)
2. Press `Ctrl+Shift+B` or click toggle button if available
3. Observe sidebar state
4. Press `Ctrl+Shift+B` again

**Expected Results:**
- First toggle: Sidebar hides, chat area expands
- Second toggle: Sidebar shows again
- Toggle button icon changes (e.g., `◀` ↔ `▶`)
- Session list remains loaded (not reloaded)

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Sidebar States:**
```
Initial state: Visible/Hidden
After 1st toggle: _____
After 2nd toggle: _____
Width when visible: _____ px
```

---

### Test 1.5: Soul Switcher Dropdown

**Objective:** Verify soul switcher functionality

**Steps:**
1. Locate soul quick-select in titlebar
2. Click dropdown to see options
3. Note available souls
4. Select a different soul

**Expected Results:**
- Dropdown shows at least: "Default", "Academic", "Creative"
- Active soul is marked (selected/highlighted)
- Custom souls (if any) are labeled "(custom)"
- Changing soul creates a new session
- System message confirms: "Switched to soul: [soul-id]"

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Available Souls:**
```
1. _______________
2. _______________
3. _______________
4. _______________

Active soul on load: _______________
```

---

## Section 2: Messaging Tests

### Test 2.1: Send a Simple Message

**Objective:** Verify basic message sending

**Steps:**
1. Open chat window
2. Click in input textarea
3. Type: `Hello, this is a test message.`
4. Click Send button OR press Enter

**Expected Results:**
- User message appears immediately in messages area
- User message shows:
  - Avatar: `👤` or "You"
  - Timestamp: "Just now"
  - Content: Exact text typed
- Input clears after sending
- Status changes to "Thinking..."
- Scroll moves to bottom

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Message Details:**
```
Message displayed: Yes/No
Avatar correct: Yes/No
Timestamp shown: Yes/No
Text accurate: Yes/No
Input cleared: Yes/No
Status changed: Yes/No
Auto-scroll: Yes/No
```

---

### Test 2.2: Receive AI Response

**Objective:** Verify AI responds to messages

**Prerequisites:** Valid API key configured

**Steps:**
1. Send message: `What is 2 + 2?`
2. Wait for response (up to 30 seconds)

**Expected Results:**
- Status shows "Thinking..." or "Streaming..." during generation
- Assistant message appears when complete
- Assistant message shows:
  - Avatar: `🤖` or "Claw"
  - Timestamp: Current time
  - Content: Answer (e.g., "2 + 2 equals 4")
- Status returns to "Ready"
- Response contains correct answer

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Response Details:**
```
Response received: Yes/No
Response time: _____ seconds
Status indicators: Yes/No
Content correct: Yes/No
Markdown rendered: Yes/No (if applicable)
```

---

### Test 2.3: Auto-scroll to Latest Message

**Objective:** Verify chat auto-scrolls on new messages

**Steps:**
1. Send enough messages to fill the view (5-10 messages)
2. Scroll to somewhere in the middle
3. Send a new message
4. Observe scroll behavior

**Expected Results:**
- When scrolled to bottom: New message appears, scroll stays at bottom
- When scrolled up: New message appears, scroll stays in place (user's position)
- After 2 seconds at bottom: Auto-scroll resumes

**Actual Results:**
- [ ] Pass (auto-scroll when at bottom)
- [ ] Pass (no auto-scroll when scrolled up)
- [ ] Fail

**Scroll Test:**
```
Initial messages: _____
Sent new message while scrolled up: Yes/No
Scroll position changed: Yes/No
After 2 seconds idle: _____
```

---

### Test 2.4: Message Actions

**Objective:** Test per-message action buttons

#### Test 2.4.1: Copy Message

**Steps:**
1. Find a message (user or assistant)
2. Click copy button (📋 icon)
3. Paste into a text editor (Ctrl+V)

**Expected Results:**
- Message content is copied to clipboard
- Plain text (no Markdown formatting)
- Confirmation feedback (e.g., toast or log)

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Copy Test:**
```
Copied text matches: Yes/No
Formatting preserved: Yes/No
Feedback shown: Yes/No
```

#### Test 2.4.2: Regenerate Response

**Steps:**
1. Find an assistant message
2. Click regenerate button (🔄 icon)
3. Wait for new response

**Expected Results:**
- Old assistant message is replaced
- New response is generated (should be different)
- User message that prompted it remains
- Only the last assistant message is regenerated

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Regeneration Details:**
```
Original response: _______________
New response: _______________
Different: Yes/No
User message preserved: Yes/No
```

#### Test 2.4.3: Delete Message

**Steps:**
1. Find any message
2. Click delete button (🗑️ icon)
3. Confirm if prompted

**Expected Results:**
- Message is removed from view
- Adjacent messages remain
- Session continues normally
- Message is deleted from database

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Deletion Test:**
```
Message removed from UI: Yes/No
Adjacent messages intact: Yes/No
Can still send new messages: Yes/No
```

---

## Section 3: Session Management

### Test 3.1: Create New Session

**Objective:** Test session creation via Ctrl+Shift+N or button

**Steps:**
1. Open chat window with existing session
2. Press `Ctrl+Shift+N` OR click "New Chat" button
3. Observe changes

**Expected Results:**
- New session is created
- Messages area clears (or shows welcome)
- New session appears in sidebar
- Session has auto-generated title (e.g., "Chat [date] [time]")
- Current soul is carried over
- Input is focused and ready

**Actual Results:**
- [ ] Pass
- [ ] Fail

**New Session Details:**
```
Session created: Yes/No
Messages cleared: Yes/No
Sidebar updated: Yes/No
Title format: _______________
Soul preserved: Yes/No
```

---

### Test 3.2: Switch Between Sessions

**Objective:** Test session switching from sidebar

**Steps:**
1. Create at least 3 sessions with different messages
2. Click on different sessions in sidebar
3. Observe message area updates

**Expected Results:**
- Clicking session loads its messages
- Active session is highlighted in sidebar
- Session title updates in window title
- Soul updates to match session's soul
- Input state resets
- Scroll position is at bottom

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Session Switching Test:**
```
Session 1 messages: _____
Session 2 messages: _____
Session 3 messages: _____

Switch 1→2: Messages updated? Yes/No
Switch 2→3: Messages updated? Yes/No
Switch 3→1: Messages updated? Yes/No
```

---

### Test 3.3: Session History in Sidebar

**Objective:** Verify sidebar displays session history correctly

**Steps:**
1. Create multiple sessions with various timestamps
2. Observe sidebar session list
3. Check session details displayed

**Expected Results:**
- Each session shows:
  - Icon: `📌` if pinned, `💬` otherwise
  - Title: Session title (truncated if long)
  - Time: Relative time (e.g., "2h ago", "Yesterday")
  - Count: Number of messages
- Sessions sorted by:
  - Pinned sessions first
  - Then by updated_at (newest first)
- Active session highlighted
- Hover effect on session items

**Actual Results:**
- [ ] All details shown
- [ ] Sorting correct
- [ ] Highlighting works
- [ ] Fail

**Session List Display:**
```
Total sessions shown: _____
Pinned sessions: _____
Sorting order: Correct/Incorrect
Session details:
  - Icons: Yes/No
  - Titles: Yes/No
  - Times: Yes/No
  - Counts: Yes/No
```

---

### Test 3.4: Pin/Unpin Sessions

**Objective:** Test session pinning functionality

**Steps:**
1. Create 5+ sessions
2. Right-click (or use pin button) on a session
3. Select "Pin" option
4. Observe session order
5. Unpin the session

**Expected Results:**
- Pinned session moves to top of list
- Pinned session shows `📌` icon
- Other sessions remain below
- Unpinning returns session to previous position
- Pin state persists across window close/open

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Pin Test:**
```
Session pinned: Yes/No
Moved to top: Yes/No
Icon changed to 📌: Yes/No
Unpinned returns position: Yes/No
Persists after restart: Yes/No/Untested
```

---

### Test 3.5: Delete Sessions

**Objective:** Test session deletion

**Steps:**
1. Create a test session with messages
2. Right-click session or use delete option
3. Confirm deletion
4. Verify session is gone

**Expected Results:**
- Confirmation dialog appears
- Session removes from sidebar immediately
- All messages in session are deleted
- Cannot switch to deleted session
- Active session switches to another if deleting current

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Deletion Verification:**
```
Confirmation shown: Yes/No
Removed from sidebar: Yes/No
Messages deleted: Yes/No (check DB)
Deleted session inaccessible: Yes/No
```

---

## Section 4: Soul System

### Test 4.1: Switch Between Souls

**Objective:** Verify soul switching changes AI behavior

**Steps:**
1. Start with "Default" soul
2. Send message: `Introduce yourself briefly`
3. Note response tone/style
4. Switch to "Academic" soul
5. Send same message to new session
6. Compare responses

**Expected Results:**
- Each soul produces different tone/style
- "Default": Casual, friendly
- "Academic": Formal, scholarly language
- "Creative": Imaginative, expressive
- System prompts differ (check logs if needed)

**Actual Results:**
- [ ] Pass (noticeable differences)
- [ ] Fail (responses similar)

**Soul Comparison:**
```
Default soul response: _______________
Academic soul response: _______________
Creative soul response: _______________

Differences observed: Yes/No
```

---

### Test 4.2: Verify Memory Isolation Between Souls

**Objective:** Confirm souls don't share conversation memory

**Steps:**
1. Switch to "Default" soul
2. Send: `My favorite color is blue. Remember this.`
3. Create new session (stays in "Default")
4. Send: `What is my favorite color?`
5. Verify it responds correctly
6. Switch to "Academic" soul (creates new session)
7. Send: `What is my favorite color?`
8. Verify it doesn't know (or gives generic answer)

**Expected Results:**
- Default soul remembers: "blue" or similar
- Academic soul doesn't have that context
- Souls have independent memory/conversation history

**Actual Results:**
- [ ] Pass (isolation confirmed)
- [ ] Fail (memory leaked)

**Memory Test:**
```
Default soul knows favorite color: Yes/No
Academic soul knows favorite color: Yes/No (should be No)
Memory isolation: Working/Leaking
```

---

### Test 4.3: System Prompt Changes with Soul

**Objective:** Verify system prompt is updated on soul switch

**Steps:**
1. Enable debug logging
2. Open chat with "Default" soul
3. Send any message
4. Check debug log for "system" message content
5. Switch to "Academic" soul
6. Send message
7. Compare system prompts in logs

**Expected Results:**
- Debug log shows different system prompts
- "Default" system prompt is casual
- "Academic" system prompt emphasizes academic rigor
- System prompts are sent before user messages

**Actual Results:**
- [ ] Pass
- [ ] Fail
- [ ] Untested (logs not checked)

**System Prompt Comparison:**
```
Default system prompt: _______________
Academic system prompt: _______________

Different: Yes/No
```

---

## Section 5: Data Persistence

### Test 5.1: Close Chat, Reopen - Session Preserved

**Objective:** Verify session persists across window close

**Steps:**
1. Open chat window
2. Create session with 3+ messages
3. Note session title and message count
4. Close chat window (X button)
5. Reopen chat window (Ctrl+Shift+C)
6. Verify session is restored

**Expected Results:**
- Same session is loaded
- All messages present
- Message count matches
- Soul selection preserved
- Session title matches
- Sidebar shows same session list

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Persistence Test:**
```
Session restored: Yes/No
All messages present: Yes/No
Message count: Before: _____, After: _____
Soul preserved: Yes/No
```

---

### Test 5.2: Close Zotero, Reopen - Session Preserved

**Objective:** Verify session persists across Zotero restart

**Steps:**
1. Open chat, create session with messages
2. Note session ID if possible (check logs)
3. Close Zotero completely
4. Reopen Zotero
5. Open chat window
6. Verify session restoration

**Expected Results:**
- Chat opens to last active session
- All messages intact
- No data loss
- Sessions list is complete

**Actual Results:**
- [ ] Pass
- [ ] Fail
- [ ] Untested

**Cross-Launch Persistence:**
```
Session restored: Yes/No
Messages intact: Yes/No
Any data loss: Yes/No
```

---

### Test 5.3: Export Session to JSON/Markdown

**Objective:** Test session export functionality

#### Test 5.3.1: Export to JSON

**Steps:**
1. Open session with messages
2. Use export command or menu (if available)
3. Select JSON format
4. Save file
5. Open JSON file in text editor

**Expected Results:**
- File is valid JSON
- Contains session object with:
  - id, soulId, title, createdAt, updatedAt, messageCount, pinned
- Contains messages array with:
  - id, sessionId, soulId, role, content, timestamp, metadata
- exportedAt timestamp included

**Actual Results:**
- [ ] Pass
- [ ] Fail
- [ ] Untested (export not accessible)

**JSON Validation:**
```
Valid JSON: Yes/No
Session object complete: Yes/No
Messages array complete: Yes/No
exportedAt present: Yes/No
```

#### Test 5.3.2: Export to Markdown

**Steps:**
1. Export same session to Markdown
2. Open in Markdown viewer or text editor

**Expected Results:**
- Format is readable Markdown
- Session title as H1 header
- Metadata section (Soul, Created, Messages count)
- Each message has:
  - H3 header with role (👤 User, 🤖 Assistant)
  - Timestamp
  - Content body
- Messages in chronological order

**Actual Results:**
- [ ] Pass
- [ ] Fail
- [ ] Untested

**Markdown Validation:**
```
Readable format: Yes/No
All headers present: Yes/No
Timestamps shown: Yes/No
Content complete: Yes/No
```

---

## Section 6: Keyboard Shortcuts

### Test 6.1: Chat Shortcuts

**Objective:** Verify all chat-specific shortcuts work

| Shortcut | Action | Expected Result | Actual |
|----------|--------|-----------------|--------|
| `Ctrl+Shift+C` | Open/Focus Chat | Chat window opens or focuses | [ ] |
| `Ctrl+Shift+N` | New Session | Creates new session | [ ] |
| `Ctrl+Shift+B` | Toggle Sidebar | Shows/hides sidebar | [ ] |
| `Ctrl+Shift+S` | Switch Soul | Opens soul switcher or cycles | [ ] |
| `Ctrl+K` | Search Chat | Focuses search input | [ ] |
| `Ctrl+L` | Clear Chat | Clears current messages | [ ] |
| `Ctrl+E` | Export Chat | Opens export dialog | [ ] |
| `Ctrl+I` | Focus Input | Focuses textarea | [ ] |
| `Ctrl+Shift+/` | Show Help | Displays shortcut help | [ ] |

**Test Steps:**
1. Open chat window
2. For each shortcut, press keys
3. Verify action occurs
4. Document any failures

**Actual Results:**
```
Total shortcuts: _____
Working: _____
Not working: _____
Notes: _______________
```

---

### Test 6.2: Input Shortcuts

**Objective:** Test textarea-specific shortcuts

| Shortcut | Action | Expected Result | Actual |
|----------|--------|-----------------|--------|
| `Enter` | Send Message | Sends current input | [ ] |
| `Shift+Enter` | New Line | Inserts line break | [ ] |
| `Ctrl+K` | Clear Input | Clears textarea | [ ] |
| `Escape` | Cancel/Hide | Hides autocomplete or clears | [ ] |
| `Ctrl+Up` | Previous in History | Shows previous message | [ ] |
| `Ctrl+Down` | Next in History | Shows next message | [ ] |

**Actual Results:**
```
Working: _____
Not working: _____
```

---

### Test 6.3: Global Shortcuts

**Objective:** Test shortcuts work outside chat window

| Shortcut | Action | Context | Expected Result | Actual |
|----------|--------|---------|-----------------|--------|
| `Ctrl+Shift+C` | Open Chat | Library | Opens chat | [ ] |
| `Ctrl+Shift+C` | Open Chat | PDF Reader | Opens chat | [ ] |
| `Ctrl+Shift+A` | Quick Ask | Library | Opens chat with item context | [ ] |
| `Ctrl+Shift+S` | Summarize | Library | Summarizes selected item | [ ] |
| `Ctrl+Shift+N` | Generate Notes | Library | Generates notes for item | [ ] |
| `Ctrl+Shift+R` | Find Related | Library | Finds related items | [ ] |

**Actual Results:**
```
Working: _____
Not working: _____
Context issues: _____
```

---

## Section 7: Error Handling

### Test 7.1: No API Key Configured

**Objective:** Verify graceful handling of missing API key

**Steps:**
1. Open Zotero Preferences → Claw
2. Clear API Key field
3. Save
4. Open chat window
5. Send message: `Hello`

**Expected Results:**
- Friendly error message displayed
- Message: "Please configure an API key in preferences"
- Status shows "Error"
- User message still saved
- Can still close window normally

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Error Display:**
```
Error message shown: Yes/No
Message text: _______________
User message saved: Yes/No
Status correct: Yes/No
```

---

### Test 7.2: Invalid API Key

**Objective:** Test handling of authentication failure

**Steps:**
1. Set API key to invalid value (e.g., "invalid-key-123")
2. Save preferences
3. Send message
4. Wait for response

**Expected Results:**
- Error message after timeout
- Clear indication of auth failure
- Option to retry or check settings
- No crash or freeze
- Error logged in debug output

**Actual Results:**
- [ ] Pass
- [ ] Fail

**Auth Error:**
```
Error message: Yes/No
Message content: _______________
Logged in debug: Yes/No
UI responsive: Yes/No
```

---

### Test 7.3: Network Timeout

**Objective:** Test timeout handling

**Steps:**
1. Configure very short timeout (if possible) or disconnect network
2. Send a complex message
3. Wait for timeout

**Expected Results:**
- Request cancels after timeout period
- Timeout error displayed
- UI remains responsive
- Can send new message after timeout

**Actual Results:**
- [ ] Pass
- [ ] Fail
- [ ] Untested (cannot modify timeout)

**Timeout Behavior:**
```
Timeout occurred: Yes/No
Timeout duration: _____ seconds
Error shown: Yes/No
UI responsive: Yes/No
```

---

### Test 7.4: Malformed Response

**Objective:** Test handling of invalid AI response

**Steps:**
1. This may require mocking or using a test endpoint
2. Send message that returns incomplete/invalid JSON
3. Observe handling

**Expected Results:**
- Error displayed
- Partial response shown if available
- Fallback to plain text if structured parsing fails
- No crash

**Actual Results:**
- [ ] Pass
- [ ] Fail
- [ ] Untested (requires test setup)

**Malformed Response:**
```
Error displayed: Yes/No
Partial content shown: Yes/No
Fallback to plain text: Yes/No
```

---

## Debug Mode & Console Commands

### Enable Debug Mode

**Steps:**
1. Zotero → Edit → Preferences → Claw → Advanced
2. Check "Enable Debug Log"
3. Restart Zotero if needed

### Console Commands

Open browser console (Tools → Developer → Error Console or Ctrl+Shift+J)

#### Check Plugin State

```javascript
// Check if plugin is loaded
window.Zotero.ZoteroClaw

// Check chat window manager
window.Zotero.ZoteroClaw.chatWindowManager

// Check active chat window
window.Zotero.ZoteroClaw.chatWindowManager.getActiveChat()

// List all windows
window.Zotero.ZoteroClaw.chatWindowManager.getAllWindowStates()
```

#### Check Chat History

```javascript
// Get chat history store
const store = window.Zotero.ZoteroClaw.chatHistoryStore

// List all sessions
store.listSessions()

// Get specific session
store.getSession('session-id-here')

// Get messages from session
store.getMessages('session-id-here')

// Search messages
store.searchMessages('query')

// Get statistics
store.getStats()
```

#### Check Soul Manager

```javascript
// Get soul manager
const soulManager = window.Zotero.ZoteroClaw.soulManager

// List available souls
soulManager.listSouls()

// Get active soul
soulManager.getActiveSoulId()

// Get active soul details
soulManager.getActiveSoul()
```

#### Manually Trigger Actions

```javascript
// Open chat window
window.Zotero.ZoteroClaw.chatWindowManager.openChat()

// Create new session
const session = await window.Zotero.ZoteroClaw.chatHistoryStore.createSession('default')
console.log('New session:', session.id)

// Switch soul
window.Zotero.ZoteroClaw.soulManager.switchSoul('academic')

// Export session
const exported = await window.Zotero.ZoteroClaw.chatHistoryStore.exportSession('session-id', 'json')
console.log(exported)
```

### Debug Checklist

- [ ] Plugin loaded: `window.Zotero.ZoteroClaw` exists
- [ ] ChatHistoryStore initialized: Check for init log
- [ ] Database tables created: Check for `zotero_claw_chat_*` tables
- [ ] ShortcutManager initialized: Check for registered shortcuts
- [ ] Souls loaded: At least 3 souls available
- [ ] AI provider configured: API key present

---

## Test Report Template

Copy and fill out this template after completing tests:

```markdown
# Chat Functionality Test Report

**Tester Name:** _______________
**Date:** _______________
**Zotero Version:** _______________
**OS:** _______________
**Plugin Version:** _______________

---

## Test Results Summary

| Section | Tests | Passed | Failed | Untested |
|---------|-------|--------|--------|----------|
| 1. Chat Window | 5 | ___ | ___ | ___ |
| 2. Messaging | 4 | ___ | ___ | ___ |
| 3. Session Management | 5 | ___ | ___ | ___ |
| 4. Soul System | 3 | ___ | ___ | ___ |
| 5. Data Persistence | 3 | ___ | ___ | ___ |
| 6. Keyboard Shortcuts | 3 | ___ | ___ | ___ |
| 7. Error Handling | 4 | ___ | ___ | ___ |
| **TOTAL** | **27** | ___ | ___ | ___ |

---

## Critical Issues Found

1. _______________
2. _______________
3. _______________

---

## Minor Issues Found

1. _______________
2. _______________
3. _______________

---

## Suggestions for Improvement

1. _______________
2. _______________
3. _______________

---

## Overall Assessment

- [ ] Chat functionality is production-ready
- [ ] Chat functionality needs minor fixes
- [ ] Chat functionality needs major fixes

**Comments:** _______________
```

---

## Quick Reference Test Checklist

### Basic Functionality (Must Pass)
- [ ] Chat window opens via Ctrl+Shift+C
- [ ] Can send and receive messages
- [ ] Messages display correctly
- [ ] Can create new sessions
- [ ] Can switch between sessions
- [ ] Sidebar toggles with Ctrl+Shift+B
- [ ] Can switch souls
- [ ] Messages persist across window close

### Important Functionality
- [ ] Keyboard shortcuts work
- [ ] Can copy message content
- [ ] Can regenerate responses
- [ ] Can delete messages
- [ ] Can pin/unpin sessions
- [ ] Can delete sessions
- [ ] Export to JSON/Markdown works

### Advanced Functionality
- [ ] Streaming responses work
- [ ] Message actions (copy, regenerate, delete)
- [ ] Search sessions
- [ ] History navigation (Ctrl+Up/Down)
- [ ] Attach files/images
- [ ] Auto-complete triggers
- [ ] Drag and drop support

### Error Handling
- [ ] No API key error
- [ ] Invalid API key error
- [ ] Network timeout handling
- [ ] Malformed response handling
- [ ] Graceful degradation

---

## Test Execution Guide

### Phase 1: Smoke Tests (5 minutes)
Run these critical tests first:
- Test 1.1: Open chat window
- Test 2.1: Send simple message
- Test 2.2: Receive AI response
- Test 3.1: Create new session

If any fail, stop and fix before proceeding.

### Phase 2: Core Functionality (15 minutes)
- Section 1: Chat Window Tests (all)
- Section 2: Messaging Tests (all)
- Section 3: Session Management (all)

### Phase 3: Advanced Features (15 minutes)
- Section 4: Soul System
- Section 5: Data Persistence
- Section 6: Keyboard Shortcuts

### Phase 4: Error Handling (10 minutes)
- Section 7: Error Handling (all)

### Phase 5: Exploratory Testing (15 minutes)
- Try unusual inputs (emoji, very long messages, special characters)
- Test edge cases (rapid clicking, simultaneous actions)
- Check performance with many messages
- Test with different screen sizes/resolutions

---

**End of Test Plan**

For questions or issues, refer to:
- Developer documentation: `/docs`
- Unit tests: `/tests/unit`
- Source code: `/src/ui/chat`, `/src/core/memory`

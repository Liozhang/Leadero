# Export Functionality

This module provides comprehensive export functionality for chat sessions in Zotero Claw.

## Features

- **Multiple Export Formats**: JSON, Markdown, Plain Text, HTML
- **Flexible Export Options**: Export single session or all sessions
- **Progress Tracking**: Real-time progress updates for large exports
- **User-Friendly Dialog**: Modal dialog for easy export configuration
- **Graceful Error Handling**: Proper error messages and recovery

## Components

### ExportManager

Core export functionality class.

```typescript
import exportManager from './ui/export';

// Export a single session
const content = await exportManager.exportSession(sessionId, 'markdown', {
  includeMetadata: true,
  includeTimestamps: true,
});

// Export all sessions
const allContent = await exportManager.exportAllSessions(soulId, 'json');

// Get available sessions
const sessions = await exportManager.getAvailableSessions();

// Trigger file download
exportManager.downloadFile(content, filename, mimeType);
```

### ExportDialog

Modal dialog for user-friendly export.

```typescript
import exportDialog from './ui/export';

// Show export dialog
exportDialog.show({
  sessionId: 'session123', // Optional: pre-select session
  soulId: 'soul456',      // Optional: filter by soul
  onExportComplete: (filename) => {
    console.log(`Exported to ${filename}`);
  },
  onClose: () => {
    console.log('Dialog closed');
  },
});
```

## Export Formats

### JSON
Full data export with all metadata:
```json
{
  "session": {
    "id": "session_123",
    "title": "Chat Session",
    "createdAt": 1234567890000,
    ...
  },
  "messages": [...],
  "exportedAt": "2024-03-25T12:00:00.000Z"
}
```

### Markdown
Formatted text with markdown syntax:
```markdown
# Chat Session

**Soul:** Claw
**Created:** 3/25/2024, 12:00:00 PM
**Messages:** 5

---

### 👤 User
*3/25/2024, 12:00:00 PM*

Hello, how are you?

### 🤖 Assistant
*3/25/2024, 12:00:01 PM*

I'm doing great! How can I help you?
```

### Plain Text
Simple text format:
```
Chat Session
============
Soul: Claw
Created: 3/25/2024, 12:00:00 PM

--------------------------------------------------

[3/25/2024, 12:00:00 PM] User:
Hello, how are you?

[3/25/2024, 12:00:01 PM] Assistant:
I'm doing great! How can I help you?
```

### HTML
Styled HTML document with full formatting and CSS.

## Integration

### ChatWindow Integration

The export button is integrated into the chat window titlebar:

```typescript
// In ChatWindow.ts
import exportDialog from "../export/ExportDialog";

showExportDialog(): void {
  exportDialog.show({
    sessionId: this.sessionId,
    soulId: this.soulId,
    onExportComplete: (filename) => {
      this.addSystemMessage(`Exported to ${filename}`);
    },
  });
}
```

### ChatSidebar Integration

Each session item has an export button:

```typescript
// In ChatSidebar.ts
import exportDialog from "../export/ExportDialog";

exportSession(sessionId: string): void {
  exportDialog.show({
    sessionId,
    onExportComplete: (filename) => {
      log(`Exported session ${sessionId} to ${filename}`);
    },
  });
}
```

## Usage

### User Flow

1. **Export from Chat Window**
   - Click the download icon in the titlebar
   - Select current session or all sessions
   - Choose export format
   - Configure options (metadata, timestamps)
   - Click "Export"
   - File downloads automatically

2. **Export from Sidebar**
   - Hover over a session in the sidebar
   - Click the export button (📥)
   - Configure export options
   - Click "Export"
   - File downloads automatically

### Programmatic Usage

```typescript
// Export with custom options
const content = await exportManager.exportSession(
  sessionId,
  'html',
  {
    includeMetadata: true,
    includeTimestamps: true,
  },
  (progress) => {
    console.log(`${progress.current}/${progress.total}: ${progress.message}`);
  }
);

// Download the file
const filename = exportManager.getSuggestedFilename(sessionId, 'html');
const mimeType = exportManager.getMimeType('html');
exportManager.downloadFile(content, filename, mimeType);
```

## File Structure

```
src/ui/export/
├── ExportManager.ts      # Core export functionality
├── ExportDialog.ts       # Modal dialog component
├── index.ts              # Module exports
├── export.test.example.ts # Test examples
└── README.md             # This file

addon/content/chat/
└── exportDialog.css      # Dialog styles
```

## Error Handling

The export system includes comprehensive error handling:

- **Session Not Found**: Clear error message if session doesn't exist
- **Export Failures**: Graceful error display in dialog
- **Large Files**: Progress tracking for user feedback
- **Browser Limitations**: Fallback for download restrictions

## Styling

The export dialog uses CSS variables for theming:

```css
--chat-bg-primary: #ffffff
--chat-bg-secondary: #f9f9f9
--chat-fg-primary: #1a1a1a
--chat-fg-secondary: #666666
--chat-primary: #0066cc
--chat-border: #e0e0e0
```

Dark mode support is included via `@media (prefers-color-scheme: dark)`.

## Performance

- **Streaming**: Progress updates for large exports
- **Memory Efficient**: Processes sessions one at a time
- **Cancellation**: Can cancel large exports
- **Optimization**: Efficient string building for large datasets

## Testing

Run the test examples:

```typescript
import { runAllTests } from './ui/export/export.test.example';

await runAllTests();
```

Or test individual components:

```typescript
import {
  testBasicExport,
  testExportAllSessions,
  testExportDialog,
} from './ui/export/export.test.example';

await testBasicExport();
await testExportAllSessions();
testExportDialog(); // Opens dialog
```

## Future Enhancements

Potential improvements:
- Batch export with compression (ZIP)
- Custom export templates
- Filter by date range
- Export to cloud storage
- Export scheduled tasks
- Partial export (message range)
- Export with attachments

## License

Part of Zotero Claw project.

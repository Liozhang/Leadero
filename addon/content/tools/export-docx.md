---
id: export-docx
name: Export to DOCX
description: Convert markdown content to a Word document (.docx) and save to file
category: export
handler: exportDocx
parameters:
  - name: content
    type: string
    description: Markdown content to convert to DOCX
    required: true
  - name: filename
    type: string
    description: Output filename without extension (e.g. "paper-summary")
    required: false
---

Convert markdown content to a Word document (.docx) file.

The system will parse the markdown and generate a properly formatted .docx with:
- Headings (H1-H6)
- Bold, italic, strikethrough text
- Ordered and unordered lists (with nesting)
- Tables
- Code blocks (with monospace font and gray background)
- Inline code
- Blockquotes
- Links (clickable hyperlinks)
- Horizontal rules

The user will be prompted to choose a save location.

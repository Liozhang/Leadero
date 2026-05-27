---
id: format-review
name: Format Review & Correction
description: Review a paper against formatting specifications, generate a violation report, and export a format-corrected DOCX.
allowed-tools: [list-format-templates, format-review, get-pdf-text, get-item, extract-paper-references, format-citation, generate-bibliography, export-formatted-docx, create-note]
when_to_use: When the user wants to check paper formatting against journal guidelines, fix format issues, or convert citation styles
arguments:
  - name: itemKey
    description: Zotero item ID of the paper to review (numeric)
    required: true
  - name: specSource
    description: "Format specification: ieee, apa, springer, elsevier, gb-t7714, custom, or attachment"
    required: false
  - name: specText
    description: Custom format specification text (when specSource=custom)
    required: false
  - name: specPdfItemId
    description: Zotero item ID of the guide document attachment — supports PDF, LaTeX (.tex), or DOCX (.docx) (when specSource=attachment)
    required: false
context: inline
---

## Steps

1. **Prepare**: If the user has not specified a format specification, call `list-format-templates` to show available templates. Ask the user to choose one, provide custom text, or specify a Zotero attachment (PDF, LaTeX .tex, or DOCX .docx) as guide.

2. **Collect data**: Call `format-review` with the item ID and chosen spec source. This returns the paper's metadata, section structure, and the full specification text.

3. **Pass 1 — Metadata check** (no tool call needed, use returned data):
   - Check title capitalization (Title Case, Sentence case, ALL CAPS per spec)
   - Count abstract words and compare against spec limits
   - Verify required sections exist (Abstract, Introduction, Conclusion, References, etc.)
   - Check section ordering matches the spec

4. **Pass 2 — Section-by-section review**:
   - For each body section, call `get-pdf-text(itemId, startPage, endPage)` to get section text
   - Check against spec:
     - Heading numbering style (e.g., I. vs 1. vs 一、)
     - Figure/table caption format and position (above/below)
     - Paragraph formatting notes
   - Keep each section review independent to manage token budget
   - If a section exceeds ~4000 words, split by page ranges

5. **Pass 3 — Citations and references**:
   - Call `extract-paper-references(itemId)` to get the reference list
   - Check in-text citation format (numeric [1] vs author-year (Smith, 2020) vs footnotes)
   - Check reference entry format against the spec
   - If the spec has a CSL style ID (included in format-review result as `cslStyleId`), note that `generate-bibliography` can produce perfectly formatted references for Zotero library items

6. **Generate violation report**: Output a structured report:

```
## Format Review Report
**Paper**: {title}
**Specification**: {spec name}
**Compliance Score**: {X}%

### Errors (Must Fix)
| # | Category | Location | Issue | Original | Suggested Fix |

### Warnings (Should Fix)
| # | Category | Location | Issue | Original | Suggested Fix |

### Info (Optional)
...
```

   Calculate compliance: (total checks - errors) / total checks × 100%

7. **Wait for user confirmation**: Ask the user if they want to proceed with generating the corrected version.

8. **Generate corrected version** (if confirmed):
   - For each section, output corrected markdown with formatting changes applied
   - CRITICAL rules:
     - Only change FORMATTING, never change MEANING
     - Mark uncertain changes as `[UNCERTAIN]` for user review
     - Preserve all original content, only adjust format-related elements
   - For references:
     - If citation items are in the Zotero library, call `generate-bibliography(itemIds, cslStyleId)` to get perfectly formatted references
     - If items are NOT in the library, manually reformat following the spec
   - Call `export-formatted-docx` with the corrected markdown and the `formatSpec` template ID to generate a properly formatted DOCX

9. **Inform user of limitations**:
   - Visual layout (columns, custom margins applied to specific sections, headers/footers with running heads) is partially handled by the DOCX export
   - Complex journal-specific layouts (double-column, custom page sizes) need manual adjustment in Word
   - Provide brief guidance on what to check manually in the exported file

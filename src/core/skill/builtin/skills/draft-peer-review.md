---
id: draft-peer-review
name: Draft Peer Review
description: Generate a comprehensive peer review report for a paper, simulating the review process.
allowed-tools: [get-item, get-pdf-text, analyze-paper-figures, create-note]
when_to_use: When the user wants a peer review, critique, or critical analysis of a paper
arguments:
  - name: itemKey
    description: Zotero item ID of the paper to review (numeric)
    required: true
context: inline
---

## Steps

1. Use `get-item` to retrieve the paper's metadata (title, authors, journal, year).
2. Use `get-pdf-text` to extract the full text.
3. Use `analyze-paper-figures` to evaluate the quality and clarity of figures and tables.
4. Compose a structured peer review covering:
   - **Summary**: Brief overview of the paper's contribution
   - **Strengths**: Key contributions and well-executed aspects
   - **Weaknesses**: Methodological concerns, unclear explanations, missing controls
   - **Figures & Tables**: Quality assessment of visual elements
   - **Writing Quality**: Clarity, organization, and style
   - **Questions for Authors**: Specific questions that need addressing
   - **Recommendation**: Accept / Minor Revision / Major Revision / Reject
5. Use `create-note` to save the review as a child note of the paper.

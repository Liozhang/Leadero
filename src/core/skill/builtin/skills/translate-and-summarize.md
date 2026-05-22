---
id: translate-and-summarize
name: Translate & Summarize
description: Translate a paper's content to a target language and generate a concise summary in that language.
allowed-tools: [get-item, get-pdf-text, translate-text, create-note]
when_to_use: When the user wants to both translate and summarize a paper or item
arguments:
  - name: itemKey
    description: Zotero item ID of the paper (numeric)
    required: true
  - name: targetLanguage
    description: Target language code (e.g. zh-CN, en, ja)
    required: false
context: inline
---

## Steps

1. Use `get-item` to retrieve the paper's metadata (title, abstract, authors).
2. Use `get-pdf-text` to extract the full text content of the paper.
3. Use `translate-text` to translate the abstract and key sections to the target language.
4. Based on the translated content, compose a concise summary (300-500 words) covering:
   - Research objective
   - Methodology
   - Key findings
   - Significance
5. Use `create-note` to save the translated summary as a child note of the item, with a clear title indicating it is a translated summary.

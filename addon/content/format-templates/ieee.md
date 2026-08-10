# IEEE Format Specification

> CSL Style ID: `ieee` (for use with format-citation / generate-bibliography tools)

## Title
- Centered, bold, 24pt
- Title Case capitalization (capitalize all major words)
- No abbreviations except standard ones (e.g., IEEE, ACM, API)

## Abstract
- Heading: "Abstract" — bold, centered, 9pt
- 150–250 words
- Single paragraph, no indentation
- No citations or cross-references in abstract
- Should cover: problem, method, results, conclusion

## Headings
- **Level 1**: Roman numeral + period, ALL CAP (e.g., `I. INTRODUCTION`, `II. METHODOLOGY`)
- **Level 2**: Letter + period, Title Case (e.g., `A. Experimental Setup`, `B. Data Analysis`)
- **Level 3**: Number + parenthesis, Italic + Title Case (e.g., `1) Dataset preparation:`)
- Headings are NOT numbered sequentially across sections — each section restarts from A.

## Body Paragraphs
- First line indent: 0.5 inch (do NOT use spacing between paragraphs)
- Column format: single-column for title/abstract, two-column for body (note: DOCX output will be single-column)
- Font: Times New Roman or similar serif, 10pt body text

## In-text Citations
- IEEE numeric style: [1], [2], [3]
- Numbers in square brackets, no space before citation
- Multiple citations: [1], [2] or [1]–[3] for ranges
- Citation numbers assigned in order of first appearance
- CSL style ID: `ieee`

## Figures and Tables
- **Figure captions**: placed BELOW the figure (e.g., "Fig. 1. Description of the figure.")
- **Table captions**: placed ABOVE the table (e.g., "TABLE I: DESCRIPTION OF THE TABLE")
- Figure/table references in text: "Fig. 1" / "Table I" (capitalized)
- Figures and tables should be centered

## References
- Section heading: "REFERENCES" (Level 1 heading)
- Numbered sequentially [1], [2], ... matching in-text citation order
- CSL style ID: `ieee`
- General format examples:
  - Journal: `[1] A. B. Author, "Title of article," Abbrev. Journal, vol. X, no. Y, pp. Z1–Z2, Month Year.`
  - Conference: `[1] A. B. Author, "Title of paper," in Proc. Name of Conf., City, Country, Year, pp. Z1–Z2.`
  - Book: `[1] A. B. Author and C. D. Author, Title of Book, Xth ed. City, Country: Publisher, Year.`
- Author names: initials before last name (e.g., "J. K. Author")
- Journal name in italics (or abbreviation in italics)
- Use "et al." when more than 6 authors

## Required Sections (typical order)
1. Title + Author names and affiliations
2. Abstract
3. Keywords (Index Terms)
4. Introduction (I.)
5. Related Work / Background (II.)
6. Methodology / Proposed Approach (III.)
7. Experiments / Results (IV.)
8. Discussion (V.)
9. Conclusion (VI.)
10. References
11. Appendix (optional)

## Page Limits
- Typically 6–8 pages for conference papers, 8–12 for journal articles
- Check specific venue requirements

startup-begin = Claw is loading
startup-finish = Claw is ready
menuitem-claw-label = Claw
menuitem-ask-claw = Ask Claw
menuitem-summarize = Summarize this item
menuitem-generate-notes = Generate notes
menuitem-find-related = Find related items
prefs-title = Claw
item-section-chat-head-text =
    .label = Claw Chat
item-section-chat-sidenav-tooltip =
    .tooltiptext = Claw AI Chat
item-section-reader-head-text =
    .label = Claw Reader
item-section-reader-sidenav-tooltip =
    .tooltiptext = Claw Reader Assistant
chat-placeholder = Ask Claw anything...
chat-send = Send
reader-hint = Select text in the reader to interact with Claw.
chat-idle = Idle
chat-thinking = Thinking...
chat-error = Error
error-no-selection = Please select an item first
tools-open-chat = Open Claw Chat
tools-command-mode = Command Mode
tools-open-prefs = Claw Preferences
reader-explain = Explain selection
reader-translate = Translate selection
tools-open-cron-manager = Open Cron Manager
tools-cron-enable = Enable Cron
tools-cron-disable = Disable Cron
cron-run-now = Run Now
cron-reset = Reset to defaults
tools-agent-router = Agent Router
tools-agent-add = Add Agent
tools-agent-remove = Remove Agent
tools-agent-default = Set as Default agent
tools-route-add = Add route
tools-route-remove = Remove route
tools-route-enable = Enable routing
tools-route-disable = Disable routing
tools-skillhub = SkillHub
tools-skillhub-search = Search skills
tools-skillhub-install = Install skill
tools-skillhub-uninstall = Uninstall skill
tools-skillhub-update = Update skill
tools-skillhub-installed = Installed
menu-build-qa-index = Build Q&A Index
menu-ask-collection = Ask About Collection
menu-synthesize = Synthesize Annotations
menu-compare-papers = Compare Papers
reader-copilot-name = Reader Copilot
synthesis-agent-name = Cross-Paper Analyst
digest-agent-name = Annotation Synthesizer

# Clipboard (P0-1)
btn-clipboard = Paste from clipboard
clipboard-read = Read Clipboard
clipboard-read-desc = Read text from system clipboard
clipboard-empty = Clipboard is empty or contains no text
clipboard-permission-denied = Clipboard access denied. Please grant permission in your browser/Zotero settings.
clipboard-error = Failed to access clipboard

# Translation (P0-2)
translate-text = Translate Text
translating = Translating...
translate-complete = Translation complete
translate-error = Translation failed
translate-quota-error = AI API quota exceeded. Please check your API key or billing.
translate-ai-not-configured = AI provider not configured. Please set up your API key in Preferences → AI.
translate-invalid-model = Model '{model}' is invalid or not supported by the current provider.
language-auto = Auto-detect

# Translation & Clipboard preferences
pref-tab-translation = Translation & Clipboard
pref-translate-enabled = Enable Translation
pref-clipboard-enabled = Enable Clipboard Reading
pref-translate-target = Target Language
pref-translate-model = Translation Model
pref-translate-maxchars = Max Characters
pref-translate-show-original = Show Original Text with Translation
pref-latex-enabled = Enable LaTeX Rendering
pref-latex-checkbox = Render LaTeX formulas in chat (requires internet for first-time KaTeX load)
pref-diagram-enabled = Enable Mermaid Diagrams
pref-diagram-checkbox = Render mermaid diagrams in chat (requires internet for first-time Mermaid load)

# ============================================================
# Skills (65 builtin) - Auto-generated i18n entries
# ============================================================
skill-search-items-name = Search Items
skill-search-items-desc = Search the Zotero library for items matching a query. Returns item titles, authors, and IDs.

skill-get-item-name = Get Item Details
skill-get-item-desc = Get detailed information about a specific Zotero item by its ID.

skill-get-notes-name = Get Notes
skill-get-notes-desc = Get all notes associated with a specific item or the entire library.

skill-get-annotations-name = Get Annotations
skill-get-annotations-desc = Get all annotations (highlights, notes) from a specific item's PDF.

skill-create-note-name = Create Note
skill-create-note-desc = Create a new note in the Zotero library.

skill-get-pdf-text-name = Get PDF Text
skill-get-pdf-text-desc = Extract text content from a PDF attachment of a Zotero item.

skill-update-note-name = Update Note
skill-update-note-desc = Update the content of an existing note.

skill-delete-note-name = Delete Note
skill-delete-note-desc = Delete a note by its ID.

skill-delete-item-name = Delete Item
skill-delete-item-desc = Permanently delete one or more items from the Zotero library.

skill-append-to-note-name = Append to Note
skill-append-to-note-desc = Append content to an existing note.

skill-update-tags-name = Update Tags
skill-update-tags-desc = Add, remove, or replace tags on one or more items. Supports batch operations.

skill-create-collection-name = Create Collection
skill-create-collection-desc = Create a new collection in the library.

skill-add-to-collection-name = Add to Collection
skill-add-to-collection-desc = Add one or more items to a collection. Supports batch operations.

skill-get-collections-name = Get Collections
skill-get-collections-desc = List all collections in the library.

skill-remove-from-collection-name = Remove from Collection
skill-remove-from-collection-desc = Remove one or more items from a collection. The items themselves are not deleted.

skill-move-to-collection-name = Move to Collection
skill-move-to-collection-desc = Move items to a target collection. Optionally remove them from the source collection.

skill-delete-collection-name = Delete Collection
skill-delete-collection-desc = Delete a collection from the library. Items inside the collection remain in the library.

skill-search-academic-literature-name = Search Academic Literature
skill-search-academic-literature-desc = Search across ALL academic databases (OpenAlex, Semantic Scholar, arXiv, PubMed) for research papers.

skill-search-web-name = Search Web
skill-search-web-desc = Search the web using a web search engine (DuckDuckGo, Brave, or Google via SerpAPI).

skill-import-article-name = Import Article
skill-import-article-desc = Import a research article or book into the Zotero library. Supports DOI, URL, and manual entry.

skill-rss-subscribe-name = Subscribe to RSS Feed
skill-rss-subscribe-desc = Subscribe to a new RSS/Atom feed. New articles will be automatically fetched.

skill-rss-list-feeds-name = List RSS Subscriptions
skill-rss-list-feeds-desc = List all RSS feed subscriptions with item counts and last update times.

skill-rss-update-feed-name = Update RSS Feed
skill-rss-update-feed-desc = Manually update a specific RSS feed to fetch new articles immediately.

skill-rss-list-items-name = List RSS Feed Items
skill-rss-list-items-desc = List articles from RSS feeds. Can filter by unread status and limit results.

skill-rss-discover-from-url-name = Discover RSS Feed from URL
skill-rss-discover-from-url-desc = Discover RSS/Atom feed links from a webpage by parsing <link> tags.

skill-find-and-attach-pdf-name = Find and Attach PDF
skill-find-and-attach-pdf-desc = Automatically find and download an open-access PDF for a library item from various sources.

skill-download-pdf-from-url-name = Download PDF from URL
skill-download-pdf-from-url-desc = Download a PDF file from a known URL and attach it to a Zotero item.

skill-attach-web-snapshot-name = Attach Web Snapshot
skill-attach-web-snapshot-desc = Save a web page snapshot (HTML) as an attachment to a Zotero item.

skill-get-citation-chain-name = Get Citation Chain
skill-get-citation-chain-desc = Trace the citation chain of a paper: find which papers it cites and which papers cite it.

skill-sort-by-relevance-name = Sort Items by Relevance
skill-sort-by-relevance-desc = Sort items in a collection (or given list) by relevance to a query using embeddings.

skill-search-annotations-name = Search Annotations
skill-search-annotations-desc = Search through annotations/highlights across papers using semantic or keyword search.

skill-draft-review-name = Draft Literature Review
skill-draft-review-desc = Generate a literature review draft from papers in a collection, synthesizing findings thematically.

skill-find-research-gaps-name = Find Research Gaps
skill-find-research-gaps-desc = Analyze papers in a collection to identify under-explored research gaps and future directions.

skill-generate-hypotheses-name = Generate Research Hypotheses
skill-generate-hypotheses-desc = Generate testable research hypotheses based on existing literature and identified gaps.

skill-duplicates-find-name = Find Duplicate Items
skill-duplicates-find-desc = Find potential duplicate items in the library based on DOI, title, or similarity.

skill-duplicates-merge-name = Merge Duplicate Items
skill-duplicates-merge-desc = Merge two duplicate items into one. The primary item is kept; attachments and notes are preserved.

skill-duplicates-merge-set-name = Merge Duplicate Set
skill-duplicates-merge-set-desc = Merge an entire duplicate set into a single item. Keeps the best version of each field.

skill-retractions-check-name = Check Item for Retraction
skill-retractions-check-desc = Check if a specific item has been retracted by querying the Retraction Watch Database.

skill-retractions-scan-library-name = Scan Library for Retracted Items
skill-retractions-scan-library-desc = Scan the entire library (or a specific collection) for retracted papers.

skill-update-item-field-name = Update Item Field
skill-update-item-field-desc = Update a specific field on an item (title, abstract, date, etc.).

skill-batch-update-item-fields-name = Batch Update Item Fields
skill-batch-update-item-fields-desc = Update fields on multiple items in a single operation. Each item can have different updates.

skill-export-notes-name = Export Notes
skill-export-notes-desc = Export notes in various formats (Markdown, plain text, JSON) with optional templates.

skill-export-docx-name = Export to DOCX
skill-export-docx-desc = Convert markdown content to a Word document (.docx) and save as an attachment.

skill-explain-text-name = Explain Text in Context
skill-explain-text-desc = Explain selected text in the context of its parent paper. Requires the PDF to be open.

skill-summarize-section-name = Summarize Paper Section
skill-summarize-section-desc = Summarize a specific section of a paper by extracting text from the PDF.

skill-analyze-paper-figures-name = Analyze Paper Figures
skill-analyze-paper-figures-desc = Extract and analyze all figures from a paper's PDF using vision AI to interpret charts.

skill-extract-paper-images-name = Extract Paper Images
skill-extract-paper-images-desc = Extract all images from a paper's PDF attachment and return them for analysis.

skill-extract-paper-keywords-name = Extract Paper Keywords
skill-extract-paper-keywords-desc = Extract key terms and phrases from a paper's title, abstract, and full text.

skill-extract-paper-references-name = Extract Paper References
skill-extract-paper-references-desc = Extract bibliography/references from a paper's reference section as structured data.

skill-score-paper-name = Score Paper Quality
skill-score-paper-desc = Evaluate a paper's quality, impact, and relevance using heuristics and AI assessment.

skill-translate-title-name = Translate Paper Title
skill-translate-title-desc = Translate a paper's title to the target language. Convenience wrapper around translate-text.

skill-translate-abstract-name = Translate Paper Abstract
skill-translate-abstract-desc = Translate a paper's abstract to the target language. Convenience wrapper around translate-text.

skill-cross-paper-qa-name = Cross-Paper Q&A
skill-cross-paper-qa-desc = Answer a question using multiple papers from a collection via RAG over all their content.

skill-compare-papers-name = Compare Papers
skill-compare-papers-desc = Compare two papers on a specific aspect (methods, conclusions, contributions) with structured output.

skill-cluster-annotations-name = Cluster Annotations by Topic
skill-cluster-annotations-desc = Group annotations from multiple papers into topic clusters using semantic similarity.

skill-synthesize-notes-name = Synthesize Notes from Annotations
skill-synthesize-notes-desc = Generate a structured note from clustered annotations in a collection.

skill-task-create-name = Create Task
skill-task-create-desc = Create a new task for tracking research activities.

skill-task-list-name = List Tasks
skill-task-list-desc = List tasks with optional filtering by status, priority, tags, or search query.

skill-task-get-name = Get Task Details
skill-task-get-desc = Get detailed information about a specific task.

skill-task-update-name = Update Task
skill-task-update-desc = Update task properties including status, priority, tags, and deadline.

skill-task-delete-name = Delete Task
skill-task-delete-desc = Delete a task. This action cannot be undone.

skill-task-stats-name = Get Task Statistics
skill-task-stats-desc = Get statistics about tasks including counts by status, priority, and deadline.

skill-task-search-name = Search Tasks
skill-task-search-desc = Search tasks by title and description.

skill-clipboard-read-name = Read Clipboard
skill-clipboard-read-desc = Read text from the system clipboard for processing.

skill-translate-text-name = Translate Text
skill-translate-text-desc = Translate text to a target language using AI. Supports independent model configuration.

# ============================================================
# Prompts (22 builtin) - Auto-generated i18n entries
# ============================================================
prompt-analyze-paper-name = Deep Paper Analysis
prompt-analyze-paper-desc = Perform critical deep analysis of a paper including research gaps, methodology evaluation, strengths/weaknesses, and future directions.

prompt-annotation-synthesis-name = Annotation Synthesis
prompt-annotation-synthesis-desc = Perform thematic clustering and synthesis of annotations across multiple papers.

prompt-attachment-management-name = Attachment Check
prompt-attachment-management-desc = Check literature attachment integrity, identify missing PDFs and attempt to complete them.

prompt-collection-reorganize-name = Collection Reorganization
prompt-collection-reorganize-desc = Analyze and optimize Zotero collection structure, provide intelligent reorganization recommendations.

prompt-cross-paper-compare-name = Cross-Paper Comparison
prompt-cross-paper-compare-desc = Structurally compare two or more papers on dimensions like methodology, conclusions, and findings.

prompt-export-bibliography-name = Export Bibliography
prompt-export-bibliography-desc = Export reference list in specified format and scope, supporting multiple citation styles.

prompt-generate-notes-name = Generate Study Notes
prompt-generate-notes-desc = Generate structured study notes for a paper including key arguments, citations, and methodological notes.

prompt-grandma-explainer-name = Explain Paper to Grandma
prompt-grandma-explainer-desc = Explain the paper to grandma in simple terms with bilingual Chinese-English, using everyday analogies.

prompt-hypothesis-generation-name = Hypothesis Generation
prompt-hypothesis-generation-desc = Generate testable research hypotheses based on existing literature, exploring innovative directions.

prompt-knowledge-graph-name = Knowledge Graph
prompt-knowledge-graph-desc = Analyze citation relationships and topical connections between papers to build a domain knowledge graph.

prompt-literature-review-name = Literature Review
prompt-literature-review-desc = Generate structured literature review based on specified collection or multiple papers.

prompt-manage-citations-name = Citation Management
prompt-manage-citations-desc = Check and complete literature metadata, fix incomplete citation information.

prompt-methodology-critique-name = Methodology Critique
prompt-methodology-critique-desc = Evaluate paper methodology quality from four dimensions: research design, sampling, data collection, and analysis.

prompt-new-paper-triage-name = New Paper Triage
prompt-new-paper-triage-desc = Evaluate recently added papers in Zotero library, automatically categorize and prioritize them.

prompt-polish-article-name = Article Polishing
prompt-polish-article-desc = Polish academic paper language, improving expression, grammar, academic terminology, and readability.

prompt-reading-progress-name = Reading Progress
prompt-reading-progress-desc = Track paper reading status, generate reading reports and todo plans.

prompt-research-gap-name = Research Gap Identification
prompt-research-gap-desc = Analyze multiple papers to identify theoretical, methodological, and empirical research gaps.

prompt-rss-review-name = RSS Feed Review
prompt-rss-review-desc = Quickly browse latest content from all RSS/Atom subscriptions, generate structured summaries.

prompt-summarize-pdf-name = Paper Summary
prompt-summarize-pdf-desc = Structurally summarize a paper's research question, methodology, findings, and significance.

prompt-systematic-review-name = Systematic Review
prompt-systematic-review-desc = Conduct systematic literature review following academic standards, supporting PRISMA workflow.

prompt-tag-cleanup-name = Tag Cleanup
prompt-tag-cleanup-desc = Analyze and organize Zotero tag system, identify issues and perform batch fixes.

prompt-writing-assistant-name = Writing Assistant
prompt-writing-assistant-desc = Provide improvement suggestions on academic paper structure, logic, language, and citations.

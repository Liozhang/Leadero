## [Auto-merged] Common keys consolidated from module-specific duplicates.
## Source: tmp/merge-map.py. Do not re-split unless adding language that needs context-specific override.

btn-cancel = Cancel
btn-clear = Clear
btn-close = Close
btn-delete = Delete
btn-edit = Edit
btn-copy = Copy
btn-back = Back
btn-refresh = Refresh
btn-add = Add
btn-retry = Retry
btn-save = Save
btn-show-more = Show more
btn-show-less = Show less
action-stop = Stop
action-pause = Pause
action-regenerate = Regenerate
status-active = Active
status-paused = Paused
status-completed = Completed
status-cancelled = Cancelled
common-loading = Loading...
common-confirm = Confirm
common-cancel = Cancel
common-edit = Edit
common-save = Save
common-back = Back
common-close = Close
common-copied = Copied
common-hide = Hide
common-done = Done
common-load-more = Load more
common-untitled = Untitled
common-all = All
common-name = Name
common-overview = Overview
common-other = Other
common-evidence = Evidence
common-doi = DOI
common-url = URL
common-yesterday = Yesterday
common-no-results = No results
common-no-selection = Please select an item first
common-conflict = Contradictions
common-close-panel = Close panel
common-type = Type
common-source = Source
common-searching = Searching...
common-today = Today
common-search = Search
common-search-placeholder = Search concepts...
common-results = Results
common-reanalyze = Re-analyze
common-legend-less = Less
common-legend-more = More
progress-creating = Creating...
progress-generating = Generating...
progress-saving = Saving...
progress-translating = Translating...
translate-action = Translate

startup-begin = Leadero is loading
menuitem-leadero-label = Leadero
menuitem-leadero-ask = Ask Leadero
menuitem-summarize = Summarize this item
menuitem-generate-notes = Generate notes
menuitem-find-related = Find related items
menuitem-copy-items = Copy Files
menuitem-batch-operations = Batch Operations
menuitem-batch-normalize = Normalize Metadata
menuitem-batch-format-creators = Format Creators
menuitem-batch-rename-attachments = Rename Attachments
menuitem-batch-check-attachments = Check Attachments
menuitem-merge-duplicates = Merge Duplicates
menuitem-deduplicate-pdfs = Detect/Clean Duplicate PDFs
deduplicate-pdfs-scan-start = Scanning { $count } item(s) for duplicate PDFs...
deduplicate-pdfs-no-duplicates = Scanned { $count } item(s). No duplicate PDFs found.
deduplicate-pdfs-cancelled = Cancelled. No changes made.
deduplicate-pdfs-confirm-title = Leadero — Duplicate PDF Cleanup
deduplicate-pdfs-confirm-summary = Found { $sets } duplicate group(s) across { $items } item(s). Will migrate { $annots } annotation(s){ $skippedClause }, remove { $pdfs } PDF(s) (recoverable from Zotero trash).
deduplicate-pdfs-confirm-row-keep = Keep: { $name }
deduplicate-pdfs-confirm-row-remove = Remove: { $name }
deduplicate-pdfs-confirm-row-detail =   → Migrate { $migrated }, skip { $skipped } conflict(s)
deduplicate-pdfs-result-title = Duplicate PDF Cleanup
deduplicate-pdfs-partial-fail = Partial failure:
deduplicate-pdfs-skipped-clause = , skipped { $count } conflict(s)
deduplicate-pdfs-result-summary = Total: { $total } | Succeeded: { $succeeded } | Failed: { $failed }
deduplicate-pdfs-result-errors-header = Errors:
deduplicate-pdfs-result-all-done = All operations completed successfully.
deduplicate-pdfs-confirm-groups-overflow = ...(and { $total } items in total, { $hidden } hidden)
deduplicate-pdfs-operation-failed = Operation failed: { $message }
menuitem-analysis-operations = Analysis
menuitem-suggest-tags = Suggest Tags
menuitem-find-backlinks = Find Backlinks
menuitem-research-trends = Research Trends
menuitem-smart-recommend = Smart Recommend
menuitem-extract-references = Extract References
menuitem-reset-citation-tracking = Reset Citation Tracking
menuitem-fulltext-qa = Full-text Q&A
menuitem-ask-paper = Ask About Paper
menuitem-score-paper = Score Paper
menuitem-import-article = Import Article
menuitem-format-citation = Format Citation
menuitem-generate-bibliography = Generate Bibliography
menuitem-export-notes = Export Notes
menuitem-export-bibtex = Export BibTeX
menuitem-annotation-operations = Annotations
menuitem-sync-annotation-tags = Sync Annotation Tags
menuitem-track-item = Track this item...
menuitem-untrack-item = Untrack
menuitem-check-item-now = Check now
menuitem-export-annotations-grouped = Export Annotations (Grouped)
menuitem-export-image-annotations = Export Image Annotations
menuitem-export-note-as-docx = Export Note as DOCX
prefs-title = Leadero
item-section-reader-head-text =
    .label = Leadero Reader
item-section-reader-sidenav-tooltip =
    .tooltiptext = Leadero Reader Assistant
reader-hint = Select text in the reader to interact with Leadero.
reader-send-selection = Send Selection to Chat
reader-ask-about-paper = Ask about Paper
error-boundary-message = Something went wrong
error-sidebar-render = Sidebar failed to render
error-brain-render = Brain failed to render
error-usage-render = Usage failed to render
error-research-render = Research failed to render
error-discovery-render = Discovery failed to render
error-tracking-render = Page Monitor failed to render
error-semantic-render = Semantic Search failed to render
error-literature-render = Literature Search failed to render
error-pipeline-render = Methods failed to render
error-chat-render = Chat failed to render
tag-input-remove = Remove { $value }
shortcut-ask-about = Ask About { $count } Item(s)
shortcut-ask-about-hint = Type your question in the chat.
shortcut-import-article = Import Article
shortcut-import-article-hint = Paste a DOI, arXiv ID, PMID, ISBN, or URL to import.
shortcut-import-examples = Examples
shortcut-fulltext-qa = Full-text Q&A
shortcut-fulltext-qa-hint = Ask any question about the selected paper(s).
shortcut-bibliography = Bibliography
shortcut-bibliography-items = ({ $count } items, APA)
shortcut-bibliography-failed = Failed to generate.
shortcut-citation-failed = Failed to generate citation.
shortcut-extract-references = Extract References

# Relative time
time-just-now = Just now
time-minutes-ago = { $count ->
    [one] 1 minute ago
    *[other] { $count } minutes ago
}
time-hours-ago = { $count ->
    [one] 1 hour ago
    *[other] { $count } hours ago
}
time-days-ago = { $count ->
    [one] 1 day ago
    *[other] { $count } days ago
}

# Chat Sidebar
chat-sidebar-search-placeholder = Search conversations...
chat-sidebar-group-date = By Date
chat-sidebar-group-soul = By Soul
chat-sidebar-new-session = New Chat
recommend-panel-button = Related Papers
recommend-panel-title = Related Papers
recommend-panel-loading = Loading recommendations...
recommend-panel-empty = No recommendations available for this item.
recommend-category-error = Failed to load
recommend-item-in-library = In Library
recommend-category-citations = Citations
recommend-category-cited-by = Cited By
recommend-category-similar = Similar
recommend-category-in-library = In Library
recommend-item-jump-to-item = Jump to Item
recommend-item-add-to-collection = Add to Collection
recommend-add-success = Added to library: { $title }
recommend-add-failed = Failed to add: { $title }
chat-sidebar-action-export = Export
chat-sidebar-action-rename = Rename
chat-sidebar-action-pin = Pin to top
chat-sidebar-action-unpin = Unpin
chat-sidebar-no-results = No matching conversations found
chat-sidebar-empty = No conversations yet
chat-sidebar-delete-confirm = Are you sure you want to delete this conversation? This cannot be undone.
chat-sidebar-group-this-week = This Week
chat-sidebar-group-this-month = This Month
chat-sidebar-group-earlier = Earlier

# Chat Message List
chat-msg-role-user = You
chat-msg-role-assistant = Leadero
chat-msg-role-system = System
chat-msg-role-error = Error

# Chat Window - System Messages
chat-agent-max-iterations = Maximum iterations reached. Send a next instruction to continue.
chat-compact-starting = Compressing conversation history...
chat-compact-too-short = Conversation is too short, no compression needed.
chat-compact-summary-label = [Conversation Summary]
chat-compact-done = Compressed { $count } messages into 1 summary.
chat-compact-failed = Compression failed: { $error }
chat-compact-auto = Context compression runs automatically during long conversations. No manual action needed.
chat-compact-busy = Cannot compact while agent is running.
context-warning-compact = Context nearly full — consider /compact to compress
context-report-title = Context Report
context-model = Model
context-window = Context Window
context-composition = Composition
context-estimated = estimated
context-usage = Usage
context-usage-critical = [Critical]
context-usage-high = [High]
context-usage-low = [Low]
context-actual-input = Actual input tokens
context-actual-output = Actual output tokens
context-remaining = Remaining
context-error = Failed to get context info
context-unknown = Unknown

# Chat Window - Toolbar & Status
chat-mode-chat = Normal Chat
chat-mode-agent = Agent (Tool Use)
chat-placeholder = Type a message...
chat-custom-instructions-placeholder = Add custom instructions for this session (e.g., 'Reply in Chinese', 'Focus on methodology')...
chat-prompt-toggle = Custom instructions
chat-attach-item = Attach Zotero item
chat-action-copy-markdown = Copy Markdown
chat-action-quote = Quote this message
chat-action-save-as-note = Save as Note
chat-action-view-source = View Source
chat-action-undo = Undo
chat-action-edit = Edit
chat-edit-prompt = Edit message
chat-file-picker-unavailable = File picker is not available in this mode
chat-switch-session-confirm-title = Switch Session
chat-switch-session-confirm-message = A task is currently running. Switching sessions will cancel the current execution. Are you sure?
chat-switch-session-confirm-ok = Switch
chat-switch-session-confirm-cancel = Cancel
chat-action-send-steering = Send steering
chat-input-steer-placeholder = Type to steer the agent...
bypass-mode-label = Bypass on
bypass-mode-tooltip = Tool approval bypass is active — confirmations are being skipped for this run.
chat-action-send = Send
chat-status-ready = Ready
chat-status-thinking = Thinking...
chat-status-approving = Waiting for approval...
chat-status-error = Error
chat-status-executing = Executing...
chat-quote-block = [Quote: { $role } { $time }]

# Thinking & Tool Calls
chat-thinking-label = Thinking
chat-thinking-and-tools = Thinking & Tool Calls ({ $count })
chat-tool-calls-label = Tool Calls ({ $count })
chat-tool-calls-summary = Tool Calls ({ $count }, { $success } succeeded, { $failed } failed)
chat-tool-args = Arguments
chat-tool-result = Result

# Chat Input
chat-input-placeholder = Shift + Enter for new line
chat-input-placeholder-reader = Shift + Enter for new line
chat-input-attach-file = Attach file
chat-input-attach-zotero-item = Attach Zotero item
chat-input-clear = Clear
chat-input-send = Send (Enter)
chat-input-pick-data-file = Pick data file (CSV/JSON/TXT)
attachment-quote = Quote
attachment-image = Image
attachment-zotero-item = Zotero Item
attachment-unknown = Attachment
quote-page-label = p.{ $page }
collection-chip-label = Collection
collection-chip-items-count = { $count } items

# Item Picker
item-picker-title = Select Items
item-picker-search-placeholder = Search by title or author...
item-picker-attach = Attach { $count } Item(s)
item-picker-no-results = No matching items
item-picker-selected-count = { $count } selected

# Model Quick Switch
model-switch-label = Model: { $name }
model-switch-success = Switched to { $name }
model-switch-error = Failed to switch model
model-switch-loading = Loading models...

# Progress Bar
progress-working = AI is working...
progress-failed = Execution failed
progress-error-prefix = Error: { $message }
progress-status-processing = Processing...

# Export Dialog
export-title = Export Chat
export-select-session = Select Session
export-all-sessions = All Sessions ({ $count })
export-messages-count = { $count } messages
export-no-sessions = No sessions available
export-format = Export Format
export-format-json = JSON (Full data with metadata)
export-format-markdown = Markdown (Formatted text)
export-format-txt = Plain Text
export-format-html = HTML (Styled document)
export-options = Options
export-include-metadata = Include session metadata
export-include-timestamps = Include timestamps
export-preparing = Preparing export...
export-complete = Export complete!
export-exporting = Exporting...
export-export-btn = Export
export-no-sessions-error = No sessions to export
export-load-failed = Failed to load sessions. Please try again.
export-close-confirm = Export is in progress. Close anyway?

# Agent & Progress
agent-executing = Executing { $name }...
agent-max-iterations-reached = Maximum iterations reached. The task may not be complete. Send a command to continue.
agent-tool-only-response = Tools executed successfully, but the model did not provide a text summary. You can ask for details or continue the conversation.
agent-cancelled-with-tools = Execution was cancelled, but some tools had already run. Their effects are preserved below.
progress-executing = Executing { $name }...
progress-complete = { $name } complete
progress-failed-with-name = { $name } failed: { $error }
progress-duration = { $minutes }m { $seconds }s
progress-duration-seconds = { $seconds }s
task-executing = Executing task: { $title }
taskcontext-title = Research Contexts
taskcontext-create = New context
taskcontext-label-placeholder = What are you working on?
taskcontext-scale = Scale
taskcontext-scale-ephemeral = Ephemeral
taskcontext-scale-short = Short task
taskcontext-scale-reusable = Reusable flow
taskcontext-scale-long = Long project
taskcontext-close = Close context
taskcontext-empty = No active research contexts. Create one to group related items, notes, and sessions.

# Cron Presets
cron-preset-daily-summary-name = Daily Reading Summary
cron-preset-daily-summary-desc = Summarize yesterday's new library additions every morning
cron-preset-weekly-duplicates-name = Weekly Duplicate Check
cron-preset-weekly-duplicates-desc = Check for duplicate items in the library every Monday
cron-preset-weekly-summary-name = Weekly Research Progress
cron-preset-weekly-summary-desc = Generate weekly research progress summary every Friday
cron-preset-monthly-cleanup-name = Monthly Library Cleanup
cron-preset-monthly-cleanup-desc = Check for uncategorized items and empty notes on the 1st of each month
cron-preset-daily-note-review-name = Daily Note Review
cron-preset-daily-note-review-desc = Review recent notes every morning to find knowledge connections

# Context Pane
context-pane-analysis-label = AI Analysis
context-pane-analysis-tooltip = Show AI analysis
context-pane-related-label = AI Related
context-pane-related-tooltip = Show AI-suggested related items
context-pane-chat-label = AI Chat
context-pane-chat-tooltip = Open AI chat sidebar
context-pane-chat-text = Chat with AI about this paper. Ask questions, explain text, or get summaries.
context-pane-chat-open = Open Chat
context-pane-no-summary = No summary available
context-pane-summary-heading = AI Summary
context-pane-keywords-heading = Keywords
context-pane-copy-summary = Copy Summary
context-pane-placeholder-text = Get AI-powered insights about this item
context-pane-abstract-heading = Abstract Preview
context-pane-analyze-btn = Analyze with AI
context-pane-no-related = No related items found
context-pane-find-related = Find Related with AI

item-section-ai-pane-head-text =
    .label = AI Insights
item-section-ai-pane-sidenav-tooltip =
    .tooltiptext = AI-generated content and actions
ai-pane-no-note = No AI-generated note for this item yet.
ai-pane-has-note = AI Summary
ai-pane-summarize = Summarize
ai-pane-open-chat = Open in Chat
ai-pane-generate-note = Generate Note
ai-pane-disabled-item = Select a regular item to see AI insights.
context-pane-related-heading = { $count } Related Items
context-pane-show-all = Show all { $count }

# Item Tree
itemtree-status-label = AI Status
itemtree-keywords-label = AI Keywords
itemtree-analyzing = AI analyzing...
itemtree-analysis-failed = Analysis failed
itemtree-view-details = View Details
itemtree-show-all = Show All
itemtree-status-analyzed = Analyzed
itemtree-related-items = Related Items
itemtree-items-count = { $count ->
    [one] item
    *[other] items
}
itemtree-jif-label = Impact Factor
itemtree-quartile-label = Quartile
itemtree-cass-quartile-label = CAS Quartile
itemtree-citations-label = Citations
itemtree-warning-label = Warning
tools-open-chat = Open Leadero Chat
tools-command-mode = Command Mode
tools-open-prefs = Leadero Preferences
reader-explain = Explain selection
reader-translate = Translate selection
tools-open-cron-manager = Cron Messages
pipeline-category-experiment = Experiment
pipeline-category-computational = Computational
pipeline-category-analysis = Analysis
pipeline-category-sop = SOP
pipeline-category-custom = Custom
pipeline-category-mixed = Mixed
pipeline-category-uncategorized = Uncategorized
pipeline-default-protocol-name = Untitled Method
pipeline-default-pipeline-name = Untitled Workflow
pipeline-default-pipeline-notes-heading = Notes
pipeline-default-pipeline-steps-heading = Steps
pipeline-dashboard-empty-title = Select a method or workflow on the left
pipeline-dashboard-empty-desc = Or click + to create new
pipeline-load-failed = Failed to load
pipeline-detail-load-failed = Failed to load details
pipeline-load-failed-pipeline = Failed to load pipeline
pipeline-save-failed-pipeline = Failed to save pipeline
pipeline-load-failed-protocol = Failed to load protocol
pipeline-save-failed-protocol = Failed to save protocol
pipeline-protocol-not-found = Method not found
pipeline-pipeline-not-found = Workflow not found
pipeline-field-purpose = Purpose
pipeline-field-tags = Tags
pipeline-tags-placeholder = Comma-separated tags
pipeline-section-parameters = Parameters
pipeline-section-steps = Steps
pipeline-sidebar-new = + New
pipeline-sidebar-no-items = No items
pipeline-sidebar-no-items-desc = No methods or workflows yet
pipeline-sidebar-section-pipeline = Workflow
pipeline-sidebar-section-protocol = Method
pipeline-add-param = + Add parameter
pipeline-remove-param = Remove parameter
pipeline-add-step = + Add step
pipeline-remove-step = Remove step
pipeline-step-text-placeholder = Step description
pipeline-step-duration-placeholder = Duration
pipeline-saving = Saving…
pipeline-save-with-snapshot = Save (creates version snapshot)
pipeline-editor-change-summary = UI edit
pipeline-protocol-saved = Method saved
pipeline-pipeline-saved = Workflow saved
pipeline-parse-error-prefix = Parse error
pipeline-parse-failed = Failed to parse markdown
pipeline-parse-failed-preview = Parse failed — fix the markdown on the left
pipeline-empty-markdown = Empty markdown — start typing on the left
pipeline-markdown-source = Markdown source
pipeline-markdown-placeholder = # Workflow name    ## Steps    1. Step one @method[method-id] params: key=value    2. Step two
pipeline-sidebar-search-placeholder = Search methods or workflows...
pipeline-sidebar-tags-title = Tags
pipeline-sidebar-tags-empty = No tags yet
pipeline-sidebar-new-method = New method
pipeline-sidebar-new-workflow = New workflow
pipeline-tree-group-workflows = Workflows
pipeline-tree-group-independent = Independent methods ({ $count })
pipeline-tree-deleted-method = Deleted method
pipeline-tree-no-match = No match
pipeline-detail-referenced-by = Referenced by
pipeline-detail-includes-methods = Included methods
pipeline-detail-not-referenced = Not referenced by any workflow yet
pipeline-detail-no-methods = Add via @method-name in the editor
pipeline-parse-preview = Parsed preview
pipeline-untitled = (untitled)
pipeline-detail-title = Details
pipeline-detail-select-prompt = Select an item to see details
pipeline-detail-not-found = Item not found
pipeline-detail-created = Created
pipeline-detail-updated = Updated
pipeline-detail-executions = Executions
pipeline-detail-version-history = Version history
pipeline-detail-no-versions = No history yet
pipeline-param-value-aria = Value ({ $type })
pipeline-param-key-aria = Parameter key
tools-cron-enable = Enable Cron
tools-cron-disable = Disable Cron

# ── Cron Messages Dialog ──
cron-dialog-title = Leadero — Cron Messages
cron-btn-add = + New Task
cron-panel-title = Scheduled Tasks
cron-name-placeholder = Task name
cron-schedule-hint = Cron expression (e.g. 0 * * * * = hourly)
cron-message-placeholder = Message to send when task runs
cron-run-now = Run now
cron-run-now-done = Task triggered
cron-edit-title = Edit Task
cron-schedule-cron = Cron expression
cron-schedule-delay = Delay (minutes)
cron-next-run = Next run
cron-btn-delete = Delete
cron-load-failed = Failed to load scheduled tasks.
cron-empty = No scheduled tasks. Create one to automate recurring research actions.
cron-btn-enable = Enable
cron-btn-disable = Disable
cron-btn-run = Run Now
cron-empty-title = No scheduled tasks
cron-empty-desc = Click "New Task" to create your first scheduled message and let the Agent fetch the latest literature for you
cron-form-title-new = New Task
cron-form-title-edit = Edit Task
cron-form-name-label = Task Name
cron-form-name-placeholder = e.g. ArXiv daily digest
cron-form-schedule-label = Schedule
cron-form-schedule-daily = Daily
cron-form-schedule-weekly = Weekly
cron-form-schedule-interval = Interval
cron-form-schedule-cron = Cron Expression
cron-form-expr-placeholder = min hour day month weekday (e.g. 0 9 * * *)
cron-form-time-daily-prefix = Every day at
cron-form-time-weekly-prefix = Every
cron-form-interval-prefix = Every
cron-form-interval-suffix = hours
cron-form-message-label = Message (the Agent will execute this instruction)
cron-form-message-placeholder = e.g. Search ArXiv for new papers in cs.CL from the last 24 hours and summarize in English
cron-form-soul-label = Agent Identity
cron-form-test = Test Run
cron-feedback-api-unavailable = API unavailable
cron-feedback-name-required = Task name is required
cron-feedback-message-required = Message content is required
cron-feedback-save-success = Saved ✓
cron-feedback-save-failed = Save failed
cron-feedback-test-running = Testing...
cron-feedback-test-success = Test passed ✓
cron-feedback-test-failed = Test failed
cron-delete-confirm = Are you sure you want to delete "{ $name }"? This cannot be undone.
cron-default-soul = Default Assistant
cron-last-run-prefix = Last run:
cron-next-run-prefix = Next run:
cron-error-prefix = Error:
cron-alert-success-prefix = ✓
cron-alert-error-prefix = ✗
cron-reset = Reset to defaults
tools-agent-router = Agent Router
tools-agent-add = Add Agent
tools-agent-remove = Remove Agent
tools-agent-default = Set as Default agent
tools-route-add = Add route
tools-route-remove = Remove route
tools-route-enable = Enable routing
tools-route-disable = Disable routing
menu-build-qa-index = Build Q&A Index
menu-ask-collection = Ask About Collection
menu-synthesize = Synthesize Annotations
menu-compare-papers = Compare Papers
menu-draft-review = Draft Literature Review
menu-find-gaps = Find Research Gaps
menu-generate-hypotheses = Generate Hypotheses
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
clipboard-disabled = Clipboard access is disabled in Leadero security settings

# Translation (P0-2)
translate-text = Translate Text
translate-complete = Translation complete
translate-error = Translation failed
translate-quota-error = AI API quota exceeded. Please check your API key or billing.
translate-ai-not-configured = AI provider not configured. Please set up your API key in Preferences → AI.
translate-invalid-model = Model '{model}' is invalid or not supported by the current provider.
language-auto = Auto-detect

# Translate panel
translate-panel-title = Translation
translate-panel-error = Translation failed

# Reader sections (native Zotero sidebar)
translate-section-tooltip = Translate Selection
translate-select-text = Select text in the PDF to translate
translate-source-label = Source
translate-refresh-selection = Refresh selection
translate-target-lang-placeholder = Target language
translate-enabled-label = Enable translation section in reader sidebar

# Paper Graph panel
paper-graph-build = Build Graph
paper-graph-resolving = Resolving citations...
paper-graph-building = Building graph...
paper-graph-resolving-desc = Extracting references from PDF and querying Semantic Scholar...
paper-graph-building-desc = Computing co-citation similarities and building graph...
paper-graph-summary = Resolution Summary
paper-graph-total-refs = Total references
paper-graph-resolved-local = Resolved locally
paper-graph-resolved-remote = Resolved via S2
paper-graph-no-pdf = No PDF is currently open in the reader
paper-graph-no-relations = No citation relations found for this paper

# ============================================================
# Tools (65 builtin) - Auto-generated i18n entries
# ============================================================
tool-search-library-name = Search Library
tool-search-library-desc = Search the Zotero library for items matching a query. Returns item titles, authors, and IDs.

tool-get-item-name = Get Item Details
tool-get-item-desc = Get detailed information about a specific Zotero item by its ID.

tool-get-item-notes-name = Get Item Notes
tool-get-item-notes-desc = Get all notes associated with a specific item or the entire library.

tool-get-annotations-name = Get Annotations
tool-get-annotations-desc = Get all annotations (highlights, notes) from a specific item's PDF.

tool-create-note-name = Create Note
tool-create-note-desc = Create a new note in the Zotero library.

tool-get-pdf-text-name = Get PDF Text
tool-get-pdf-text-desc = Extract text content from a PDF attachment of a Zotero item.

tool-replace-note-content-name = Replace Note Content
tool-replace-note-content-desc = Replace the entire content of an existing note.

tool-delete-note-name = Delete Note
tool-delete-note-desc = Delete a note by its ID.

tool-delete-item-name = Delete Item
tool-delete-item-desc = Permanently delete one or more items from the Zotero library.

tool-append-to-note-name = Append to Note
tool-append-to-note-desc = Append content to an existing note.

tool-modify-tags-name = Update Tags
tool-modify-tags-desc = Add, remove, or replace tags on one or more items. Supports batch operations.

tool-create-collection-name = Create Collection
tool-create-collection-desc = Create a new collection in the library.

tool-add-to-collection-name = Add to Collection
tool-add-to-collection-desc = Add one or more items to a collection. Supports batch operations.

tool-list-collections-name = Get Collections
tool-list-collections-desc = List all collections in the library.

tool-remove-from-collection-name = Remove from Collection
tool-remove-from-collection-desc = Remove one or more items from a collection. The items themselves are not deleted.

tool-move-items-to-collection-name = Move Items to Collection
tool-move-items-to-collection-desc = Add or move items to a target collection. Optionally remove them from a source collection.

tool-delete-collection-name = Delete Collection
tool-delete-collection-desc = Delete a collection from the library. Items inside the collection remain in the library.

tool-search-online-papers-name = Search Academic Literature
tool-search-online-papers-desc = Search across ALL academic databases (OpenAlex, Semantic Scholar, arXiv, PubMed) for research papers.

tool-search-web-name = Search Web
tool-search-web-desc = Search the web using a web search engine (DuckDuckGo, Brave, or Google via SerpAPI).

tool-visit-webpage-name = Visit Webpage
tool-visit-webpage-desc = Visit a URL and extract its main text content. Returns the page title, extracted body text with boilerplate removed, word count, and section headings.

tool-import-article-name = Import Article
tool-import-article-desc = Import a research article or book into the Zotero library. Supports DOI, URL, and manual entry.

tool-rss-subscribe-name = Subscribe to RSS Feed
tool-rss-subscribe-desc = Subscribe to a new RSS/Atom feed. New articles will be automatically fetched.

tool-rss-list-feeds-name = List RSS Subscriptions
tool-rss-list-feeds-desc = List all RSS feed subscriptions with item counts and last update times.

tool-rss-update-feed-name = Update RSS Feed
tool-rss-update-feed-desc = Manually update a specific RSS feed to fetch new articles immediately.

tool-rss-list-items-name = List RSS Feed Items
tool-rss-list-items-desc = List articles from RSS feeds. Can filter by unread status and limit results.

tool-discover-rss-feeds-name = Discover RSS Feed from URL
tool-discover-rss-feeds-desc = Discover RSS/Atom feed links from a webpage by parsing <link> tags.

tool-download-and-attach-pdf-name = Find and Attach PDF
tool-download-and-attach-pdf-desc = Automatically find and download an open-access PDF for a library item from various sources.

tool-download-pdf-from-url-name = Download PDF from URL
tool-download-pdf-from-url-desc = Download a PDF file from a known URL and attach it to a Zotero item.

tool-attach-web-snapshot-name = Attach Web Snapshot
tool-attach-web-snapshot-desc = Save a web page snapshot (HTML) as an attachment to a Zotero item.

tool-trace-citation-chain-name = Get Citation Chain
tool-trace-citation-chain-desc = Trace the citation chain of a paper: find which papers it cites and which papers cite it.

tool-rank-items-by-relevance-name = Sort Items by Relevance
tool-rank-items-by-relevance-desc = Sort items in a collection (or given list) by relevance to a query using embeddings.

tool-search-annotations-name = Search Annotations
tool-search-annotations-desc = Search through annotations/highlights across papers using semantic or keyword search.

tool-draft-review-name = Draft Literature Review
tool-draft-review-desc = Generate a literature review draft from papers in a collection, synthesizing findings thematically.

tool-find-research-gaps-name = Find Research Gaps
tool-find-research-gaps-desc = Analyze papers in a collection to identify under-explored research gaps and future directions.

tool-generate-hypotheses-name = Generate Research Hypotheses
tool-generate-hypotheses-desc = Generate testable research hypotheses based on existing literature and identified gaps.

tool-find-duplicates-name = Find Duplicate Items
tool-find-duplicates-desc = Find potential duplicate items in the library based on DOI, title, or similarity.

tool-merge-duplicates-name = Merge Duplicate Items
tool-merge-duplicates-desc = Merge two duplicate items into one. The primary item is kept; attachments and notes are preserved.

tool-merge-duplicate-sets-name = Merge Duplicate Set
tool-merge-duplicate-sets-desc = Merge an entire duplicate set into a single item. Keeps the best version of each field.

tool-check-item-retraction-name = Check Item Retraction
tool-check-item-retraction-desc = Check if a specific item has been retracted by querying the Retraction Watch Database.

tool-scan-library-retractions-name = Scan Library for Retractions
tool-scan-library-retractions-desc = Scan the entire library (or a specific collection) for retracted papers.

tool-update-item-field-name = Update Item Field
tool-update-item-field-desc = Update a specific field on an item (title, abstract, date, etc.).

tool-link-citations-name = Link Citations
tool-link-citations-desc = Extract references from PDF and link matching items as Related.

tool-batch-update-item-fields-name = Batch Update Item Fields
tool-batch-update-item-fields-desc = Update fields on multiple items in a single operation. Each item can have different updates.

tool-export-notes-name = Export Notes
tool-export-notes-desc = Export notes in various formats (Markdown, plain text, JSON) with optional templates.

tool-export-docx-name = Export to DOCX
tool-export-docx-desc = Convert markdown content to a Word document (.docx) and save as an attachment.

tool-explain-text-name = Explain Text in Context
tool-explain-text-desc = Explain selected text in the context of its parent paper. Requires the PDF to be open.

tool-summarize-section-name = Summarize Paper Section
tool-summarize-section-desc = Summarize a specific section of a paper by extracting text from the PDF.

tool-analyze-paper-figures-name = Analyze Paper Figures
tool-analyze-paper-figures-desc = Extract and analyze all figures from a paper's PDF using vision AI to interpret charts.

tool-extract-paper-images-name = Extract Paper Images
tool-extract-paper-images-desc = Extract all images from a paper's PDF attachment and return them for analysis.

tool-extract-paper-keywords-name = Extract Paper Keywords
tool-extract-paper-keywords-desc = Extract key terms and phrases from a paper's title, abstract, and full text.

tool-extract-paper-references-name = Extract Paper References
tool-extract-paper-references-desc = Extract bibliography/references from a paper's reference section as structured data.

tool-score-paper-name = Score Paper Quality
tool-score-paper-desc = Evaluate a paper's quality, impact, and relevance using heuristics and AI assessment.

tool-qa-cross-papers-name = Cross-Paper Q&A
tool-qa-cross-papers-desc = Answer a question using multiple papers from a collection via RAG over all their content.

tool-compare-papers-name = Compare Papers
tool-compare-papers-desc = Compare two papers on a specific aspect (methods, conclusions, contributions) with structured output.

tool-cluster-annotations-name = Cluster Annotations by Topic
tool-cluster-annotations-desc = Group annotations from multiple papers into topic clusters using semantic similarity.

tool-synthesize-notes-name = Synthesize Notes from Annotations
tool-synthesize-notes-desc = Generate a structured note from clustered annotations in a collection.

tool-task-create-name = Create Task
tool-task-create-desc = Create a new task for tracking research activities.

tool-task-list-name = List Tasks
tool-task-list-desc = List tasks with optional filtering by status, priority, tags, or search query.

tool-task-get-name = Get Task Details
tool-task-get-desc = Get detailed information about a specific task.

tool-task-update-name = Update Task
tool-task-update-desc = Update task properties including status, priority, tags, and deadline.

tool-task-delete-name = Delete Task
tool-task-delete-desc = Delete a task. This action cannot be undone.

tool-task-stats-name = Get Task Statistics
tool-task-stats-desc = Get statistics about tasks including counts by status, priority, and deadline.

tool-task-search-name = Search Tasks
tool-task-search-desc = Search tasks by title and description.

tool-read-clipboard-name = Read Clipboard
tool-read-clipboard-desc = Read text from the system clipboard for processing.

tool-translate-text-name = Translate Text
tool-translate-text-desc = Translate text to a target language using AI. Supports independent model configuration.

# Datasource file tools (datasource-mgmt agent)
tool-read-file-name = Read File
tool-read-file-desc = Read text content from an absolute file path
tool-parse-csv-name = Parse CSV File
tool-parse-csv-desc = Parse CSV file into structured rows
tool-parse-json-name = Parse JSON File
tool-parse-json-desc = Parse JSON file with optional jsonPointer
tool-validate-data-name = Validate Datasource Rows
tool-validate-data-desc = Classify parsed rows against target schema into 4 buckets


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


prompt-new-paper-triage-name = New Paper Triage
prompt-new-paper-triage-desc = Evaluate recently added papers in Zotero library, automatically categorize and prioritize them.

prompt-polish-article-name = Article Polishing
prompt-polish-article-desc = Polish academic paper language, improving expression, grammar, academic terminology, and readability.

prompt-reading-progress-name = Reading Progress
prompt-reading-progress-desc = Track paper reading status, generate reading reports and todo plans.

prompt-research-clarification-name = Research Clarification
prompt-research-clarification-desc = Generate domain-adaptive clarification questions to help define research direction.
prompt-research-execution-name = Deep Research
prompt-research-execution-desc = Guide AI to autonomously execute continuous deep research cycles.
prompt-research-review-name = Research Review (Critical Thinking)
prompt-research-review-desc = Phase 5 review — perform rigorous academic critical review of research report.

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

prompt-format-review-name = Format Review & Correction
prompt-format-review-desc = Review paper against journal formatting specifications, generate violation report and corrected DOCX. Supports PDF, LaTeX, and DOCX as format templates.

prompt-paper-structure-name = Paper Structure Parsing
prompt-paper-structure-desc = Parse paper chapter structure, extract summaries and key sentences for each section.
prompt-smart-annotation-name = Smart Annotation Workflow
prompt-smart-annotation-desc = AI batch annotate key sentences, summarize highlights into notes, add AI comments to annotations.

# ============================================================
# Preferences Script - i18n entries
# ============================================================

prefs-soul-not-found = Soul not found
tool-no-provider = No AI provider configured
tool-empty-response = AI returned empty response
tool-exec-failed = Prompt tool execution failed: { $message }
prefs-no-tools-loaded = No tools loaded
prefs-no-prompts-loaded = No prompt templates loaded
prefs-tool-tag-preset = [preset]
prefs-tool-tag-builtin = [builtin]
prefs-prompt-tag-builtin = [builtin]
prefs-prompt-tag-custom = [custom]
prefs-refresh-templates-failed = Failed to refresh templates: { $error }
prefs-cannot-edit-builtin = Cannot edit: this is a built-in template or file path is unknown.
prefs-copy-path-failed = Failed to copy to clipboard. Please open the file manually:\n\n{ $path }
prefs-path-copied = Template file path copied to clipboard:\n\n{ $path }\n\nSteps:\n1. Paste the path in file manager or editor to open the file\n2. Edit and save the file\n3. Return here and click "Refresh List" to reload
prefs-prompts-fields-required = Name and content are required.
prefs-prompts-save-success = Template saved successfully.
prefs-prompts-save-failed = Failed to save template: { $error }
prefs-prompts-dir-required = Please set a custom templates directory first.
prefs-soul-import-failed = Import failed: unable to parse Soul file format\n{ $error }
prefs-apikey-required = Please configure an API key first.
prefs-model-required = Please configure a model first.
prefs-testing = Testing...
prefs-connection-success = Connected! Model is available.
prefs-connection-failed = Connection failed: { $error }
prefs-select-soul-file = Select Soul File
prefs-select-prompt-dir = Select Prompt Templates Directory
prefs-shortcuts-reset-confirm = Reset all shortcuts to default values?
prefs-shortcut-enter = Enter new key combination (e.g., 'control,shift,c'):
prefs-shortcut-update-failed = Failed to update shortcut. Check if it's customizable.
prefs-shortcut-select-required = Please select a shortcut first.

# Reader Context Menu
reader-action-explain = Explain with AI
reader-action-explain-tooltip = Get AI explanation for selected text
reader-action-translate = Translate with AI
reader-action-translate-tooltip = Translate selected text using AI
reader-action-summarize = Summarize with AI
reader-action-summarize-tooltip = Get AI summary for selected text
reader-action-ask = Ask AI About This
reader-action-ask-tooltip = Ask a question about selected text
reader-action-add-to-notes = Add to AI Notes
reader-action-add-to-notes-tooltip = Add selected text to AI-generated notes
reader-action-explain-annotation = Explain Annotation
reader-action-explain-annotation-tooltip = Get AI explanation for this annotation
reader-action-find-related = Find Related
reader-action-find-related-tooltip = Find related items based on annotation
reader-action-generate-citation = Generate Citation
reader-action-generate-citation-tooltip = Generate citation for this section

# Selection Action Bar (reader sidebar)
reader-selection-bar-label = Selected text actions
reader-selection-explain-prompt = Please explain this text in the context of this paper:\n\n{ $text }
reader-selection-summarize-prompt = Please summarize this text concisely:\n\n{ $text }
reader-selection-translate-prompt = Please translate this text and explain any key terms:\n\n{ $text }
reader-group-actions = AI Actions
reader-group-analysis = AI Analysis
reader-notification-excerpt-added = Excerpt added to notes
reader-notification-related-found = Found { $count } related items
reader-notification-citation-copied = Citation copied to clipboard
reader-ask-about-prompt = About this text: "{ $text }", please analyze:

# Profile Memory System
tool-record-profile-dimension-name = Update User Profile
tool-record-profile-dimension-desc = Record an observation about the user's preferences, interests, emotional state, comprehension level, or research ideas.
tool-format-citation-name = Format Citation
tool-format-citation-desc = Format a citation for an item in a specific citation style
tool-generate-bibliography-name = Generate Bibliography
tool-generate-bibliography-desc = Generate a formatted bibliography for multiple items
profile-extracting = Extracting user profile...
profile-extracted = User profile updated
profile-empty = No profile data yet. Profile is built from conversations over time.
profile-section-title = User Profile
profile-preferences = Preferences
profile-interests = Research Interests
profile-emotions = Emotional Patterns
profile-comprehension = Comprehension Level
profile-ideas = Research Ideas
profile-sources = Based on { $count } conversations
profile-cleared = User profile cleared
profile-clear-failed = Failed to clear profile: { $error }
profile-clear-confirm = Clear all learned user profile data?
profile-no-new-insights = No new insights found in this session.

# Deep Research
research-usage = Usage: /research &lt;question&gt; — Start a deep research session
research-no-provider = No AI provider configured for agent mode. Please set an API key in preferences.
research-scoping = Analyzing research question and generating clarification questions...
research-cat-essential = Essential
research-cat-optional = Optional
research-cat-suggestion = AI Suggestions
research-confirm-direction = Confirm direction
research-input-placeholder = Type your answer...
research-start = Start Research
research-starting = Starting deep research...
research-no-clarification = Question is clear enough — proceeding directly to deep research.
research-cancelled = Research cancelled.
research-already-running = A research session is already running.
research-tool-calls = { $count } tool calls
research-completed-phases = Completed { $phase }/5 phases
research-paused = Research paused — you can resume later.
research-phase-lost = Progress data for this research session was lost. Please use /research to start a new one.
research-resume-title = Paused Research Session
research-resume = Resume
research-discard = Discard
research-start-new = Start New Research
research-resume-meta = Paused at phase { $phase }/5: { $label } | { $time }
research-resuming = Resuming research...
research-note-saved = Research note saved as a standalone Zotero note.
research-note-open = Open note
research-bibliography = References
research-iteration = Iteration
research-status-executing = Executing tools
research-status-responding = Generating response
research-status-running = Running
research-status-failed = Failed
research-status-completed = Completed
research-status-cancelled = Cancelled
research-collection-prefix = [Research]
research-sub-collection-name = DeepResearchMaterial
research-paused-resumable = Research paused (resumable)
research-paused-can-resume = Research paused — you can resume later.
research-paused-quota = Research paused (API quota exhausted)
research-paused-quota-detail = Research paused (API quota exhausted, switch model to continue)
research-paused-generic = Research paused
research-paused-with-error = Research paused: { $error }
research-detail-title = Session Details
research-detail-created = Created
research-detail-elapsed = Elapsed
research-detail-current-phase = Current Phase
research-config-title = Pipeline Config
research-config-model = Model
research-config-scope = Scope
research-config-field = Field
research-config-collection = Source Collection
research-config-keywords = Keywords
research-truncated-notice = [Content truncated due to length. Full evidence archived in Zotero notes — use get-item-notes to read]
research-citation-invalid = ⚠️ Invalid citation (item #{ $id } not found)
research-citation-unverified = ⚠️ Unverified citation (item #{ $id } was not read during writing)
research-citation-low-similarity = ⚠️ Suspicious citation (text-to-source similarity is too low, please verify)
research-report-title = Research Report: { $question }
research-draft-note = Note: The following is assembled from individual section drafts without final review.
research-evidence-heading = Evidence Collected ({ $count } items)
research-search-log = Search History ({ $count } queries)
research-fallback-note = Note: AI synthesis failed. The above is evidence collected during research. Evidence is archived in Zotero notes — follow note links to view.
research-report-note-title = [Research Report]
research-generated-at = Generated at:
research-resume-queue = Deep Research (resume):
research-phase-2-detail = Phase 2/5: Deep Dive ({ $count } dimensions)
research-phase-4-detail = Phase 4/5: Section Writing ({ $count } sections)
research-complete = Research complete
research-paused-iteration = Research paused (iteration limit reached — resume later)
research-academic-search = Academic search: { $source }
research-warning-cross-soul-skipped = Peer review skipped ({ $detail }): report is unverified, conclusions may be less reliable
research-warning-cross-soul-skipped-short = Peer review skipped — report too short for meaningful review ({ $length } chars, minimum { $minimum }): report is unverified
research-warning-cross-soul-timeout = reviewer did not respond within the time limit (5 min)
research-warning-cross-soul-degraded-parse = Cross-soul review produced unstructured output (JSON parse failed) — reviewer findings may be incomplete; review the report manually
research-warning-correction-skipped = Revision plan generation failed ({ $detail }): reviewer corrections were not applied
research-warning-evidence-restore-failed = Evidence chain restore failed ({ $detail }): belief revision may be incomplete
research-warning-fallback-report = Report assembled from section drafts (review phase did not complete). Citation verification: { $invalid } invalid, { $unverified } unread, { $lowSim } low-similarity removed. Confidence reflects unreviewed drafts.
research-caveat-expert-review-required = This report was generated with AI assistance. Citations have been checked for existence and metadata integrity, and claims for lexical overlap with sources. However, correctness of interpretation, balance of evidence (selection bias), and currency of findings have NOT been independently verified. Every claim must be checked against its source by a domain expert before publication or reliance.
research-warning-report-note-save-failed = Report note save failed ({ $detail }): report content is shown below
research-warning-metadata-title-mismatch = Possible fabricated title near itemId:{ $itemId }: AI wrote "{ $aiSaid }" but Zotero has "{ $zoteroSays }"{ $detail }
research-warning-metadata-year-mismatch = Possible fabricated year near itemId:{ $itemId }: AI wrote { $aiSaid } but Zotero has { $zoteroSays }
search-error-serper-quota = Serper credits/quota exhausted; switch the web search provider in settings (e.g. duckduckgo/bing-html free scrape)
pipeline-warning-quality-gate-failed = Quality gate evaluation incomplete ({ $detail }): some quality metrics were not assessed

# Approval Card
approval-card-block = Block
approval-card-allow-once = Allow Once
approval-card-allow-session = Allow for Session
approval-card-auto-reject-hint = Auto-rejected in 5 minutes if no action

# Continuation Card
continuation-card-title = Task Still Running
continuation-card-desc = { $iterations } iterations completed. Continue?
continuation-card-continue = Continue
continuation-card-stop = Stop & Summarize


# Font Scale
chat-font-decrease = Decrease font size
chat-font-increase = Increase font size

# Agent Undo
undo-toast-message = Write operation completed
undo-action-label = Undo
undo-success = Undo successful
undo-failed = Undo failed
undo-nothing = Nothing to undo
undo-action-undone = { $description } — Undone
chat-error-load-image = Failed to load image
chat-error-file-too-large = File is too large (max { $size })
chat-error-drop-items = Failed to load Zotero items

# Citation Jump Navigation
citation-not-found = Could not find the referenced paper or PDF page

# Query Rewrite
search-query-rewrite-enabled = Enable query rewriting for search
search-query-rewrite-desc = Rewrites vague questions into search-optimized keywords before retrieval

# Send PDF Page
chat-input-send-pdf-page = Send current PDF page
chat-pdf-page-no-content = No text content found on the current PDF page
chat-pdf-page-no-reader = No PDF reader is currently active
chat-input-pdf-screenshot = Screenshot PDF region
chat-pdf-screenshot-failed = Failed to capture screenshot

# Review Card
review-card-title = Search Results
review-card-select-all = Select all
review-card-deselect-all = Deselect all
review-card-import = Import Selected
review-card-save-note = Save as Note
review-card-importing = Importing
review-card-import-summary = Imported { $success } of { $total } items
review-card-import-failed = Import failed
review-card-import-failed-items = { $count } items failed to import

# Diff Preview
diff-accept = Accept Changes
diff-reject = Reject
diff-before = Before
diff-after = After
diff-appended = Appended
diff-heading = Heading
diff-empty = empty
diff-chars-count = { $count } chars
diff-chars-delta = { $count } chars ({ $delta })
diff-insert-position = Insert { $position } · { $count } chars
diff-new-annotation = + New Annotation
diff-annotation-deleted = - Annotation Deleted
diff-annotations-deleted = - { $count } Annotation(s) Deleted
diff-annotation-updated = Annotation updated
diff-no-changes = No field changes detected

note-version-title = Note Versions
note-version-empty = No saved versions
note-version-restore = Restore
note-version-restoring = Restoring...
note-version-restored = Version restored
note-version-restore-failed = Failed to restore version
note-version-source-ai = AI Edit
note-version-source-restore = Restored
note-version-preview = Preview
note-version-loading = Loading versions...

# Quick Actions (LLM-free)
menuitem-quick-actions = Quick Actions
menuitem-check-retraction = Check Retraction


# ── Item Pane: Paper Graph Section ──
graph-section-header = Paper Graph
graph-section-tooltip = Citation graph for selected item

# ── Paper Graph Window ──
leadero-pg-window =
    .title = Paper Graph


discovery-title = Domain Following
discovery-empty-title = No research domains yet
discovery-empty-desc = Create your first research domain to start tracking entities and trends

# ── Page Monitor (Tracking) ──
leadero-tracking-window =
    .title = Page Monitor
tracking-title = Page Monitor
tracking-tab-targets = Targets
tracking-tab-events = Events
tracking-tab-changelog = Change Log
tracking-events-title = Tracking Events
tracking-events-load-failed = Failed to load tracking events
tracking-events-loading = Loading events…
tracking-events-empty-title = No tracking events yet
tracking-events-empty-desc = When your tracked sources (authors, pages, repos) produce changes, they appear here.
tracking-events-mark-read = Mark read
tracking-events-mark-all-read = Mark all read
tracking-change-type-new_publication = New publication
tracking-change-type-content = Content changed
tracking-change-type-metadata = Metadata changed
tracking-change-type-release = New release
tracking-change-type-semantic = Semantic change
tracking-change-type-custom = Custom change
tracking-tab-entities = Tracked
tracking-tab-domain = Domains
tracking-entities-title = Tracked Entities
tracking-entities-loading = Loading tracked entities…
tracking-entities-load-failed = Failed to load tracked entities
tracking-entities-empty-title = Nothing tracked yet
tracking-entities-empty-desc = Authors, papers (citation monitoring), and pages you track appear here. Tracking starts automatically when entities are discovered.
tracking-entities-check-now = Check now
tracking-entities-check-sent = Checking { $name }…
tracking-kind-person = Researchers
tracking-kind-organization = Organizations
tracking-kind-venue = Venues
tracking-kind-work = Works
tracking-kind-item = Items
tracking-kind-custom = Custom
tracking-kind-method = Methods
tracking-kind-other = Other
tracking-source-url = Web
tracking-source-github = GitHub
tracking-source-orcid = ORCID
tracking-source-openalex-author = OpenAlex
tracking-source-openalex-institution = Institution
tracking-source-arxiv = arXiv
tracking-source-semantic-scholar = S2 feed
tracking-source-citations = Citations
tracking-source-patent = Patent
tracking-source-rss = RSS
tracking-source-custom = Custom
tracking-source-llm = LLM
tracking-source-other = Source
tracking-empty-title = No tracked pages yet
tracking-empty-desc = Add a URL to start tracking content changes
tracking-create-first = Add your first page
tracking-targets-title = Tracked Targets
tracking-no-targets = No tracked targets
tracking-status-error = Error
tracking-status-checking = Checking
tracking-last-checked = Last checked
tracking-never-checked = Never checked
tracking-changes-count = Changes
tracking-frequency-label = Frequency
tracking-resume = Resume
tracking-check-now = Check now
tracking-check-failed = Check failed
tracking-delete-target = Delete target
tracking-delete-target-confirm = Click again to confirm
tracking-delete-target-error = Failed to delete target
tracking-delete-target-success = Target deleted
tracking-add-title = Add tracked page
tracking-creating = Adding…
tracking-create-error = Failed to add target
tracking-url-placeholder = https://example.com/page
tracking-url-required = Please enter a valid http(s) URL
tracking-name-placeholder = Optional friendly name
tracking-frequency = Check frequency
tracking-frequency-manual = Manual only
tracking-frequency-hourly = Hourly
tracking-frequency-daily = Daily
tracking-frequency-weekly = Weekly
tracking-frequency-manual-hint = Only checks when you click "Check now"
tracking-frequency-hourly-hint = Checks every hour
tracking-frequency-daily-hint = Checks daily at 9:00
tracking-frequency-weekly-hint = Checks every Monday at 9:00
tracking-detail-title = Target detail
tracking-changes = Changes
tracking-pause-target = Pause tracking
tracking-resume-target = Resume tracking
tracking-url-open = Open URL
tracking-target-error = Target not found
tracking-no-changes = No changes detected yet
tracking-recent-changes = Recent changes
tracking-change-severity-major = Major change
tracking-change-severity-minor = Minor change
tracking-change-severity-trivial = Trivial change
tracking-change-added = lines added
tracking-change-removed = lines removed
tracking-mark-read = Mark as read
tracking-marked-read = Marked
tracking-load-failed = Failed to load tracking data. Please try again.
tracking-mark-read-failed = Failed to mark as read.
tracking-unread-changes = Unread changes
tracking-view-all = View all


discovery-domains-title = Research Domains
discovery-no-domains = No domains
discovery-create-first = Create your first domain
discovery-status-draft = Draft
discovery-status-mining = Mining
discovery-status-active = Active
discovery-status-paused = Paused
discovery-status-archived = Archived

discovery-create-title = Create Research Domain
discovery-step1-name = Step 1: Name Your Domain
discovery-step1-keywords = Keywords
discovery-step1-scope = Research Scope
discovery-step2-scoping = Step 2: Define Scope
discovery-step3-mining = Step 3: Start Mining
discovery-domain-name = Domain Name
discovery-step-basic = Basic
discovery-step-review = Review
discovery-step-mining = Mining
discovery-name-placeholder = e.g., RNA Modification, Quantum Computing
discovery-seed-keywords = Seed Keywords
discovery-keyword-placeholder = Type a keyword and press Enter
discovery-scope = Scope Notes (optional)
discovery-scope-placeholder = Describe the scope of this domain. What aspects are you interested in? Any specific constraints?
discovery-review-title = Review & Confirm
discovery-create-btn = Create
discovery-next = Next

discovery-group-academic = Academic
discovery-group-industry = Industry
discovery-group-resources = Resources
discovery-entity-total = { $count } entities

discovery-tab-researcher = Researchers
discovery-tab-journal = Journals
discovery-tab-technology = Technologies
discovery-tab-lab = Labs
discovery-tab-institution = Institutions
discovery-tab-company = Companies
discovery-tab-conference = Conferences
discovery-tab-funding_agency = Funding Agencies
discovery-tab-dataset = Datasets
discovery-tab-opensource_project = Open Source Projects
discovery-tab-key_paper = Key Papers
discovery-tab-patent = Patents
discovery-tab-standard = Standards
discovery-tab-regulation = Regulations
discovery-tab-grant = Grants

discovery-confidence = Confidence
discovery-in-library = In Library
discovery-source-ai = AI Discovered
discovery-source-manual = Manual
discovery-entity-deep-research = Deep Research
discovery-entity-deep-research-starting = Starting...
discovery-action-failed = Failed

discovery-add-entity = Add Entity
discovery-edit-entity = Edit Entity
discovery-entity-name-placeholder = Entity name
discovery-entity-relations-title = Relations

discovery-no-evidence = No evidence recorded yet.
discovery-evidence-open-source = Open source
discovery-evidence-confidence-high = High Confidence
discovery-evidence-confidence-medium = Medium Confidence
discovery-evidence-confidence-low = Low Confidence
discovery-evidence-type-pdf-text = PDF Text
discovery-evidence-type-webpage = Webpage
discovery-evidence-type-academic-search = Academic Search
discovery-evidence-type-imported = Imported
discovery-evidence-type-ai-reasoning = AI Reasoning
discovery-evidence-excerpt = Excerpt
discovery-evidence-time = Time

# Discovery Mining Mode + Follow Frequency
discovery-mining-mode-label = Mining Mode
discovery-mining-mode-quick = Quick Scan
discovery-mining-mode-deep = Deep Mining
discovery-mining-mode-quick-hint = Faster, broader coverage. Suitable for initial exploration.
discovery-mining-mode-deep-hint = Reads full papers, verifies with multiple sources, archives evidence. Higher quality but takes longer.
discovery-follow-frequency-label = Follow-up
discovery-follow-manual = Manual
discovery-follow-daily = Daily
discovery-follow-weekly = Weekly
discovery-follow-biweekly = Biweekly
discovery-follow-manual-hint = Trigger mining manually anytime from the domain detail page.
discovery-follow-7days = 7 Days
discovery-follow-monthly = Monthly
discovery-follow-3months = 3 Months
discovery-cron-config-title = Scheduled Mining
discovery-manual-mine-btn = Mine Now
discovery-mining-config = Mining Config
discovery-mining-config-title = Mining Configuration
discovery-entity-description = Description
discovery-entity-desc-placeholder = Brief description of this entity
discovery-entity-details = Additional Details
discovery-description-required = Description is required
discovery-save-error = Save Error

discovery-start-mining = Start Mining
discovery-cancel-mining = Cancel Mining
discovery-mining-phase-scoping = Scoping
discovery-mining-phase-search = Searching
discovery-mining-phase-relations = Building Relations
discovery-mining-phase-synthesis = Synthesis

discovery-resume = Resume
discovery-delete-domain = Delete Domain
discovery-delete-confirm = Delete "{ $name }"?
discovery-delete-domain-confirm = Delete research domain "{ $name }"? This action cannot be undone.
discovery-delete-domain-confirm-again = Click again to confirm delete

discovery-search-placeholder = Search entities...

discovery-entities = Entities
discovery-no-entities = No entities

discovery-entity-graph = Entity Graph
discovery-no-relations = No relations
discovery-recent-activity = Recent Activity
discovery-no-activity = No activity

discovery-mining-title = Knowledge Mining
discovery-mining-domain = Mining Domain: { $name }
discovery-mining-wait = Mining in progress, please wait...
discovery-mining-info-title = About Knowledge Mining
discovery-mining-info-desc = AI will automatically search, identify, and link research entities in this domain, including researchers, institutions, technologies, etc.
discovery-name-required = Domain name is required
discovery-keywords-required = At least one keyword is required
discovery-create-error = Creation failed

discovery-updated = Updated
discovery-stats-papers = Papers
discovery-stats-entities = Entities
discovery-stats-relations = Relations
discovery-detail-title = Domain Detail

# ── Token Usage Dashboard ──
usage-title = Token Usage Statistics
usage-desc = Track your AI API consumption across all features
usage-total-tokens = Total Tokens
usage-total-calls = API Calls
usage-by-model = By Model
usage-by-feature = By Feature
usage-by-soul = By Agent
usage-no-data = No usage data yet
usage-no-data-desc = Token usage will appear here after your first AI interaction
usage-7d = 7 Days
usage-30d = 30 Days
usage-all = All Time
usage-tokens = { $count } tokens
usage-calls = { $count } calls

# Usage Dashboard — Stat Cards
usage-input-tokens = Input Tokens
usage-output-tokens = Output Tokens
usage-cache-hit = Cache Hit
usage-thinking = Thinking

# Usage Dashboard — Error & Retry
usage-load-error = Failed to load usage data

# Usage Dashboard — Heatmap
usage-heatmap-title = Token Usage

# Usage Dashboard — Table Headers
usage-col-calls = Calls
usage-col-input = Input
usage-col-output = Output
usage-col-cache = Cache
usage-col-thinking = Thinking
usage-col-total = Total

# Usage Dashboard — Day Labels
usage-day-mon = Mon
usage-day-tue = Tue
usage-day-wed = Wed
usage-day-thu = Thu
usage-day-fri = Fri
usage-day-sat = Sat
usage-day-sun = Sun

# Usage Dashboard — Month Labels
usage-month-jan = Jan
usage-month-feb = Feb
usage-month-mar = Mar
usage-month-apr = Apr
usage-month-may = May
usage-month-jun = Jun
usage-month-jul = Jul
usage-month-aug = Aug
usage-month-sep = Sep
usage-month-oct = Oct
usage-month-nov = Nov
usage-month-dec = Dec

usage-color-green = Green
usage-color-blue = Blue
usage-color-purple = Purple
usage-color-orange = Orange
usage-color-red = Red

usage-feature-chat = Chat
usage-feature-agent = Agent
usage-feature-brain = Brain
usage-feature-embedding = Embedding
usage-feature-metadata = Metadata
usage-feature-summary = Summary
usage-feature-profile = Profile
usage-feature-research = Research
usage-feature-vision = Vision
usage-feature-translation = Translation
usage-feature-unknown = Unknown
usage-by-item = By Item
usage-by-collection = By Collection
usage-empty-tab = No data for this breakdown

# Reading Time Dashboard
usage-tab-tokens = Token Usage
usage-tab-profile = User Model
usage-tab-reading = Reading Time
reading-desc = Track your reading time and habits

reading-total-time = Total Reading Time
reading-total-sessions = Sessions
reading-streak = Streak
reading-by-item = By Paper
reading-by-collection = By Collection
reading-heatmap-title = Reading Activity
reading-minutes = Minutes
reading-no-data = No reading data yet
reading-no-data-desc = Reading time will appear here when you read papers in Zotero's PDF reader.
reading-load-error = Failed to load reading data
reading-time-hours = { $hours }h { $minutes }m
reading-time-minutes-only = { $count }m
reading-empty-tab = No data for this view

# Collapsible
markdown-expand-full = Expand full text

# Code Block
codeblock-show-all = Show all ({ $count })
codeblock-collapse = Collapse

# Mermaid Toolbar
mermaid-btn-diagram = Diagram
mermaid-btn-code = Code
mermaid-btn-svg = SVG
mermaid-btn-copy-code = Copy Code
mermaid-btn-copy-svg = Copy SVG
mermaid-btn-download = Download
mermaid-tooltip-view-diagram = View diagram
mermaid-tooltip-view-svg = View SVG
mermaid-tooltip-zoom-in = Zoom in
mermaid-tooltip-zoom-out = Zoom out
mermaid-tooltip-reset = Reset
mermaid-tooltip-view-source = View source code
mermaid-tooltip-copy-source = Copy source code
mermaid-tooltip-copy-svg = Copy SVG to clipboard
mermaid-tooltip-download-svg = Download SVG file

# Agent Run
btn-open = Open
btn-show-more-results = Show { $count } more results
metrics-title = Key Metrics
metrics-empty = No quantitative metrics found in this paper.
chat-status-generating = Generating

# Argument Display
arg-badge-items = { $count } items
arg-badge-more = +{ $count } more
arg-badge-fields = { $count } fields

# Token Usage
token-usage-format = { $input } in / { $output } out

chat-tool-count = { $success }/{ $total } tools

# Tool Labels
tool-label-search-library = Search Library
tool-label-missing-pdfs = Missing PDFs
tool-label-search-papers = Search Papers
tool-label-web-search = Web Search
tool-label-visit-page = Visit Page
tool-label-citation-chain = Citation Chain
tool-label-sort-relevance = Sort by Relevance
tool-label-search-annotations = Search Annotations
tool-label-item-details = Item Details
tool-label-get-notes = Get Notes
tool-label-get-annotations = Get Annotations
tool-label-pdf-text = PDF Text
tool-label-pdf-layout = PDF Layout
tool-label-pdf-tables = PDF Tables
tool-label-pdf-body = PDF Body
tool-label-structure = Structure
tool-label-parse-pdf = Parse PDF
tool-label-images = Images
tool-label-keywords = Keywords
tool-label-references = References
tool-label-create-note = Create Note
tool-label-replace-note-content = Replace Note Content
tool-label-delete-note = Delete Note
tool-label-delete-item = Delete Item
tool-label-append-note = Append Note
tool-label-import-article = Import Article
tool-label-attach-pdf = Attach PDF
tool-label-download-pdf = Download PDF
tool-label-web-snapshot = Web Snapshot
tool-label-update-field = Update Field
tool-label-update-tags = Update Tags
tool-label-create-collection = Create Collection
tool-label-add-collection = Add to Collection
tool-label-get-collections = Get Collections
tool-label-remove-collection = Remove from Collection
tool-label-move-collection = Move to Collection
tool-label-delete-collection = Delete Collection
tool-label-suggest-tags = Suggest Tags
tool-label-backlinks = Find Backlinks
tool-label-trends = Trends Analysis
tool-label-recommend-papers = Recommend Papers
tool-label-summarize = Summarize
tool-label-graph = Relationship Graph
tool-label-fulltext-qa = Full-text Q&A
tool-label-figures = Figures
tool-label-generate-image = Generate Image
tool-label-score = Score Quality
tool-label-review = Literature Review
tool-label-gaps = Research Gaps
tool-label-hypotheses = Research Hypotheses
tool-label-cross-qa = Cross-Paper Q&A
tool-label-compare = Compare Papers
tool-label-cluster = Cluster Annotations
tool-label-synthesize = Synthesize Notes
tool-label-explain = Explain Text
tool-label-summarize-section = Summarize Section
tool-label-clipboard = Read Clipboard
tool-label-execute-code = Execute Code
tool-label-export-notes = Export Notes
tool-label-export-docx = Export DOCX
tool-label-format-citation = Format Citation
tool-label-bibliography = Bibliography
tool-label-duplicates = Find Duplicates
tool-label-merge-duplicates = Merge Duplicates
tool-label-retraction = Check Retraction
tool-label-scan-retractions = Scan Retractions
tool-label-diagnose = Diagnose Tools
tool-label-update-profile = Update Profile
tool-label-clear-profile = Clear Profile
tool-label-extract-profile = Extract Profile
tool-label-remember = Remember Fact
tool-label-get-memory = Get Memory
tool-label-search-memory = Search Memory
tool-label-forget = Forget Fact
tool-label-set-rule = Set Rule
tool-label-remove-rule = Remove Rule
tool-label-session-history = Session History
tool-label-subscribe-rss = Subscribe RSS
tool-label-rss-list = RSS Subscriptions
tool-label-rss-update = Update RSS
tool-label-rss-items = RSS Items
tool-label-rss-discover = Discover RSS
tool-label-rss-read = Read RSS Article
tool-label-subtask = Subtask

# Agent Status
status-tokens = { $count } tokens

# Header
header-chat-history = Chat History
header-history = History
header-new-session = New Session
header-new = New
header-agent-mode = Agent Mode
header-chat-mode = Chat Mode
header-export-chat = Export conversation
header-settings = Settings
export-success = Conversation exported successfully
export-error = Failed to export conversation
export-filename = leadero-chat-{ $date }.md

# Sidebar
sidebar-soul-label = Agent:
sidebar-export-chat = Export chat
sidebar-import-history = Import history
sidebar-attach-items = Attach items

settings-default = Default
settings-soul-personality = Personality
settings-soul-values = Values
sidebar-agent-label = Agent:
settings-soul-constraints = Constraints

# Action Suggestions
action-summarize = Summarize
action-take-notes = Take Notes
action-explain = Explain
action-explain-selection = Explain Selection
action-improve-note = Improve Note

# Drag & Drop
drop-images = Drop images here
drop-pdf = Drop PDF files here
drop-text = Drop text files here
drop-zotero-items = Drop Zotero items here

# In-Conversation Search
chat-search-placeholder = Search in conversation...
chat-search-prev = Previous match
chat-search-next = Next match
chat-search-close = Close search
drop-files = Drop files here
drop-item-count = { $count } items

# Search
search-back-to-chat = Back to chat
search-placeholder = Search messages...
search-recent = Recent
search-clear = Clear

# Scroll
btn-scroll-to-bottom = Scroll to bottom

# Live Progress
live-progress-running = Running...

# Research Progress
research-progress-title = Deep Research
research-phase-exploration = Initial Survey
research-phase-deep-dive = Deep Dive
research-phase-outline = Outline
research-phase-writing = Writing
research-phase-review = Review
research-phase-exploration-desc = Broad survey to identify key dimensions worth investigating
research-phase-deep-dive-desc = Investigate each dimension in depth with cross-verified evidence
research-phase-outline-desc = Synthesize findings into a structured report outline
research-phase-writing-desc = Write section by section with evidence-backed citations
research-phase-review-desc = Critical review of logic, evidence strength, and terminology
research-writing-progress = Writing section { $done }/{ $total }
research-flow-title = Execution Flow
# Research Project (Domain Discovery mining) — 4-phase pipeline
research-project-phase-exploration = Scoping
research-project-phase-investigation = Investigation
research-project-phase-relation-building = Relation Building
research-project-phase-domain-synthesis = Synthesis
research-cancel = Cancel Research
research-phase-label = Phase { $index }/{ $total }: { $name }
research-dimension-label = — Dimension { $index }/{ $total }
research-dimensions-title = Dimensions
research-sections-title = Sections

# Home
homepage-tagline = Boundless Knowledge, Free Research
homepage-command-panel = View all commands

# Shared fallbacks

# Markdown Renderer
markdown-doi-prefix = DOI:
markdown-progress = Progress
markdown-error = Error
markdown-unknown-error = Unknown error
markdown-copied = \u2713 Copied!
markdown-mermaid-error = Mermaid error:
markdown-loading = Loading

# Search Result Display
search-result-et-al =  et al.

# Toolbar
toolbar-default-category = General

# Sidebar
sidebar-jump-placeholder = Jump to session ID...
sidebar-jump-not-found = Session not found
sidebar-error-switch-soul = Failed to switch agent
agent-rail-label = Agent roles
agent-rail-toggle = Collapse / expand role list
action-panel-label = Action panel
action-panel-title = Pending actions
# Session output tracking — what the agent changed this session
session-output-title = Session output
session-output-generated-notes =
    { $count ->
        [one] { $count } note
       *[other] { $count } notes
    }
session-output-empty = No write operations yet
session-output-tool-create-note = Created notes
session-output-tool-append-to-note = Appended to notes
session-output-tool-replace-in-note = Edited notes
session-output-tool-replace-note-content = Replaced notes
session-output-tool-insert-at-heading = Inserted into notes
session-output-tool-save-image-as-note = Image notes
session-output-tool-add-citation-to-note = Citations added
session-output-tool-mark-pdf-text = Annotations
session-output-tool-update-annotation = Updated annotations
session-output-tool-delete-annotation = Deleted annotations
session-output-tool-auto-annotate-sections = Auto-annotated
session-output-tool-batch-annotate-comments = Batch comments
session-output-tool-update-item-field = Updated fields
session-output-tool-set-reading-status = Reading status
session-output-tool-modify-tags = Modified tags
session-output-tool-merge-tags = Merged tags
session-output-tool-link-citations = Linked citations
session-output-tool-import-missing-references = Imported references
session-output-tool-resolve-references = Resolved references
session-output-tool-link-extracted-references = Linked references
session-output-tool-download-and-attach-pdf = Attached PDFs
session-output-tool-download-pdf-from-url = Downloaded PDFs
session-output-tool-attach-web-snapshot = Web snapshots
session-output-tool-score-paper = Scored papers
session-output-tool-format-review = Format reviews
session-output-tool-format-citation = Formatted citations
session-output-tool-export-citations = Exported citations
session-output-tool-export-bibtex = Exported BibTeX
session-output-tool-generate-bibliography = Bibliographies
session-output-tool-delete-item = Deleted items
session-output-tool-delete-note = Deleted notes
sidebar-error-export = Failed to export chat
sidebar-error-import = Failed to import history
# Background tasks (D5)
bg-tasks-title = Background tasks
bg-tasks-cron = Scheduled
bg-tasks-feeds = Feeds
bg-tasks-tracking = Tracking
bg-tasks-empty = No active background tasks
bg-tasks-cron-empty = No scheduled tasks
bg-tasks-feeds-empty = No feed subscriptions
bg-tasks-run-now = Run now
bg-tasks-enable = Enable
bg-tasks-disable = Disable
bg-tasks-refresh-feed = Refresh feed
bg-tasks-service-cron = Scheduler unavailable
bg-tasks-service-tracking = Tracking service unavailable
chat-session-title-prefix = Chat

# Action Suggestions (prompt text)
slash-summarize-desc = Summarize the selected items
slash-notes-desc = Take reading notes for the selected paper
slash-explain-desc = Explain the key concepts in this paper
action-improve-note-prompt = Improve and expand this note

# Reader Sidebar Quick Actions
action-summarize-pdf = Summarize PDF
action-take-notes-pdf = Reading Notes
action-explain-pdf = Explain PDF
action-key-arguments = Key Arguments
slash-summarize-pdf-desc = Summarize this PDF document
slash-notes-pdf-desc = Take structured reading notes for this PDF
slash-explain-pdf-desc = Explain the key concepts in this PDF
slash-key-arguments-desc = Extract and analyze the key arguments of this PDF
homepage-tagline-reader = Chat with this PDF

# No-model banner (shown on HomePage when no chat model is configured)
no-model-banner-desc = No chat model configured. Please set one up in Settings.
no-model-banner-open-settings = Open Settings

# Semantic Search Panel
semantic-sort-label = Sort
semantic-sort-relevance = Relevance
semantic-sort-date = Date
semantic-sort-title = Title
semantic-tab-search = Semantic Search
semantic-tab-similar = Find Similar
semantic-tab-duplicates = Duplicate Detection
semantic-similar-anchor-hint = Uses the currently selected item as the query
semantic-duplicate-anchor-hint = Scans the whole library for duplicate items
semantic-placeholder = Enter search query...
semantic-btn-clear = Clear
semantic-threshold-label = Similarity Threshold:
semantic-results-header-search = Search Results
semantic-results-header-similar = Similar Items
semantic-results-header-duplicates = Duplicate Detection
semantic-empty-hint = Enter a query to search for semantically similar items
semantic-no-results = No results found. Try lowering the similarity threshold.
semantic-scan-btn = Scan Library for Duplicates
semantic-scan-desc = Scanning will compare all items in your library for semantic similarity
semantic-scanning = Scanning: { $current }/{ $total } ({ $percent }%)
semantic-scan-failed = Scan failed: { $error }
semantic-scope-metadata = Metadata
semantic-scope-fulltext = Full Text
semantic-section-any = Any Section
semantic-section-method = Method
semantic-section-intro = Introduction
semantic-section-discussion = Discussion
semantic-section-conclusion = Conclusion
semantic-build-index = Build Full-Text Index
semantic-build-confirm = This will build a full-text index over all PDFs in your library and may take a while. Continue?
semantic-build-done = Done: { $processed } indexed, { $skipped } skipped, { $errors } failed
semantic-build-failed = Build failed: { $error }
semantic-building = Building… { $current } / { $total }
semantic-rebuild = Rebuild
semantic-rebuild-confirm-label = Rebuild
semantic-build-confirm-label = Build
semantic-model-changed-warning = Embedding model changed — full-text index needs rebuild
semantic-search-failed = Search failed: { $error }
semantic-duplicate-groups = Duplicate Groups ({ $count })
semantic-no-duplicates = No duplicates found!
semantic-duplicate-item = { $title } + { $count } duplicates
semantic-results-count = Results ({ $count })
semantic-merge-confirm-title = Confirm Merge
semantic-merge-confirm-message = Merge "{ $secondary }" into "{ $primary }"? This will move attachments, notes, and tags, then delete the secondary item. This cannot be undone.
semantic-no-active-pane = No active Zotero pane
semantic-init-failed = Failed to initialize Semantic Search: { $error }
semantic-limit-label = Results:
semantic-onboarding-title = Build an index to get started
semantic-onboarding-desc = Your library has not been indexed yet. Click "Build Full-Text Index" on the Search tab to enable semantic search, similar items, and duplicate detection.

# Journal Search (Hub "Journal" tab)
journal-mode-metric = Lookup by Name / ISSN
journal-mode-discover = Discover by Field
journal-mode-library = Library Stats
journal-placeholder-metric = Enter journal name or ISSN...
journal-placeholder-discover = Enter research field keywords...
journal-placeholder-library = Auto-stats from your library
journal-source-local = Local
journal-source-openalex = OpenAlex
journal-no-data = No data found in local DB or OpenAlex
journal-empty-hint = Enter a journal name or ISSN to look up metrics
journal-not-found = Journal not found
journal-jcr-section = JCR Metrics
journal-cass-section = CAS Quartile
journal-risk-section = Risk Flags
journal-overview-section = Overview
journal-topics-label = Research Scope
journal-h-index-label = h-index
journal-i10-index-label = i10-index
journal-2yr-citedness-label = 2yr Mean Citability
journal-since-year = Since { $year }
journal-apc-label = APC ${ $amount }
journal-oa-label = Open Access
journal-doaj-label = DOAJ
journal-jif-label = JIF
journal-five-year-jif-label = 5-Year JIF
journal-jci-label = JCI
journal-quartile-label = JCR Quartile
journal-rank-label = Rank
journal-total-cites-label = Total Cites
journal-total-articles-label = Total Articles
journal-cass-quartile-label = CAS Quartile
journal-cass-category-label = Major Category
journal-is-top-label = Top Journal
journal-minor-categories-label = Minor Categories
journal-warning-label = Warning List
journal-predatory-label = Predatory
journal-predatory-data-year = Beall's list cutoff: Jan 2017
journal-works-count-label = Works
journal-h5-index-label = h5-index
journal-library-count-label = Papers
journal-results-count = { $count } journals
journal-sort-label = Sort
journal-sort-relevance = Relevance
journal-sort-jif = JIF
journal-sort-works = Works Count
journal-sort-h5 = h5-index
journal-sort-library = Paper Count
journal-search-failed = Journal search failed: { $error }

# Profile Window
profile-title = User Model
profile-btn-extracting = Extracting...
profile-btn-clear = Clear Profile
profile-section-summary = Overall Summary
profile-section-dimensions = Dimensions
profile-section-facts = Key Facts
profile-status-bar = Sessions: { $sessions }  |  Chunks: { $chunks }  |  Last: { $date }
profile-empty-desc = No user model extracted yet.
profile-empty-hint = Click the button below to analyze your conversation history and build a user model with 6 scored dimensions.
profile-btn-extract = Extract User Model
profile-analyzing = Analyzing conversations...
profile-extraction-failed = Extraction failed: { $error }
profile-phase-scanning = Scanning conversation history...
profile-phase-analyzing = Analyzing conversation content...
profile-phase-generating = Generating user model...
profile-dim-research-domain = Research Domain
profile-dim-reading-style = Reading Style
profile-dim-interaction-style = Interaction Style
profile-dim-output-preference = Output Preference
profile-dim-tool-preference = Tool Preference
profile-dim-language-style = Language Style


# Toolbar
toolbar-tools = Tools
toolbar-templates = Templates
toolbar-agent-running = Agent is running...
toolbar-agents = Agents
toolbar-agent-auto = Auto
toolbar-agent-auto-desc = Automatically select agent based on current context
toolbar-agent-default = Default
toolbar-tool-disabled = Globally disabled

# Tool Result Displays
tool-result-no-output = No output
tool-result-exit-code = Exit code:
tool-result-no-text = No text extracted
tool-result-pages = pages
tool-result-note = Note
tool-result-item-id = Item #{ $id }

# Missing keys (used in code but not in FTL)
chat-cleared = Conversation cleared
chat-help-text = Type / for commands. Select text in Zotero reader for context.
chat-sidebar-group-pinned = Pinned

# Session Batch Operations
session-batch-select = Select
session-batch-select-all = Select All
session-batch-deselect-all = Deselect All
session-batch-delete = Delete ({ $count })
session-batch-delete-confirm = Delete { $count } sessions?
session-batch-delete-progress = Deleting { $current }/{ $total }...
session-batch-delete-success = Deleted { $count } sessions
session-batch-delete-partial = Deleted { $success } of { $total } sessions ({ $failed } failed)
session-batch-delete-aborted = Batch delete aborted. Deleted { $count } sessions.
# Chat Errors
chat-error-clear-messages = Failed to clear messages
chat-error-create-session = Failed to create session
chat-error-edit-message = Failed to edit message
chat-error-save-note = Failed to save note
chat-error-export = Export failed: { $error }
chat-error-import = Import failed: { $error }
chat-error-open-pdf = Failed to open PDF: { $error }
chat-error-load-session = Failed to load session: { $error }
chat-error-research-resume = Research resume failed: { $error }
chat-error-note-id-required = noteId is required
chat-error-version-id-required = versionId is required
chat-error-version-not-found = Version not found or note not available
copy-success = Copy Successful
copy-success-desc = Copied { $count } file(s)
copy-no-pdf = No PDF Files
copy-no-pdf-desc = Selected items have no PDF attachments
copy-failed = Copy Failed
copy-failed-desc = Unable to write files to clipboard. Please try again.
save-note-success = Note saved successfully
chat-error-delete-session = Failed to delete session
chat-error-load-messages = Failed to load messages
chat-error-load-sessions = Failed to load conversations
chat-error-rename-session = Failed to rename conversation
chat-error-toggle-pin = Failed to toggle pin
chat-error-generic = An unexpected error occurred. Please try again.
chat-error-auth = Invalid API key. Please check your API key in settings.
chat-error-forbidden = Access denied. Your API key does not have permission for this action.
chat-error-rate-limit = API rate limit reached. Please wait a moment and try again.
chat-error-server = AI server error. Please try again later.
chat-error-unavailable = AI service is temporarily unavailable. Please try again later.
chat-error-token-limit = Request too long. Try shortening your message or starting a new conversation.
chat-error-network = Network error. Please check your internet connection.
chat-error-cancelled = Request was cancelled.
chat-verification-failed = Content verification failed
chat-execution-cancelled = Execution cancelled. Any generated content has not been saved.
chat-error-no-provider = No AI model is configured for this feature yet. Open Leadero Settings → AI Models and assign a model to it (Chat and Agent each need their own assignment).
chat-error-with-detail = Error: { $error }
chat-verification-failed-detail = This output was not verified for citation accuracy, claim-source matching, or metadata integrity. Please review key claims and references carefully.
chat-verification-not-run = ⚠️ Verification did not run for this reply (no tool calls, or verification was skipped). The output is unverified — review claims and references manually.
chat-verification-status = Verification status:
chat-verification-citation-issues = { $flagged } of { $total } citation(s) flagged as invalid or unverified.
chat-verification-claim-issues = { $flagged } of { $total } claim(s) could not be matched to source text — they may be unsupported or misattributed.
chat-verification-embedding-degraded = Semantic recheck unavailable (embedding model not configured) — claims were checked by word overlap only, which cannot detect meaning changes (e.g. negation, quantity errors).
chat-verification-context-overflow = ⚠️ Context overflow: the final synthesis failed, so this response was assembled from raw intermediate messages. It may be incomplete or incoherent — review carefully.
chat-verification-threw = ⚠️ Verification crashed unexpectedly. The output is unverified — review claims and references manually.
chat-metadata-mismatch-banner = ⚠️ Metadata check flagged { $count } possible fabrication(s) — titles or years near citations that don't match your Zotero records. Details below.
chat-export-success = Chat exported to clipboard
chat-export-clipboard-failed = Export failed: clipboard unavailable
action-save-note-success = Saved as Zotero note
chat-steering-save-failed = Failed to save steering message to history
chat-load-more = Load earlier messages ({ $count })
chat-init-timeout = Chat failed to initialize within 30 seconds.

# Batch Operations
batch-title-normalize = Normalize Metadata
batch-title-rename = Rename Attachments
batch-title-format-creators = Format Creators
batch-attachment-check-title = Attachment Check Results
batch-attachment-check-scanned = Scanned: { $count } items
batch-attachment-check-issues = Issues found: { $count }
batch-attachment-check-missing = Missing files: { $count }
batch-attachment-check-empty-type = Empty content type: { $count }
batch-attachment-check-none = No issues found.
batch-duplicate-detect-title = Duplicate Detection (dry-run)
batch-duplicate-detect-found = Found { $count } duplicate sets
batch-duplicate-detect-none = No duplicates found.
batch-format-creators-prompt = Choose creator name format:
batch-format-creators-option-last-first = LastName, FirstName (e.g. Smith, John)
batch-format-creators-option-first-last = FirstName LastName (e.g. John Smith)
batch-format-creators-option-initial-last = F. LastName (e.g. J. Smith)
batch-result-total = Total
batch-result-succeeded = Succeeded
batch-result-failed = Failed
batch-result-changed = Changed
batch-result-errors = Errors
batch-result-success = All operations completed successfully.

# Markdown Renderer

# Search Result

# Slash Menu Commands — keep in sync with src/react/components/Input/slashCommands.ts
slash-research = Research
slash-research-desc = Start deep research
slash-grill = Grill
slash-grill-desc = Stress-test a plan or idea
slash-grill-agent = Grill Agent
slash-grill-agent-desc = Interrogate a soul or agent output
slash-grill-end = End Grill
slash-grill-end-desc = End the active grill session
slash-help = Help
slash-help-desc = Show available commands
slash-clear = Clear
slash-clear-desc = Clear conversation
slash-compact = Compact
slash-compact-desc = Summarize old messages with AI
slash-undo = Undo
slash-undo-desc = Undo the last write operation
slash-new-thread = New Thread
slash-new-thread-desc = Start a new session
slash-export = Export
slash-export-desc = Export conversation
slash-context = Context
slash-context-desc = Show context window usage
slash-group-shortcuts = Shortcuts
slash-group-commands = Commands
slash-group-other = Other

cmd-slash-hint = Type / to see more commands

# ── Soul / Agent Names ──
soul-name-default = Leadero Assistant
soul-name-reader-copilot = Reader Copilot
soul-name-synthesis-agent = Cross-Paper Analyst
soul-name-digest-agent = Annotation Synthesizer
soul-name-user-memory = User Memory
soul-name-peer-reviewer = Peer Reviewer
soul-name-writing-coach = Writing Coach
soul-name-devils-advocate = Devil's Advocate
soul-name-rebuttal-strategist = Rebuttal Strategist
soul-name-lab-senior = Lab Senior
soul-name-design-advisor = Design Advisor
soul-name-translation-bridge = Translation Bridge
soul-name-organization-master = Organization Master
soul-name-interrogator = Interrogator

# ── Grill / Alignment ──
grill-already-running = A grill session is already running. Finish or cancel it before starting a new one.
grill-no-active-session = No active grill session.
grill-no-tree = No question tree has been generated for this mode yet.
grill-intro-plan = I'll stress-test this plan. Questions arrive in batches — answer them all in one card.
grill-intro-agent = I'll interrogate the current agent/output for weak assumptions and risks. Questions arrive in batches — answer them all in one card.
grill-question-placeholder = Q1 (placeholder): What is the single most important assumption in this plan that, if false, would invalidate the whole approach?
grill-summary-placeholder = Grill session ended. Summary generation is not implemented in this skeleton.
grill-card-title = Grill Session
grill-card-cancel = End Session
grill-card-skip = Skip
grill-card-submit = Submit Answers
grill-card-recommended = Recommended answer
grill-card-placeholder = Type your answer…

# ── Research Dashboard UI ──
research-dash-title = Deep Research
research-filter-running = Running
research-no-sessions = No research tasks yet
research-empty-title = Start a Deep Research
research-empty-desc = Analyze your question across multiple academic sources with automated structured reports
research-empty-tip = ── or use /research in chat ──
research-empty-start = New Research
research-form-question = Research Question *
research-form-question-placeholder = Enter the question you want to investigate deeply...
research-form-scope = Scope (optional)
research-form-scope-placeholder = Specify time range, methodology, specific domain, or other constraints...
research-form-collection = Collection (optional)
research-form-collection-all = Entire Library
research-form-topic-name = Topic Name
research-form-topic-name-placeholder = e.g., RNA m6A Methylation in Cancer
research-form-keywords = Keywords
research-form-keywords-placeholder = Type a keyword and press Enter
research-form-field = Field / Domain
research-form-field-placeholder = e.g., Molecular Biology, NLP, Materials Science
research-form-start = Start Research
research-form-starting = Starting...
research-form-hint = Ctrl+Enter to submit
research-report-date = Completed on { $date }
research-report-confidence = Confidence { $confidence }%
research-report-export = Export Markdown
research-report-copy = Copy
research-report-empty = No report content
research-report-summary-fallback = The following is a summary; the full report is being generated.
research-export-success = Report exported
research-export-empty = No content to export
research-export-failed = Export failed
research-start-failed = Failed to start research
research-start-no-model = No AI model configured. Please set up a model in Settings first.
research-cancel-failed = Failed to cancel research
research-resume-failed = Failed to resume research
research-delete-failed = Failed to delete research
research-retry-failed = Failed to retry research
research-failed = Research failed
research-pipeline-failed = Pipeline failed
research-load-failed = Failed to load research sessions
research-bibliography-empty = No bibliography entries yet
research-report-tab-report = Report
research-report-tab-bibliography = Bibliography
research-delete-confirm = Confirm Delete
research-delete-cancel = Cancel
research-delete-running-confirm = This task is still running. Deleting it will abort the pipeline. Continue?
research-delete-success = Research deleted
research-open-collection = Open Collection
research-delete-session = Delete Research
research-retry = Retry
research-close-hint = Closing the window will pause the research. You can resume from where it left off.
research-detail-toggle = Session Details

research-warnings-title = { $count ->
    [one] 1 warning
    *[other] { $count } warnings
}

# Evidence Map tab (CompletedResearchView + EvidenceMapTab)
research-report-tab-evidence-map = Evidence Map
research-report-tab-hypothesis = Hypotheses
research-report-tab-anatomy = Anatomy
research-report-tab-arguments = Arguments ({ $count })
research-anatomy-empty-title = No anatomy data
research-anatomy-empty-desc = Toulmin arguments and uncertainty signals were not extracted for this report.
research-anatomy-args-label = Toulmin arguments extracted
research-anatomy-uncertainty-label = Uncertainty signals detected
research-anatomy-issues = Extraction Issues
research-anatomy-hint = Use the Arguments tab or the brain-get-argument-chain tool (with a claim ID) to see the full Toulmin structure (datum, warrant, backing, qualifier, rebuttal) and uncertainty analysis.
research-arguments-empty-title = No arguments extracted
research-arguments-empty-desc = No Toulmin arguments were found in this report's sources.
research-arguments-summary = { $count } Toulmin arguments were extracted from this report's sources.
research-arguments-structure = Each argument includes a six-part structure: claim, datum (evidence), warrant (logical bridge), backing (foundation), qualifier (strength modifier), and rebuttal (exceptions). Arguments are classified by type (deductive/inductive/abductive/analogical) and modality (definitive/probable/possible/speculative).
research-arguments-action = Ask the AI agent to show arguments for a claim, or use the brain-get-arguments tool to query by claim or item ID.
research-hypothesis-empty = No hypothesis tree was recorded for this research.
research-hypothesis-summary = { $total } hypotheses explored ({ $forks } forks): { $active } active, { $completed } completed, { $abandoned } abandoned.
research-hypothesis-status-active = Active
research-hypothesis-status-completed = Completed
research-hypothesis-status-abandoned = Abandoned
research-hypothesis-evidence = { $count } evidence link(s)
research-evidence-map-empty = No evidence entries were collected for this research.
research-evidence-map-stat-entries = Evidence entries
research-evidence-map-stat-linked = Linked to items
research-evidence-map-warnings-title = Warnings
research-evidence-map-coverage-title = Dimension coverage
research-evidence-map-coverage-ratio = { $covered }/{ $total } dimensions covered ({ $pct }%)
research-evidence-map-coverage-below-threshold = · below { $pct }% threshold

# Semantic progress direction hints (ActiveResearchView)
research-direction-on_track = On track
research-direction-exploring = Exploring
research-direction-narrowing = Narrowing
research-direction-stuck = Stuck
research-direction-pivoting = Pivoting
research-metric-dimensions = Dimensions
research-metric-learnings = Learnings

research-add-to-following = Add to Following
research-add-to-following-pending = Adding...
research-add-to-following-success = Added
research-add-to-following-failed = Failed to add to Following
research-following-open-hint = Open in Domain Following
research-merge-into-domain = Merge into { $name }
research-merge-into-domain-pending = Merging...
research-merge-into-domain-success = Merged
discovery-start-research = Start Deep Research

# ── Research Dashboard Tooltips ──
research-dash-notification-close = Close notification

# ── Brain Dashboard Tooltips ──

# ── Discovery Dashboard Tooltips ──
discovery-domain-menu = Domain actions
discovery-error-close = Dismiss
discovery-entity-menu = Entity actions
discovery-entity-card-menu = Entity actions

# ── Entity Tracking ──
entity-check-updates = Check for updates
entity-new-papers = Found { $count } new papers
entity-no-new-papers = No new papers
entity-check-error = Check for updates failed

# ── Toolbar Tooltips ──
toolbar-agent-trigger-desc = AI agent selector — { $name }

# ── Brain Dashboard UI ──
brain-nav-concepts = Concepts
brain-nav-insights = Insights
brain-stats-concepts = concepts
brain-stats-relations = relations
brain-stats-domains = domains
brain-overview-title = Academic Brain Overview
brain-overview-desc = Transferable academic knowledge auto-extracted from your library
brain-stat-total = Total Concepts
brain-stat-recent-new = { $count } new recently
brain-stat-relations = Knowledge Relations
brain-stat-domains-count = { $count } domains connected
brain-stat-processed = Processed Papers
brain-stat-total-items = { $count } total
brain-stat-abstract = Abstract Knowledge
brain-progress-label = Knowledge level distribution
brain-recent-extractions = Recent Extractions
brain-no-extractions = No knowledge extractions yet
brain-browse-all = Browse All Concepts
brain-concepts-title = Concept Browser
brain-concepts-desc = Search and browse extracted academic concepts
brain-coverage-title = Knowledge Coverage Heatmap
brain-coverage-summary = { $domains } domains · { $concepts } concepts
brain-coverage-unified-summary = { $concepts } concepts · { $entities } entities
brain-coverage-total = Total
brain-coverage-discovery-title = Domain Entities
brain-coverage-discovery-legend = Entity coverage per research domain × type. Empty cells = no entities tracked yet.
brain-coverage-citation-title = Citation Network
brain-coverage-citation-cites = { $count } cites
brain-coverage-citation-cited-by = { $count } cited-by
brain-coverage-citation-similar = { $count } similar
brain-coverage-citation-legend = { $items } of { $sampled } sampled items have citation relations. Low numbers = run citation tracing to build the network.
brain-coverage-legend = Deeper cells = more concepts. Empty cells mark knowledge boundaries — areas you haven't explored yet.
brain-coverage-empty = No concepts extracted yet. Run brain-extract-concepts on your papers to build the knowledge base.
brain-coverage-load-failed = Failed to load coverage data.
brain-all-domains = All Domains
brain-no-concepts = No Concepts Yet
brain-no-concepts-desc = Use "extract paper knowledge" in chat or let the Agent auto-learn to accumulate academic concepts
brain-confidence = Confidence
brain-unhide = Unhide
brain-show-hidden = Show hidden
brain-hidden-label = Hidden
brain-network-title = Knowledge Graph
brain-network-desc = Visualize concept relationship networks
brain-seed-label = Select seed concepts (leave empty for Top 5):
brain-seed-selected = { $count } selected
brain-seed-search-empty = No matching concepts
brain-generate-graph = Generate Graph
brain-network-empty-title = Select concepts and generate graph
brain-network-empty-desc = The graph will show relationships, extensions, and dependencies between concepts
brain-network-error = Failed to generate graph. Please check your connection and try again.
brain-content-title = Content Manager
brain-content-desc = Manage and export your academic knowledge base
brain-select-all = Select All
brain-delete-selected = Delete Selected ({ $count })
brain-export = Export { $count ->
   [0]     (All)
  *[other] ({ $count })
}
brain-total-count = { $count } total
brain-col-concept = Concept
brain-col-domain = Domain
brain-col-level = Level
brain-col-type = Type
brain-prev-page = Previous
brain-next-page = Next
brain-digest-title = Academic Digest
brain-digest-desc = Generate summary reports for your academic knowledge base
brain-digest-opt-weekly = Weekly
brain-digest-opt-domain = Domain Overview
brain-digest-opt-map = Concept Map
brain-generate-digest = Generate Digest
brain-digest-empty-title = Select type and generate digest
brain-digest-no-response = No response from server
brain-digest-unknown-error = Unknown error
brain-anatomy-chain-failed = Failed to load uncertainty signals
brain-digest-empty-desc = Auto-generate summaries from your accumulated academic concepts
brain-digest-weekly-title = Academic Knowledge Weekly
brain-digest-summary = { $total } concepts total, { $shown } shown this time.
brain-digest-overview-title = Academic Knowledge Overview
brain-insights-title = Knowledge Insights
brain-insights-desc = Visualize networks and generate insight reports
brain-insights-load-failed = Failed to load concepts
brain-stats-load-failed = Failed to load brain statistics. Please try refreshing.
brain-insights-opt-network = Network Graph
brain-insights-opt-weekly = Weekly Report
brain-insights-opt-domain = Domain Report
brain-view-card = Card
brain-view-table = Table
brain-selected-count = { $count } selected
brain-remove-selected = Remove Selected
brain-remove-selected-confirm = Remove { $count } selected concepts? This action cannot be undone.

# Extraction Panel
brain-extraction-title = Extraction Control
brain-extraction-start = Start Extraction
brain-extraction-mode-all = Entire Library
brain-extraction-mode-collection = Select Collections
brain-extraction-mode-unprocessed = Unprocessed Only
brain-extraction-progress = Extraction Progress
brain-extraction-complete = Extraction Complete
brain-extraction-no-items = No collections available
brain-extraction-running = Extracting...
brain-extraction-cancel = Cancel Extraction
brain-extraction-processed-count = processed
brain-extraction-unprocessed-count = unprocessed
brain-extraction-failed-count = failed
brain-extraction-new-concepts = new concepts
brain-extraction-not-enabled = Academic Brain is not enabled. Please enable it in Zotero Settings → Leadero → Academic Brain.
brain-extraction-already-running = An extraction is already in progress. Please wait for it to finish or cancel it first.
brain-extraction-queue-busy = Automatic learning is currently processing. Please try again in a moment.
brain-extraction-no-agent-model = No Agent model configured. Please go to Zotero Settings → Leadero → AI Model and select a model for the "Agent" capability.
brain-extraction-error = Failed to start extraction: { $message }
brain-extraction-cancel-failed = Failed to stop extraction, please retry

# Brain extraction fail reasons (user-facing)
brain-fail-item-not-found = Item not found
brain-fail-not-paper = Not a library item ({ $type }), skipped
brain-fail-type-attachment = attachment
brain-fail-type-unknown = unknown type
brain-fail-excluded = Excluded by collection/tag filter
brain-fail-unknown-source = Unknown source type: { $type }
brain-fail-no-concepts = No concepts extracted
brain-fail-exception = Processing error: { $error }

# Brain diagnostic translations
brain-diag-prefix = Insufficient content: { $reasons }
brain-diag-separator = ,
brain-diag-no-pdf = No PDF attachment
brain-diag-metadata-fail = Metadata fetch failed
brain-diag-pdf-fail = PDF read failed
brain-diag-annotations-fail = Annotation read failed
brain-diag-notes-fail = Note read failed
brain-diag-attachments-fail = Attachment read failed
brain-diag-no-agent = No Agent model configured
brain-diag-ai-empty = AI returned empty result
brain-diag-ai-failed = AI call failed
brain-diag-ai-no-parse = AI result could not be parsed
brain-diag-no-content = No usable content

# Brain Insights browser
brain-insights-opt-browser = Concepts Browser
brain-filter-time-7d = Last 7 days
brain-filter-time-30d = Last 30 days
brain-filter-all = All Items
brain-filter-item = Filter by Item
brain-filter-collection = Filter by Collection
searchable-select-no-match = No matching items
brain-group-by-level = By Level
brain-group-by-domain = By Domain

# Brain concept detail
brain-detail-title = Concept Detail
brain-detail-keywords = Keywords
brain-detail-relations = Related Concepts
brain-detail-created = Created
brain-detail-no-relations = No related concepts found

pdf-captcha-cancelled = Download cancelled: verification was not completed
pdf-captcha-timeout = Download failed: verification timed out
pdf-captcha-not-pdf = Downloaded content is not a valid PDF (possible bot protection)

# Discovery entity types
discovery-type-researcher = Researcher
discovery-type-journal = Journal
discovery-type-technology = Technology
discovery-type-lab = Lab
discovery-type-institution = Institution
discovery-type-company = Company
discovery-type-conference = Conference
discovery-type-funding_agency = Funding Agency
discovery-type-dataset = Dataset
discovery-type-opensource_project = Open Source Project
discovery-type-key_paper = Key Paper
discovery-type-patent = Patent
discovery-type-standard = Standard
discovery-type-regulation = Regulation
discovery-type-grant = Grant

# Discovery entity extra fields
discovery-field-affiliation = Affiliation
discovery-field-h-index = h-Index
discovery-field-publisher = Publisher
discovery-field-impact-factor = Impact Factor
discovery-field-category = Category
discovery-field-parent-institution = Parent Institution
discovery-field-principal-investigator = Principal Investigator
discovery-field-country = Country
discovery-field-industry = Industry
discovery-field-location = Location
discovery-field-ccf-level = CCF Level
discovery-field-size = Size
discovery-field-format = Format
discovery-field-language = Language
discovery-field-repository-url = Repository URL
discovery-field-year = Year
discovery-field-citations = Citations
# New fields for 15-dimension expansion
discovery-field-patent-number = Patent Number
discovery-field-jurisdiction = Jurisdiction
discovery-field-assignee = Assignee
discovery-field-organization = Organization
discovery-field-version = Version
discovery-field-status = Status
discovery-field-regulatory-body = Regulatory Body
discovery-field-effective-date = Effective Date
discovery-field-deadline = Deadline
discovery-field-amount = Amount
discovery-field-program-code = Program Code

# Discovery entity tracking fields
discovery-field-orcid = ORCID iD
discovery-field-orcid-placeholder = 0000-0001-XXXX-XXXX
discovery-field-orcid-validating = Validating...
discovery-field-orcid-not-found = ORCID not found
discovery-field-orcid-invalid = Invalid ORCID format
discovery-field-openalex-author = OpenAlex Author ID
discovery-field-openalex-author-placeholder = A5023888390
discovery-field-openalex-institution = OpenAlex Institution ID
discovery-field-openalex-institution-placeholder = I40233095
discovery-field-openalex-not-found = OpenAlex ID not found
discovery-entity-tracking = External Data Source IDs

# Discovery activity types
discovery-activity-discovery = Discovery
discovery-activity-milestone = Milestone
discovery-activity-relation = Relation
discovery-activity-insight = Insight
discovery-activity-update = Update
discovery-activity-error = Error
discovery-activity-new-publication = New Publication

# Discovery relation types
discovery-relation-works_at = Works at
discovery-relation-publishes_in = Publishes in
discovery-relation-uses_technology = Uses
discovery-relation-competes_with = Competes with
discovery-relation-collaborates_with = Collaborates
discovery-relation-funded_by = Funded by
discovery-relation-developed_by = Developed by
discovery-relation-presented_at = Presented at
discovery-relation-affiliated_with = Affiliated with

discovery-in-library-short = ✓ Lib

discovery-mining-start-failed = Mining failed to start automatically. You can retry manually.
discovery-entities-load-error = Failed to load entities
discovery-delete-domain-error = Failed to delete domain

research-copy-success = Copied to clipboard
research-copy-failed = Failed to copy to clipboard
reading-sessions-one = session
reading-sessions-other = sessions
usage-tokens-label = { $count ->
  [one] token
  *[other] tokens
}
usage-calls-label = { $count ->
  [one] call
  *[other] calls
}
prefs-no-souls = -- No souls --
paper-graph-citations = { $count ->
  [one] citation
  *[other] citations
}
brain-domain-general = General
brain-dash-title = Academic Brain

leadero-brain-window =
    .title = Leadero Academic Brain

leadero-cross-domain-window =
    .title = Cross-Domain Discovery

leadero-research-window =
    .title = Leadero Deep Research
leadero-discovery-window =
    .title = Leadero Domain Following
leadero-semantic-search-window =
    .title = Leadero Semantic Search
leadero-usage-window =
    .title = Leadero Usage Statistics
leadero-pipeline-window =
    .title = Leadero Methods
leadero-chat-window =
    .title = Leadero Chat

# Window initialization failure (shown when iframe fails to init within 10s)
window-init-failed = { $name } failed to initialize.
window-init-failed-retry = Please try closing and reopening the window.

# Embedding Progress
embedding-progress-init = Preparing embeddings...
embedding-progress-done = Completed: { $count } items in { $elapsed }s
embedding-progress-eta = ETA { $eta }s

# Embedding fallback notifications
embedding-fallback-keyword = Embedding unavailable, fell back to keyword search
embedding-fallback-semantic-memory = Semantic memory retrieval unavailable, fell back to keyword matching
embedding-not-indexed = PDF content not indexed, semantic search unavailable
embedding-index-init = Preparing collection index...
embedding-index-done = Collection index complete: { $count } items

# Multi-agent tasks
multi-agent-task-list-title = Active Tasks
multi-agent-task-list-empty = No active tasks
multi-agent-task-status-pending = Pending
multi-agent-task-status-running = Running
multi-agent-task-status-failed = Failed
multi-agent-task-progress-iteration = Iteration { $current }
multi-agent-task-progress-tools = { $count } tool calls
multi-agent-task-progress-tokens = { $count } tokens
multi-agent-task-queued = Queued
multi-agent-task-done = done
multi-agent-busy-in-session = Agent is busy in this session. Please wait for the current task to finish.
multi-agent-task-cancel = Cancel task
multi-agent-task-cancel-confirm = Cancel?
multi-agent-task-cancel-yes = Yes
multi-agent-task-cancel-no = No

tracker-mode-active = Active monitoring
tracker-mode-passive = Passive (manual only)
tracker-change-type-metadata = Metadata changed
tracker-change-type-content = Content changed
tracker-change-type-release = New release
tracker-state-up-to-date = Up to date
tracker-state-n-unread = { $count ->
    [one] { $count } unread change
   *[other] { $count } unread changes
}
tracker-confirm-untrack = Stop tracking this item? Its change history will be deleted.
tracker-shortcut-select-one = Select exactly one item to track
tracker-shortcut-select-one-untrack = Select exactly one item to untrack
tracker-shortcut-select-one-check = Select exactly one item to check
tracker-shortcut-enabled = Tracking enabled (daily)
tracker-shortcut-failed = Failed to track item
tracker-shortcut-removed = Tracking removed
tracker-shortcut-remove-failed = Failed to remove tracking
tracker-shortcut-checking = Checking for changes...
tracker-shortcut-change-detected = Change detected
tracker-shortcut-no-changes = No changes detected
tracker-shortcut-stop-prompt = Stop tracking changes for this item?
tracker-shortcut-title = Item Tracker
quickaction-retraction-title = Retraction Check
quickaction-retraction-checking = Checking { $count } item(s)...
quickaction-retraction-summary = Checked: { $total } | Retracted: { $retracted } | Clean: { $clean }
quickaction-retraction-section = Retracted
quickaction-retraction-all-clean = All checked items are clean.
export-note-title = Export Note
export-note-saved = Saved as { $path }
export-note-cancelled = Cancelled
export-notes-title = Export Notes
export-notes-truncated = (truncated — use AI to export full content)
export-bibtex-title = BibTeX Export
export-bibtex-items = ({ $count } items)
export-bibtex-truncated = ... (truncated)
export-failed = Failed — { $error }

# ============================================================
# Literature Search Window
# ============================================================

leadero-literature-search-window =
    .title = Search Literature

# Tools menu

# Search
lit-search-placeholder = Enter keywords, DOI, or paper title...
lit-initial-hint = Search academic literature and import results directly into Zotero
lit-no-results = No results found. Try adjusting your query or filters.
lit-results-count = Results ({ $count })
lit-select-all = Select All
lit-clear-selection = Clear Selection
lit-import-selected = Import Selected ({ $count })
lit-imported-count = Imported { $count }
lit-imported-to-zotero = Imported { $count } article(s) to Zotero.
lit-import-failed-count = { $count } item(s) failed to import.

# Advanced filters
lit-advanced-show = Advanced Filters
lit-advanced-hide = Hide Filters
lit-year-range = Year Range
lit-filter-sources = Data Sources
lit-sort = Sort By
lit-sort-relevance = Relevance
lit-sort-published = Recent
lit-sort-cited = Most Cited
lit-max-results = Max Results
lit-filter-author = Author
lit-filter-author-placeholder = Filter by author (optional)

# Sources
lit-source-openalex = OpenAlex
lit-source-semantic-scholar = Semantic Scholar
lit-source-crossref = CrossRef
lit-source-arxiv = arXiv
lit-source-biorxiv = bioRxiv
lit-source-core = CORE
lit-source-europe-pmc = Europe PMC
lit-source-pubmed = PubMed

# Result card
lit-citations = { $count } citations
lit-tag-pdf = PDF
lit-tag-oa = OA
lit-quartile-jcr-q1 = Q1
lit-quartile-jcr-q2 = Q2
lit-quartile-jcr-q3 = Q3
lit-quartile-jcr-q4 = Q4
lit-quartile-cass-1 = CAS Q1
lit-quartile-cass-2 = CAS Q2
lit-quartile-cass-3 = CAS Q3
lit-quartile-cass-4 = CAS Q4
lit-top = Top
lit-warning = Warning
lit-if-label = IF

# Import
lit-import-btn = Import
lit-importing = Importing...
lit-imported = Imported
lit-import-success = Imported: { $title }
lit-import-no-doi = This entry has no DOI and cannot be imported
lit-import-error = Import failed: { $error }

# Batch import
lit-batch-import-confirm = Import { $count } selected articles into Zotero?
lit-batch-import-done = Batch import complete: { $count }/{ $total } succeeded
lit-batch-import-error = Batch import error: { $error }

# Abstract + translate
lit-abstract-label = Abstract
lit-translate-btn = Translate
lit-translating = Translating...
lit-translate-error = Translation failed
lit-translate-truncated = Abstract too long, translation truncated

# ============================================================
# Datasource manager tool labels (Plan 3 Task 12)
# ============================================================

# --- Query tools (read-only) ---
tool-jcr-query-name = Query JCR
tool-jcr-query-desc = Look up JCR impact factor data by ISSN, journal name, or list records by year. Read-only.
tool-cass-query-name = Query CASS
tool-cass-query-desc = Look up Chinese Academy of Sciences journal quartile by ISSN, journal name, or year. Read-only.
tool-bealls-query-name = Query Bealls List
tool-bealls-query-desc = Check whether a journal / publisher / metric is on Beall's predatory list. Read-only.
tool-warning-query-name = Query Warning List
tool-warning-query-desc = Look up the international journal warning list by journal name. Read-only.

# --- JCR write tools ---
tool-jcr-insert-name = JCR Insert
tool-jcr-insert-desc = Insert a JCR impact factor record.
tool-jcr-update-name = JCR Update
tool-jcr-update-desc = Update a JCR record by key.
tool-jcr-delete-name = JCR Delete
tool-jcr-delete-desc = Delete a JCR record by key.
tool-jcr-clear-name = JCR Clear
tool-jcr-clear-desc = Clear JCR rows (structured filters optional).
tool-jcr-export-name = JCR Export
tool-jcr-export-desc = Export JCR data as JSON/CSV.
tool-jcr-import-rows-name = JCR Import Rows
tool-jcr-import-rows-desc = Bulk insert (requires planToken or rows).
tool-jcr-dry-run-name = JCR Dry-Run
tool-jcr-dry-run-desc = Classify rows and return planToken without writing.

# --- CASS write tools ---
tool-cass-insert-name = CASS Insert
tool-cass-insert-desc = Insert a CASS quartile record.
tool-cass-update-name = CASS Update
tool-cass-update-desc = Update a CASS record by key.
tool-cass-delete-name = CASS Delete
tool-cass-delete-desc = Delete a CASS record by key.
tool-cass-clear-name = CASS Clear
tool-cass-clear-desc = Clear CASS rows (structured filters optional).
tool-cass-export-name = CASS Export
tool-cass-export-desc = Export CASS data as JSON/CSV.
tool-cass-import-rows-name = CASS Import Rows
tool-cass-import-rows-desc = Bulk insert (requires planToken or rows).
tool-cass-dry-run-name = CASS Dry-Run
tool-cass-dry-run-desc = Classify rows and return planToken without writing.

# --- Warning list write tools ---
tool-warning-insert-name = Warning Insert
tool-warning-insert-desc = Insert a warning list record.
tool-warning-update-name = Warning Update
tool-warning-update-desc = Update a warning record by key.
tool-warning-delete-name = Warning Delete
tool-warning-delete-desc = Delete a warning record by key.
tool-warning-clear-name = Warning Clear
tool-warning-clear-desc = Clear warning rows (structured filters optional).
tool-warning-export-name = Warning Export
tool-warning-export-desc = Export warning data as JSON/CSV.
tool-warning-import-rows-name = Warning Import Rows
tool-warning-import-rows-desc = Bulk insert (requires planToken or rows).
tool-warning-dry-run-name = Warning Dry-Run
tool-warning-dry-run-desc = Classify rows and return planToken without writing.

# --- Bealls write tools ---
tool-bealls-journals-insert-name = Bealls Journals Insert
tool-bealls-journals-insert-desc = Insert a predatory journal record.
tool-bealls-journals-update-name = Bealls Journals Update
tool-bealls-journals-update-desc = Update a predatory journal by key.
tool-bealls-journals-delete-name = Bealls Journals Delete
tool-bealls-journals-delete-desc = Delete a predatory journal by key.
tool-bealls-journals-clear-name = Bealls Journals Clear
tool-bealls-journals-clear-desc = Clear predatory journal rows (structured filters optional).
tool-bealls-publishers-insert-name = Bealls Publishers Insert
tool-bealls-publishers-insert-desc = Insert a predatory publisher record.
tool-bealls-publishers-update-name = Bealls Publishers Update
tool-bealls-publishers-update-desc = Update a predatory publisher by key.
tool-bealls-publishers-delete-name = Bealls Publishers Delete
tool-bealls-publishers-delete-desc = Delete a predatory publisher by key.
tool-bealls-publishers-clear-name = Bealls Publishers Clear
tool-bealls-publishers-clear-desc = Clear predatory publisher rows (structured filters optional).
tool-bealls-metrics-insert-name = Bealls Metrics Insert
tool-bealls-metrics-insert-desc = Insert a misleading metric record.
tool-bealls-metrics-update-name = Bealls Metrics Update
tool-bealls-metrics-update-desc = Update a misleading metric by key.
tool-bealls-metrics-delete-name = Bealls Metrics Delete
tool-bealls-metrics-delete-desc = Delete a misleading metric by key.
tool-bealls-metrics-clear-name = Bealls Metrics Clear
tool-bealls-metrics-clear-desc = Clear misleading metric rows (structured filters optional).
tool-bealls-clear-all-name = Bealls Clear All
tool-bealls-clear-all-desc = Clear all three Bealls tables (DANGEROUS).
tool-bealls-export-name = Bealls Export
tool-bealls-export-desc = Export Bealls data (one or all tables).
tool-bealls-dry-run-name = Bealls Dry-Run
tool-bealls-dry-run-desc = Classify rows for a specific Bealls table and return planToken.
tool-bealls-import-rows-name = Bealls Import Rows
tool-bealls-import-rows-desc = Bulk insert into Bealls tables (requires planToken or rows).

# --- Audit / restore tools ---
tool-list-audit-log-name = List Audit Log
tool-list-audit-log-desc = Query audit log entries with optional table/operation filters.
tool-restore-snapshot-name = Restore Snapshot
tool-restore-snapshot-desc = Restore rows from a prior audit snapshot by snapshotId.

brain-nav-lens = Domain Lens
brain-nav-gaps = Gaps
brain-gaps-title = Research Gaps
brain-gaps-desc = Coverage blind spots in your knowledge base — areas that are under-explored, sparse, or low-confidence. Each gap suggests a concrete next step.
brain-gaps-load-failed = Failed to analyze research gaps
brain-gaps-empty-title = No significant gaps detected
brain-gaps-empty-desc = Your knowledge base coverage looks healthy. As you add more papers, re-run this analysis to find new blind spots.
brain-gaps-disabled-title = Brain not enabled
brain-gaps-disabled-desc = Enable Brain in Settings to analyze your knowledge base for research gaps.
brain-gap-type-unprocessed = Unprocessed
brain-gap-type-sparse = Sparse relations
brain-gap-type-missing = Missing concept
brain-gap-type-confidence = Low confidence
brain-gap-type-other = Gap
brain-gap-sources = Source papers
brain-gap-open-source = Open in Zotero
brain-gaps-stat-knowledge = { $n } concepts
brain-gaps-stat-relations = { $n } relations
brain-gaps-stat-processed = { $processed } / { $total } papers processed
brain-nav-anatomy = Anatomy
brain-anatomy-title = Paper Anatomy
brain-anatomy-desc = View the structured extraction (PMR, Toulmin arguments, uncertainty signals) for each processed paper. Papers are analyzed automatically after concept extraction.
brain-anatomy-search-placeholder = Search papers...
brain-anatomy-view = View
brain-anatomy-loading = Loading anatomy data...
brain-anatomy-load-failed = Failed to load paper anatomy data
brain-anatomy-no-data = No anatomy data extracted for this paper yet.
brain-anatomy-empty = No processed papers yet
brain-anatomy-pmr = Paper Structure (PMR)
brain-anatomy-problem = Research Problem
brain-anatomy-method = Method
brain-anatomy-result = Result
brain-anatomy-limitation = Limitation
brain-anatomy-metrics = Metrics
brain-anatomy-reproducibility = Reproducibility
brain-anatomy-code = Code
brain-anatomy-data = Data
brain-anatomy-preregistered = Preregistered
brain-anatomy-metric-name = Metric
brain-anatomy-metric-value = Value
brain-anatomy-metric-ci = CI
brain-anatomy-metric-significance = Significance
brain-anatomy-arguments = Toulmin Arguments
brain-anatomy-uncertainty = Uncertainty Signals
brain-anatomy-no-arguments = No Toulmin arguments extracted.
brain-anatomy-no-uncertainty = No uncertainty signals for this claim.
brain-anatomy-datum = Evidence (Datum)
brain-anatomy-warrant = Warrant
brain-anatomy-backing = Backing
brain-anatomy-qualifier = Qualifier
brain-anatomy-rebuttal = Rebuttal
brain-anatomy-section = Section
lens-tab-title = Domain Perspective
lens-inquiry-question = Research Question
lens-inquiry-create = New Inquiry
lens-inquiry-create-failed = Failed to create inquiry
lens-inquiry-scope = Data Sources
lens-inquiry-status-pending = Pending
lens-inquiry-status-running = Running
lens-inquiry-status-done = Completed
lens-inquiry-status-failed = Failed
lens-inquiry-status-stale = Data Updated — Recompute Recommended
lens-tab-consensus = Consensus
lens-tab-contradictions = Contradictions
lens-tab-open = Open Questions
lens-tab-cross = Cross-Domain
lens-empty-no-inquiry = Select or create an inquiry to begin.
lens-coming-soon = This feature is under development and will be available soon.
lens-contradiction-direct = Direct Conflict
lens-contradiction-medium = Weak Conflict
lens-contradiction-cross-domain = Cross-Domain Conflict
lens-contradiction-sources = Sources
lens-contradiction-open-source = Open in library
lens-contradiction-resolved = Resolved
lens-action-recompute = Recompute
lens-action-export-note = Export as Note
lens-action-delete = Delete Inquiry
lens-source-pasted = Pasted Text
lens-source-imported = Imported File
lens-source-add = Add External Source


lens-error-load-failed = Load failed
lens-empty-no-contradictions = No contradictions found for this inquiry.
lens-contradiction-latent = Latent Conflict

# CrossDomain Pane
cd-title = Cross-Domain Discovery
cd-new-session = New Session
cd-no-sessions = No sessions yet
cd-session-delete-confirm = Are you sure you want to delete this session?
cd-you = You
cd-compatible = Compatible
cd-incompatible = Incompatible

# ProblemInputView
cd-problem-title = Describe Your Technical Problem
cd-problem-hint = Describe the technical problem you're facing in natural language. AI will analyze its structural features and find isomorphic solutions from other domains.
cd-problem-placeholder = e.g., I need to detect anomalous change points in time series data, but the data has high noise and varying change magnitudes...
cd-domain-label = Domain (optional)
cd-domain-placeholder = e.g., Bioinformatics, Financial Engineering...
cd-constraints-label = Constraints (optional, one per line)
cd-constraints-placeholder = e.g.,
Requires real-time processing
Data size under 100MB
Accuracy over speed
cd-goal-label = Goal (optional)
cd-goal-placeholder = e.g., Find a solution 20% more accurate than existing methods
cd-submit-btn = Start Analysis

# AnalysisReportView
cd-section-problem-structure = Problem Structure
cd-section-candidates = Cross-Domain Candidates ({ $count })
cd-section-reasoning-chain = Reasoning Chain
cd-structure-type = Structure Type: { $type }
cd-isomorphism-score = Isomorphism: { $score }
cd-migration-score = Feasibility: { $score }/5
cd-risks = Risks
cd-references = References
cd-save-entity = Save as Entity
cd-saved = Saved

# DiscussionView
cd-discussion-title = Discussion
cd-discussion-placeholder = Continue asking about the analysis results...
cd-discussion-send = Send

# Progress
cd-progress-abstraction = Analyzing problem structure...
cd-progress-matching = Searching cross-domain isomorphic solutions...
cd-progress-assessment = Evaluating migration feasibility...
cd-progress-report = Generating analysis report...

leadero-hub-window =
    .title = Leadero Hub
hub-title = Hub
hub-brand-sub = Hub
hub-topbar-search-placeholder = Search across library…
hub-palette-aria-label = Command palette
hub-palette-placeholder = Search or jump to…
hub-palette-empty = No matching command
hub-palette-navigate = Navigate
hub-palette-select = Select
hub-palette-shortcut-hint = ⌘K
hub-nav-mode-review = Review
hub-nav-mode-discover = Discover
hub-nav-mode-work = Work
hub-nav-settings = Settings
hub-tab-home = Home
hub-home-welcome = Your library, organized.
hub-home-welcome-sub = Pick a workspace below to begin, or use the search bar above.
hub-home-empty-title = Your library is empty
hub-home-empty-desc = Import some papers into Zotero, then come back to see your knowledge graph, concepts, and research insights here.
hub-home-quick-actions = Quick actions
hub-home-assistants = Writing & analysis
hub-assistant-synthesis = Synthesize connections
hub-assistant-synthesis-desc = Find cross-paper relationships and thematic patterns
hub-assistant-synthesis-prompt = Help me identify connections and shared themes across the papers in my library.
hub-assistant-rebuttal = Rebuttal strategist
hub-assistant-rebuttal-desc = Find literature to support or counter reviewer points
hub-assistant-rebuttal-prompt = A reviewer raised concerns about my methodology. Help me find literature to support or address their points.
hub-assistant-writing = Writing coach
hub-assistant-writing-desc = Draft Introduction / Related Work from your findings
hub-assistant-writing-prompt = Help me draft an Introduction or Related Work section based on the research in my library.
hub-assistant-launch-failed = Failed to open the assistant
hub-home-stats-title = Library overview
hub-home-stat-papers = Papers
hub-home-insight-new-concepts = New concepts this week
hub-home-stat-concepts = Concepts
hub-home-stat-runs = Active research
hub-home-stat-domains = Tracked domains
hub-home-focus-title = Today's focus
hub-home-focus-stale = Domains overdue for mining
hub-home-focus-runs = Research runs in progress
hub-home-focus-concepts = New concepts this week
hub-home-load-error = Failed to load home stats.
hub-tab-graph = Graph
hub-tab-search = Search
hub-tab-research = Research
hub-tab-following = Following
hub-tab-workspace = Workspace
dashboard-title = Visualization
dashboard-empty-hint = When the AI uses tools (search, concept extraction, summarization), relevant visualizations will appear here.
dashboard-no-data = No data to display.
dashboard-pin-tooltip = Pin dashboard
dashboard-unpin-tooltip = Unpin dashboard
dashboard-hide-tooltip = Hide dashboard
dashboard-expand-tooltip = Show dashboard
dashboard-open-in-library = Open in library
dashboard-gap-coverage = { $knowledge } concepts · { $relations } relations · { $processed }/{ $total } papers processed
dashboard-type-concept-graph = Concept Network
dashboard-type-search-results = Search Results
dashboard-type-paper-card = Paper Details
dashboard-type-gap-list = Knowledge Gaps
hub-following-domains = Domains
hub-following-tracking = Item Tracking
hub-following-toggle-on-done = Now following this domain
hub-following-toggle-off-done = Stopped following this domain
hub-following-empty = No domains being followed yet
hub-following-empty-desc = Add a domain from a graph node, or via "Add to Following" on a completed research run
hub-following-empty-cta = Go to Graph
hub-following-section-relation = Followed domains will automatically track related papers and entities
hub-following-last-mined = Last mined
hub-following-run-ago = Last run { $days }d ago
hub-following-stale = Overdue
hub-following-health-ok = Healthy
hub-following-entities = entities
hub-following-toggle-on = Start Following
hub-following-toggle-off = Pause Following
hub-following-toggle-error = Failed to toggle follow. Please retry.
hub-following-load-error = Failed to load domains.
hub-following-status-active = Following
hub-following-status-inactive = Not Following
hub-graph-info-related-nodes = Related Nodes
hub-graph-info-recent-nodes = Recent Nodes
hub-graph-info-no-related = No related nodes
hub-graph-info-no-recent = No nodes yet
hub-graph-info-close = Close
hub-flow-more = More actions
hub-tab-automation = Automation
hub-tab-stats = Stats
hub-tab-brain = Knowledge
hub-tab-settings = Settings
hub-sidebar-collapse = Collapse
hub-sidebar-expand = Expand
hub-search-mode-literature = Literature
hub-search-mode-journal = Journal
hub-placeholder-pending = { $name } — to be integrated in later phases
hub-sidebar-topic = Topics
hub-sidebar-task = Research Tasks
hub-ctx-pill = Current object:
hub-graph-scope-time = Time range
hub-graph-scope-time-7d = 7d
hub-graph-scope-time-30d = 30d
hub-graph-scope-time-90d = 90d
hub-graph-scope-time-1y = 1y
hub-graph-scope-time-all = All
hub-graph-scope-maxnodes = Node limit
hub-graph-scope-advanced = Advanced
hub-graph-scope-reset = Reset
hub-graph-scope-itemtypes = Item type
hub-graph-scope-itemtype-journalArticle = Journal Article
hub-graph-scope-itemtype-conferencePaper = Conference Paper
hub-graph-scope-itemtype-preprint = Preprint
hub-graph-scope-itemtype-thesis = Thesis
hub-graph-scope-collections = Collections
hub-graph-scope-collections-ph = Select collections…
hub-graph-scope-tags = Tags
hub-graph-scope-tags-ph = Select tags…
hub-graph-scope-domains = Domains
hub-graph-layer-concept = Concept
hub-graph-layer-paper = Citation
hub-graph-layer-cross = Cross-domain
hub-graph-layer-load-failed = { $layer } layer failed to load
hub-graph-layer-keep-one = At least one layer must remain active
hub-graph-layers = Graph layers
hub-graph-legend-title = Legend
graph-edge-extends = Extends
graph-edge-uses = Uses
graph-edge-contradicts = Contradicts
graph-edge-prerequisite = Prerequisite
graph-edge-alternative-to = Alternative To
graph-edge-related-to = Related To
graph-edge-cites = Cites
graph-edge-cited-by = Cited By
graph-edge-similar = Similar
graph-edge-related = Related
hub-graph-zoom-in = Zoom in
hub-graph-zoom-out = Zoom out
hub-graph-zoom-reset = Reset zoom
hub-graph-loading = Loading graph...
hub-graph-empty = No graph data
hub-graph-empty-desc = Concepts and citation links will appear here automatically after analyzing papers
hub-graph-empty-cta = Go to Brain to extract knowledge
hub-graph-detail-pending = Select a node to view details
hub-graph-detail-confidence = Confidence
hub-graph-filter-title = Filter Graph
hub-graph-filter-group-scope = Data Range
hub-graph-filter-group-filter = Display Filter
hub-graph-filter-knowledge-type = Knowledge Type
hub-graph-filter-level = Level
hub-graph-filter-entity-type = Entity Type
hub-graph-filter-publication-year = Publication Year
hub-graph-filter-year-from = From year
hub-graph-filter-year-to = To year
hub-graph-filter-year-5y = 5y
hub-graph-filter-year-10y = 10y
hub-graph-filter-year-all = All
hub-graph-filter-keyword = Keyword
hub-graph-filter-keyword-placeholder = Search label...
hub-graph-filter-edge-type = Edge Type
hub-graph-filter-domains = Domains
hub-graph-filter-min-confidence = Min Confidence
hub-graph-filter-min-confidence-off = Off
hub-graph-filter-read-status = Read Status
hub-graph-filter-read-status-unread = Unread
hub-graph-filter-read-status-reading = Reading
hub-graph-filter-read-status-read = Read
hub-graph-filter-annotations = Annotations
hub-graph-filter-annotations-only = Only show annotated
hub-graph-filter-reset = Reset All
hub-graph-filter-count = { $shown } / { $total } nodes shown
hub-graph-filter-kt-method = Method
hub-graph-filter-kt-theory = Theory
hub-graph-filter-kt-fact = Fact
hub-graph-filter-kt-metric = Metric
hub-graph-filter-kt-problem = Problem
hub-graph-filter-kt-tool = Tool
hub-graph-filter-level-l1 = L1 · Instance
hub-graph-filter-level-l2 = L2 · Concept
hub-graph-filter-level-l3 = L3 · Pattern
hub-graph-filter-level-l4 = L4 · Paradigm
hub-graph-filter-level-l5 = L5 · Meta-Paradigm
hub-flow-copy = Copy
hub-flow-related-papers = Related papers
hub-flow-cross-entities = Cross-domain entities
hub-flow-open-in-research = Open in Research
hub-flow-add-tracking = Add to Discovery
hub-flow-start-chat = Start chat
hub-flow-start-chat-prompt = I'd like to discuss "{ $topic }" — what are the key ideas and recent developments?
hub-flow-add-tracking-done = Added to Discovery
hub-flow-failed = Operation failed
hub-research-method-research = Deep Research
hub-research-method-scan = Literature Scan
hub-research-method-cite = Citation Trace
hub-research-method-gap = Gap Analysis
hub-research-method-research-desc = Multi-phase deep investigation with semantic progress
hub-research-method-scan-desc = Batch extract & relate papers
hub-research-method-cite-desc = Trace citation chains from seeds
hub-research-method-gap-desc = Identify research gaps via cross-analysis
hub-research-method-p3b = (P3b)
hub-research-method-coming-soon = Coming soon
hub-research-method-upcoming = Upcoming
error-hub-render = Failed to render Hub
tools-open-hub = Open Hub

# PaperGraph standalone window (PaperGraphWindow/DetailPanel/RelatedPanel)
pg-building = Building citation graph...
pg-detail-empty-hint = Click a graph node or left item to view details
pg-detail-authors = Authors
pg-detail-year = Year
pg-detail-journal = Journal
pg-detail-citations-label = Cited
pg-detail-citations-value = { $count } times
pg-detail-open-in-zotero = Open in Zotero
pg-detail-link = Link
pg-edge-cites = Cites
pg-edge-cited-by = Cited by
pg-edge-similar = Similar
pg-related-title = Related Papers
pg-related-count-selected = { $title } — { $count } related
pg-related-count-overview = { $papers } papers · { $relations } relations
pg-related-no-direct = No direct relations
pg-related-item-meta = { $year } · { $count } citations

# === Hub Settings (Phase 1) ===
# Section titles in SettingsPane. Field-level labels reuse pref-* keys from preferences.ftl.
hub-settings-section-apikeys = API Keys
hub-settings-section-ai-models = AI Models
hub-settings-section-global = Global Parameters
hub-settings-section-providers = Providers
hub-settings-section-models = Models
hub-settings-section-features = Feature → Model Mapping
hub-settings-tab-apikeys = API Keys
hub-settings-tab-ai-models = AI Models
hub-settings-copilot-oauth-hint = OAuth login requires the Zotero preferences panel (Phase 3 will bring it to Hub).
hub-settings-no-models = No models configured yet. Add one in the Zotero preferences panel for now.
hub-settings-no-providers = No providers configured.
hub-settings-oauth-connected = OAuth connected
hub-settings-oauth-disconnected = OAuth not connected
hub-settings-oauth-login = Login with OAuth
hub-settings-oauth-logout = Logout
hub-settings-oauth-logging-in = Logging in...
hub-settings-oauth-checking = Checking…
hub-settings-oauth-logout-confirm = Sign out of { $name }?
hub-settings-bad-ascii = Value contains non-ASCII characters which will cause HTTP errors.
hub-settings-delete-confirm = Delete { $name }? This cannot be undone.
hub-settings-removed = Removed.

# === Hub Settings redesign (R1+) ===
hub-settings-nav-section-config = Configuration
hub-settings-nav-assistant = Conversation & Assistant
hub-settings-nav-tools = Tools & Extensions
hub-settings-nav-security-backup = Security & Backup
hub-settings-nav-interface = Interface & System
hub-settings-desc-chat = Configure chat memory, context window, and conversation export.
hub-settings-desc-translation = Set translation language pairs, models, and behavior.
hub-settings-desc-research = Configure literature search providers and result limits.
hub-settings-desc-advanced-pdf = Fine-tune PDF text extraction, OCR, and parsing.
hub-settings-desc-advanced = Debug logging, experimental features, and low-level options.
hub-settings-desc-item-columns = Choose which metadata columns appear in the library.
hub-settings-desc-custom-pdf-sources = Define custom PDF download sources and URL rewrite rules.
hub-settings-desc-scihub = Configure Sci-Hub mirror URLs for full-text PDF retrieval.
hub-settings-desc-pdf-download = Control auto-download, naming rules, and fetch behavior.
hub-settings-desc-discovery = Manage domain and journal blacklists and auto-discovery settings.
hub-settings-desc-auto-analysis = Automatically extract metadata and concepts from imports.
hub-settings-desc-brain = Configure knowledge brain triggers, sources, and abstraction levels.
hub-settings-desc-tools = Enable, disable, and reload built-in tools.
hub-settings-desc-shortcuts = View and rebind keyboard shortcuts for all commands.
hub-settings-desc-security = Code execution sandbox, tool approval bypass, and whitelist.
hub-settings-desc-backup = Cloud backup and restore via WebDAV.
hub-settings-desc-mcp = Manage Model Context Protocol server connections.
hub-settings-desc-about = Version, credits, and links.
hub-settings-search-placeholder = Search settings…
hub-settings-search-no-results = No settings match "{ $query }"
hub-settings-search-count = { $count } section(s) matched
hub-settings-group-configured = { $configured }/{ $total } configured
hub-settings-saved = Saved
hub-settings-save-failed = Save failed
hub-settings-refresh = Refresh
hub-settings-soul-active = Active
hub-settings-no-tools = No tools available
hub-settings-no-templates = No templates loaded
hub-settings-no-souls = No souls available
hub-settings-backup-success = Backup successful ({ $tables } tables)
hub-settings-backup-restored = Backup restored
hub-settings-backup-deleted = Backup deleted
hub-settings-institutional-logout-confirm = Are you sure you want to log out from this institutional access?
hub-settings-shortcuts-reset-title = Reset All Shortcuts
hub-settings-shortcuts-reset-message = This will clear all custom shortcuts.
hub-settings-model-not-downloaded = not downloaded
hub-settings-model-local = Local
hub-settings-model-unverified-suffix = (unverified for this feature)
hub-settings-key-mask-placeholder = Add key…
hub-settings-key-empty = Not configured
hub-settings-key-show = Show
hub-settings-key-hide = Hide
hub-settings-key-copy = Copy
hub-settings-key-clear = Clear
hub-settings-model-detail-back = Back to models
hub-settings-provider-api-key = API Key
hub-settings-provider-models-count = { $count } models
hub-settings-provider-base-url = Base URL
hub-settings-agent-create = New Agent
hub-settings-agent-new-default-name = New Agent { $id }
hub-settings-agent-description = Description
hub-settings-agent-default = Default agent
hub-settings-agent-tools = Allowed tools (comma separated)
hub-settings-feature-default-model = Default { $feature } model

# === Hub Settings Part A bug fixes ===
hub-settings-delete = Delete
hub-settings-reset-to-default = Reset to default
hub-settings-need-restart = Requires Zotero restart to take effect.
pref-model-display-name-label = Display name
pref-model-supports-vision-label = Supports vision input

# === Hub Settings Part B1: section titles ===
hub-settings-section-chat = Chat
hub-settings-section-translation = Translation
hub-settings-section-research = Research
hub-settings-section-agent = Agent
hub-settings-section-advanced-pdf = Advanced PDF Analysis
hub-settings-section-advanced = Advanced
hub-settings-section-item-columns = Item List Columns
hub-settings-section-custom-pdf-sources = Custom PDF Sources
hub-settings-section-scihub = Sci-Hub
hub-settings-section-pdf-download = PDF Download
hub-settings-section-discovery = Discovery
hub-settings-tab-chat = Chat
hub-settings-tab-pdf = PDF Processing
hub-settings-tab-pdf-download = PDF Download
hub-settings-tab-system = System
hub-settings-section-institutional = Institutional Access
hub-settings-section-blacklist = Blacklist
hub-settings-section-soul = Active Soul
hub-settings-cleared = History cleared.
hub-settings-exported = Exported to { $path }.
hub-settings-export-cancelled = Export cancelled.
hub-settings-instutional-status-in = Logged in
hub-settings-instutional-status-out = Not logged in
hub-settings-instutional-login-failed = Login failed: { $reason }

# === Hub Settings Part B2: section titles + missing keys ===
hub-settings-section-opendataloader-pdf = OpenDataLoader PDF Parser
hub-settings-section-auto-analysis = Auto Analysis
hub-settings-section-auto-scan = Auto Scan
hub-settings-section-auto-actions = Auto Actions
hub-settings-section-brain = Brain
hub-settings-section-cron = Cron
hub-settings-section-custom-trackers = Custom Trackers
custom-trackers-desc = Track changes on any webpage by URL. You only provide the URL, an optional CSS selector to scope the watched region, and a check frequency — no code. Changes are detected via content hashing.
custom-trackers-field-name = Name
custom-trackers-field-name-ph = e.g. NeurIPS 2026 Deadlines
custom-trackers-field-url = URL
custom-trackers-field-selector = CSS Selector (optional)
custom-trackers-field-schedule = Frequency
custom-trackers-add = Add Tracker
custom-trackers-list-title = Tracked Sources
custom-trackers-refresh = Refresh
custom-trackers-loading = Loading…
custom-trackers-empty = No custom trackers yet. Add one above.
custom-trackers-delete = Delete tracker
tracker-schedule-hourly = Hourly
tracker-schedule-daily = Daily
tracker-schedule-weekly = Weekly
tracker-schedule-monthly = Monthly
tracker-edit-title = Edit Tracker
tracker-edit-success = Tracker updated
tracker-edit-failed = Failed to update tracker
tracker-toggle-on = Enable tracking
tracker-toggle-off = Disable tracking
tracking-events-load-more = Load more
tracking-events-filter-all = All
tracking-events-filter-unread = Unread
tracking-events-filter-read = Read
tracker-state-active = Active
tracker-state-error = Error
tracker-state-idle = Idle
tracker-create-validation = Name and URL are required.
tracker-create-url-invalid = URL must start with http:// or https://
tracker-create-success = Tracker added.
tracker-create-failed = Failed to create tracker.
tracker-load-failed = Failed to load trackers.
tracker-confirm-delete = Delete tracker "{ $name }"? This removes it and its event history.
tracker-deleted = Tracker deleted.
tracker-delete-failed = Failed to delete tracker.
hub-settings-section-hooks = Hooks
hub-settings-section-prompt-templates = Prompt Templates
hub-settings-section-tools = Tools
hub-settings-tab-automation = Automation
pref-prompt-dir = Select directory…
pref-prompt-templates-title = Prompt Templates
pref-tools-title = Tools

# === Hub Settings Part B3: shortcuts/security/backup ===
hub-settings-section-shortcuts = Shortcuts
hub-settings-section-security = Security
hub-settings-section-backup = WebDAV Backup
hub-settings-shortcut-not-set = Not set
hub-settings-shortcut-edit = Edit
hub-settings-shortcut-capture-prompt = Press a key combination…
hub-settings-shortcut-capture-hint = Some combos (Ctrl+W, Ctrl+N) are intercepted by the browser and cannot be captured.
hub-settings-shortcut-cancel = Cancel
hub-settings-tab-security-shortcuts = Security & Shortcuts
hub-settings-tab-security = Security
hub-settings-tab-shortcuts-backup = Shortcuts & Backup

# === Hub Settings B4 ===
hub-settings-section-about = About

# === Verification chips (inline verifier markers, A2) ===
verification-tag-invalid = Invalid citation
verification-tag-invalid-tooltip = The cited item does not exist in your Zotero library.
verification-tag-unread = Unread source
verification-tag-unread-tooltip = This source was never retrieved in the session, so the claim was not checked against it.
verification-tag-unverified = Unverified claim
verification-tag-unverified-tooltip = This claim could not be traced back to the cited source text.
verification-tag-polarity = Polarity mismatch
verification-tag-polarity-tooltip = This claim cites the correct source but may invert its meaning (e.g. “increases” vs “decreases”). Verify the direction carefully.

# === Verification panel (A3) ===
verification-panel-title = Verification
verification-panel-clean = all layers passed
verification-panel-clean-tooltip = All layers that ran passed. Does not guarantee accuracy — semantic inversions and selective citations may still exist.
verification-panel-partial = { $ran }/{ $total } layers checked
verification-panel-flagged = { $count } flagged
verification-panel-notrun = not run
verification-layer-citation = Citations
verification-layer-claim = Claims
verification-layer-metadata = Metadata
verification-status-skipped = not run
verification-citation-stat = { $valid }/{ $total } citations valid
verification-claim-stat = { $verified }/{ $total } claims verified
verification-claim-semantic = semantic
verification-metadata-clean = matches library records
verification-metadata-flagged = { $count } mismatches
verification-degraded-title = Degradations
verification-mismatch-title = Metadata mismatches
verification-mismatch-line = { $field }: AI said "{ $ai }" · Zotero has "{ $actual }"
verification-mismatch-more = + { $count } more…

# === (Author, Year) citation click (A1) ===
citation-author-year-none = No matching item found in your library
citation-author-year-error = Citation lookup failed

hub-mcp-add = Add server
hub-mcp-empty = No MCP servers configured. Leadero connects to external, already-running servers (HTTP/SSE).
hub-mcp-name-placeholder = Display name
hub-mcp-name-required = Name is required
hub-mcp-url-required = URL is required
hub-mcp-url-invalid = URL must be a valid http(s) address
hub-mcp-parse-error = The stored server list is malformed JSON and cannot be edited — fix or clear it below after reviewing.

hub-readiness-title = Finish setting up
hub-readiness-sub = A few features need configuration before they can run. Each item links to the right settings page.
hub-readiness-missing-count = { $count } step(s) missing
hub-readiness-fix = Fix
hub-readiness-feature-chat = Chat
hub-readiness-feature-agent = Agent mode
hub-readiness-feature-translation = Translation
hub-readiness-feature-research = Deep Research
hub-readiness-feature-brain = Academic Brain
hub-readiness-feature-embedding = Semantic index (embedding)
hub-readiness-feature-pdf-parse = PDF parsing backend

hub-wizard-title = Quick start
hub-wizard-sub = One provider, one key, one model — chat and agent mode are configured together.
hub-wizard-provider = Provider
hub-wizard-key = API key
hub-wizard-test = Test connection
hub-wizard-testing = Testing…
hub-wizard-test-ok = Connection OK
hub-wizard-test-fail = Connection failed
hub-wizard-key-required = Paste your API key first
hub-wizard-model = Model
hub-wizard-model-select = Select a model…
hub-wizard-model-required = Pick or type a model id
hub-wizard-finish = Finish setup
hub-wizard-finishing = Saving…
hub-wizard-done = Ready — chat and agent are configured
hub-wizard-hint = You can add more providers and models later below.

readiness-reason-assign-model = No model assigned to this feature yet
readiness-reason-stale-model = The assigned model no longer resolves (provider or model was removed)
readiness-reason-provider-key = Provider API key is missing
readiness-reason-engine-key = Translation engine API key is missing
readiness-reason-engine-url = Custom translation endpoint URL is missing
readiness-reason-brain-token = Token-cost warning not acknowledged yet
readiness-reason-brain-enabled = Academic Brain is not enabled
readiness-reason-mineru-token = MinerU cloud API token is missing

hub-settings-nav-models = AI Models
hub-settings-nav-features = Features
hub-settings-nav-extensions = Extensions
hub-settings-nav-data-security = Data & Security

hub-api-used-by = Used by: 

hub-tools-gate-codeExec = Needs code execution enabled (Security)
hub-tools-gate-brain = Needs Academic Brain enabled
hub-tools-gate-vision = Needs a vision model assigned
hub-tools-gate-translation = Needs translation enabled + engine ready
hub-tools-gate-reader = Reader context only (PDF open in reader)

hub-custom-pdf-add = Add source
hub-custom-pdf-empty = No custom PDF sources yet. Each source is a URL template containing a {doi} placeholder.
hub-custom-pdf-name-placeholder = Source name
hub-custom-pdf-name-required = Name is required
hub-custom-pdf-template-placeholder = https://example.org/pdf/{doi}
hub-custom-pdf-template-required = URL template is required
hub-custom-pdf-template-invalid = Template must contain the {doi} placeholder and be a valid http(s) URL
hub-custom-pdf-parse-error = The stored source list is malformed JSON and cannot be edited — fix or clear it after reviewing.
pdf-find-diag-header = PDF lookup failed — sources attempted and why:
pdf-find-diag-line = { $source }: { $reason }
embedding-not-configured-error = Semantic index is not configured: assign a model under Settings → AI Models → Embedding (API mode), or switch to local mode.
hub-model-unverified = Unverified for this feature
hub-wizard-oauth-login = Sign in
hub-wizard-oauth-logged-in = Signed in
hub-wizard-oauth-hint = This provider uses OAuth device authorization — no API key needed.
hub-translation-model = Translation model
hub-translation-model-none = Not assigned — required for the AI engine
hub-translation-model-hint = The AI engine translates through this model; manage all assignments on the AI Models page.

chat-citation-nav-no-pdf = This item has no PDF attachment to open.
chat-citation-nav-not-found = Item not found (the library may not be synced to this device yet).
ui-combobox-no-match = No matches
chat-input-truncated = Input truncated to { $limit } characters

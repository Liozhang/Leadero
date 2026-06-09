<p align="center">
  <img src="addon/content/icons/icon.svg" width="96" alt="Leadero" />
  &nbsp;+&nbsp;
  <img src="addon/content/icons/zotero-z.svg" width="64" alt="Zotero" />
</p>

<h1 align="center">Leadero</h1>

<p align="center">
  <strong>Leading open academic agent for Zotero</strong><br>
  <em>Instead of reinventing the wheel, let's make it better together.</em>
</p>

<p align="center">
  <a href="https://www.zotero.org/"><img src="https://img.shields.io/badge/Zotero-8.x-blue" alt="Zotero" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--blue.svg" alt="License" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.8-blue" alt="TypeScript" /></a>
</p>

<p align="center">
  <a href="README-zh.md">中文版本</a>
</p>

A lightweight AI Agent plugin that brings intelligent conversations, the Soul personality system, and 160+ built-in tools to Zotero 8.

## ✨ Features

### 🤖 AI Agent Core
- **ReAct Loop**: Think → Act → Observe intelligent reasoning
- **Tool Calling**: Zotero data queries, note creation, annotation extraction, and more
- **Multi-Provider**: Anthropic, OpenAI, Google, plus any OpenAI-compatible API (DeepSeek, GLM, Ollama, etc.)

### 🎭 Soul System
- **Preset Personalities (13)**: Default, Academic, Creative, Digest Agent, Reader Copilot, Synthesis Agent, User Memory, Lab Senior, Peer Reviewer, Writing Coach, Devil's Advocate, Methodology Consultant, Rebuttal Strategist
- **Custom Souls**: Defined via Markdown with YAML frontmatter configuration
- **Isolated Memory**: Each Soul has independent long-term memory and conversation history
- **Dynamic Switching**: Seamlessly switch personalities while maintaining context continuity

### 🛠️ Skill System
- **TypeScript-Defined**: Skills defined as TypeScript files for easy extension and maintenance
- **Built-in Skills (163)**: Comprehensive coverage of literature management workflows
  - **Search** (11): search-library, search-online-papers, search-web, deep-search, search-annotations, get-item, check-missing-pdfs, trace-citation-chain, rank-items-by-relevance, discover-related-papers, generate-research-suggestions
  - **Read** (11): get-item, get-annotations, get-pdf-text, parse-pdf-to-markdown, get-note-sections, extract-paper-images, extract-paper-keywords, extract-paper-references, list-item-notes, get-reading-progress, update-reading-status
  - **Write** (13): create-note, update-note, delete-note, append-to-note, replace-in-note, insert-at-heading, import-article, download-and-attach-pdf, download-pdf-from-url, attach-web-snapshot, update-item-field, delete-item, link-citations
  - **Analysis** (21): summarize-paper, analyze-domain-trends, suggest-tags, score-paper, suggest-citations, check-citations, recommend-papers, recommend-journals, analyze-paper-figures, qa-paper-fulltext, build-relationship-graph, list-citing-papers, recommend-reading-list, parse-paper-structure, analyze-pdf-structure, extract-pdf-tables, get-pdf-body-text, analyze-journal-fit, format-review, list-format-templates, analyze-image-deep
  - **Synthesis** (6): draft-review, find-research-gaps, qa-cross-papers, cluster-annotations, cross-analyze-papers, synthesize-notes
  - **Annotations** (12): create-annotation, update-annotation, delete-annotation, sync-annotation-tags, export-annotations-plain, export-annotations-grouped, export-annotations-structured, export-annotated-images, detect-external-annotations, auto-annotate-sections, summarize-highlights, batch-annotate-comments
  - **Collections** (7): create-collection, add-to-collection, list-collections, remove-from-collection, move-to-collection, delete-collection, modify-tags
  - **Batch** (8): batch-update-item-fields, batch-replace-field, batch-format-creators, batch-normalize-metadata, batch-validate-attachments, batch-rename-attachments, batch-move-attachments, batch-merge-duplicates
  - **Export** (6): export-notes, export-docx, export-formatted-docx, format-citation, generate-bibliography, export-bibtex
  - **Maintenance** (10): find-duplicates, merge-duplicates, merge-duplicate-sets, check-retraction, scan-retractions, diagnose-tools, analyze-tags, merge-tags, get-library-stats, library-health-report
  - **Memory** (16): record-profile-dimension, extract-user-profile, remember-fact, get-user-memory, search-user-memory, forget-fact, clear-user-profile, save-rule, delete-rule, get-recent-summaries, get-skill-stats, get-failure-patterns, diagnose-tool-health, get-experience-insights, record-knowledge, query-knowledge
  - **Brain** (9): brain-extract-concepts, brain-search-concepts, brain-get-network, brain-extract-from-conversation, brain-explain-concept, brain-forget-concept, brain-find-gaps, brain-generate-digest, brain-cleanup-data
  - **Tasks** (6): task-create, task-list, task-get, task-update, task-delete, task-stats
  - **Feeds** (6): rss-subscribe, rss-list-feeds, rss-update-feed, rss-list-items, discover-rss-feeds, rss-score-relevance
  - **Cron** (5): cron-list, cron-create, cron-update, cron-delete, cron-run
  - **Chat History** (7): chat-list-sessions, chat-get-session, chat-get-messages, chat-search-sessions, chat-search-messages, chat-search-exchange, chat-get-stats
  - **Reader** (5): explain-text, summarize-section, read-clipboard, translate-text, execute-code
  - **Skills** (4): get-skill, create-skill, update-skill, delete-skill

### 📚 Memory System
- **Dual-Layer Architecture**:
  - **Facts (Long-term)**: User preferences, key decisions, project information, with drift detection and auto-expiry
  - **History (Short-term)**: Conversation logs with AI-generated session summaries
- **Per-Soul Isolation**: Memories are fully isolated between different personalities
- **Persistent Storage**: Reliable storage backed by Zotero.DB

### 🔌 MCP Client
- **Connect External Tools**: Connect to MCP servers (stdio, SSE, HTTP) to bring their tools into Leadero
- **Tool Bridge**: MCP tools appear alongside built-in skills in the agent tool list
- **Relay Support**: Connect to remote MCP servers via relay

---

## 🚀 Quick Start

### Installation

1. **Download the plugin**
   ```bash
   git clone https://github.com/Liozhang/leadero.git
   cd leadero
   npm install
   npm run build
   ```

2. **Install in Zotero 8**
   - Drag `.scaffold/build/leadero.xpi` into the Zotero window
   - Or: Zotero → Tools → Add-ons → Install Add-on from File

3. **Configure AI Provider**
   - Open Zotero → Edit → Preferences → Leadero
   - Configure your AI provider (Anthropic, OpenAI, Google, or custom OpenAI-compatible API)
   - Set API Key, Base URL, and model

4. **Custom Providers**
   - Add custom provider entries in the `ai.customProviders` JSON configuration
   - Each custom provider includes: `id`, `name`, `baseUrl`, `apiKey`, `defaultModel`
   - Supports any OpenAI-compatible API (DeepSeek, GLM, Ollama, LM Studio, etc.)

### Using the Chat Panel

1. Select any library item
2. Find "Leadero Chat" in the right ItemPane
3. Type your message and send
4. AI responds based on Soul personality and Memory

### Using the Context Menu

1. Right-click a library item
2. Select the Leadero submenu:
   - **Ask Leadero** — Open chat panel to ask about this item
   - **Summarize this item** — AI-generated summary
   - **Generate notes** — AI creates reading notes
   - **Find related items** — Find related literature

---

## ⚙️ Configuration

### AI Provider Settings

Open Zotero → Edit → Preferences → Leadero tab:

1. **Select AI provider**: Anthropic (Claude), OpenAI, Google (Gemini), or Custom (OpenAI-compatible)
2. **Configure Provider**: Set API Key, Base URL, model, and other parameters
3. **Custom Providers**: Add any OpenAI-compatible API via JSON configuration

### Custom AI Providers

To add unlisted AI services (DeepSeek, GLM, Ollama, Together AI, etc.), use the `ai.customProviders` JSON configuration:

```json
[
  {
    "id": "my-provider",
    "name": "My Custom Provider",
    "baseUrl": "https://api.example.com/v1",
    "apiKey": "your-api-key",
    "defaultModel": "model-name",
    "enabled": true
  }
]
```

Once added, custom providers appear in provider selection dropdowns, labeled "(Custom)".

---

## 🏗️ Project Structure

```
leadero/
├── addon/                    # Plugin resources
│   ├── manifest.json         # Plugin manifest
│   ├── bootstrap.js          # Lifecycle scripts
│   ├── prefs.js              # Default preferences
│   ├── content/
│   │   ├── icons/            # Icon resources
│   │   ├── css/              # Stylesheets
│   │   ├── skills/           # Skill documentation
│   │   ├── souls/            # Soul definitions (13)
│   │   ├── prompts/          # Prompt templates (27)
│   │   └── format-templates/ # Citation format templates (5)
│   └── locale/               # Localization (zh-CN/zh-TW/en-US)
├── src/                      # TypeScript source
│   ├── react/                # React UI (iframe mode)
│   ├── types/                # Type definitions
│   ├── bridge/               # PostMessage bridge (iframe ↔ XUL)
│   ├── core/                 # Core systems
│   │   ├── agent/            # Agent engine (ReAct loop)
│   │   ├── ai/               # AI Provider (AIProviderRegistry)
│   │   ├── brain/            # Brain knowledge extraction
│   │   ├── context/          # Context management
│   │   ├── soul/             # Soul personality system
│   │   ├── skill/            # Skill system
│   │   │   └── builtin/      # Built-in skills (163)
│   │   ├── memory/           # Memory system
│   │   ├── mcp/              # MCP Client
│   │   ├── research/         # Research assistance
│   │   ├── search/           # Search pipeline
│   │   ├── vision/           # Vision analysis
│   │   ├── metadata/         # Metadata extraction
│   │   ├── reading/          # Reading progress tracking
│   │   ├── pdf/              # PDF processing
│   │   ├── export/           # Document export
│   │   ├── cron/             # Scheduled tasks
│   │   ├── task/             # Task management
│   │   ├── experience/       # Experience learning
│   │   ├── verification/     # Claim verification
│   │   ├── citation/         # Citation formatting
│   │   ├── security/         # Code execution sandbox
│   │   ├── routing/          # Agent routing
│   │   ├── state/            # State management
│   │   └── ...               # Additional modules
│   ├── ui/                   # XUL UI components
│   │   ├── brain/            # Brain knowledge panel
│   │   ├── chat/             # Chat window
│   │   ├── notification/     # Notification components
│   │   ├── profile/          # User profile
│   │   ├── semantic/         # Semantic search
│   │   ├── shortcuts/        # Shortcut management
│   │   ├── research/         # Research UI
│   │   ├── usage/            # Usage display
│   │   ├── graph/            # Graph dashboard
│   │   └── extract/          # Extract references
│   ├── modules/              # Zotero integration modules
│   ├── utils/                # Utility functions
│   ├── hooks.ts              # Application hooks
│   └── addon.ts              # Plugin class
└── tests/                    # Test files
```

---

## 🔧 Development

### Requirements

- Node.js 18+
- npm or yarn
- Zotero 8.0+
- TypeScript 5.8+

### Build Commands

```bash
# Install dependencies
npm install

# Development mode (auto-reload)
npm start

# Production build
npm run build

# Run tests
npm test

# Release new version
npm run release
```

---

## 📖 Documentation

- [Zotero 8 for Developers](https://www.zotero.org/support/dev/zotero_8_for_developers)
- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)

---

## 🤝 Contributing & Support

Leadero embodies the collective wisdom of the open-source community — every line of code carries the dedication of developers worldwide.

### Open Source Commitment

This project is open-sourced under [AGPL-3.0](LICENSE). Any derivative work must also be open-sourced.
You may fork, modify, and redistribute, but the source code must remain open. Knowledge should flow freely.

### Support Us

Instead of silently forking and starting over, become a contributor:

- 💬 **Open Issues & Feature Requests** — Every one is taken seriously
- 🔧 **Submit Pull Requests** — Code, documentation, translations are all welcome
- ☕ **[Sponsor](FUNDING.md)** — Help the project grow sustainably

Sponsors' feature requests receive priority consideration. We don't promise to implement everything, but we promise to listen carefully.

### Join the Discussion

Leadero serves researchers worldwide. We welcome:

- Scholars who need better research tools
- Developers who want to shape the future of academic AI
- Anyone with ideas, feedback, or questions

Let's make it better together.

### Development Guidelines

- Write code in TypeScript
- Follow ESLint rules
- Add necessary comments
- Keep documentation up to date

---

## 📄 License

This project is licensed under [AGPL-3.0](LICENSE).

---

## 🙏 Acknowledgments

- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) — Plugin scaffold
- [Zotero 8 for Developers](https://www.zotero.org/support/dev/zotero_8_for_developers) — Official developer documentation
- [Vercel AI SDK](https://sdk.vercel.ai/) — AI conversation & Agent framework
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) — Agent theoretical foundation

---

## 📮 Contact

- Issues: [GitHub Issues](https://github.com/Liozhang/leadero/issues)
- Discussions: [GitHub Discussions](https://github.com/Liozhang/leadero/discussions)

---

<div align="center">

**Built by researchers, for researchers.**

</div>
<p align="center">
  <img src="addon/content/icons/icon.svg" width="96" alt="Leadero" />
</p>

<h1 align="center">Leadero</h1>

<p align="center">
  <strong>Leading Every Academic Discovery,<br />
  Empowering Researchers Onward.</strong>
</p>

<p align="center">
  <img src="docs/assets/promo/hero-banner.png" alt="Leadero — your library, understood by AI" width="720" />
</p>

<p align="center">
  <a href="https://www.zotero.org/"><img src="https://img.shields.io/badge/Zotero-9.0%20--%2010.*-CC2936" alt="Zotero" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3DA639" alt="License" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/version-0.9.0-blue" alt="Version" />
</p>

<p align="center">
  <a href="README-zh.md">中文文档</a>
</p>

---

## Key Features

- **Academic Brain** -- Every paper you read, every passage you highlight feeds a knowledge map you can actually walk: concept graphs, method contrasts, contradiction points. Stop losing insights you've already read.
- **Deep Research** -- Ask a research question, get a structured report with verified citations. Literature reviews in hours, not weeks.
- **Domain Discovery** -- See what your library actually contains: which methods dominate, who leads them, where the gaps are.
- **Deep Extraction** -- Section-level structure, tables, figures, even LaTeX formulas pulled cleanly out of your PDFs -- not plain-text dumps.
- **Specialist Agents** -- A peer reviewer, devil's advocate, and writing coach on call -- switch mid-conversation, each with its own memory.
- **Multi-Layer Verification** -- Outputs are checked for citation validity, claim-source consistency, and metadata accuracy. Chat runs three verification layers; Deep Research runs pipeline citation checks + metadata fabrication detection + cross-soul peer review.
- **Field Watch** -- Subscribe to RSS feeds, schedule recurring domain scans, trace citation networks: Leadero keeps watch on your field and surfaces what changed.
- **Search Everywhere, Work in One Place** -- One search across your library, the web, and academic sources (Semantic Scholar, OpenAlex, PubMed...); then read, annotate, translate, export, automate -- all inside Zotero.
- **Your Models, Your Rules** -- Open source (MIT), no bundled service. Bring Anthropic, OpenAI, Gemini, DeepSeek or any OpenAI-compatible API -- or run fully offline with Ollama. Assign a different model to each task; define custom agents in plain Markdown + YAML.

---

## Quick Start

### 1. Install

Download the latest `.xpi` file from [Releases](https://github.com/Liozhang/leadero/releases). Drag it into your Zotero window.

### 2. Configure AI Provider

Open the LeadeRo Hub via **Zotero > Tools > LeadeRo > Open Hub**, then go to Settings. Add your AI provider (Anthropic, OpenAI, Google, etc.) and API key. Most users need only one provider to get started.

See the [Configuration Guide](docs/configuration.md) for details.

### 3. Start Using

Open the Leadero sidebar or chat panel. Ask a question, run Deep Research, trigger Domain Discovery, or switch between specialist Agents -- all within Zotero.

---

## Core Capabilities

### Academic Brain

Every paper you add, annotation you write, or note you take feeds into a knowledge graph organized from implementation details up to meta-paradigms. Your library becomes a map of ideas, not a pile of PDFs. Concepts are searchable, explorable, and persist across sessions.

### Deep Research

Give Leadero a research question. It works through your library stage by stage -- explore to identify key dimensions, deep-dive each one with evidence persistence, build a structured outline, write every section with citations, then verify every claim against source text. What took weeks now takes hours.

[How It Works](docs/deep-research.md)

### Domain Discovery

A mining engine that reads your library like a domain analyst -- tracking people, organizations, venues, works, methods, funding, and policy, and proposing new angles as it explores. It surfaces insights you would otherwise miss. Schedule it to run periodically; your library maps itself.

[How It Works](docs/domain-discovery.md)

### Soul & Agent System

15 purpose-built agents, each with distinct expertise, system prompt, and isolated long-term memory. Switch between them mid-conversation. Define custom Souls via Markdown + YAML.

| Category | Agents |
|---|---|
| General | Leadero Assistant |
| Writing & Review | Peer Reviewer, Devil's Advocate, Rebuttal Strategist, Writing Coach |
| Methodology | Organization Master |
| Reading & Synthesis | Reader Copilot, Digest Agent, Synthesis Agent |
| Collaboration | Lab Senior, Translation Bridge |
| Data & Search | Datasource Manager, Design Advisor, Interrogator |

[All Souls](docs/souls.md) -- [Full Skills Catalog](docs/skills.md)

---

## Why Leadero?

|  | **Leadero** | **Other Zotero AI plugins** |
|---|---|---|
| **Research output** | Full literature reviews with verified citations | Chat about individual papers, translation, or single-document Q&A |
| **Knowledge persistence** | Academic Brain builds a knowledge graph from everything you read | Resets every conversation, no cross-session memory |
| **Output trust** | Three-layer verification (citation, claim, metadata) | No verification of AI-generated content |
| **Security model** | Permission system, sandboxed execution, auto-approved read-only | No security model |
| **Automation** | Auto-actions, cron jobs, hooks, RSS monitoring | Manual interaction only |
| **Agent specialization** | Peer reviewer, devil's advocate, writing coach -- switchable mid-chat | One generic assistant |
| **Library intelligence** | Domain Discovery maps your whole library | Basic search or no library analysis |
| **Workflow coverage** | Read, annotate, translate, export, automate -- all inside Zotero | Limited tool set |

---

## Verification & Trust

Leadero does not trust AI output by default. Verification runs by scenario:

**Chat responses** run three layers automatically:
1. **Citation Verifier** -- Confirms every cited paper actually exists in your Zotero library. Both `[[itemId:N]]` internal references and `(Author, Year)` format are checked against your database.
2. **Claim-Source Verifier** -- Checks that each claim in the output is consistent with the original source text. Statements that cannot be traced back are flagged.
3. **Metadata Verifier** -- Cross-checks titles and years near citations to catch AI-generated fabrications.

**Deep Research** runs a pipeline-tailored path:
1. **Pipeline citation checks** (`verifyCitations`) -- three-tier: invalid itemIds removed, unread sources removed, low-similarity claims removed.
2. **Metadata Verifier** -- same fabrication detection as chat, runs on the review phase.
3. **Cross-Soul Review** -- a separate `peer-reviewer` soul evaluates the whole report; its structured findings become revision guidance shown as warnings.

If verification flags anything, the problematic content is marked and surfaced as a warning -- the verification panel in chat shows the check status of every citation, and token-usage reports keep costs transparent. You always know what is verified, what is not, and what it cost.

[Full Verification Documentation](docs/verification.md) -- [Security Model](docs/security.md)

---

## FAQ

**Which AI providers are supported?**
Anthropic, OpenAI, Google Gemini, DeepSeek, Moonshot, Qwen, Groq, Together, and any OpenAI-compatible API (including local models via Ollama or LM Studio).

**Does Leadero send my papers to AI providers?**
Only the text you explicitly ask about is sent to your configured AI provider. Leadero does not upload your entire library. All knowledge extraction and verification happens locally in Zotero.

**Which Zotero versions are supported?**
Zotero 9 and above.

**Do I need an internet connection?**
Yes, for AI-powered features. However, auto-actions (duplicate detection, retraction checks, annotation sync) run locally without LLM calls.

**Can I use different models for different tasks?**
Yes. Leadero lets you assign different models to Chat, Agent, Vision, Translation, Metadata, and Embedding tasks independently.

**Is it free?**
Leadero is open source under MIT. You provide your own AI API keys -- Leadero does not bundle any AI service.

**Can I define custom agents?**
Yes. Custom Souls can be defined via Markdown + YAML configuration files. See [docs/souls.md](docs/souls.md).

**What languages does the UI support?**
English, Simplified Chinese, and Traditional Chinese.

---

## For Developers

- **Architecture**: [docs/architecture.md](docs/architecture.md) -- project structure, module layout, Bridge communication, React iframe architecture
- **Development Guide**: [docs/development.md](docs/development.md) -- setup, build commands, debugging, testing
- **Contributing**: [docs/contributing.md](docs/contributing.md) -- coding conventions, PR process
- **Tech Stack**: TypeScript + React (iframe) + XUL + Vercel AI SDK + Jotai + Webpack

---

## Powered by

Leadero is built with support from:

<p align="center">
  <a href="https://github.com/zai-org"><img src="https://img.shields.io/badge/-zai--org-181717?style=flat&logo=github" alt="zai-org" /></a>
  <a href="https://github.com/stepfun-ai"><img src="https://img.shields.io/badge/-stepfun--ai-181717?style=flat&logo=github" alt="stepfun-ai" /></a>
  <a href="https://github.com/deepseek-ai"><img src="https://img.shields.io/badge/-deepseek--ai-181717?style=flat&logo=github" alt="deepseek-ai" /></a>
  <a href="https://github.com/anthropics/claude-code"><img src="https://img.shields.io/badge/-anthropics%2Fclaude--code-181717?style=flat&logo=github" alt="claude-code" /></a>
  <a href="https://github.com/XiaomiMiMo"><img src="https://img.shields.io/badge/-XiaomiMiMo-181717?style=flat&logo=github" alt="XiaomiMiMo" /></a>
  <a href="https://github.com/MoonshotAI"><img src="https://img.shields.io/badge/-MoonshotAI-181717?style=flat&logo=github" alt="MoonshotAI" /></a>
</p>

---

> 🙋 **蹲队友拼智谱 Coding Plan！**
>
> 🧩 国内顶流编程大模型，20+ 主流工具全适配，性价比拉满，
> 👉 立即参与「拼好模」：[https://www.bigmodel.cn/glm-coding?ic=6DYUJQOZ0B](https://www.bigmodel.cn/glm-coding?ic=6DYUJQOZ0B)
>
> 🤖 **阶跃星辰 StepPlan**：一站式 AI 开发与运营平台
>
> 👉 立即体验：[https://platform.stepfun.com?invite_code=RNJVIZZL](https://platform.stepfun.com?invite_code=RNJVIZZL)

> 🚀 **DeepSeek API**：高性价比的国产大模型，OpenAI 兼容格式，一行配置即可接入 Leadero。
>
> 👉 立即体验：[https://platform.deepseek.com](https://platform.deepseek.com)

---

## License

[MIT](LICENSE)

---

<div align="center">

[MIT](LICENSE) -- [Issues](https://github.com/Liozhang/leadero/issues) -- [Discussions](https://github.com/Liozhang/leadero/discussions) -- [Releases](https://github.com/Liozhang/leadero/releases)

Built by researchers, for researchers.

</div>

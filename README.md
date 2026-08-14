<p align="center">
  <img src="addon/content/icons/icon.svg" width="96" alt="Leadero" />
</p>

<h1 align="center">Leadero</h1>

<p align="center">
  <strong>10B Tokens to build Leadero.<br />
  10B Tokens to become an expert.<br />
  10B Tokens to break through.</strong>
</p>

<p align="center">
  <a href="https://www.zotero.org/"><img src="https://img.shields.io/badge/Zotero-7.0%20--%209.*-CC2936" alt="Zotero" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3DA639" alt="License" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/version-0.9.0-blue" alt="Version" />
</p>

<p align="center">
  <a href="README-zh.md">中文文档</a>
</p>

---

## Key Features

- **Academic Brain** -- Automatically builds a navigable knowledge graph from your papers, annotations, and notes across five abstraction levels (L1-L5).
- **Deep Research** -- A five-stage pipeline that surveys your library, deep-dives each dimension, writes a structured report with verified citations.
- **Domain Discovery** -- Mines your library across 11 universal entity dimensions (methods, datasets, theories, researchers, institutions, publication venues, and more), plus AI-discovered custom types.
- **15 Specialist Agents** -- each with isolated long-term memory.
- **180 Built-in Skills** -- Search, read, annotate, analyze, synthesize, export, automate -- every step of the research workflow covered.
- **Multi-Layer Verification** -- Outputs are checked for citation validity, claim-source consistency, and metadata accuracy. Chat runs three verification layers; Deep Research runs pipeline citation checks + metadata fabrication detection + cross-soul peer review.
- **Multi-Provider AI** -- Works with Anthropic, OpenAI, Google Gemini, DeepSeek, and any OpenAI-compatible API. Assign different models to different tasks.
- **Automation & RSS** -- Background auto-actions, cron jobs, hook system, RSS feed monitoring. Your library self-organizes over time.

---

## Quick Start

### 1. Install

<!-- The latest `.xpi` is available on the [Releases](https://github.com/Liozhang/leadero/releases) page. -->
Download the latest `.xpi` file from [Releases](https://github.com/Liozhang/leadero/releases). Drag it into your Zotero window.

### 2. Configure AI Provider

Open the LeadeRo Hub via **Zotero > Tools > LeadeRo > Open Hub**, then go to Settings. Add your AI provider (Anthropic, OpenAI, Google, etc.) and API key. Most users need only one provider to get started.

See the [Configuration Guide](docs/configuration.md) for details.

### 3. Start Using

Open the Leadero sidebar or chat panel. Ask a question, run Deep Research, trigger Domain Discovery, or switch between specialist Agents -- all within Zotero.

---

## Core Capabilities

### Academic Brain

Every paper you add, annotation you write, or note you take feeds into a knowledge graph organized across five levels of abstraction -- from implementation details to meta-paradigms. Your library becomes a map of ideas, not a pile of PDFs. Concepts are searchable, explorable, and persist across sessions.

### Deep Research

Give Leadero a research question. It runs a five-stage pipeline: explore your library to identify key dimensions, deep-dive each one with evidence persistence, build a structured outline, write every section with citations, then verify every claim against source text. What took weeks now takes hours.

[How It Works](docs/deep-research.md)

### Domain Discovery

A four-stage mining engine that analyzes your library across 11 universal entity dimensions (plus AI-discovered custom types) -- methods, datasets, theories, key researchers, institutions, publication venues, and more. It surfaces insights you would otherwise miss. Schedule it to run periodically; your library maps itself.

[How It Works](docs/domain-discovery.md)

### Soul & Agent System

15 purpose-built agents, each with distinct expertise, system prompt, and isolated long-term memory. Switch between them mid-conversation. Define custom Souls via Markdown + YAML.

| Category | Agents |
|---|---|
| General | Leadero Assistant |
| Writing & Review | Peer Reviewer, Devil's Advocate, Rebuttal Strategist, Writing Coach |
| Methodology | Methodology Consultant, Organization Master |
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
| **Agent specialization** | 15 specialist agents with isolated memory | One generic assistant |
| **Library intelligence** | Domain Discovery across 11 dimensions | Basic search or no library analysis |
| **Skill coverage** | 180 built-in skills across the full research workflow | Limited tool set |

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

If verification flags anything, the problematic content is marked and surfaced as a warning. You always know what is verified and what is not.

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

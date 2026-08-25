# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- MCP Server exposing Leadero tools to external agent clients
- Provider connectivity probing and anchor-source probing in Hub settings
- FeatureReadiness preflight checks
- LLM batch translation engine with token-budgeted chunking, wired into split-view translation with cooperative cancel
- MinerU PDF parsing backend with cascade fallback (replaces legacy pdfjs engine)
- Embedding: API-capable architecture with local ONNX (e5-small) as zero-config default
- Verification panel in chat UI
- Graph detail overlay with gap-to-source-paper traceability
- Promotion playbook (`docs/promotion-playbook.md`) with channel strategy, launch copy, and generated promo assets

### Changed
- Hub is now the sole settings UI: legacy XUL preferences pane removed, preference defaults unified, obsolete PDF/UI prefs retired
- Deep Research pipeline enhancements with citation verification

## [0.9.0] - 2026-07-29

### Added
- Academic Brain: five-level knowledge graph from papers, annotations, and notes
- Deep Research: five-stage literature-review pipeline with verified citations
- Domain Discovery: mining engine across entity dimensions with scheduled runs
- New `grill` batch answer flow with collapsible recommended answers
- ONNX runtime patches for Zotero SpiderMonkey compatibility
- Mermaid standalone bundle build step

### Changed
- Updated verification report baselines:
  - `catch (e)` reduced to 389 occurrences
  - Circular dependencies reduced to 12 via madge
  - ONNX dual-version conflict no longer present (`@huggingface/transformers` replaces `@xenova/transformers`)
  - Accessibility review narrowed to `ThreadListView.tsx` (5 remaining clickable elements without full keyboard support)

### Fixed
- TypeScript build errors:
  - `ICON.compact` size token added
  - Duplicate `ClockIconSvg` import removed from `SettingsPane.tsx`

### Security
- Verification docs updated to reflect current dependency state

## [0.8.0] - 2026-06-19

### Added
- Initial public beta release candidate

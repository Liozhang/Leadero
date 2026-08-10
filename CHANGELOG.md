# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

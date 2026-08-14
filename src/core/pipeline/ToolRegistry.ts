/**
 * ToolRegistry — Phase-aware tool allowlists for pipeline presets.
 *
 * Replaces hardcoded PHASE_ALLOWED_TOOLS in ResearchOrchestrator and
 * tool configs in legacy engine. Each phase returns its tool set,
 * optionally parameterized by mode (task/project, quick-scan/deep-mining).
 */

export function toolsForPhase(phaseId: string, mode?: 'quick-scan' | 'deep-mining'): string[] {
  switch (phaseId) {
    // ── Shared phases ──
    case 'exploration':
      return [
        'search-items', 'search-online-papers', 'search-web', 'visit-webpage',
        'trace-citation-chain', 'search-items', 'search-annotations',
        'deep-search',
        'get-item', 'get-item', 'get-annotations', 'read-document',
        'read-document', 'extract-paper-keywords', 'extract-paper-references',
        'get-note-sections',
        'create-item', 'download-and-attach-pdf',
        'write-note', 'write-note',
        'manage-collections', 'suggest-tags', 'extract-paper-images',
        // Project exploration extras
        'discover-get-domain-state', 'discover-log-activity',
        'discover-propose-dimension',
        // Datasource queries (shared with main agent; writes are sub-agent only)
        'jcr-query', 'cass-query', 'bealls-query', 'warning-query',
      ];

    case 'investigation':
      if (mode === undefined) {
        // Task mode: search + deep analysis
        return [
          ...toolsForPhase('exploration'),
          'qa-paper-fulltext', 'summarize-paper', 'summarize-section',
          'recommend-papers', 'find-item-backlinks', 'score-paper',
          'analyze-paper-figures', 'check-retractions',
        ];
      }
      // Project mode: search + entity extraction
      return [
        'search-items', 'search-online-papers', 'search-web', 'visit-webpage',
        'trace-citation-chain', 'search-items', 'search-annotations',
        'deep-search',
        'get-item', 'get-item', 'get-annotations', 'read-document',
        'read-document', 'extract-paper-keywords', 'extract-paper-references',
        'get-note-sections',
        'create-item', 'download-and-attach-pdf',
        'write-note', 'write-note',
        'manage-collections', 'suggest-tags', 'extract-paper-images',
        // Project entity tools
        'discover-search-domain', 'discover-extract-entities',
        'discover-add-entity', 'discover-add-evidence',
        'check-entities-in-library', 'discover-get-domain-state',
        'discover-search-entities', 'discover-update-entity',
        'discover-log-activity', 'discover-propose-dimension',
        // deep-mining extras
        ...(mode === 'deep-mining'
          ? ['qa-paper-fulltext', 'summarize-paper', 'summarize-section',
             'analyze-paper-figures', 'check-retractions']
          : []),
      ];

    // ── Task-only phases ──
    case 'outline':
      return [
        'search-items', 'search-online-papers',
        'get-item', 'get-item', 'get-annotations', 'read-document',
        'read-document', 'extract-paper-keywords', 'get-note-sections',
        'write-note', 'manage-collections', 'suggest-tags',
      ];

    case 'section-writing':
      return [
        'search-items', 'search-web', 'visit-webpage',
        'get-item', 'get-item', 'get-annotations', 'read-document',
        'read-document', 'extract-paper-keywords', 'extract-paper-references',
        'get-note-sections', 'write-note', 'write-note',
        'write-note', 'write-note', 'write-note',
        'create-item', 'download-and-attach-pdf',
        'manage-collections', 'qa-paper-fulltext', 'summarize-paper',
        'summarize-section', 'export-citations',
        'suggest-citations', 'check-citations', 'recommend-papers',
        'suggest-tags', 'extract-paper-images',
      ];

    case 'review':
      return [
        'get-item', 'get-item', 'get-annotations', 'read-document',
        'read-document', 'get-note-sections',
        'write-note', 'write-note', 'write-note',
        'write-note', 'write-note', 'manage-collections',
        'qa-paper-fulltext', 'summarize-paper', 'summarize-section',
        'export-citations', 'suggest-citations',
        'check-citations', 'recommend-papers',
        'export-notes', 'export-citations',
      ];

    // ── Project-only phases ──
    case 'relation-building':
      return [
        'discover-add-relation', 'discover-search-entities',
        'discover-get-domain-state', 'discover-update-entity',
        'discover-log-activity',
      ];

    case 'domain-synthesis':
      return [
        'discover-get-domain-state', 'discover-search-entities',
        'discover-log-activity',
      ];

    // ── Incremental phases (reuse project tool sets) ──
    case 'delta-search':
      return toolsForPhase('investigation', mode);
    case 'gap-relations':
      return toolsForPhase('relation-building');
    case 'diff-synthesis':
      return toolsForPhase('domain-synthesis');

    default:
      return toolsForPhase('exploration');
  }
}

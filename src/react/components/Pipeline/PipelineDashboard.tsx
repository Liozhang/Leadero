/**
 * PipelineDashboard — Root component for Protocol/Pipeline Manager window.
 *
 * Three-pane layout: Sidebar (left) + editor area (center) + DetailPanel (right).
 * Sidebar: section tabs (Protocol/Pipeline/Template), item list grouped by category.
 * Center: ProtocolEditor or PipelineEditor depending on selection.
 * Right: DetailPanel with metadata (stub for Tasks 13-14).
 *
 * Uses bridgeRequest for all backend communication (unwraps { success, data, error }).
 * Follows the same pattern as ResearchDashboard.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { bridgeRequest } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import { ToastContainer } from '../Toast/ToastContainer';

import Sidebar, { type SidebarSection, type SelectionType } from './Sidebar';
import ProtocolEditor from './ProtocolEditor';
import PipelineEditor from './PipelineEditor';
import DetailPanel from './DetailPanel';
import EmptyState from '../ui/EmptyState';

/* ── Item shape expected from bridge handlers ── */
interface ListItem {
  id: string;
  name: string;
  category?: string;
  updatedAt?: number;
}

/* ── Main Component ── */

export default function PipelineDashboard(): React.ReactElement {
  const [section, setSection] = useState<SidebarSection>('protocol');
  const [selection, setSelection] = useState<SelectionType>(null);
  const [protocols, setProtocols] = useState<ListItem[]>([]);
  const [pipelines, setPipelines] = useState<ListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* ── Load items for the active section ── */
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === 'protocol') {
        const result = await bridgeRequest<ListItem[]>('protocol.list');
        setProtocols(Array.isArray(result) ? result : []);
      } else if (section === 'pipeline') {
        const result = await bridgeRequest<ListItem[]>('pipeline.list');
        setPipelines(Array.isArray(result) ? result : []);
      }
    } catch (e: any) {
      setError(e?.message ?? getString('chat-error-generic'));
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /* ── Section change: reset selection ── */
  const handleSectionChange = useCallback((s: SidebarSection) => {
    setSection(s);
    setSelection(null);
  }, []);

  /* ── Create new item (Protocol/Pipeline) ── */
  const handleNew = useCallback(async () => {
    setError(null);
    try {
      let newId: string | null = null;
      if (section === 'protocol') {
        newId = await bridgeRequest<string>('protocol.create', {
          name: 'Untitled Protocol',
          category: 'custom',
          parameters: {},
          steps: [],
          sourceType: 'manual',
        });
      } else if (section === 'pipeline') {
        newId = await bridgeRequest<string>('pipeline.create', {
          name: 'Untitled Pipeline',
          markdownSource: '# Untitled Pipeline\n\n## 步骤\n',
          sourceType: 'manual',
        });
      } else {
        return; // template section: Phase 3
      }
      if (newId) {
        await refresh();
        setSelection({ kind: section, id: newId });
      }
    } catch (e: any) {
      setError(e?.message ?? getString('chat-error-generic'));
    }
  }, [section, refresh]);

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {/* Left: Sidebar */}
      <Sidebar
        section={section}
        onSectionChange={handleSectionChange}
        protocols={protocols}
        pipelines={pipelines}
        selection={selection}
        onSelect={setSelection}
        loading={loading}
        onRefresh={refresh}
        onNew={handleNew}
      />

      {/* Center: Editor area */}
      <main style={{
        flex: 1,
        padding: '16px',
        overflow: 'auto',
        borderLeft: '1px solid var(--fill-quaternary)',
        borderRight: '1px solid var(--fill-quaternary)',
      }}>
        {error && (
          <div style={{ color: 'var(--accent-red)', marginBottom: '12px' }}>
            {error}
          </div>
        )}

        {!selection && (
          <EmptyState
            title={getString('pipeline-dashboard-empty-title')}
            desc={getString('pipeline-dashboard-empty-desc')}
          />
        )}

        {selection?.kind === 'protocol' && (
          <ProtocolEditor protocolId={selection.id} onSave={refresh} />
        )}

        {selection?.kind === 'pipeline' && (
          <PipelineEditor pipelineId={selection.id} onSave={refresh} />
        )}
      </main>

      {/* Right: DetailPanel */}
      <DetailPanel selection={selection} />

      {/* Toast notifications */}
      <ToastContainer />
    </div>
  );
}

/**
 * DetailPanel — Right metadata panel: timestamps, parameters preview, version history.
 * Loads item + versions in parallel, shows loading skeleton during fetch.
 */

import React, { useState, useEffect } from 'react';
import { bridgeRequest } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import type { Protocol, Pipeline, ProtocolVersion, PipelineVersion } from '../../../core/protocol/types';

interface Props {
  selection: { kind: string; id: string } | null;
  /** Bumped by parent after a save to trigger reload without remount. */
  refreshNonce?: number;
}

type LoadState = 'idle' | 'loading' | 'ready' | 'not-found';

type DetailItem = Protocol | Pipeline;
type DetailVersion = ProtocolVersion | PipelineVersion;

export default function DetailPanel({ selection, refreshNonce }: Props) {
  const [item, setItem] = useState<DetailItem | null>(null);
  const [versions, setVersions] = useState<DetailVersion[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('idle');

  useEffect(() => {
    if (!selection) {
      setItem(null);
      setVersions([]);
      setLoadState('idle');
      return;
    }
    let cancelled = false;
    // Reset immediately on selection change so stale data does not leak through.
    setItem(null);
    setVersions([]);
    setLoadState('loading');

    const method = selection.kind === 'protocol' ? 'protocol.get' : 'pipeline.get';
    const versionMethod = selection.kind === 'protocol' ? 'protocol.versions' : 'pipeline.versions';

    Promise.all([
      bridgeRequest<DetailItem>(method, { id: selection.id }).catch(() => null),
      bridgeRequest<DetailVersion[]>(versionMethod, { id: selection.id }).catch(() => []),
    ]).then(([itemResult, versionsResult]) => {
      if (cancelled) return;
      setItem(itemResult);
      setVersions(Array.isArray(versionsResult) ? versionsResult : []);
      setLoadState(itemResult ? 'ready' : 'not-found');
    });

    return () => { cancelled = true; };
  }, [selection, refreshNonce]);

  return (
    <aside style={{
      width: '280px', minWidth: '280px',
      padding: '16px', overflow: 'auto',
      borderLeft: '1px solid var(--fill-quaternary)',
    }}>
      {loadState === 'idle' && (
        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
          {getString('pipeline-detail-select-prompt')}
        </div>
      )}
      {loadState === 'loading' && (
        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
          {getString('pipeline-loading')}
        </div>
      )}
      {loadState === 'not-found' && (
        <div style={{ fontSize: '11px', color: 'var(--accent-red)' }}>
          {getString('pipeline-detail-not-found')}
        </div>
      )}
      {loadState === 'ready' && item && (
        <>
          <h3 style={{ margin: '0 0 8px' }}>{getString('pipeline-detail-title')}</h3>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
            <div>{getString('pipeline-detail-created')}: {new Date(item.createdAt).toLocaleDateString()}</div>
            <div>{getString('pipeline-detail-updated')}: {new Date(item.updatedAt).toLocaleDateString()}</div>
            <div>{getString('pipeline-detail-executions')}: {(item.executionCount ?? 0)}</div>
          </div>

          {selection?.kind === 'protocol' && 'parameters' in item && item.parameters && (
            <div style={{ marginBottom: '12px' }}>
              <div style={{ fontSize: '11px', marginBottom: '4px' }}>
                {getString('pipeline-section-parameters')}
              </div>
              <pre style={{
                fontSize: '10px', background: 'var(--fill-quinary)',
                padding: '8px', borderRadius: '4px', overflow: 'auto',
                margin: 0,
              }}>
                {JSON.stringify(item.parameters, null, 2)}
              </pre>
            </div>
          )}

          <div>
            <div style={{ fontSize: '11px', marginBottom: '4px' }}>
              {getString('pipeline-detail-version-history')}
            </div>
            {versions.length === 0 ? (
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                {getString('pipeline-detail-no-versions')}
              </div>
            ) : (
              versions.map(v => (
                <div key={v.id} style={{
                  fontSize: '11px', padding: '4px 0',
                  borderBottom: '1px solid var(--fill-quinary)',
                }}>
                  v{v.version} · {new Date(v.createdAt).toLocaleDateString()}
                  {v.changeSummary && (
                    <div style={{ color: 'var(--text-secondary)' }}>{v.changeSummary}</div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}

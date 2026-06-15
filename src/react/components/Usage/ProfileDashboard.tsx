import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { DIMENSION_LABELS } from '../../../types/memory';
import type { DimensionData, UserModelResult } from '../../../types/memory';

async function usageRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload, 60000);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

/* ── Constants ── */

const RADAR_CX = 150;
const RADAR_CY = 150;
const RADAR_MAX_R = 110;

/* ── Main Component ── */

type ProfilePhase = 'loading' | 'empty' | 'extracting' | 'loaded' | 'error';

export function ProfileDashboard(): React.ReactElement {
  const [phase, setPhase] = useState<ProfilePhase>('loading');
  const [model, setModel] = useState<UserModelResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [phaseLabel, setPhaseLabel] = useState('');

  // Load cached model on mount
  useEffect(() => {
    usageRequest<UserModelResult>('profile.getModel').then(m => {
      if (m) { setModel(m); setPhase('loaded'); }
      else { setPhase('empty'); }
    }).catch(() => setPhase('empty'));
  }, []);

  // Listen for real progress events from bridge
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'leadero-profile-progress' && e.data.phase) {
        const phaseMap: Record<string, string> = {
          scanning: 'profile-phase-scanning',
          analyzing: 'profile-phase-analyzing',
          generating: 'profile-phase-generating',
        };
        const key = phaseMap[e.data.phase];
        if (key) setPhaseLabel(getString(key));
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  const handleExtract = useCallback(async () => {
    setPhase('extracting');
    setPhaseLabel(getString('profile-phase-scanning'));

    try {
      const result = await usageRequest<UserModelResult>('profile.extract');
      if (result && !(result as any).aborted) { setModel(result); setPhase('loaded'); }
      else { setPhase('empty'); }
    } catch (e: any) {
      setErrorMsg(e.message || 'Unknown error');
      setPhase('error');
    }
  }, []);

  const handleCancel = useCallback(async () => {
    await usageRequest('profile.abort').catch(() => {});
    setPhase('empty');
  }, []);

  const handleClear = useCallback(async () => {
    if (!confirm(getString('profile-clear-confirm'))) return;
    try {
      await usageRequest('profile.clear');
      alert(getString('profile-cleared'));
      setModel(null);
      setPhase('empty');
    } catch (e: any) {
      alert(getString('profile-clear-failed') + (e.message ? ': ' + e.message : ''));
    }
  }, []);

  const handleRefresh = useCallback(() => handleExtract(), [handleExtract]);

  switch (phase) {
    case 'loading':
      return <div className="leadero-empty"><div className="leadero-spinner" /></div>;
    case 'empty':
      return <ProfileEmptyState onExtract={handleExtract} />;
    case 'extracting':
      return <ProfileExtracting phaseLabel={phaseLabel} onCancel={handleCancel} />;
    case 'error':
      return <ProfileError message={errorMsg} onRetry={handleExtract} />;
    case 'loaded':
      return model
        ? <ProfileLoaded model={model} onRefresh={handleRefresh} onClear={handleClear} />
        : <ProfileEmptyState onExtract={handleExtract} />;
  }
}

/* ── Empty State ── */

function ProfileEmptyState({ onExtract }: { onExtract: () => void }) {
  return (
    <div className="leadero-empty profile-empty-center">
      <div className="profile-empty-icon">{'\u{1F3AF}'}</div>
      <div className="leadero-empty-title">{getString('profile-empty-desc')}</div>
      <div className="leadero-empty-desc">{getString('profile-empty-hint')}</div>
      <button className="leadero-btn leadero-btn-primary" onClick={onExtract}>
        {getString('profile-btn-extract')}
      </button>
    </div>
  );
}

/* ── Extracting Progress ── */

function ProfileExtracting({ phaseLabel, onCancel }: { phaseLabel: string; onCancel: () => void }) {
  return (
    <div className="profile-progress-center">
      <p className="profile-phase-label">{phaseLabel}</p>
      <button className="leadero-btn" onClick={onCancel}>
        {getString('profile-btn-cancel')}
      </button>
    </div>
  );
}

/* ── Error ── */

function ProfileError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="profile-error-card">
      <div className="profile-error-text">
        {getString('profile-extraction-failed', { args: { error: message } })}
      </div>
      <button className="leadero-btn" onClick={onRetry}>{getString('usage-retry')}</button>
    </div>
  );
}

/* ── Loaded (main view) ── */

function ProfileLoaded({ model, onRefresh, onClear }: {
  model: UserModelResult;
  onRefresh: () => void;
  onClear: () => void;
}) {
  const date = model.extractedAt ? new Date(model.extractedAt).toLocaleString() : 'Unknown';

  return (
    <div className="profile-loaded">
      {/* Header */}
      <div className="profile-loaded-header">
        <h2 className="profile-loaded-title">{getString('profile-title')}</h2>
        <div className="profile-loaded-actions">
          <button className="leadero-btn leadero-btn-primary" onClick={onRefresh}>
            {getString('profile-btn-refresh')}
          </button>
          <button className="leadero-btn leadero-btn-danger" onClick={onClear}>
            {getString('profile-btn-clear')}
          </button>
        </div>
      </div>

      {/* Row 1: summary | radar | facts */}
      <div className="profile-loaded-content">
        <div className="profile-side-left">
          {model.overall_summary && (
            <ProfileSection title={getString('profile-section-summary')}>
              <div className="profile-overall-text">{model.overall_summary}</div>
            </ProfileSection>
          )}
          <div className="profile-status-block">
            {getString('profile-status-bar', { args: { sessions: String(model.sessionCount), chunks: String(model.chunkCount), date } })}
          </div>
        </div>
        <div className="profile-radar-column">
          <RadarChart dimensions={model.dimensions} />
        </div>
        <div className="profile-side-right">
          {model.facts.length > 0 && (
            <ProfileSection title={getString('profile-section-facts')}>
              <div className="profile-facts-list">
                {model.facts.map((fact, i) => (
                  <div key={i} className="profile-fact-item">
                    <span className="profile-fact-key">{fact.key}: </span>
                    {fact.value}
                  </div>
                ))}
              </div>
            </ProfileSection>
          )}
        </div>
      </div>

      {/* Row 2: dimensions detail (full width, 2-col grid) */}
      <div className="profile-details-fullwidth">
        <ProfileSection title={getString('profile-section-dimensions')}>
          <div className="profile-dimensions-grid">
            {Object.entries(model.dimensions).map(([dimId, dimData]) => (
              <DimensionItem key={dimId} dimId={dimId} data={dimData} />
            ))}
          </div>
        </ProfileSection>
      </div>
    </div>
  );
}

/* ── Radar Chart (React SVG) ── */

function RadarChart({ dimensions }: { dimensions: Record<string, DimensionData> }) {
  const dims = Object.keys(dimensions);
  const n = dims.length;
  const step = (2 * Math.PI) / n;

  const gridPoints = (level: number) => {
    const pts: string[] = [];
    for (let i = 0; i < n; i++) {
      const a = i * step - Math.PI / 2;
      pts.push(`${RADAR_CX + RADAR_MAX_R * level * Math.cos(a)},${RADAR_CY + RADAR_MAX_R * level * Math.sin(a)}`);
    }
    return pts.join(' ');
  };

  const dataPoints = dims.map((dimId, i) => {
    const a = i * step - Math.PI / 2;
    const score = dimensions[dimId].score || 0;
    const r = (score / 5) * RADAR_MAX_R;
    return { cx: RADAR_CX + r * Math.cos(a), cy: RADAR_CY + r * Math.sin(a) };
  });
  const dataPointsStr = dataPoints.map(d => `${d.cx},${d.cy}`).join(' ');

  const axisEnds = dims.map((_, i) => {
    const a = i * step - Math.PI / 2;
    return { x2: RADAR_CX + RADAR_MAX_R * Math.cos(a), y2: RADAR_CY + RADAR_MAX_R * Math.sin(a) };
  });

  const labels = dims.map((dimId, i) => {
    const a = i * step - Math.PI / 2;
    const labelR = RADAR_MAX_R + 22;
    return {
      x: RADAR_CX + labelR * Math.cos(a),
      y: RADAR_CY + labelR * Math.sin(a),
      text: getString(DIMENSION_LABELS[dimId] || dimId),
    };
  });

  return (
    <svg width="100%" viewBox="0 0 340 340" className="profile-radar-svg" style={{ overflow: 'visible', maxWidth: 340 }}>
      {/* Grid layers */}
      {[0.33, 0.66, 1.0].map((level, i) => (
        <polygon key={`g${i}`} points={gridPoints(level)} fill="none" stroke="var(--profile-radar-grid)" />
      ))}
      {/* Axis lines */}
      {axisEnds.map((ax, i) => (
        <line key={`a${i}`} x1={RADAR_CX} y1={RADAR_CY} x2={ax.x2} y2={ax.y2} stroke="var(--profile-radar-grid)" />
      ))}
      {/* Data polygon */}
      <polygon points={dataPointsStr} fill="var(--profile-radar-data-fill)" stroke="var(--profile-radar-data-stroke)" strokeWidth="2" />
      {/* Data dots */}
      {dataPoints.map((d, i) => (
        <circle key={`d${i}`} cx={d.cx} cy={d.cy} r="3" fill="var(--profile-radar-data-stroke)" />
      ))}
      {/* Labels */}
      {labels.map((lp, i) => (
        <text key={`l${i}`} x={lp.x} y={lp.y} textAnchor="middle" dominantBaseline="middle" fontSize="var(--text-2xs)" fill="var(--profile-radar-label)">
          {lp.text}
        </text>
      ))}
    </svg>
  );
}

/* ── Section Wrapper ── */

function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="profile-section">
      <div className="profile-section-title">{title}</div>
      {children}
    </div>
  );
}

/* ── Dimension Item ── */

function DimensionItem({ dimId, data }: { dimId: string; data: DimensionData }) {
  return (
    <div className="profile-dimension">
      <div className="profile-dim-header">
        <span className="profile-dim-name">{getString(DIMENSION_LABELS[dimId] || dimId)}</span>
        <span className="profile-dim-score-wrap">
          <span className="profile-dim-score">{data.score}/5</span>
          <span className="profile-score-bar">
            <span className="profile-score-fill" style={{ width: `${data.score * 20}%` }} />
          </span>
        </span>
      </div>
      {data.summary && <div className="profile-dim-summary">{data.summary}</div>}
    </div>
  );
}

/**
 * MiningConfigModal — Modal dialog for configuring domain-level mining settings.
 *
 * Extracted from DomainDetail.tsx Overview tab. Provides mining mode selection
 * (quick-scan / deep-mining), follow-up frequency, and manual mine trigger.
 * Entry points: entity list toolbar + EntityDetailView '⋯' menu.
 *
 * @module react/components/Discovery/MiningConfigModal
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { toErrorMessage } from '../../utils/error';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { discRequest } from '../../utils/discoveryBridge';
import { FREQ_TO_CRON } from '../../../core/discovery/frequencyConfig';
import type { FollowFrequency } from '../../../types/discovery';
import Button from '../ui/Button';

type MiningMode = 'quick-scan' | 'deep-mining';

function parseDomainConfig(configStr: string | null | undefined): {
  cronEnabled: boolean; cronSchedule: string;
  miningMode: MiningMode; followFrequency: FollowFrequency;
} {
  try {
    const c = JSON.parse(configStr || '{}');
    return {
      cronEnabled: c.cronEnabled ?? false,
      cronSchedule: c.cronSchedule ?? '',
      miningMode: c.miningMode ?? 'deep-mining',
      followFrequency: c.followFrequency ?? 'manual',
    };
  } catch {
    return { cronEnabled: false, cronSchedule: '', miningMode: 'deep-mining', followFrequency: 'manual' };
  }
}

interface Props {
  domainId: string;
  domainConfig: string;
  domainStatus: string;
  onClose: () => void;
  onConfigChanged: () => void;
}

export const MiningConfigModal: React.FC<Props> = ({
  domainId,
  domainConfig,
  domainStatus,
  onClose,
  onConfigChanged,
}) => {
  const [cfg, setCfg] = useState(() => parseDomainConfig(domainConfig));
  // 焦点管理（父条件渲染控制显隐，mount 即打开）
  const dialogRef = useDialogFocus<HTMLDivElement>(true);
  useEffect(() => { setCfg(parseDomainConfig(domainConfig)); }, [domainConfig]);
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [manualMining, setManualMining] = useState(false);
  const isMining = domainStatus === 'mining';

  const handleConfigChange = useCallback(async (field: 'miningMode' | 'followFrequency', value: string) => {
    setConfigSaving(true);
    setConfigError(null);
    try {
      const config = parseDomainConfig(domainConfig);
      const updated = { ...config, [field]: value };

      if (field === 'followFrequency') {
        if (value === 'manual') {
          updated.cronEnabled = false;
          updated.cronSchedule = '';
          await discRequest('discovery.disableTracking', { domainId });
        } else {
          const cronExpr = FREQ_TO_CRON[value as keyof typeof FREQ_TO_CRON];
          updated.cronEnabled = true;
          updated.cronSchedule = cronExpr;
          await discRequest('discovery.enableTracking', { domainId, cronExpr });
        }
      }

      await discRequest('discovery.updateDomainConfig', {
        domainId,
        config: JSON.stringify(updated),
      });

      // Optimistic local update — use the fully-computed `updated` object
      // (includes cronEnabled/cronSchedule side effects from followFrequency)
      setCfg(updated);
      onConfigChanged();
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e);
      setConfigError(msg);
    } finally {
      setConfigSaving(false);
    }
  }, [domainId, domainConfig, onConfigChanged]);

  return (
    <div
      className="leadero-dialog-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        className="leadero-dialog discovery-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={getString('discovery-mining-config-title')}
      >
        {/* Header */}
        <div className="discovery-form-header">
          <span className="discovery-form-title">
            {getString('discovery-mining-config-title')}
          </span>
          <button type="button" onClick={onClose} className="btn-close" title={getString('btn-close')}>×</button>
        </div>

        {/* Body */}
        <div className="discovery-form-body">
          <div className="discovery-wizard-config" style={configSaving ? { opacity: 0.6, pointerEvents: 'none' as const } : undefined}>
            {/* Mining Mode */}
            <div className="discovery-wizard-config-row">
              <div className="discovery-wizard-config-label">
                {getString('discovery-mining-mode-label')}
              </div>
              <div className="discovery-wizard-config-options">
                {(['quick-scan', 'deep-mining'] as MiningMode[]).map(mode => (
                  <button
                    key={mode}
                    className={`discovery-wizard-config-btn${cfg.miningMode === mode ? ' active' : ''}`}
                    onClick={() => handleConfigChange('miningMode', mode)}
                  >
                    {getString(mode === 'quick-scan' ? 'discovery-mining-mode-quick' : 'discovery-mining-mode-deep') || mode}
                  </button>
                ))}
              </div>
            </div>
            {cfg.miningMode === 'quick-scan' && (
              <div className="discovery-wizard-config-hint">
                {getString('discovery-mining-mode-quick-hint')}
              </div>
            )}
            {cfg.miningMode === 'deep-mining' && (
              <div className="discovery-wizard-config-hint">
                {getString('discovery-mining-mode-deep-hint')}
              </div>
            )}

            {/* Follow Frequency */}
            <div className="discovery-wizard-config-row">
              <div className="discovery-wizard-config-label">
                {getString('discovery-follow-frequency-label')}
              </div>
              <div className="discovery-wizard-config-options">
                {(['manual', 'daily', '7days', 'monthly', '3months'] as FollowFrequency[]).map(freq => (
                  <button
                    key={freq}
                    className={`discovery-wizard-config-btn${cfg.followFrequency === freq ? ' active' : ''}`}
                    onClick={() => handleConfigChange('followFrequency', freq)}
                  >
                    {getString(`discovery-follow-${freq}`) || freq}
                  </button>
                ))}
              </div>
            </div>
            {cfg.followFrequency === 'manual' && (
              <div className="discovery-wizard-config-hint">
                {getString('discovery-follow-manual-hint')}
              </div>
            )}
          </div>

          {/* Manual mine button */}
          {cfg.followFrequency === 'manual' && !isMining && (
            <Button
              size="md"
              variant="solid"
              className="discovery-mining-action"
              loading={manualMining}
              disabled={manualMining || configSaving}
              onClick={async () => {
                setManualMining(true);
                setConfigError(null);
                try {
                  await discRequest('discovery.startMining', { domainId, miningMode: cfg.miningMode });
                  onConfigChanged();
                } catch (e: any) {
                  setConfigError(toErrorMessage(e));
                } finally {
                  setManualMining(false);
                }
              }}
            >
              {getString('discovery-manual-mine-btn')}
            </Button>
          )}

          {isMining && (
            <div className="discovery-wizard-config-hint discovery-mining-hint">
              {getString('discovery-mining-wait')}
            </div>
          )}

          {configError && (
            <div className="discovery-error-banner discovery-error-banner-offset">
              <span>{configError}</span>
              <button onClick={() => setConfigError(null)} className="discovery-error-banner-close">x</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MiningConfigModal;
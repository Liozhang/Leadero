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
import { discRequest } from '../../utils/discoveryBridge';
import Button from '../ui/Button';

type FollowFrequency = 'manual' | 'daily' | '7days' | 'monthly' | '3months';
type MiningMode = 'quick-scan' | 'deep-mining';

const FREQ_TO_CRON: Record<string, string> = {
  daily: '0 9 * * *',
  '7days': '0 9 */7 * *',
  monthly: '0 9 1 * *',
  '3months': '0 9 1 1,4,7,10 *',
};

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
          const cronExpr = FREQ_TO_CRON[value];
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
    <div className="leadero-dialog-overlay" onClick={onClose}>
      <div className="leadero-dialog discovery-form-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="discovery-form-header">
          <span className="discovery-form-title">
            {getString('discovery-mining-config-title')}
          </span>
          <button onClick={onClose} className="discovery-form-close" title={getString('discovery-mining-config-close')}>×</button>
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
                  setConfigError(e?.message || String(e));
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
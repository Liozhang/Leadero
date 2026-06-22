/**
 * AddTargetForm — Form for adding a new tracked page.
 *
 * URL is required (validated). Name is optional (auto-derived on backend if blank).
 * Frequency selector follows the FREQ_TO_CRON pattern from MiningConfigModal:
 *   manual / hourly / daily / weekly.
 *
 * @module react/components/Tracking/AddTargetForm
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';
import ErrorBanner from '../ui/ErrorBanner';

type Frequency = 'manual' | 'hourly' | 'daily' | 'weekly';

/** UI-side mirror of FREQ_TO_CRON — purely for option listing. Backend does cron resolution. */
const FREQ_OPTIONS: Frequency[] = ['manual', 'hourly', 'daily', 'weekly'];

interface Props {
  onAdd: (payload: { url: string; name?: string; frequency: string }) => Promise<any>;
  onCancel: () => void;
}

export const AddTargetForm: React.FC<Props> = ({ onAdd, onCancel }) => {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('daily');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError(getString('tracking-url-required'));
      return;
    }
    // Basic URL validation — accept http(s) only
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setError(getString('tracking-url-required'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload: { url: string; name?: string; frequency: string } = {
        url: trimmedUrl,
        frequency,
      };
      const trimmedName = name.trim();
      if (trimmedName) payload.name = trimmedName;
      await onAdd(payload);
      // Parent handles view transition on success
    } catch (e: any) {
      // Keep form mounted so user can fix/retry
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('tracking-create-error') || 'Failed to add target'));
    }
    setSubmitting(false);
  };

  return (
    <div className="tracking-dashboard tracking-add" data-window="">
      <div className="tracking-header">
        <Button
          variant="ghost"
          size="compact"
          onClick={onCancel}
          disabled={submitting}
        >
          ← {getString('tracking-back')}
        </Button>
        <div className="tracking-header-title">
          {getString('tracking-add-title')}
        </div>
      </div>

      <form className="tracking-add-form" onSubmit={handleSubmit}>
        {error && (
          <ErrorBanner message={error} />
        )}

        <label className="tracking-field">
          <span className="leadero-form-label">
            {getString('tracking-url')} <span className="tracking-required">*</span>
          </span>
          <input
            type="url"
            className="leadero-form-input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={getString('tracking-url-placeholder')}
            required
            autoFocus
            disabled={submitting}
          />
        </label>

        <label className="tracking-field">
          <span className="leadero-form-label">
            {getString('tracking-name')}
          </span>
          <input
            type="text"
            className="leadero-form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={getString('tracking-name-placeholder')}
            disabled={submitting}
          />
        </label>

        <fieldset className="tracking-field">
          <legend className="leadero-form-label">
            {getString('tracking-frequency')}
          </legend>
          <div className="tracking-frequency-options">
            {FREQ_OPTIONS.map((f) => (
              <label
                key={f}
                className={`tracking-freq-option${frequency === f ? ' selected' : ''}`}
              >
                <input
                  type="radio"
                  name="frequency"
                  value={f}
                  checked={frequency === f}
                  onChange={() => setFrequency(f)}
                  disabled={submitting}
                />
                <span className="tracking-freq-label">
                  {getString(`tracking-frequency-${f}`) || f}
                </span>
                <span className="tracking-freq-hint">
                  {getString(`tracking-frequency-${f}-hint`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="tracking-form-actions">
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={onCancel}
            disabled={submitting}
          >
            {getString('tracking-cancel')}
          </Button>
          <Button
            type="submit"
            variant="solid"
            size="md"
            disabled={submitting || !url.trim()}
          >
            {submitting ? getString('tracking-creating') : getString('tracking-add-btn')}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default AddTargetForm;

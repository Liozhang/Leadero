/**
 * ManualEntityForm — Modal form for manually adding or editing a domain entity.
 *
 * Supports all 11 entity types with dynamic metadata fields per type.
 * Used both for "Add new entity" and "Edit existing entity".
 *
 * @module react/components/Discovery/ManualEntityForm
 */

import React, { useState, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { FormInput } from '../ui/FormInput';
import { ENTITY_TYPES, ENTITY_EXTRA_FIELDS } from './constants';
import type { DomainEntity, EntityType } from '../../../types/discovery';
import Button from '../ui/Button';

interface Props {
  domainId: string;
  entity?: DomainEntity | null;
  onSave: (data: {
    domainId: string;
    entityType: EntityType;
    name: string;
    description: string;
    metadata: Record<string, any>;
  }) => Promise<boolean>;
  onCancel: () => void;
}

type TrackingFieldId = 'orcid' | 'openalex_author' | 'openalex_institution';
type TrackingStatus = 'idle' | 'validating' | 'valid' | 'error';

interface TrackingFieldState {
  value: string;
  status: TrackingStatus;
  error: string;
}

const TRACKING_LABEL_KEYS: Record<EntityType, { orcid?: string; openalex_author?: string; openalex_institution?: string }> = {
  researcher:     { orcid: 'discovery-field-orcid', openalex_author: 'discovery-field-openalex-author' },
  lab:            { orcid: 'discovery-field-orcid', openalex_author: 'discovery-field-openalex-author' },
  institution:    { openalex_institution: 'discovery-field-openalex-institution' },
  journal:       {},
  technology:    {},
  company:       {},
  conference:    {},
  funding_agency:{},
  dataset:       {},
  opensource_project: {},
  key_paper:     {},
  patent:        {},
  standard:      {},
  regulation:    {},
  grant:         {},
  // New 7 base dimensions (no orcid/openalex tracking fields)
  person:        {},
  organization:  {},
  venue:         {},
  work:          {},
  method:        {},
  funding:       {},
  policy:        {},
};

export const ManualEntityForm: React.FC<Props> = ({ domainId, entity, onSave, onCancel }) => {
  const isEdit = !!entity;
  // 父组件条件渲染控制显隐——mount 即打开，传 true
  const dialogRef = useDialogFocus<HTMLDivElement>(true);
  const [entityType, setEntityType] = useState<EntityType>(entity?.entity_type || 'researcher');
  const [name, setName] = useState(entity?.name || '');
  const [description, setDescription] = useState(entity?.description || '');
  const [extraFields, setExtraFields] = useState<Record<string, string>>(() => {
    if (entity?.metadata) {
      try { return JSON.parse(entity.metadata); } catch { return {}; }
    }
    return {};
  });
  const [tracking, setTracking] = useState<Record<TrackingFieldId, TrackingFieldState>>(() => {
    if (entity?.metadata) {
      try {
        const meta = JSON.parse(entity.metadata);
        const t = meta.tracking || {};
        return {
          orcid: { value: t.orcid || '', status: 'idle', error: '' },
          openalex_author: { value: t.openalexAuthor || '', status: 'idle', error: '' },
          openalex_institution: { value: t.openalexInstitution || '', status: 'idle', error: '' },
        };
      } catch { /* fall through */ }
    }
    return {
      orcid: { value: '', status: 'idle', error: '' },
      openalex_author: { value: '', status: 'idle', error: '' },
      openalex_institution: { value: '', status: 'idle', error: '' },
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExtraChange = useCallback((key: string, value: string) => {
    setExtraFields(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleTrackingChange = useCallback((fieldId: TrackingFieldId, value: string) => {
    setTracking(prev => ({ ...prev, [fieldId]: { value, status: 'idle', error: '' } }));
  }, []);

  const validateOrcid = useCallback(async (orcid: string) => {
    const trimmed = orcid.trim();
    // Format check
    if (!trimmed.match(/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i)) {
      setTracking(prev => ({
        ...prev,
        orcid: { value: orcid, status: 'error', error: getString('discovery-field-orcid-invalid') },
      }));
      return;
    }

    setTracking(prev => ({
      ...prev,
      orcid: { value: orcid, status: 'validating', error: '' },
    }));

    try {
      const url = `https://api.orcid.org/v3.0/${encodeURIComponent(trimmed)}/person`;
      const response = await Zotero.HTTP.request('GET', url, {
        headers: {
          Accept: 'application/json',
        } as any,
        timeout: 15000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 200 && response.responseText) {
        const data = JSON.parse(response.responseText);
        const given = data?.person?.name?.['given-names']?.value || '';
        const family = data?.person?.name?.family?.value || '';
        const fullName = [given, family].filter(Boolean).join(' ').trim();
        if (fullName) {
          setName(fullName);
        }
        setTracking(prev => ({
          ...prev,
          orcid: { value: orcid, status: 'valid', error: '' },
        }));
      } else {
        setTracking(prev => ({
          ...prev,
          orcid: { value: orcid, status: 'error', error: getString('discovery-field-orcid-not-found') },
        }));
      }
    } catch {
      setTracking(prev => ({
        ...prev,
        orcid: { value: orcid, status: 'error', error: getString('discovery-field-orcid-not-found') },
      }));
    }
  }, []);

  const validateOpenAlexAuthor = useCallback(async (authorId: string) => {
    const trimmed = authorId.trim();
    if (!trimmed) return;
    setTracking(prev => ({
      ...prev,
      openalex_author: { value: authorId, status: 'validating', error: '' },
    }));
    try {
      const url = `https://api.openalex.org/authors/${encodeURIComponent(trimmed)}`;
      const response = await Zotero.HTTP.request('GET', url, {
        headers: { Accept: 'application/json' } as any,
        timeout: 15000,
        errorDelayMax: 0,
      } as any);
      if (response.status === 200 && response.responseText) {
        const data = JSON.parse(response.responseText);
        const displayName = data?.display_name || '';
        if (displayName) {
          setName(displayName);
        }
        setTracking(prev => ({
          ...prev,
          openalex_author: { value: authorId, status: 'valid', error: '' },
        }));
      } else {
        setTracking(prev => ({
          ...prev,
          openalex_author: { value: authorId, status: 'error', error: getString('discovery-field-openalex-not-found') },
        }));
      }
    } catch {
      setTracking(prev => ({
        ...prev,
        openalex_author: { value: authorId, status: 'error', error: getString('discovery-field-openalex-not-found') },
      }));
    }
  }, []);

  const validateOpenAlexInstitution = useCallback(async (institutionId: string) => {
    const trimmed = institutionId.trim();
    if (!trimmed) return;
    setTracking(prev => ({
      ...prev,
      openalex_institution: { value: institutionId, status: 'validating', error: '' },
    }));
    try {
      const url = `https://api.openalex.org/institutions/${encodeURIComponent(trimmed)}`;
      const response = await Zotero.HTTP.request('GET', url, {
        headers: { Accept: 'application/json' } as any,
        timeout: 15000,
        errorDelayMax: 0,
      } as any);
      if (response.status === 200 && response.responseText) {
        const data = JSON.parse(response.responseText);
        const displayName = data?.display_name || '';
        if (displayName) {
          setName(displayName);
        }
        setTracking(prev => ({
          ...prev,
          openalex_institution: { value: institutionId, status: 'valid', error: '' },
        }));
      } else {
        setTracking(prev => ({
          ...prev,
          openalex_institution: { value: institutionId, status: 'error', error: getString('discovery-field-openalex-not-found') },
        }));
      }
    } catch {
      setTracking(prev => ({
        ...prev,
        openalex_institution: { value: institutionId, status: 'error', error: getString('discovery-field-openalex-not-found') },
      }));
    }
  }, []);

  const handleSave = useCallback(async () => {
    if (!name.trim()) {
      setError(getString('discovery-name-required'));
      return;
    }
    if (!description.trim()) {
      setError(getString('discovery-description-required'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const metadata: Record<string, any> = {};
      for (const [key, val] of Object.entries(extraFields)) {
        if (val.trim()) {
          const fieldDef = ENTITY_EXTRA_FIELDS[entityType]?.find(f => f.key === key);
          metadata[key] = fieldDef?.type === 'number' ? Number(val) : val.trim();
        }
      }
      // Build tracking config in EntityTracker-expected format
      const orcidValue = tracking.orcid?.value?.trim();
      const openAlexAuthorValue = tracking.openalex_author?.value?.trim();
      const openAlexInstitutionValue = tracking.openalex_institution?.value?.trim();

      if (orcidValue || openAlexAuthorValue || openAlexInstitutionValue) {
        const trackingConfig: Record<string, any> = {};
        if (orcidValue) {
          trackingConfig.source = 'orcid';
          trackingConfig.identifier = orcidValue;
          if (openAlexAuthorValue) trackingConfig.openalexId = openAlexAuthorValue;
        } else if (openAlexAuthorValue) {
          trackingConfig.source = 'openalex';
          trackingConfig.identifier = openAlexAuthorValue;
        } else if (openAlexInstitutionValue) {
          trackingConfig.source = 'openalex_institution';
          trackingConfig.identifier = openAlexInstitutionValue;
        }
        metadata.tracking = trackingConfig;
      }
      const ok = await onSave({
        domainId,
        entityType,
        name: name.trim(),
        description: description.trim(),
        metadata,
      });
      if (!ok) {
        setError(getString('discovery-save-error'));
      }
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-save-error'));
      setError(msg);
    } finally {
      setSaving(false);
    }
  }, [name, description, entityType, domainId, extraFields, tracking, onSave]);

  const extraFieldDefs = ENTITY_EXTRA_FIELDS[entityType] || [];

  return (
    <div
      className="leadero-dialog-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div
        ref={dialogRef}
        className="leadero-dialog discovery-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? getString('discovery-edit-entity') : getString('discovery-add-entity')}
      >
        {/* Header */}
        <div className="discovery-form-header">
          <span className="discovery-form-title">
            {isEdit
              ? getString('discovery-edit-entity')
              : getString('discovery-add-entity')}
          </span>
          <button onClick={onCancel} className="btn-close">
            ×
          </button>
        </div>

        {/* Body */}
        <div className="discovery-form-body">
          {/* Entity Type */}
          <div className="discovery-form-group">
            <label className="leadero-form-label">
              {getString('common-type')}
            </label>
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as EntityType)}
              disabled={isEdit}
              className="leadero-form-select"
            >
              {ENTITY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{getString(t.labelKey)}</option>
              ))}
            </select>
          </div>

          {/* Name */}
          <FormInput
            label={getString('common-name')}
            value={name}
            onChange={setName}
            placeholder={getString('discovery-entity-name-placeholder')}
            required
          />

          {/* Description */}
          <FormInput
            type="textarea"
            label={getString('discovery-entity-description')}
            value={description}
            onChange={setDescription}
            placeholder={getString('discovery-entity-desc-placeholder')}
          />

          {/* Extra fields */}
          {extraFieldDefs.length > 0 && (
            <div className="discovery-form-extra-fields">
              <div className="discovery-form-extra-fields-title">
                {getString('discovery-entity-details')}
              </div>
              {extraFieldDefs.map((field) => (
                <div key={field.key} className="discovery-form-extra-field-group">
                  <label className="discovery-form-extra-field-label">
                    {getString(field.labelKey)}
                  </label>
                  <input
                    type={field.type}
                    value={extraFields[field.key] || ''}
                    onChange={(e) => handleExtraChange(field.key, e.target.value)}
                    className="discovery-form-extra-field-input"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Tracking fields */}
          {(() => {
            const labelKeys = TRACKING_LABEL_KEYS[entityType];
            if (!labelKeys || (Object.keys(labelKeys).length === 0)) return null;
            const fields: { id: TrackingFieldId; labelKey: string; placeholderKey: string; status: TrackingStatus; error: string }[] = [];
            if (labelKeys.orcid) {
              fields.push({
                id: 'orcid',
                labelKey: labelKeys.orcid,
                placeholderKey: 'discovery-field-orcid-placeholder',
                status: tracking.orcid.status,
                error: tracking.orcid.error,
              });
            }
            if (labelKeys.openalex_author) {
              fields.push({
                id: 'openalex_author',
                labelKey: labelKeys.openalex_author,
                placeholderKey: 'discovery-field-openalex-author-placeholder',
                status: tracking.openalex_author.status,
                error: tracking.openalex_author.error,
              });
            }
            if (labelKeys.openalex_institution) {
              fields.push({
                id: 'openalex_institution',
                labelKey: labelKeys.openalex_institution,
                placeholderKey: 'discovery-field-openalex-institution-placeholder',
                status: tracking.openalex_institution.status,
                error: tracking.openalex_institution.error,
              });
            }
            return (
              <div className="discovery-form-extra-fields">
                <div className="discovery-form-extra-fields-title">
                  {getString('discovery-entity-tracking')}
                </div>
                {fields.map((field) => (
                  <div key={field.id} className="discovery-form-extra-field-group">
                    <label className="discovery-form-extra-field-label">
                      {getString(field.labelKey)}
                    </label>
                    <div className="discovery-tracking-input-row">
                      <input
                        type="text"
                        value={tracking[field.id].value}
                        onChange={(e) => handleTrackingChange(field.id, e.target.value)}
                        onBlur={() => {
                          const val = tracking[field.id].value.trim();
                          if (!val) return;
                          if (field.id === 'orcid') validateOrcid(val);
                          else if (field.id === 'openalex_author') validateOpenAlexAuthor(val);
                          else if (field.id === 'openalex_institution') validateOpenAlexInstitution(val);
                        }}
                        placeholder={getString(field.placeholderKey)}
                        className="discovery-form-extra-field-input"
                      />
                      {field.status === 'validating' && (
                        <span className="discovery-tracking-status discovery-tracking-validating">
                          {getString('discovery-field-orcid-validating')}
                        </span>
                      )}
                      {field.status === 'valid' && (
                        <span className="discovery-tracking-status discovery-tracking-valid">✓</span>
                      )}
                    </div>
                    {field.status === 'error' && field.error && (
                      <div className="discovery-tracking-error">{field.error}</div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}

          {error && (
            <div className="leadero-form-error">{error}</div>
          )}
        </div>

        {/* Footer */}
        <div className="leadero-dialog-actions discovery-form-actions">
          <Button onClick={onCancel} variant="outline" size="md">
            {getString('btn-cancel')}
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            variant="solid"
            size="md"
          >
            {saving
              ? getString('progress-saving')
              : getString('btn-save')}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ManualEntityForm;

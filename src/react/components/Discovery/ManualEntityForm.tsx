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

export const ManualEntityForm: React.FC<Props> = ({ domainId, entity, onSave, onCancel }) => {
  const isEdit = !!entity;
  const [entityType, setEntityType] = useState<EntityType>(entity?.entity_type || 'researcher');
  const [name, setName] = useState(entity?.name || '');
  const [description, setDescription] = useState(entity?.description || '');
  const [extraFields, setExtraFields] = useState<Record<string, string>>(() => {
    if (entity?.metadata) {
      // metadata may be empty string or invalid JSON (e.g. newly created entity);
      // fallback to empty object is intentional — form will show blank fields.
      try { return JSON.parse(entity.metadata); } catch { return {}; }
    }
    return {};
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExtraChange = useCallback((key: string, value: string) => {
    setExtraFields(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleSave = useCallback(async () => {
    if (!name.trim()) {
      setError(getString('discovery-name-required') || 'Name is required');
      return;
    }
    if (!description.trim()) {
      setError(getString('discovery-description-required') || 'Description is required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Build metadata from extra fields that have values
      const metadata: Record<string, any> = {};
      for (const [key, val] of Object.entries(extraFields)) {
        if (val.trim()) {
          const fieldDef = ENTITY_EXTRA_FIELDS[entityType]?.find(f => f.key === key);
          metadata[key] = fieldDef?.type === 'number' ? Number(val) : val.trim();
        }
      }
      const ok = await onSave({
        domainId,
        entityType,
        name: name.trim(),
        description: description.trim(),
        metadata,
      });
      if (!ok) {
        setError(getString('discovery-save-error') || 'Failed to save entity');
      }
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-save-error') || 'Failed to save entity');
      setError(msg);
    } finally {
      setSaving(false);
    }
  }, [name, description, entityType, domainId, extraFields, onSave]);

  const extraFieldDefs = ENTITY_EXTRA_FIELDS[entityType] || [];

  return (
    <div className="leadero-dialog-overlay">
      <div className="leadero-dialog discovery-form-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="discovery-form-header">
          <span className="discovery-form-title">
            {isEdit
              ? (getString('discovery-edit-entity') || 'Edit Entity')
              : (getString('discovery-add-entity') || 'Add Entity')}
          </span>
          <button onClick={onCancel} className="discovery-form-close">
            ×
          </button>
        </div>

        {/* Body */}
        <div className="discovery-form-body">
          {/* Entity Type */}
          <div className="discovery-form-group">
            <label className="leadero-form-label">
              {getString('discovery-entity-type') || 'Type'}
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
            label={getString('discovery-entity-name') || 'Name'}
            value={name}
            onChange={setName}
            placeholder={getString('discovery-entity-name-placeholder') || 'Entity name'}
            required
          />

          {/* Description */}
          <FormInput
            type="textarea"
            label={getString('discovery-entity-description') || 'Description'}
            value={description}
            onChange={setDescription}
            placeholder={getString('discovery-entity-desc-placeholder') || 'Brief description of this entity'}
          />

          {/* Extra fields */}
          {extraFieldDefs.length > 0 && (
            <div className="discovery-form-extra-fields">
              <div className="discovery-form-extra-fields-title">
                {getString('discovery-entity-details') || 'Additional Details'}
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

          {error && (
            <div className="leadero-form-error">{error}</div>
          )}
        </div>

        {/* Footer */}
        <div className="leadero-dialog-actions discovery-form-actions">
          <Button onClick={onCancel} variant="outline" size="md">
            {getString('discovery-cancel') || 'Cancel'}
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            variant="solid"
            size="md"
          >
            {saving
              ? (getString('discovery-saving') || 'Saving...')
              : (getString('discovery-save') || 'Save')}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ManualEntityForm;

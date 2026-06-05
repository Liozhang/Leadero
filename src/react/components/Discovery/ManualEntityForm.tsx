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
import { ENTITY_TYPES, ENTITY_EXTRA_FIELDS } from './constants';
import type { DomainEntity, EntityType } from '../../../types/discovery';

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
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.3)',
    }}>
      <div
        style={{
          background: 'var(--fill-primary)',
          borderRadius: 10,
          border: '1px solid var(--border-primary)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
          width: 440,
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--fill-primary)' }}>
            {isEdit
              ? (getString('discovery-edit-entity') || 'Edit Entity')
              : (getString('discovery-add-entity') || 'Add Entity')}
          </span>
          <button
            onClick={onCancel}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--fill-secondary)', padding: '2px 6px' }}
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: 'auto', padding: 18 }}>
          {/* Entity Type */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4, color: 'var(--fill-secondary)' }}>
              {getString('discovery-entity-type') || 'Type'}
            </label>
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as EntityType)}
              disabled={isEdit}
              style={{
                width: '100%', padding: '7px 10px', borderRadius: 6,
                border: '1px solid var(--border-primary)',
                background: 'var(--fill-primary)', color: 'var(--fill-primary)',
                fontSize: 13, boxSizing: 'border-box',
              }}
            >
              {ENTITY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4, color: 'var(--fill-secondary)' }}>
              {getString('discovery-entity-name') || 'Name'} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={getString('discovery-entity-name-placeholder') || 'Entity name'}
              style={{
                width: '100%', padding: '7px 10px', borderRadius: 6,
                border: '1px solid var(--border-primary)',
                background: 'var(--fill-primary)', color: 'var(--fill-primary)',
                fontSize: 13, boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Description */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4, color: 'var(--fill-secondary)' }}>
              {getString('discovery-entity-description') || 'Description'} *
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={getString('discovery-entity-desc-placeholder') || 'Brief description of this entity'}
              rows={3}
              style={{
                width: '100%', padding: '7px 10px', borderRadius: 6,
                border: '1px solid var(--border-primary)',
                background: 'var(--fill-primary)', color: 'var(--fill-primary)',
                fontSize: 13, boxSizing: 'border-box', resize: 'vertical',
              }}
            />
          </div>

          {/* Extra fields */}
          {extraFieldDefs.length > 0 && (
            <div style={{
              padding: 10, borderRadius: 6,
              background: 'var(--fill-tertiary)',
              marginBottom: 14,
            }}>
              <div style={{ fontSize: 11, fontWeight: 500, marginBottom: 8, color: 'var(--fill-secondary)' }}>
                {getString('discovery-entity-details') || 'Additional Details'}
              </div>
              {extraFieldDefs.map((field) => (
                <div key={field.key} style={{ marginBottom: 8 }}>
                  <label style={{ display: 'block', fontSize: 11, marginBottom: 2, color: 'var(--fill-tertiary)' }}>
                    {field.label}
                  </label>
                  <input
                    type={field.type}
                    value={extraFields[field.key] || ''}
                    onChange={(e) => handleExtraChange(field.key, e.target.value)}
                    style={{
                      width: '100%', padding: '6px 8px', borderRadius: 4,
                      border: '1px solid var(--border-primary)',
                      background: 'var(--fill-primary)', color: 'var(--fill-primary)',
                      fontSize: 12, boxSizing: 'border-box',
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {error && (
            <div style={{ color: '#dc2626', fontSize: 12, padding: '6px 10px', background: '#fef2f2', borderRadius: 4 }}>
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '12px 18px', borderTop: '1px solid var(--border-primary)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            onClick={onCancel}
            style={{
              padding: '7px 16px', borderRadius: 6,
              border: '1px solid var(--border-primary)',
              background: 'var(--fill-primary)', color: 'var(--fill-primary)',
              cursor: 'pointer', fontSize: 12,
            }}
          >
            {getString('discovery-cancel') || 'Cancel'}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '7px 16px', borderRadius: 6, border: 'none',
              background: saving ? 'var(--fill-tertiary)' : 'var(--accent-primary)',
              color: saving ? 'var(--fill-secondary)' : '#fff',
              cursor: saving ? 'default' : 'pointer',
              fontSize: 12, fontWeight: 500,
            }}
          >
            {saving
              ? (getString('discovery-saving') || 'Saving...')
              : (getString('discovery-save') || 'Save')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ManualEntityForm;
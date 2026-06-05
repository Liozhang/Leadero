/**
 * FormInput — Unified form input component for Discovery forms.
 *
 * Supports text, number, and textarea types with label, required marker,
 * and error display. Used by ManualEntityForm and DomainCreateWizard.
 *
 * @module react/components/ui/FormInput
 */

import React from 'react';

interface FormInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: 'text' | 'number' | 'textarea';
  required?: boolean;
  error?: string | null;
  className?: string;
  style?: React.CSSProperties;
}

export function FormInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required = false,
  error = null,
  className,
  style,
}: FormInputProps): React.ReactElement {
  const inputClass = type === 'textarea' ? 'discovery-form-textarea' : 'discovery-form-input';

  return (
    <div className={className} style={style}>
      <label className="discovery-form-label">
        {label}
        {required && <span style={{ color: 'var(--accent-red, #dc2626)', marginLeft: 2 }}>*</span>}
      </label>
      {type === 'textarea' ? (
        <textarea
          className={inputClass}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={3}
        />
      ) : (
        <input
          className={inputClass}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      )}
      {error && <div className="discovery-form-error">{error}</div>}
    </div>
  );
}

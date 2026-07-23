import React, { useEffect, useState } from 'react';
import { getString } from '../../../utils/locale';
import { toErrorMessage } from '../../../utils/error';
import { brainRequest } from '../shared';
import { useToast } from '../../ui/Toast';
import Button from '../../ui/Button';

interface Inquiry {
  id: number;
  question: string;
  status: string;
  scopeType: string;
}

export function LensInquirySelector({
  selectedId,
  onSelect,
}: {
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}): React.ReactElement {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    brainRequest<{ items: Inquiry[] }>('lens.listInquiries', {}).then(
      (res) => setInquiries(res?.items ?? []),
      () => setInquiries([]),
    );
  }, []);

  async function handleCreate() {
    const question = inputValue.trim();
    if (!question) return;
    try {
      const res = await brainRequest<{ id: number }>('lens.createInquiry', {
        question,
        scopeType: 'mixed',
        scope: {},
      });
      if (!res) {
        throw new Error(getString('lens-inquiry-create') + ': no id returned');
      }
      onSelect(res.id);
      const refreshed = await brainRequest<{ items: Inquiry[] }>(
        'lens.listInquiries',
        {},
      );
      setInquiries(refreshed?.items ?? []);
      setCreating(false);
      setInputValue('');
    } catch (e) {
      toast.error(`${getString('lens-inquiry-create-failed')}: ${toErrorMessage(e)}`);
    }
  }

  return (
    <div className="lens-inquiry-selector">
      <select
        className="lens-inquiry-select"
        value={selectedId ?? ''}
        onChange={(e) =>
          onSelect(e.target.value ? Number(e.target.value) : null)
        }
      >
        <option value="">{getString('lens-empty-no-inquiry')}</option>
        {inquiries.map((i) => (
          <option key={i.id} value={i.id}>
            #{i.id} · {i.question}
          </option>
        ))}
      </select>
      {creating ? (
        <div className="lens-inquiry-create-inline">
          <input
            className="leadero-form-input lens-inquiry-create-input"
            type="text"
            placeholder={getString('lens-inquiry-question')}
            value={inputValue}
            autoFocus
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); handleCreate(); }
              if (e.key === 'Escape') { setCreating(false); setInputValue(''); }
            }}
          />
          <Button size="compact" variant="solid" onClick={handleCreate} disabled={!inputValue.trim()}>
            {getString('common-done')}
          </Button>
          <Button size="compact" variant="ghost" onClick={() => { setCreating(false); setInputValue(''); }}>
            {getString('btn-cancel')}
          </Button>
        </div>
      ) : (
        <Button size="compact" variant="outline" onClick={() => setCreating(true)}>
          + {getString('lens-inquiry-create')}
        </Button>
      )}
    </div>
  );
}

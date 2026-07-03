import React, { useEffect, useState } from 'react';
import { getString } from '../../../utils/locale';
import { brainRequest } from '../shared';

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

  useEffect(() => {
    brainRequest<{ items: Inquiry[] }>('lens.listInquiries', {}).then(
      (res) => setInquiries(res.items ?? []),
      () => setInquiries([]),
    );
  }, []);

  async function handleCreate() {
    const question = window.prompt(getString('lens-inquiry-question'));
    if (!question) return;
    const res = await brainRequest<{ id: number }>('lens.createInquiry', {
      question,
      scopeType: 'mixed',
      scope: {},
    });
    onSelect(res.id);
    const refreshed = await brainRequest<{ items: Inquiry[] }>(
      'lens.listInquiries',
      {},
    );
    setInquiries(refreshed.items ?? []);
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
      <button
        type="button"
        className="lens-inquiry-create-btn"
        onClick={handleCreate}
      >
        + {getString('lens-inquiry-create')}
      </button>
    </div>
  );
}

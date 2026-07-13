import React, { useEffect, useState } from 'react';
import { getString } from '../../../utils/locale';
import { toErrorMessage } from '../../../utils/error';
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
      (res) => setInquiries(res?.items ?? []),
      () => setInquiries([]),
    );
  }, []);

  async function handleCreate() {
    const question = window.prompt(getString('lens-inquiry-question'));
    if (!question) return;
    try {
      const res = await brainRequest<{ id: number }>('lens.createInquiry', {
        question,
        scopeType: 'mixed',
        scope: {},
      });
      // bridgeRequest may return null when the bridge is unavailable or the
      // response carries no data — treat as a creation failure.
      if (!res) {
        throw new Error(getString('lens-inquiry-create') + ': no id returned');
      }
      onSelect(res.id);
      const refreshed = await brainRequest<{ items: Inquiry[] }>(
        'lens.listInquiries',
        {},
      );
      setInquiries(refreshed?.items ?? []);
    } catch (e) {
      // CLAUDE.md: 用户操作必须有反馈（成功/失败都需可见反馈，不允许静默无响应）
      window.alert(
        `${getString('lens-inquiry-create')} failed: ${
          toErrorMessage(e)
        }`,
      );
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

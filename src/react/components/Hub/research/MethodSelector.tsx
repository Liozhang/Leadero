/**
 * MethodSelector — new-research method picker + form (spec §9).
 *
 * 2×2 preset grid: research-task enabled (shows NewResearchForm), the other
 * three methods (literature-scan / citation-trace / gap-analysis) are P3b and
 * disabled + greyed. Only the enabled method renders the form below the grid.
 *
 * i18n keys + CSS classes are added in Task 7; this component only emits the
 * key/class strings.
 */

import { useState } from 'react';
import { getString } from '../../../utils/locale';
import { useResearchHubContext } from './ResearchHubContext';
import { NewResearchForm } from '../../Research/NewResearchForm';
import type { ResearchMethod } from './methodBadge';

const METHODS: { id: ResearchMethod; labelKey: string; descKey: string; enabled: boolean }[] = [
  { id: 'research-task', labelKey: 'hub-research-method-research', descKey: 'hub-research-method-research-desc', enabled: true },
  { id: 'literature-scan', labelKey: 'hub-research-method-scan', descKey: 'hub-research-method-scan-desc', enabled: false },
  { id: 'citation-trace', labelKey: 'hub-research-method-cite', descKey: 'hub-research-method-cite-desc', enabled: false },
  { id: 'gap-analysis', labelKey: 'hub-research-method-gap', descKey: 'hub-research-method-gap-desc', enabled: false },
];

export function MethodSelector(): React.ReactElement {
  const [method, setMethod] = useState<ResearchMethod>('research-task');
  const { handleStartResearch, cancelNew } = useResearchHubContext();
  return (
    <div className="hub-research-method-selector">
      <div className="hub-research-method-grid">
        {METHODS.map(m => (
          <button
            key={m.id}
            disabled={!m.enabled}
            className={`hub-research-method-card${method === m.id ? ' active' : ''}${m.enabled ? '' : ' p3b'}`}
            onClick={() => m.enabled && setMethod(m.id)}
          >
            <span className="hub-research-method-name">{getString(m.labelKey)}</span>
            <span className="hub-research-method-desc">{getString(m.descKey)}</span>
            {!m.enabled && <span className="hub-research-method-p3b">{getString('hub-research-method-p3b')}</span>}
          </button>
        ))}
      </div>
      {/* research-task 生效 → 显示 NewResearchForm 表单；其他方法禁用不显示表单 */}
      {method === 'research-task' && (
        <NewResearchForm onStart={handleStartResearch} onCancel={cancelNew} />
      )}
    </div>
  );
}

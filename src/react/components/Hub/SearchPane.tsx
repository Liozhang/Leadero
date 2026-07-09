/**
 * SearchPane — Hub 搜索功能区主窗。
 * Semantic / Literature 两模式 toggle（spec §7.1），复用既有 dashboard。
 */
import { useState } from 'react';
import { getString } from '../../utils/locale';
import { SemanticDashboard } from '../Semantic/SemanticDashboard';
import { LiteratureSearchDashboard } from '../LiteratureSearch/LiteratureSearchDashboard';

type SearchMode = 'semantic' | 'literature';

export function SearchPane(): React.ReactElement {
  const [mode, setMode] = useState<SearchMode>('semantic');
  return (
    <div className="hub-search-pane">
      <div className="hub-search-mode-toggle" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'semantic'}
          className={`hub-search-mode-btn${mode === 'semantic' ? ' active' : ''}`}
          onClick={() => setMode('semantic')}
        >
          {getString('hub-search-mode-semantic')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'literature'}
          className={`hub-search-mode-btn${mode === 'literature' ? ' active' : ''}`}
          onClick={() => setMode('literature')}
        >
          {getString('hub-search-mode-literature')}
        </button>
      </div>
      <div className="hub-search-mode-content">
        {mode === 'semantic' ? <SemanticDashboard /> : <LiteratureSearchDashboard />}
      </div>
    </div>
  );
}

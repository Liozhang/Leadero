import { useCallback } from 'react';
import { getString } from '../../utils/locale';
import { HUB_TAB_ORDER } from './hubTypes';
import type { HubFunc } from './hubTypes';

const TAB_LABELS: Record<HubFunc, string> = {
  graph: 'hub-tab-graph', search: 'hub-tab-search', research: 'hub-tab-research',
  following: 'hub-tab-following', stats: 'hub-tab-stats', brain: 'hub-tab-brain',
};

export function HubTopTabs({
  active,
  onChange,
}: {
  active: HubFunc;
  onChange: (f: HubFunc) => void;
}): React.ReactElement {
  // WAI-ARIA tablist 模式：roving tabindex + 箭头键导航
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    const idx = HUB_TAB_ORDER.indexOf(active);
    let nextIdx = -1;
    switch (e.key) {
      case 'ArrowRight': nextIdx = (idx + 1) % HUB_TAB_ORDER.length; break;
      case 'ArrowLeft':  nextIdx = (idx - 1 + HUB_TAB_ORDER.length) % HUB_TAB_ORDER.length; break;
      case 'Home':       nextIdx = 0; break;
      case 'End':        nextIdx = HUB_TAB_ORDER.length - 1; break;
      default: return;
    }
    e.preventDefault();
    onChange(HUB_TAB_ORDER[nextIdx]);
  }, [active, onChange]);

  return (
    <div className="hub-functabs" role="tablist" onKeyDown={handleKeyDown}>
      {HUB_TAB_ORDER.map((f) => (
        <button
          type="button"
          key={f}
          className={`hub-functab${active === f ? ' active' : ''}`}
          role="tab"
          aria-selected={active === f}
          tabIndex={active === f ? 0 : -1}
          onClick={() => onChange(f)}
        >
          {getString(TAB_LABELS[f])}
        </button>
      ))}
    </div>
  );
}

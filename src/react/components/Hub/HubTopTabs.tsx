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
  return (
    <div className="hub-functabs" role="tablist">
      {HUB_TAB_ORDER.map((f) => (
        <button
          key={f}
          className={`hub-functab${active === f ? ' active' : ''}`}
          role="tab"
          aria-selected={active === f}
          onClick={() => onChange(f)}
        >
          {getString(TAB_LABELS[f])}
        </button>
      ))}
    </div>
  );
}

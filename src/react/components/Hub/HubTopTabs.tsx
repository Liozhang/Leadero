import { getString } from '../../utils/locale';
import { HUB_TAB_ORDER } from './hubTypes';
import type { HubFunc } from './hubTypes';

const TAB_LABELS: Record<HubFunc, string> = {
  graph: 'hub-tab-graph', search: 'hub-tab-search', research: 'hub-tab-research',
  tracking: 'hub-tab-tracking', chat: 'hub-tab-chat', stats: 'hub-tab-stats',
  settings: 'hub-tab-settings',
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
      <div className="hub-functab-sep" />
      <button
        className={`hub-functab settings${active === 'settings' ? ' active' : ''}`}
        role="tab"
        aria-selected={active === 'settings'}
        onClick={() => onChange('settings')}
        aria-label={getString('hub-tab-settings')}
      >
        {getString('hub-tab-settings')}
      </button>
    </div>
  );
}

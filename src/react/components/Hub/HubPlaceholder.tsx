import { getString } from '../../utils/locale';
import type { HubFunc } from './hubTypes';

const FUNC_NAMES: Record<HubFunc, string> = {
  graph: 'hub-tab-graph', search: 'hub-tab-search', research: 'hub-tab-research',
  tracking: 'hub-tab-tracking', chat: 'hub-tab-chat', stats: 'hub-tab-stats',
  settings: 'hub-tab-settings',
};

export function HubPlaceholder({ func }: { func: HubFunc }): React.ReactElement {
  const name = getString(FUNC_NAMES[func]);
  return (
    <div className="hub-placeholder">
      <h2 className="hub-placeholder-title">{name}</h2>
      <p className="hub-placeholder-desc">
        {getString('hub-placeholder-pending', { args: { name } })}
      </p>
    </div>
  );
}

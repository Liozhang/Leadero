import { getString } from '../../utils/locale';
import { HUB_TAB_ORDER } from './hubTypes';
import type { HubFunc } from './hubTypes';
import { TabBar, type TabConfig } from '../ui/Tab';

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
  const tabs: TabConfig[] = HUB_TAB_ORDER.map(f => ({
    id: f,
    label: getString(TAB_LABELS[f]),
  }));

  return (
    <TabBar
      variant="solid"
      activeId={active}
      tabs={tabs}
      onChange={id => onChange(id as HubFunc)}
      className="hub-functabs"
    />
  );
}

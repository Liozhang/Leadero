import { getString } from '../../utils/locale';
import { HUB_TAB_ORDER } from './hubTypes';
import type { HubFunc } from './hubTypes';
import { TabBar, type TabConfig } from '../ui/Tab';
import {
  ShareNetworkIconSvg,
  BrainIconSvg,
  SearchIconSvg,
  FlaskIconSvg,
  RssIconSvg,
  BarChartIconSvg,
} from '../../utils/icons';

/** 每个功能区配一个语义图标，与下方 sub-tab 的带图标风格统一。 */
const TAB_META: Record<HubFunc, { labelKey: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }> = {
  graph:     { labelKey: 'hub-tab-graph',     icon: ShareNetworkIconSvg },
  brain:     { labelKey: 'hub-tab-brain',     icon: BrainIconSvg },
  search:    { labelKey: 'hub-tab-search',    icon: SearchIconSvg },
  research:  { labelKey: 'hub-tab-research',  icon: FlaskIconSvg },
  following: { labelKey: 'hub-tab-following', icon: RssIconSvg },
  stats:     { labelKey: 'hub-tab-stats',     icon: BarChartIconSvg },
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
    label: getString(TAB_META[f].labelKey),
    icon: TAB_META[f].icon,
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

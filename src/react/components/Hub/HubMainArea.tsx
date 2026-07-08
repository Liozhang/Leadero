import { getString } from '../../utils/locale';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubPlaceholder } from './HubPlaceholder';

export function HubMainArea({ func }: { func: HubFunc }): React.ReactElement {
  const cfg = HUB_FUNCS[func];
  return (
    <main className="hub-main">
      <div className="hub-breadcrumb">
        <span className="crumb current">{getString(cfg.crumbKey)}</span>
        <span className="crumb-spacer" />
        {cfg.ctxPill && (
          <span className="hub-ctx-pill">{getString('hub-ctx-pill')}</span>
        )}
      </div>
      <div className="hub-toolbar hub-toolbar-placeholder" />
      <div className="hub-content">
        <HubPlaceholder func={func} />
      </div>
    </main>
  );
}

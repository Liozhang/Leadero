/**
 * ItemDeleteObserver — cascade-cleanup tracking state when Zotero Items are deleted.
 *
 * Registered lazily in servicesInit; unregistered in shutdownSequence.
 * Uses a separate Notifier observer to keep tracking concerns decoupled from
 * the main notifier in basic.ts.
 *
 * @module core/tracking/ItemDeleteObserver
 */

let _observerId: string | null = null;

export function registerItemDeleteObserver(): void {
  if (_observerId) return;
  try {
    _observerId = Zotero.Notifier.registerObserver(
      {
        notify(event: string, type: string, ids: (string | number)[]): void {
          if (type !== 'item' || event !== 'delete') return;
          // setTimeout per CLAUDE.md: decouple async work from Gecko event handler.
          setTimeout(() => {
            for (const raw of ids) {
              const itemId = typeof raw === 'number' ? raw : parseInt(String(raw), 10);
              if (isNaN(itemId)) continue;
              // Legacy item-tracking cleanup.
              import('./ChangeTracker')
                .then((m) => m.ChangeTracker.untrackItem(itemId))
                .catch(() => {});
              // Unified tracking cleanup (T8): delete any entity whose
              // metadata.zoteroItemId matches the deleted Zotero Item. CASCADE
              // in the schema removes its events + theme links automatically.
              import('./EntityStore')
                .then(async (m) => {
                  try {
                    const entities = await m.default.listTrackable();
                    for (const e of entities) {
                      if (e.metadata?.zoteroItemId === itemId) {
                        await m.default.delete(e.id);
                        Zotero.debug(`[Leadero] ItemDeleteObserver: cascaded unified entity ${e.id} for deleted item ${itemId}`);
                      }
                    }
                  } catch (err) {
                    Zotero.debug(`[Leadero] ItemDeleteObserver: unified cleanup failed: ${err}`);
                  }
                })
                .catch(() => {});
            }
          }, 0);
        },
      },
      ['item'],
      'leaderoItemTracker',
    );
  } catch (e) {
    Zotero.debug("[Leadero] ItemDeleteObserver: " + e);
    // Notifier unavailable — skip silently.
  }
}

export function unregisterItemDeleteObserver(): void {
  if (!_observerId) return;
  try {
    Zotero.Notifier.unregisterObserver(_observerId);
  } catch (e) {
    Zotero.debug("[Leadero] ItemDeleteObserver: " + e);
    // best-effort
  }
  _observerId = null;
}

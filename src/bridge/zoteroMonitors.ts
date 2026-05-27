/**
 * Zotero selection & collection monitors — shared between bridges.
 *
 * Both ChatWindowBridge and SidebarBridge need to push Zotero
 * item/collection context to React.  This module extracts that
 * duplicated logic into a single place.
 *
 * Normalized event payloads:
 *   zotero_selection_changed: { type, sessionId, info: { items } }
 *   zotero_collection_changed: { type, sessionId, info: { collection } }
 */

export interface ZoteroMonitorDeps {
  /** Send a progress event to React */
  notify: (channel: 'progress', event: any) => void;
  /** Get current session ID */
  getSessionId: () => string;
  /** Register a cleanup callback */
  addCleanup: (fn: () => void) => void;
}

const TAG = '[Leadero] ZoteroMonitors';

/**
 * Start both selection and collection monitors.
 * Cleanup is registered via deps.addCleanup — no return value needed.
 */
export function startZoteroMonitors(deps: ZoteroMonitorDeps): void {
  monitorSelection(deps);
  monitorCollection(deps);
}

// ── Selection ─────────────────────────────────────────

function monitorSelection({ notify, getSessionId, addCleanup }: ZoteroMonitorDeps): void {
  try {
    const zp = (Zotero as any).getActiveZoteroPane?.();
    if (!zp?.itemsView) return;
    const itemsView = zp.itemsView;

    const notifySelection = () => {
      try {
        const selected = zp.getSelectedItems();
        if (!selected?.length) return;
        const items = selected.map((item: any) => ({
          id: item.id,
          title: item.getDisplayTitle(),
          itemType: item.itemType,
        }));
        notify('progress', {
          type: 'zotero_selection_changed',
          sessionId: getSessionId(),
          info: { items },
        });
      } catch (e) { Zotero.debug(`${TAG} selection error: ${e}`); }
    };

    itemsView.onSelect.addListener(notifySelection);
    addCleanup(() => {
      try { itemsView.onSelect.removeListener(notifySelection); }
      catch (e) { Zotero.debug(`${TAG} selection removeListener error: ${e}`); }
    });

    // Emit initial selection state so chips appear for already-selected items
    notifySelection();
  } catch (e) { Zotero.debug(`${TAG} itemsView setup error: ${e}`); }
}

// ── Collection ────────────────────────────────────────

function monitorCollection({ notify, getSessionId, addCleanup }: ZoteroMonitorDeps): void {
  try {
    const zp = (Zotero as any).getActiveZoteroPane?.();
    if (!zp) return;

    const notifyCollection = () => {
      try {
        const col = zp.getSelectedCollection?.();
        if (!col) return;
        notify('progress', {
          type: 'zotero_collection_changed',
          sessionId: getSessionId(),
          info: {
            collection: {
              id: col.id,
              name: col.name,
              itemCount: col.getChildItems?.()?.length ?? 0,
            },
          },
        });
      } catch (e) { Zotero.debug(`${TAG} collection error: ${e}`); }
    };

    if (zp.collectionsView?.onSelect) {
      zp.collectionsView.onSelect.addListener(notifyCollection);
      addCleanup(() => {
        try { zp.collectionsView?.onSelect.removeListener(notifyCollection); }
        catch { /* cleanup */ }
      });
    }

    // Emit initial collection state so chip appears for already-selected collection
    notifyCollection();
  } catch (e) { Zotero.debug(`${TAG} collection monitor setup error: ${e}`); }
}

/**
 * SoulTab — Soul selection and preview.
 */

import React, { useState, useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { soulsAtom } from '../../atoms/sidebar';
import { activeSoulIdAtom } from '../../atoms/chat';
import { sendToBackend } from '../../utils/bridge';

export function SoulTab() {
  const api = (window as any).leaderoAPI;
  const souls = useAtomValue(soulsAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const setActiveSoulId = useSetAtom(activeSoulIdAtom);
  const [selectedId, setSelectedId] = useState(activeSoulId);
  const [activeSoul, setActiveSoul] = useState<any>(null);

  useEffect(() => {
    setSelectedId(activeSoulId);
  }, [activeSoulId]);

  useEffect(() => {
    const soul = souls.find((s) => s.id === selectedId);
    setActiveSoul(soul || null);
  }, [souls, selectedId]);

  function handleSelect(id: string) {
    setSelectedId(id);
    setActiveSoulId(id);
    sendToBackend('switchSoul', { soulId: id });
  }

  if (souls.length === 0) {
    return (
      <div className="settings-section">
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>No souls available</div>
      </div>
    );
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">Select Soul</div>
      {souls.map((soul) => (
        <div
          key={soul.id}
          className={`settings-soul-item${selectedId === soul.id ? ' active' : ''}`}
          onClick={() => handleSelect(soul.id)}
        >
          <div className="settings-soul-name">{soul.name}</div>
          {soul.personality && (
            <div className="settings-soul-desc">{soul.personality.substring(0, 60)}</div>
          )}
        </div>
      ))}

      {activeSoul && (
        <>
          <div className="settings-section-title" style={{ marginTop: 16 }}>Soul Details</div>
          {activeSoul.personality && (
            <div className="settings-detail">
              <div className="settings-detail-label">Personality</div>
              <div className="settings-detail-value">{activeSoul.personality}</div>
            </div>
          )}
          {activeSoul.values && (
            <div className="settings-detail">
              <div className="settings-detail-label">Values</div>
              <div className="settings-detail-value">{activeSoul.values}</div>
            </div>
          )}
          {activeSoul.constraints && (
            <div className="settings-detail">
              <div className="settings-detail-label">Constraints</div>
              <div className="settings-detail-value">{activeSoul.constraints}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

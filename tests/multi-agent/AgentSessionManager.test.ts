import { describe, it, expect, beforeEach } from 'vitest';
import { AgentSessionManager } from '../../src/core/agent/AgentSessionManager';

describe('AgentSessionManager multi-leader', () => {
  let mgr: AgentSessionManager;

  beforeEach(() => {
    // Constructor is public to allow tests to create isolated instances
    // (singleton is still the production entry via getInstance()).
    mgr = new AgentSessionManager();
  });

  it('tracks leader per-session independently', () => {
    mgr.setCurrentLeaderId('session-a', 'leader-A');
    mgr.setCurrentLeaderId('session-b', 'leader-B');
    expect(mgr.getCurrentLeaderId('session-a')).toBe('leader-A');
    expect(mgr.getCurrentLeaderId('session-b')).toBe('leader-B');
  });

  it('returns null for unknown session', () => {
    expect(mgr.getCurrentLeaderId('never-set')).toBeNull();
  });

  it('clears leader for specific session', () => {
    mgr.setCurrentLeaderId('session-a', 'leader-A');
    mgr.clearCurrentLeaderId('session-a');
    expect(mgr.getCurrentLeaderId('session-a')).toBeNull();
  });

  it('listActiveLeaderSessions returns all active', () => {
    mgr.setCurrentLeaderId('s1', 'l1');
    mgr.setCurrentLeaderId('s2', 'l2');
    const active = mgr.listActiveLeaderSessions();
    expect(active).toHaveLength(2);
    expect(active.map(a => a.sessionId).sort()).toEqual(['s1', 's2']);
  });

  it('clears leadership when setCurrentLeaderId called with null', () => {
    mgr.setCurrentLeaderId('s1', 'l1');
    mgr.setCurrentLeaderId('s1', null);
    expect(mgr.getCurrentLeaderId('s1')).toBeNull();
    expect(mgr.listActiveLeaderSessions()).toHaveLength(0);
  });
});

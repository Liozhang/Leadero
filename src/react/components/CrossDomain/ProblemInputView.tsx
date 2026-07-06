/**
 * ProblemInputView — Phase 1: User describes their technical problem.
 */

import React, { useState } from 'react';
import { useCrossDomain } from '../../hooks/useCrossDomain';
import { getString } from '../../utils/locale';

export function ProblemInputView() {
  const { createSession, startAnalysis } = useCrossDomain();
  const [problem, setProblem] = useState('');
  const [domain, setDomain] = useState('');
  const [constraints, setConstraints] = useState('');
  const [goal, setGoal] = useState('');

  const handleSubmit = async () => {
    if (!problem.trim()) return;
    const session = await createSession(problem, {
      domain: domain || undefined,
      constraints: constraints ? constraints.split('\n').filter(Boolean) : undefined,
      goal: goal || undefined,
    });
    await startAnalysis(session.id);
  };

  return (
    <div className="problemInput">
      <h2>{getString('cd-problem-title')}</h2>
      <p className="hint">
        {getString('cd-problem-hint')}
      </p>
      <textarea
        className="problemTextarea"
        value={problem}
        onChange={e => setProblem(e.target.value)}
        placeholder={getString('cd-problem-placeholder')}
        rows={6}
      />
      <div className="optionalFields">
        <div className="field">
          <label>{getString('cd-domain-label')}</label>
          <input
            type="text"
            value={domain}
            onChange={e => setDomain(e.target.value)}
            placeholder={getString('cd-domain-placeholder')}
          />
        </div>
        <div className="field">
          <label>{getString('cd-constraints-label')}</label>
          <textarea
            value={constraints}
            onChange={e => setConstraints(e.target.value)}
            placeholder={getString('cd-constraints-placeholder')}
            rows={3}
          />
        </div>
        <div className="field">
          <label>{getString('cd-goal-label')}</label>
          <input
            type="text"
            value={goal}
            onChange={e => setGoal(e.target.value)}
            placeholder={getString('cd-goal-placeholder')}
          />
        </div>
      </div>
      <button
        className="submitBtn"
        onClick={handleSubmit}
        disabled={!problem.trim()}
      >
        {getString('cd-submit-btn')}
      </button>
    </div>
  );
}

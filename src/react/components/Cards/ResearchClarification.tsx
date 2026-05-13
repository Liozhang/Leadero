/**
 * ResearchClarification — Structured questions with inputs and default tags.
 */

import React, { useRef, useState } from 'react';
import { getString } from '../../utils/locale';
import { escapeHtml } from '../../utils/escapeHtml';

export interface ClarificationQuestion {
  id: string;
  question: string;
  type?: 'text' | 'select';
  options?: string[];
}

export interface ResearchClarificationProps {
  questions: ClarificationQuestion[];
  savedAnswers: Map<string, string>;
  onAnswer: (answers: Map<string, string>) => void;
  onSkip: () => void;
}

export function ResearchClarification({
  questions,
  savedAnswers,
  onAnswer,
  onSkip,
}: ResearchClarificationProps) {
  const answersRef = useRef(new Map(savedAnswers));
  const [, forceUpdate] = useState(0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const formData = new FormData(e.target as HTMLFormElement);
    const answers = new Map<string, string>();
    for (const q of questions) {
      const val = formData.get(`q-${q.id}`) as string;
      answers.set(q.id, val || '');
    }
    onAnswer(answers);
  }

  return (
    <div className="research-card clarification-card">
      <div className="research-card-header">{getString('research-clarification-title')}</div>
      <form onSubmit={handleSubmit}>
        {questions.map((q) => (
          <div key={q.id} className="research-question">
            <label className="research-question-label">{escapeHtml(q.question)}</label>
            {q.type === 'select' && q.options ? (
              <div className="research-tags">
                {q.options.map((opt) => (
                  <span
                    key={opt}
                    className={`research-tag${answersRef.current.get(q.id) === opt ? ' selected' : ''}`}
                    onClick={() => {
                      answersRef.current.set(q.id, opt);
                      forceUpdate((n) => n + 1);
                    }}
                  >
                    {escapeHtml(opt)}
                  </span>
                ))}
              </div>
            ) : null}
            <input
              type="text"
              name={`q-${q.id}`}
              className="research-input"
              defaultValue={savedAnswers.get(q.id) || ''}
              data-qid={q.id}
            />
          </div>
        ))}
        <div className="research-card-actions">
          <button type="submit" className="research-btn research-btn-start">
            {getString('research-submit-answers')}
          </button>
          <button type="button" className="research-btn research-btn-cancel" onClick={onSkip}>
            {getString('research-skip-clarification')}
          </button>
        </div>
      </form>
    </div>
  );
}


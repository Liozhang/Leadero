/**
 * CodeResultDisplay — Renders code execution results.
 */

import React from 'react';
import { getString } from '../../../utils/locale';

interface CodeResultDisplayProps {
  result: any;
}

export const CodeResultDisplay: React.FC<CodeResultDisplayProps> = ({ result }) => {
  // Handle various result shapes from Execute Code
  let output = '';
  let exitCode = null;
  let error = false;

  if (typeof result === 'string') {
    output = result;
  } else if (result) {
    output = result.output || result.stdout || result.result || '';
    exitCode = result.exitCode ?? result.code ?? null;
    error = result.error || result.stderr ? true : false;
    if (result.stderr) {
      output += (output ? '\n' : '') + result.stderr;
    }
  }

  if (!output && exitCode === null) {
    return <div className="tool-result-code-output">{getString('tool-result-no-output')}</div>;
  }

  return (
    <div className={`tool-result-code${error ? ' error' : ''}`}>
      <pre className="tool-result-code-output">{output}</pre>
      {exitCode !== null && (
        <div className="tool-result-code-exit">
          {getString('tool-result-exit-code')}{exitCode}
        </div>
      )}
    </div>
  );
};

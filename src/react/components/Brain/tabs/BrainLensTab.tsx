import React from 'react';
import { getString } from '../../../utils/locale';

export function BrainLensTab(): React.ReactElement {
  return (
    <div className="brain-lens-tab">
      <h2 className="brain-lens-title">
        {getString('lens-tab-title')}
      </h2>
      <p className="brain-lens-empty">
        {getString('lens-empty-no-inquiry')}
      </p>
    </div>
  );
}

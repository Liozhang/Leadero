/**
 * StepIndicator — Step progress indicator for DomainCreateWizard.
 *
 * Renders a horizontal list of labeled steps with active/completed states,
 * connecting lines between steps, and ARIA accessibility.
 *
 * @module react/components/ui/StepIndicator
 */

import React from 'react';

interface StepIndicatorProps {
  steps: string[];
  current: number;
  className?: string;
}

export function StepIndicator({
  steps,
  current,
  className,
}: StepIndicatorProps): React.ReactElement {
  return (
    <div
      className={`discovery-wizard-steps${className ? ` ${className}` : ''}`}
      role="list"
    >
      {steps.map((stepLabel, i) => {
        const isActive = current === i;
        const isCompleted = current > i;

        const stepClasses = [
          'discovery-wizard-step',
          isActive ? 'active' : '',
          isCompleted ? 'completed' : '',
        ].filter(Boolean).join(' ');

        const connectorClasses = [
          'discovery-wizard-connector',
          isCompleted ? 'completed' : '',
        ].filter(Boolean).join(' ');

        return (
          <React.Fragment key={i}>
            {i > 0 && <div className={connectorClasses} />}
            <div
              className={stepClasses}
              role="listitem"
              aria-current={isActive ? 'step' : undefined}
            >
              <span className="step-number">{i + 1}</span>
              <span className="step-label">{stepLabel}</span>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

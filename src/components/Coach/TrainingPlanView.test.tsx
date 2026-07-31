import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import TrainingPlanView, { type TrainingDefaults } from './TrainingPlanView.tsx';

const DEFAULTS: TrainingDefaults = {
  eventType: 'half_marathon',
  goalDateIso: '2026-08-22',
  targetTimeSeconds: 6750,
  raceDateIso: '2026-08-22',
};

describe('TrainingPlanView', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1));
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('generates a plan from the race setup and shows its summary', () => {
    render(<TrainingPlanView defaults={DEFAULTS} />);

    expect(screen.getByText('Plan summary')).toBeInTheDocument();
    expect(screen.getByText(/Target pace/i)).toBeInTheDocument();
    expect(screen.getByText('Week 1')).toBeInTheDocument();
  });

  it('shows validation errors for invalid inputs', () => {
    render(<TrainingPlanView defaults={DEFAULTS} />);

    fireEvent.click(screen.getByRole('button', { name: /Your goal and fitness/i }));
    fireEvent.change(screen.getByLabelText('Target time (H:MM:SS)'), {
      target: { value: 'bad' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate plan' }));

    expect(screen.getByText(/Invalid time format/i)).toBeInTheDocument();
  });
});

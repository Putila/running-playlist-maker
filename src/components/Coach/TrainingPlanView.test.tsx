import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';

import i18n from '../../i18n/index.ts';
import TrainingPlanView, { type TrainingDefaults } from './TrainingPlanView.tsx';

const DEFAULTS: TrainingDefaults = {
  eventType: 'half_marathon',
  goalDateIso: '2026-08-22',
  targetTimeSeconds: 6750,
  raceDateIso: '2026-08-22',
};

/**
 * Assertions go through i18n.t rather than literal copy: the point of the test is
 * that the component asks for the right key, not that a sentence is worded a
 * particular way in English.
 */
describe('TrainingPlanView', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1));
  });

  afterEach(async () => {
    vi.useRealTimers();
    localStorage.clear();
    // Inside act: a language change re-renders whatever is still mounted.
    await act(async () => {
      await i18n.changeLanguage('en');
    });
  });

  it('generates a plan from the race setup and shows its summary', () => {
    render(<TrainingPlanView defaults={DEFAULTS} />);

    expect(
      screen.getByText(i18n.t('plan.training.summaryTitle')),
    ).toBeInTheDocument();
    expect(screen.getByText(i18n.t('plan.training.targetPace'))).toBeInTheDocument();
    expect(
      screen.getByText(i18n.t('plan.training.weekNumber', { number: 1 })),
    ).toBeInTheDocument();
  });

  it('names each week by its focus and key workout id', () => {
    render(<TrainingPlanView defaults={DEFAULTS} />);

    // The race week is the last one: focus 'race', key workout 'raceDay'.
    expect(screen.getAllByText(i18n.t('plan.focus.race')).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(i18n.t('plan.workout.raceDay')).length,
    ).toBeGreaterThan(0);
  });

  it('shows validation errors for invalid inputs', () => {
    render(<TrainingPlanView defaults={DEFAULTS} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: new RegExp(i18n.t('plan.training.formTitle')),
      }),
    );
    fireEvent.change(screen.getByLabelText(i18n.t('plan.training.targetTimeField')), {
      target: { value: 'bad' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: i18n.t('plan.training.generate') }),
    );

    expect(
      screen.getByText(i18n.t('plan.errors.targetTimeInvalid')),
    ).toBeInTheDocument();
  });

  it('renders the plan in Finnish when Finnish is active', async () => {
    await act(async () => {
      await i18n.changeLanguage('fi');
    });
    render(<TrainingPlanView defaults={DEFAULTS} />);

    expect(screen.getByText('Ohjelman yhteenveto')).toBeInTheDocument();
    expect(screen.getByText('Viikko 1')).toBeInTheDocument();
    // Finnish decimal comma, from the shared locale formatters.
    expect(screen.getAllByText(/\d+,\d km/).length).toBeGreaterThan(0);
  });
});

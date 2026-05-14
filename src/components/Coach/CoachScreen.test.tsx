import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CoachScreen from './CoachScreen.tsx';

describe('CoachScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1));
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('renders the running coach overview and plan summary', () => {
    render(<CoachScreen />);

    expect(screen.getByText('Running Coach')).toBeInTheDocument();
    expect(screen.getByText('Plan summary')).toBeInTheDocument();
    expect(screen.getByText(/Target pace/i)).toBeInTheDocument();
  });

  it('shows validation errors for invalid inputs', () => {
    render(<CoachScreen />);

    const targetTimeInput = screen.getByLabelText('Target time (H:MM:SS)');
    fireEvent.change(targetTimeInput, { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate plan' }));

    expect(screen.getByText(/Invalid time format/i)).toBeInTheDocument();
  });
});

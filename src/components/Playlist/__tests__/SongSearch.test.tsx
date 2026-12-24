import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import SongSearch from '../SongSearch.tsx';
import { searchTracks } from '../../../utils/spotify.ts';
import { cadenceTargetFor } from '../../../utils/cadence.ts';
import type { Song } from '../../../types/index.ts';

vi.mock('../../../utils/spotify.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/spotify.ts')>()),
  searchTracks: vi.fn(),
}));

const SONG: Song = {
  id: 's1',
  name: 'Found Song',
  artist: 'Artist',
  albumArt: '',
  durationMs: 210_000,
  uri: 'spotify:track:s1',
};

describe('SongSearch', () => {
  it('shows the spinner on a new token and clears the old error', async () => {
    let resolve!: (songs: Song[]) => void;
    vi.mocked(searchTracks)
      .mockRejectedValueOnce(new Error('expired'))
      .mockReturnValueOnce(new Promise((r) => (resolve = r)));

    const props = {
      existingSongIds: new Set<string>(),
      cadenceTarget: cadenceTargetFor(6, 178),
      avgPaceMinPerKm: 6,
      onAdd: () => {},
    };
    const { container, rerender } = render(<SongSearch token="old" {...props} />);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'run' } });
    await waitFor(() => expect(container.querySelector('.error-text')).toBeInTheDocument());

    rerender(<SongSearch token="new" {...props} />);
    expect.soft(container.querySelector('.spinner-text')).toBeInTheDocument();

    resolve([SONG]);
    expect(await screen.findByText('Found Song')).toBeInTheDocument();
    expect(container.querySelector('.error-text')).not.toBeInTheDocument();
    expect(container.querySelector('.spinner-text')).not.toBeInTheDocument();
  });
});

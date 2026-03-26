import { useState, useCallback } from 'react';
import type { PaceEntry } from '../../types/index.ts';
import { formatPace, parsePace, calculateSegmentTime } from '../../utils/pace.ts';

interface PaceEditorProps {
  paces: PaceEntry[];
  onChange: (paces: PaceEntry[]) => void;
  totalDistanceKm: number;
}

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);

  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function PaceEditor({
  paces,
  onChange,
  totalDistanceKm,
}: PaceEditorProps) {
  const [setAllValue, setSetAllValue] = useState('5:30');
  const [editValues, setEditValues] = useState<Record<number, string>>({});

  const handleSetAll = useCallback(() => {
    try {
      const pace = parsePace(setAllValue);
      const updated = paces.map((p) => ({ ...p, paceMinPerKm: pace }));
      onChange(updated);
      setEditValues({});
    } catch {
      // Invalid pace format, ignore
    }
  }, [setAllValue, paces, onChange]);

  const handlePaceChange = useCallback(
    (kmIndex: number, value: string) => {
      setEditValues((prev) => ({ ...prev, [kmIndex]: value }));
    },
    [],
  );

  const handlePaceBlur = useCallback(
    (kmIndex: number) => {
      const value = editValues[kmIndex];
      if (value === undefined) return;

      try {
        const pace = parsePace(value);
        const updated = paces.map((p) =>
          p.kmIndex === kmIndex ? { ...p, paceMinPerKm: pace } : p,
        );
        onChange(updated);
        setEditValues((prev) => {
          const next = { ...prev };
          delete next[kmIndex];
          return next;
        });
      } catch {
        // Revert on invalid
        setEditValues((prev) => {
          const next = { ...prev };
          delete next[kmIndex];
          return next;
        });
      }
    },
    [editValues, paces, onChange],
  );

  const handleKeyDown = useCallback(
    (kmIndex: number, e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        handlePaceBlur(kmIndex);
      }
    },
    [handlePaceBlur],
  );

  // Calculate total time
  let totalTime = 0;
  paces.forEach((p, i) => {
    const segDistKm =
      i < paces.length - 1 ? 1 : totalDistanceKm - Math.floor(totalDistanceKm) || 1;
    totalTime += calculateSegmentTime(segDistKm * 1000, p.paceMinPerKm);
  });

  return (
    <div className="pace-editor">
      <h3>Pace Plan</h3>

      <div className="pace-set-all">
        <label>
          Set all:
          <input
            type="text"
            value={setAllValue}
            onChange={(e) => setSetAllValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSetAll();
            }}
            placeholder="M:SS"
            className="pace-input"
          />
        </label>
        <button onClick={handleSetAll} className="btn-small">
          Apply
        </button>
      </div>

      <div className="pace-table-wrapper">
        <table className="pace-table">
          <thead>
            <tr>
              <th>Km</th>
              <th>Pace</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {paces.map((entry, i) => {
              const isLast = i === paces.length - 1;
              const segDistKm = isLast
                ? totalDistanceKm - Math.floor(totalDistanceKm) || 1
                : 1;
              const segTime = calculateSegmentTime(
                segDistKm * 1000,
                entry.paceMinPerKm,
              );
              const displayValue =
                editValues[entry.kmIndex] ?? formatPace(entry.paceMinPerKm);

              return (
                <tr key={entry.kmIndex}>
                  <td className="pace-km-label">
                    {entry.kmIndex + 1}
                    {isLast && segDistKm < 1
                      ? ` (${(segDistKm * 1000).toFixed(0)}m)`
                      : ''}
                  </td>
                  <td>
                    <input
                      type="text"
                      value={displayValue}
                      onChange={(e) =>
                        handlePaceChange(entry.kmIndex, e.target.value)
                      }
                      onBlur={() => handlePaceBlur(entry.kmIndex)}
                      onKeyDown={(e) => handleKeyDown(entry.kmIndex, e)}
                      className="pace-input"
                    />
                  </td>
                  <td className="pace-time">{formatTime(segTime)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="pace-total">
        <strong>Total: {formatTime(totalTime)}</strong>
      </div>
    </div>
  );
}

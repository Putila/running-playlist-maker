import { useState, useCallback, useMemo, useEffect } from 'react';
import type { PaceEntry, TrackPoint } from '../../types/index.ts';
import {
  formatPace,
  parsePace,
  calculateSegmentTime,
  parseTime,
  formatTotalTime,
  calculateElevationPerKm,
} from '../../utils/pace.ts';
import {
  pacingStrategies,
  type PacingStrategy,
} from '../../utils/pacingStrategies.ts';

interface PaceEditorProps {
  paces: PaceEntry[];
  onChange: (paces: PaceEntry[]) => void;
  totalDistanceKm: number;
  trackPoints?: TrackPoint[];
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

/** Determine preset times based on distance */
function getTimePresets(
  distanceKm: number,
): { label: string; seconds: number }[] {
  // Half marathon: ~21km
  if (distanceKm >= 19 && distanceKm <= 23) {
    return [
      { label: '1:30', seconds: 5400 },
      { label: '1:45', seconds: 6300 },
      { label: '2:00', seconds: 7200 },
      { label: '2:15', seconds: 8100 },
      { label: '2:30', seconds: 9000 },
    ];
  }
  // Marathon: ~42km
  if (distanceKm >= 40 && distanceKm <= 44) {
    return [
      { label: '3:00', seconds: 10800 },
      { label: '3:30', seconds: 12600 },
      { label: '4:00', seconds: 14400 },
      { label: '4:30', seconds: 16200 },
      { label: '5:00', seconds: 18000 },
    ];
  }
  return [];
}

/** Generate a tiny SVG bar chart representing the pace profile for a strategy */
function StrategyMiniChart({
  strategy,
  totalKm,
  targetPace,
}: {
  strategy: PacingStrategy;
  totalKm: number;
  targetPace: number;
}) {
  const bars = useMemo(() => {
    if (totalKm <= 0 || targetPace <= 0) return [];
    const paces = strategy.generate(totalKm, targetPace);
    // Normalize bar heights: target pace = center, slower = taller (inverted for "effort" feel)
    return paces.map((p) => p.paceMinPerKm);
  }, [strategy, totalKm, targetPace]);

  if (bars.length === 0) return null;

  const minPace = Math.min(...bars);
  const maxPace = Math.max(...bars);
  const range = maxPace - minPace || 1;
  const barWidth = Math.min(4, 40 / bars.length);
  const chartWidth = bars.length * (barWidth + 1);
  const chartHeight = 20;

  return (
    <svg
      width={Math.max(chartWidth, 20)}
      height={chartHeight}
      className="strategy-mini-chart"
      viewBox={`0 0 ${Math.max(chartWidth, 20)} ${chartHeight}`}
    >
      {bars.map((pace, i) => {
        // Slower pace = taller bar (inverted)
        const normalizedHeight =
          range > 0 ? ((maxPace - pace) / range) * 12 + 4 : 10;
        return (
          <rect
            key={i}
            x={i * (barWidth + 1)}
            y={chartHeight - normalizedHeight}
            width={barWidth}
            height={normalizedHeight}
            rx={1}
            fill="currentColor"
            opacity={0.7}
          />
        );
      })}
    </svg>
  );
}

export default function PaceEditor({
  paces,
  onChange,
  totalDistanceKm,
  trackPoints,
}: PaceEditorProps) {
  const [setAllValue, setSetAllValue] = useState('5:30');
  const [editValues, setEditValues] = useState<Record<number, string>>({});
  const [targetTimeStr, setTargetTimeStr] = useState('');
  const [activeStrategyId, setActiveStrategyId] = useState<string | null>(null);
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [groupPaceValue, setGroupPaceValue] = useState('5:30');

  // Calculate target pace from target time
  const targetPaceFromTime = useMemo(() => {
    if (!targetTimeStr || totalDistanceKm <= 0) return null;
    try {
      const totalSeconds = parseTime(targetTimeStr);
      const totalMinutes = totalSeconds / 60;
      return totalMinutes / totalDistanceKm; // min/km
    } catch {
      return null;
    }
  }, [targetTimeStr, totalDistanceKm]);

  // Elevation data per km
  const elevationsPerKm = useMemo(() => {
    if (!trackPoints || trackPoints.length === 0) return undefined;
    return calculateElevationPerKm(trackPoints, totalDistanceKm);
  }, [trackPoints, totalDistanceKm]);

  // Time presets
  const timePresets = useMemo(
    () => getTimePresets(totalDistanceKm),
    [totalDistanceKm],
  );

  // Initialize target time from current paces total
  useEffect(() => {
    if (targetTimeStr === '' && paces.length > 0 && totalDistanceKm > 0) {
      let total = 0;
      paces.forEach((p, i) => {
        const isLast = i === paces.length - 1;
        const segKm = isLast
          ? (totalDistanceKm - Math.floor(totalDistanceKm) || 1)
          : 1;
        total += calculateSegmentTime(segKm * 1000, p.paceMinPerKm);
      });
      setTargetTimeStr(formatTotalTime(total));
    }
  }, [paces, totalDistanceKm, targetTimeStr]);

  const handleSetAll = useCallback(() => {
    try {
      const pace = parsePace(setAllValue);
      const updated = paces.map((p) => ({ ...p, paceMinPerKm: pace }));
      onChange(updated);
      setEditValues({});
      setActiveStrategyId(null);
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
        setActiveStrategyId(null);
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

  // Target time handlers
  const handleTargetTimeApply = useCallback(() => {
    if (!targetPaceFromTime || !activeStrategyId) return;
    const strategy = pacingStrategies.find((s) => s.id === activeStrategyId);
    if (!strategy) return;
    const newPaces = strategy.generate(
      totalDistanceKm,
      targetPaceFromTime,
      elevationsPerKm,
    );
    onChange(newPaces);
    setEditValues({});
  }, [
    targetPaceFromTime,
    activeStrategyId,
    totalDistanceKm,
    elevationsPerKm,
    onChange,
  ]);

  const handleTargetTimeKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        handleTargetTimeApply();
      }
    },
    [handleTargetTimeApply],
  );

  const handlePresetClick = useCallback(
    (seconds: number) => {
      const timeStr = formatTotalTime(seconds);
      setTargetTimeStr(timeStr);
      // If a strategy is active, regenerate paces
      if (activeStrategyId && totalDistanceKm > 0) {
        const totalMinutes = seconds / 60;
        const pace = totalMinutes / totalDistanceKm;
        const strategy = pacingStrategies.find(
          (s) => s.id === activeStrategyId,
        );
        if (strategy) {
          const newPaces = strategy.generate(
            totalDistanceKm,
            pace,
            elevationsPerKm,
          );
          onChange(newPaces);
          setEditValues({});
        }
      }
    },
    [activeStrategyId, totalDistanceKm, elevationsPerKm, onChange],
  );

  const handleStrategySelect = useCallback(
    (strategyId: string) => {
      setActiveStrategyId(strategyId);
      const strategy = pacingStrategies.find((s) => s.id === strategyId);
      if (!strategy) return;

      // Use target pace from time input, or compute from current paces average
      let pace = targetPaceFromTime;
      if (!pace && paces.length > 0 && totalDistanceKm > 0) {
        let totalTime = 0;
        paces.forEach((p, i) => {
          const isLast = i === paces.length - 1;
          const segKm = isLast
            ? (totalDistanceKm - Math.floor(totalDistanceKm) || 1)
            : 1;
          totalTime += calculateSegmentTime(segKm * 1000, p.paceMinPerKm);
        });
        pace = totalTime / 60 / totalDistanceKm;
      }
      if (!pace) pace = 5.5;

      const newPaces = strategy.generate(totalDistanceKm, pace, elevationsPerKm);
      onChange(newPaces);
      setEditValues({});
    },
    [targetPaceFromTime, paces, totalDistanceKm, elevationsPerKm, onChange],
  );

  // Row selection handlers
  const handleRowClick = useCallback(
    (kmIndex: number, e: React.MouseEvent) => {
      if (e.shiftKey && selectedRows.size > 0) {
        // Shift+Click: extend selection range
        const existing = Array.from(selectedRows);
        const minSelected = Math.min(...existing);
        const maxSelected = Math.max(...existing);
        const newSet = new Set<number>();
        const from = Math.min(minSelected, kmIndex);
        const to = Math.max(maxSelected, kmIndex);
        for (let i = from; i <= to; i++) {
          newSet.add(i);
        }
        setSelectedRows(newSet);
      } else {
        // Toggle single row
        setSelectedRows((prev) => {
          const next = new Set(prev);
          if (next.has(kmIndex)) {
            next.delete(kmIndex);
          } else {
            next.add(kmIndex);
          }
          return next;
        });
      }
    },
    [selectedRows],
  );

  const handleGroupApply = useCallback(() => {
    try {
      const pace = parsePace(groupPaceValue);
      const updated = paces.map((p) =>
        selectedRows.has(p.kmIndex) ? { ...p, paceMinPerKm: pace } : p,
      );
      onChange(updated);
      setSelectedRows(new Set());
      setActiveStrategyId(null);
      setEditValues({});
    } catch {
      // Invalid pace format
    }
  }, [groupPaceValue, paces, selectedRows, onChange]);

  // Escape to clear selection
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRows(new Set());
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  // Calculate total time
  let totalTime = 0;
  paces.forEach((p, i) => {
    const segDistKm =
      i < paces.length - 1
        ? 1
        : totalDistanceKm - Math.floor(totalDistanceKm) || 1;
    totalTime += calculateSegmentTime(segDistKm * 1000, p.paceMinPerKm);
  });

  // Compute a display pace for strategy mini charts
  const displayTargetPace = targetPaceFromTime ?? (totalDistanceKm > 0 ? totalTime / 60 / totalDistanceKm : 5.5);

  return (
    <div className="pace-editor">
      <h3>Pace Plan</h3>

      {/* Target Time Section */}
      <div className="target-time-section">
        <div className="target-time-row">
          <label className="target-time-label">
            Target Time
            <input
              type="text"
              value={targetTimeStr}
              onChange={(e) => setTargetTimeStr(e.target.value)}
              onKeyDown={handleTargetTimeKeyDown}
              placeholder="H:MM:SS"
              className="target-time-input"
            />
          </label>
          {targetPaceFromTime && (
            <span className="target-pace-display">
              {formatPace(targetPaceFromTime)}/km
            </span>
          )}
        </div>
        {timePresets.length > 0 && (
          <div className="target-time-presets">
            {timePresets.map((preset) => (
              <button
                key={preset.seconds}
                className={`btn-preset ${targetTimeStr === formatTotalTime(preset.seconds) ? 'btn-preset-active' : ''}`}
                onClick={() => handlePresetClick(preset.seconds)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Strategy Selector */}
      <div className="strategy-selector">
        {pacingStrategies
          .filter(
            (s) => !s.requiresElevation || (elevationsPerKm && elevationsPerKm.length > 0),
          )
          .map((strategy) => (
            <button
              key={strategy.id}
              className={`strategy-card ${activeStrategyId === strategy.id ? 'strategy-card-active' : ''}`}
              onClick={() => handleStrategySelect(strategy.id)}
              title={strategy.description}
            >
              <StrategyMiniChart
                strategy={strategy}
                totalKm={totalDistanceKm}
                targetPace={displayTargetPace}
              />
              <span className="strategy-card-name">{strategy.name}</span>
            </button>
          ))}
      </div>

      {/* Set all */}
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

      {/* Group selection toolbar */}
      {selectedRows.size >= 2 && (
        <div className="km-group-toolbar">
          <span className="km-group-count">
            {selectedRows.size} km selected
          </span>
          <label className="km-group-pace-label">
            Set pace:
            <input
              type="text"
              value={groupPaceValue}
              onChange={(e) => setGroupPaceValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleGroupApply();
              }}
              placeholder="M:SS"
              className="pace-input"
            />
          </label>
          <button onClick={handleGroupApply} className="btn-small">
            Apply
          </button>
        </div>
      )}

      {/* Pace table */}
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
              const isSelected = selectedRows.has(entry.kmIndex);

              return (
                <tr
                  key={entry.kmIndex}
                  className={isSelected ? 'pace-row-selected' : ''}
                  onClick={(e) => handleRowClick(entry.kmIndex, e)}
                >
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
                      onClick={(e) => e.stopPropagation()}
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

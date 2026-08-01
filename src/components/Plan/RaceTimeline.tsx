import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import Icon, { type IconName } from '../ui/Icon.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { formatDecimal, formatInteger } from '../../utils/locale.ts';
import { clockAfter, formatMinutesSeconds } from '../../utils/raceDates.ts';
import type { ScheduledFuelItem, StationTiming } from '../../utils/raceSchedule.ts';
import { resolveFuelMessage } from '../Fuel/fuelFormat.ts';
import type { Song, SongPlacement } from '../../types/index.ts';

export type TimelineNodeKind = 'start' | 'gel' | 'drink' | 'cheer' | 'finish';

export interface TimelineNode {
  id: string;
  kind: TimelineNodeKind;
  distanceMeters: number;
  elapsedSeconds: number;
  title: string;
  detail: string;
  /** The track that will be playing here, or null when the music has run out. */
  song: Song | null;
}

export interface RaceTimelineInput {
  fuelSchedule: ScheduledFuelItem[];
  stationTimings: StationTiming[];
  placements: SongPlacement[];
  totalMeters: number;
  finishSeconds: number;
  avgPaceMinPerKm: number;
}

interface RaceTimelineProps extends RaceTimelineInput {
  raceStartTime: string;
  hasRoute: boolean;
}

interface TimelineBlock {
  index: number;
  label: string;
  nodes: TimelineNode[];
}

/** A 21 km race is far too long for one flat list on a phone. */
const BLOCK_METERS = 5000;

const KIND_ICON: Record<TimelineNodeKind, IconName> = {
  start: 'stopwatch',
  gel: 'zap',
  drink: 'cup',
  cheer: 'activity',
  finish: 'flag',
};

/** Ties at the same distance read best in the order you meet them. */
const KIND_RANK: Record<TimelineNodeKind, number> = {
  start: 0,
  gel: 1,
  drink: 2,
  cheer: 3,
  finish: 4,
};

function formatKm(meters: number): string {
  return `${formatDecimal(meters / 1000, 1)} km`;
}

function formatElapsed(seconds: number): string {
  return seconds >= 3600 ? formatTotalTime(seconds) : formatMinutesSeconds(seconds);
}

/** Trim a trailing '.0' so a block reads '20-21.1 km', not '20.0-21.1 km'. */
function trimKm(km: number): string {
  const rounded = Math.round(km * 10) / 10;
  return Number.isInteger(rounded) ? formatInteger(rounded) : formatDecimal(rounded, 1);
}

/**
 * Merge fuel, stations and music into one distance-ordered list. Songs are not
 * nodes of their own: thirty of them would bury the six things that actually
 * need a decision, so each node carries whatever is playing when you reach it.
 */
export function buildTimelineNodes(
  input: RaceTimelineInput,
  t: TFunction,
): TimelineNode[] {
  const {
    fuelSchedule,
    stationTimings,
    placements,
    totalMeters,
    finishSeconds,
    avgPaceMinPerKm,
  } = input;

  const songAt = (distance: number): Song | null =>
    placements.find(
      (placement) =>
        distance >= placement.startDistance && distance < placement.endDistance,
    )?.song ?? null;

  const nodes: TimelineNode[] = [
    {
      id: 'start',
      kind: 'start',
      distanceMeters: 0,
      elapsedSeconds: 0,
      title: t('plan.start'),
      detail: t('plan.timeline.startDetail', {
        distance: formatDecimal(totalMeters / 1000, 2),
      }),
      song: songAt(0),
    },
  ];

  for (const item of fuelSchedule) {
    nodes.push({
      id: item.id,
      kind: item.kind === 'gel' ? 'gel' : 'drink',
      distanceMeters: item.distance,
      elapsedSeconds: item.elapsedSeconds,
      title: resolveFuelMessage(t, item.label),
      detail: resolveFuelMessage(t, item.detail),
      song: songAt(item.distance),
    });
  }

  for (const timing of stationTimings) {
    // Drink stations already arrive through the fuel schedule, and the start /
    // finish arch is covered by the two nodes this component adds itself.
    if (timing.station.kind !== 'cheer') continue;
    nodes.push({
      id: `cheer-${timing.station.id}`,
      kind: 'cheer',
      distanceMeters: timing.station.distance,
      elapsedSeconds: timing.elapsedSeconds,
      title: timing.station.name || t('plan.timeline.cheerPoint'),
      detail: timing.station.description || t('plan.timeline.cheerDetail'),
      song: songAt(timing.station.distance),
    });
  }

  nodes.push({
    id: 'finish',
    kind: 'finish',
    distanceMeters: totalMeters,
    elapsedSeconds: finishSeconds,
    title: t('plan.finish'),
    detail: t('plan.timeline.finishDetail', { pace: formatPace(avgPaceMinPerKm) }),
    // One metre back, because the finish sits on the far edge of the last song.
    song: songAt(Math.max(0, totalMeters - 1)),
  });

  nodes.sort(
    (a, b) =>
      a.distanceMeters - b.distanceMeters || KIND_RANK[a.kind] - KIND_RANK[b.kind],
  );

  return nodes;
}

/** Group nodes into 5 km blocks so the list stays navigable by thumb. */
export function groupIntoBlocks(
  nodes: TimelineNode[],
  totalMeters: number,
): TimelineBlock[] {
  const totalKm = totalMeters / 1000;
  const byIndex = new Map<number, TimelineNode[]>();

  for (const node of nodes) {
    // The finish is pulled back a metre so a race ending on an exact 5 km mark
    // does not open a block of its own.
    const distance =
      node.kind === 'finish' ? Math.max(0, node.distanceMeters - 1) : node.distanceMeters;
    const index = Math.floor(distance / BLOCK_METERS);
    const existing = byIndex.get(index);
    if (existing) existing.push(node);
    else byIndex.set(index, [node]);
  }

  return [...byIndex.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, blockNodes]) => {
      const lowKm = (index * BLOCK_METERS) / 1000;
      const highKm = Math.min(((index + 1) * BLOCK_METERS) / 1000, totalKm);
      return {
        index,
        label:
          highKm > lowKm
            ? `${trimKm(lowKm)}-${trimKm(highKm)} km`
            : `${trimKm(lowKm)} km`,
        nodes: blockNodes,
      };
    });
}

/**
 * The one screen that answers "what happens when": fuel, drinks, supporters and
 * the song in your ears, all on the same distance axis.
 */
export default function RaceTimeline({
  fuelSchedule,
  stationTimings,
  placements,
  totalMeters,
  finishSeconds,
  avgPaceMinPerKm,
  raceStartTime,
  hasRoute,
}: RaceTimelineProps) {
  const { t } = useTranslation();

  const nodes = useMemo(
    () =>
      buildTimelineNodes(
        {
          fuelSchedule,
          stationTimings,
          placements,
          totalMeters,
          finishSeconds,
          avgPaceMinPerKm,
        },
        t,
      ),
    [
      fuelSchedule,
      stationTimings,
      placements,
      totalMeters,
      finishSeconds,
      avgPaceMinPerKm,
      t,
    ],
  );

  const blocks = useMemo(() => groupIntoBlocks(nodes, totalMeters), [nodes, totalMeters]);

  if (!hasRoute && placements.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Icon name="map" size={34} className="empty-state-icon" />
          <p className="empty-state-title">{t('plan.timeline.emptyTitle')}</p>
          <p className="empty-state-text">{t('plan.timeline.emptyText')}</p>
        </div>
      </section>
    );
  }

  const stopCount = Math.max(0, nodes.length - 2);

  return (
    <section className="card plan-timeline">
      <header className="plan-timeline-head">
        <h3 className="card-title">{t('plan.timeline.title')}</h3>
        <span className="card-hint num">
          {t('plan.timeline.stopCount', { count: stopCount })}
        </span>
      </header>

      <ol className="plan-blocks">
        {blocks.map((block) => (
          <li key={block.index}>
            <p className="plan-block-head num">{block.label}</p>
            <ol className="plan-block-nodes">
              {block.nodes.map((node) => (
                <li key={node.id} className={`plan-node plan-node-${node.kind}`}>
                  <span className="plan-node-times">
                    <span className="plan-node-dist num">{formatKm(node.distanceMeters)}</span>
                    <span className="plan-node-elapsed num">
                      {formatElapsed(node.elapsedSeconds)}
                    </span>
                    <span className="plan-node-clock num">
                      {clockAfter(raceStartTime, node.elapsedSeconds) ?? '--:--'}
                    </span>
                  </span>

                  <span className="plan-node-rail">
                    <span className="plan-node-dot">
                      <Icon name={KIND_ICON[node.kind]} size={13} />
                    </span>
                  </span>

                  <span className="plan-node-body">
                    <span className="plan-node-title">{node.title}</span>
                    <span className="plan-node-detail">{node.detail}</span>
                    {node.song && (
                      <span className="plan-node-song">
                        <span aria-hidden="true">&#9834;</span>
                        <span className="plan-node-song-text truncate">
                          {node.song.name} &mdash; {node.song.artist}
                        </span>
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </section>
  );
}

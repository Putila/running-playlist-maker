import type { SongPlacement } from '../../types/index.ts';

const SONG_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
  '#F8C471', '#82E0AA', '#F1948A', '#AED6F1', '#D2B4DE',
  '#A3E4D7', '#FAD7A0', '#A9CCE3', '#D5F5E3', '#FADBD8',
];

interface TimelineProps {
  placements: SongPlacement[];
  totalDistance: number; // meters
}

export default function Timeline({ placements, totalDistance }: TimelineProps) {
  if (placements.length === 0 || totalDistance === 0) {
    return (
      <div className="timeline">
        <div className="timeline-empty">
          Upload a route and select a playlist to see the timeline
        </div>
      </div>
    );
  }

  const totalKm = totalDistance / 1000;

  // Generate km markers
  const kmMarkers: number[] = [];
  for (let km = 0; km <= Math.ceil(totalKm); km++) {
    kmMarkers.push(km);
  }

  return (
    <div className="timeline">
      <div className="timeline-bar">
        {placements.map((placement, i) => {
          const left = (placement.startDistance / totalDistance) * 100;
          const width =
            ((placement.endDistance - placement.startDistance) / totalDistance) *
            100;
          const color = SONG_COLORS[i % SONG_COLORS.length];

          return (
            <div
              key={`${placement.song.id}-${i}`}
              className="timeline-song-block"
              style={{
                left: `${left}%`,
                width: `${Math.max(width, 0.5)}%`,
                backgroundColor: color,
              }}
              title={`${placement.song.name} - ${placement.song.artist}`}
            >
              {width > 3 && (
                <span className="timeline-song-label">
                  {placement.song.name}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="timeline-km-markers">
        {kmMarkers.map((km) => {
          const left = ((km * 1000) / totalDistance) * 100;
          if (left > 100) return null;

          return (
            <div
              key={`km-${km}`}
              className="timeline-km-marker"
              style={{ left: `${left}%` }}
            >
              <div className="timeline-km-tick" />
              <span className="timeline-km-label">{km}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

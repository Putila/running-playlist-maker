import { useState, useCallback, useRef } from 'react';
import type { Song, SongPlacement } from '../../types/index.ts';

interface SongListProps {
  songs: Song[];
  placements?: SongPlacement[];
  onReorder?: (songs: Song[]) => void;
  onDelete?: (songId: string) => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

export default function SongList({ songs, placements, onReorder, onDelete }: SongListProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const dragNodeRef = useRef<HTMLElement | null>(null);

  const handleDragStart = useCallback(
    (e: React.DragEvent, index: number) => {
      if (!onReorder) return;
      setDragIndex(index);
      dragNodeRef.current = e.currentTarget as HTMLElement;
      e.dataTransfer.effectAllowed = 'move';
      // Make the drag image semi-transparent
      if (e.currentTarget instanceof HTMLElement) {
        e.currentTarget.style.opacity = '0.4';
      }
    },
    [onReorder],
  );

  const handleDragEnd = useCallback(
    (e: React.DragEvent) => {
      if (e.currentTarget instanceof HTMLElement) {
        e.currentTarget.style.opacity = '1';
      }
      setDragIndex(null);
      setDragOverIndex(null);
      dragNodeRef.current = null;
    },
    [],
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent, index: number) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dragIndex === null || dragIndex === index) return;
      setDragOverIndex(index);
    },
    [dragIndex],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent, dropIndex: number) => {
      e.preventDefault();
      if (dragIndex === null || dragIndex === dropIndex || !onReorder) return;

      const updated = [...songs];
      const [removed] = updated.splice(dragIndex, 1);
      updated.splice(dropIndex, 0, removed);
      onReorder(updated);

      setDragIndex(null);
      setDragOverIndex(null);
    },
    [dragIndex, songs, onReorder],
  );

  if (songs.length === 0) {
    return (
      <div className="song-list">
        <h3>Songs</h3>
        <p className="song-list-empty">No songs selected yet.</p>
      </div>
    );
  }

  // Build a quick lookup from song id to placement
  const placementMap = new Map<string, SongPlacement>();
  placements?.forEach((p) => {
    placementMap.set(p.song.id, p);
  });

  const totalDuration = songs.reduce((sum, s) => sum + s.durationMs, 0);

  return (
    <div className="song-list">
      <h3>
        Songs ({songs.length}){' '}
        <span className="song-list-duration">{formatDuration(totalDuration)}</span>
      </h3>
      <ul className="song-list-items">
        {songs.map((song, index) => {
          const placement = placementMap.get(song.id);
          const isDragOver = dragOverIndex === index;

          return (
            <li
              key={`${song.id}-${index}`}
              className={`song-item ${isDragOver ? 'song-item-drag-over' : ''}`}
              draggable={!!onReorder}
              onDragStart={(e) => handleDragStart(e, index)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => handleDragOver(e, index)}
              onDrop={(e) => handleDrop(e, index)}
            >
              {onReorder && (
                <span className="song-drag-handle" title="Drag to reorder">
                  &#x2630;
                </span>
              )}
              {song.albumArt ? (
                <img
                  src={song.albumArt}
                  alt=""
                  className="song-album-art"
                  loading="lazy"
                />
              ) : (
                <div className="song-album-art song-album-art-placeholder" />
              )}
              <div className="song-info">
                <span className="song-name">{song.name}</span>
                <span className="song-artist">{song.artist}</span>
              </div>
              <div className="song-meta">
                <span className="song-duration">
                  {formatDuration(song.durationMs)}
                </span>
                {placement && (
                  <span className="song-km">
                    km {(placement.startDistance / 1000).toFixed(1)}
                  </span>
                )}
              </div>
              {onDelete && (
                <button
                  className="song-delete-btn"
                  onClick={() => onDelete(song.id)}
                  title="Remove song"
                >
                  &times;
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

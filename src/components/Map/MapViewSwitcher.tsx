import type { ReactNode } from 'react';
import type { MapViewMode } from '../../types/index.ts';

interface MapViewSwitcherProps {
  activeView: MapViewMode;
  onChange: (view: MapViewMode) => void;
}

const VIEW_OPTIONS: { mode: MapViewMode; label: string; icon: ReactNode }[] = [
  {
    mode: 'map',
    label: 'Map',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
        <line x1="8" y1="2" x2="8" y2="18" />
        <line x1="16" y1="6" x2="16" y2="22" />
      </svg>
    ),
  },
  {
    mode: 'routeOnly',
    label: 'Route Only',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 17l4-4 4 4 4-4 4 4" />
        <path d="M3 7l4 4 4-4 4 4 4-4" />
      </svg>
    ),
  },
  {
    mode: 'linear',
    label: 'Linear',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="3" y1="6" x2="21" y2="6" />
        <line x1="3" y1="12" x2="21" y2="12" />
        <line x1="3" y1="18" x2="21" y2="18" />
      </svg>
    ),
  },
];

export default function MapViewSwitcher({ activeView, onChange }: MapViewSwitcherProps) {
  return (
    <div className="map-view-switcher">
      {VIEW_OPTIONS.map((opt) => (
        <button
          key={opt.mode}
          className={`map-view-btn ${activeView === opt.mode ? 'map-view-btn-active' : ''}`}
          onClick={() => onChange(opt.mode)}
          title={opt.label}
        >
          <span className="map-view-btn-icon">{opt.icon}</span>
          <span className="map-view-btn-label">{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

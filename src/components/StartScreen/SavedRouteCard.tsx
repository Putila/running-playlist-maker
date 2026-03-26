import type { RouteData } from '../../services/storage.ts';

interface SavedRouteCardProps {
  route: RouteData;
  onLoad: (route: RouteData) => void;
  onDelete: (id: string) => void;
}

export default function SavedRouteCard({ route, onLoad, onDelete }: SavedRouteCardProps) {
  const formattedDate = new Date(route.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="saved-route-card">
      <div className="saved-route-card-info">
        <span className="saved-route-card-name">{route.name}</span>
        <span className="saved-route-card-meta">
          {route.distanceKm.toFixed(1)} km &middot; {formattedDate}
        </span>
      </div>
      <div className="saved-route-card-actions">
        <button
          className="btn-small btn-load-route"
          onClick={() => onLoad(route)}
        >
          Load
        </button>
        <button
          className="btn-small btn-delete-route"
          onClick={() => onDelete(route.id)}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

import { useCallback, useState } from 'react';
import Icon from '../ui/Icon.tsx';
import Sheet from '../ui/Sheet.tsx';
import './MapLayerControl.css';

const TILE_LAYERS = [
  {
    id: 'standard',
    name: 'Standard',
    hint: 'OpenStreetMap, with street names',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  },
  {
    id: 'minimal',
    name: 'Minimal',
    hint: 'Pale basemap, keeps the route dominant',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
  },
  {
    id: 'topo',
    name: 'Topo',
    hint: 'Contour lines, for reading the hills',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
  },
] as const;

export { TILE_LAYERS };

interface MapLayerControlProps {
  tileLayer: string;
  onChangeTileLayer: (layer: string) => void;
  /** Lets the map panel know a sheet is up, e.g. so Escape closes it first. */
  onOpenChange?: (open: boolean) => void;
}

/**
 * Map-style switcher. A row of three labelled buttons does not fit over a phone
 * map, so it collapses to one overlay icon that opens a sheet where the options
 * get full-width, thumb-sized rows.
 */
export default function MapLayerControl({
  tileLayer,
  onChangeTileLayer,
  onOpenChange,
}: MapLayerControlProps) {
  const [open, setOpen] = useState(false);

  const setOpenState = useCallback(
    (next: boolean) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const close = useCallback(() => setOpenState(false), [setOpenState]);

  const active =
    TILE_LAYERS.find((layer) => layer.url === tileLayer) ?? TILE_LAYERS[0];

  return (
    <>
      <button
        type="button"
        className="map-fab"
        onClick={() => setOpenState(true)}
        aria-label={`Map style: ${active.name}`}
      >
        <Icon name="layers" size={18} />
      </button>

      <Sheet open={open} title="Map style" onClose={close}>
        <ul className="map-layer-list">
          {TILE_LAYERS.map((layer) => {
            const isActive = layer.url === active.url;
            return (
              <li key={layer.id}>
                <button
                  type="button"
                  className={`map-layer-option ${isActive ? 'map-layer-option-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    onChangeTileLayer(layer.url);
                    close();
                  }}
                >
                  <span className="map-layer-option-text">
                    <span className="map-layer-option-name">{layer.name}</span>
                    <span className="map-layer-option-hint">{layer.hint}</span>
                  </span>
                  {isActive && <Icon name="check" size={20} />}
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}

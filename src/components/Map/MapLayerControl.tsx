import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon.tsx';
import Sheet from '../ui/Sheet.tsx';
import './MapLayerControl.css';

/**
 * The names and hints are translation keys rather than text: the ids and urls
 * are data other modules depend on, but what the runner reads is copy.
 */
const TILE_LAYERS = [
  {
    id: 'standard',
    nameKey: 'route.layers.standard.name',
    hintKey: 'route.layers.standard.hint',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  },
  {
    id: 'minimal',
    nameKey: 'route.layers.minimal.name',
    hintKey: 'route.layers.minimal.hint',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
  },
  {
    id: 'topo',
    nameKey: 'route.layers.topo.name',
    hintKey: 'route.layers.topo.hint',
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
  const { t } = useTranslation();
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
        aria-label={t('route.layers.activeAria', { style: t(active.nameKey) })}
      >
        <Icon name="layers" size={18} />
      </button>

      <Sheet open={open} title={t('route.layers.title')} onClose={close}>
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
                    <span className="map-layer-option-name">{t(layer.nameKey)}</span>
                    <span className="map-layer-option-hint">{t(layer.hintKey)}</span>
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

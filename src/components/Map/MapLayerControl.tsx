const TILE_LAYERS = [
  {
    id: 'standard',
    name: 'Standard',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  },
  {
    id: 'minimal',
    name: 'Minimal',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
  },
  {
    id: 'topo',
    name: 'Topo',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
  },
] as const;

export { TILE_LAYERS };

interface MapLayerControlProps {
  tileLayer: string;
  onChangeTileLayer: (layer: string) => void;
}

export default function MapLayerControl({
  tileLayer,
  onChangeTileLayer,
}: MapLayerControlProps) {
  return (
    <div className="map-layer-control">
      {TILE_LAYERS.map((layer) => (
        <button
          key={layer.id}
          className={`map-layer-btn ${tileLayer === layer.url ? 'map-layer-btn-active' : ''}`}
          onClick={() => onChangeTileLayer(layer.url)}
          title={layer.name}
        >
          {layer.name}
        </button>
      ))}
    </div>
  );
}

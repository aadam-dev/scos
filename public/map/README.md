# World map assets

Self-hosted MapLibre assets for `/committees` and the officer map.

| Path | Purpose |
|---|---|
| `tiles.pmtiles` | Low-zoom world basemap (zoom ~0–6), Protomaps schema |
| `fonts/{fontstack}/{range}.pbf` | Glyphs for MapLibre |
| `sprites/white*` / `sprites/dark*` | Light and dark sprites |

Without `tiles.pmtiles`, the map component falls back to the SVG world map in `src/components/map/world-map-fallback.tsx`. Palestine labels and polygons always come from `src/lib/geo/countries.ts`, never from third-party tile labels.

## Fetch tiles

```bash
# From repo root — downloads a public Protomaps world extract suitable for SC pins.
npm run map:fetch
```

Or place your own archive at `public/map/tiles.pmtiles`. Prefer a file under ~50 MB for deploy size.

Fonts and sprites can be copied from [Protomaps basemaps](https://github.com/protomaps/basemaps) releases into `public/map/fonts` and `public/map/sprites`.

Set `NEXT_PUBLIC_MAP_TILES=1` once `tiles.pmtiles` is uploaded here. Until then the map uses the public style.

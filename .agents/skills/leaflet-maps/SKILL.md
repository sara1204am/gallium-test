---
name: leaflet-maps
description: Leaflet 1.9 in apps/web. Use when adding a map (marker, cluster, drawing, geocoding), wiring react-leaflet, SSR-safe loading, or replacing marker icons. The project uses Leaflet directly (not Mapbox/Google).
license: MIT
metadata:
  author: leaflet
  version: "1.0"
---

# Leaflet

The project has `leaflet@1.9.4` in `apps/web`. It's a CDN-style library — **no `react-leaflet`**. Components are imperative.

## When to Use

- Show a single point on a map (beneficiary address, intervention site).
- Cluster many points.
- Draw a polygon (zone, area).
- Geocode an address → lat/lng (pair with `libphonenumber-js` for phones, but geocoding uses a different lib).

## SSR-Safe Loading (mandatory)

Leaflet touches `window` at import. Always load client-side:

```tsx
'use client'
import { useEffect, useRef } from 'react'
import 'leaflet/dist/leaflet.css' // CSS too

export function MapView({ lat, lng, zoom = 13 }: { lat: number; lng: number; zoom?: number }) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let map: import('leaflet').Map | null = null
    let cancelled = false

    ;(async () => {
      const L = (await import('leaflet')).default
      if (cancelled || !containerRef.current) return

      // Fix default marker icons (Leaflet's CDN paths break with bundlers)
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: '/leaflet/marker-icon-2x.png',
        iconUrl: '/leaflet/marker-icon.png',
        shadowUrl: '/leaflet/marker-shadow.png',
      })

      map = L.map(containerRef.current).setView([lat, lng], zoom)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap',
        maxZoom: 19,
      }).addTo(map)
      L.marker([lat, lng]).addTo(map)
    })()

    return () => {
      cancelled = true
      map?.remove()
    }
  }, [lat, lng, zoom])

  return <div ref={containerRef} className="h-96 w-full" />
}
```

## Marker Icons (the gotcha)

Webpack/Turbopack breaks the default icon URLs. Either:

1. Copy marker images to `public/leaflet/` and reference as above.
2. Use a custom `L.divIcon` with a CSS class (preferred for styled markers).

## Clustering

Use `leaflet.markercluster` (the project doesn't have it installed by default — `pnpm add leaflet.markercluster` then lazy-import).

## Geocoding

The project uses `nominatim` (OSM) via a server-side proxy (`/api/geocode`) to avoid CORS and rate limits. **Do not call Nominatim directly from the browser.**

## Anti-Patterns

1. **Importing `leaflet` at module scope in a Server Component** — it crashes. Always inside `useEffect`.
2. **Forgetting to copy marker images** to `public/` — markers render as broken images.
3. **Calling `map.remove()` on a stale map** — guard with the `cancelled` flag.
4. **Hardcoded `width: 100%; height: 100%`** on the container — set an explicit height (e.g. `h-96`).
5. **Calling `L.map(el)` twice on the same element** — Leaflet will throw; tear down on cleanup.

## Tile Providers (alternatives)

OSM is fine for low traffic. For production, switch to a paid provider (Mapbox, Maptiler) and set the API key in env. Update the `tileLayer` URL accordingly.

## Reference

- https://leafletjs.com/reference.html
- Project: `apps/web/src/components/maps/`

'use client';

import { useEffect, useRef } from 'react';
import { Controller } from 'react-hook-form';
import type { Map as LMap, Marker as LMarker, LeafletMouseEvent } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

// Map / location field (zn45 `map`). Leaflet + OpenStreetMap tiles, a draggable
// marker, and best-effort reverse-geocoding (Nominatim, no API key) to fill the
// `address`. Value = `{ lat, lng, address? }`. Leaflet is loaded dynamically so
// it never runs during SSR.
interface MapValue {
  lat: number;
  lng: number;
  address?: string;
}
interface MapUi {
  lat?: number;
  lng?: number;
  zoom?: number;
  /** Set false to skip the reverse-geocode network call. */
  geocode?: boolean;
}

const MARKER_ICON = 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png';
const MARKER_SHADOW = 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png';

function MapInner({
  value,
  onChange,
  ui,
  disabled,
}: {
  value: MapValue | null;
  onChange: (v: MapValue) => void;
  ui: MapUi;
  disabled?: boolean;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  const markerRef = useRef<LMarker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // biome-ignore lint/correctness/useExhaustiveDependencies: Leaflet map is created once on mount and mutated imperatively via marker/map refs; depending on value/ui would destroy & recreate the whole map on every change.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const L = await import('leaflet');
      if (cancelled || !elRef.current || mapRef.current) return;
      const startLat = value?.lat ?? ui.lat ?? 0;
      const startLng = value?.lng ?? ui.lng ?? 0;
      const map = L.map(elRef.current).setView([startLat, startLng], ui.zoom ?? 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
      const icon = L.icon({
        iconUrl: MARKER_ICON,
        shadowUrl: MARKER_SHADOW,
        iconSize: [25, 41],
        iconAnchor: [12, 41],
      });
      const marker = L.marker([startLat, startLng], { draggable: !disabled, icon }).addTo(map);
      mapRef.current = map;
      markerRef.current = marker;

      const commit = async (lat: number, lng: number) => {
        let address: string | undefined;
        if (ui.geocode !== false) {
          address = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
          )
            .then((r) => r.json())
            .then((j: { display_name?: string }) => j.display_name)
            .catch(() => undefined);
        }
        onChangeRef.current({ lat, lng, address });
      };

      marker.on('dragend', () => {
        const p = marker.getLatLng();
        void commit(p.lat, p.lng);
      });
      if (!disabled) {
        map.on('click', (e: LeafletMouseEvent) => {
          marker.setLatLng(e.latlng);
          void commit(e.latlng.lat, e.latlng.lng);
        });
      }
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
    // mount once — marker/map are imperatively updated, not re-created per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={elRef} style={{ height: 260, width: '100%', borderRadius: 8, zIndex: 0 }} />;
}

function Component({ field, control, disabled }: FieldComponentProps) {
  const ui = (field.ui ?? {}) as MapUi;
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as MapValue) ?? null}
      render={({ field: rhf }) => {
        const v = (rhf.value as MapValue | null) ?? null;
        return (
          <div className="flex flex-col gap-2" id={`form-${field.name}`}>
            <MapInner value={v} onChange={rhf.onChange} ui={ui} disabled={disabled} />
            {v && (
              <span className="text-sm" style={{ color: 'var(--text-muted)' }}>
                {v.address ?? `${v.lat.toFixed(5)}, ${v.lng.toFixed(5)}`}
              </span>
            )}
          </div>
        );
      }}
    />
  );
}

function View({ value }: ViewComponentProps) {
  const v = value as MapValue | null;
  return <ViewText value={v ? (v.address ?? `${v.lat}, ${v.lng}`) : null} />;
}

export const Ga10FormsMap: FieldDefinition = { component: Component, viewComponent: View };

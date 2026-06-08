'use client';

// `office-map-client.tsx` — Map view (Leaflet + OpenStreetMap) with a left
// sidebar listing geo-located offices. Ported from `offices-map.jsx` (spec §8).
//
// SSR safety: Leaflet touches `window`/`document` at import time, so we never
// import it at module scope. Instead we `await import('leaflet')` inside a
// `useEffect` (which only runs in the browser). This component is also intended
// to be loaded via `next/dynamic({ ssr: false })` from the page, but the
// dynamic import keeps it safe regardless.

import 'leaflet/dist/leaflet.css';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { InputText } from 'primereact/inputtext';
import type { Map as LeafletMap, Marker as LeafletMarker } from 'leaflet';

import { getOfficeTree, type OfficeNode, type OfficeRow } from '@/lib/api/office';
import {
  OFFICE_TYPE_LABELS,
  TYPE_COLORS,
} from '@/components/offices/office-types';
import { StatusDot, TypeBadge } from '@/components/offices/badges';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Recursively flatten a nested OfficeNode tree into a flat OfficeRow array. */
function flattenTree(nodes: OfficeNode[]): OfficeRow[] {
  const result: OfficeRow[] = [];
  function walk(list: OfficeNode[]) {
    for (const { children, ...row } of list) {
      result.push(row as OfficeRow);
      if (children.length) walk(children);
    }
  }
  walk(nodes);
  return result;
}

/** Parse a "lat,lng" string into a tuple, or null if unparseable. */
function parseGps(gps: string | null): [number, number] | null {
  if (!gps) return null;
  const [latStr, lngStr] = gps.split(',');
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return [lat, lng];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Component ────────────────────────────────────────────────────────────────

export function OfficeMapClient() {
  const router = useRouter();
  const t = useTranslations('dashboardPages.offices');
  const tOffices = useTranslations('offices');

  const { data: tree = [] } = useQuery<OfficeNode[], Error>({
    queryKey: ['office-tree'],
    queryFn: getOfficeTree,
  });

  const flatOffices = useMemo(() => flattenTree(tree), [tree]);

  // Offices with a parseable GPS string and not soft-deleted.
  const geoOffices = useMemo(
    () => flatOffices.filter((o) => !o.softDelete && parseGps(o.gpsCoordinates) !== null),
    [flatOffices],
  );

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return geoOffices;
    return geoOffices.filter(
      (o) =>
        (o.name ?? '').toLowerCase().includes(q) ||
        o.code.toLowerCase().includes(q) ||
        (o.cityCt ?? '').toLowerCase().includes(q),
    );
  }, [geoOffices, search]);

  // Refs holding the live Leaflet instances (outside React's render cycle).
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<Record<string, LeafletMarker>>({});
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  // Stable handler so popup buttons always call the latest router.
  const viewDetailRef = useRef<(id: string) => void>(() => {});

  const [mapReady, setMapReady] = useState(false);

  // Keep the "view details" handler current without re-initializing the map.
  useEffect(() => {
    viewDetailRef.current = (id: string) => router.push(`/admin/offices/${id}`);
  }, [router]);

  // ── Initialize the Leaflet map once (client-only) ──────────────────────────
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const L = await import('leaflet');
      if (cancelled || !mapElRef.current || mapRef.current) return;

      leafletRef.current = L;
      const map = L.map(mapElRef.current, { zoomControl: true });
      mapRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      markersRef.current = {};
      leafletRef.current = null;
    };
  }, []);

  // ── Fit bounds / world view + (re)build markers ────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L || !mapReady) return;

    // Remove stale markers that are no longer geo-located.
    for (const [id, marker] of Object.entries(markersRef.current)) {
      if (!geoOffices.find((o) => o.id === id)) {
        marker.remove();
        delete markersRef.current[id];
      }
    }

    for (const office of geoOffices) {
      const coords = parseGps(office.gpsCoordinates);
      if (!coords) continue;
      const [lat, lng] = coords;

      const isActive = office.status;
      const colors =
        (office.typeId && TYPE_COLORS[office.typeId]) || TYPE_COLORS.OTHER;
      const emoji = office.icon || '🏢';

      const icon = L.divIcon({
        className: '',
        html: `
          <div style="
            width:32px; height:32px;
            background:${isActive ? colors.bg : '#f3f4f6'};
            border:2px solid ${isActive ? colors.text : '#9ca3af'};
            border-radius:50% 50% 50% 0;
            transform:rotate(-45deg);
            display:flex; align-items:center; justify-content:center;
            box-shadow:0 2px 6px rgba(0,0,0,0.2);
          ">
            <span style="transform:rotate(45deg); font-size:13px; line-height:1;">
              ${escapeHtml(emoji)}
            </span>
          </div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
        popupAnchor: [0, -34],
      });

      const typeLabel = office.typeId
        ? escapeHtml(OFFICE_TYPE_LABELS[office.typeId] ?? '')
        : '';
      const statusLabel = isActive
        ? escapeHtml(tOffices('statusActive'))
        : escapeHtml(tOffices('statusInactive'));
      const name = escapeHtml(office.name || office.code);
      const code = escapeHtml(office.code);
      const city = office.cityCt
        ? `<div style="font-size:12px;color:#64748b;margin-bottom:4px;">📍 ${escapeHtml(
            office.cityCt,
          )}${office.countryCt ? `, ${escapeHtml(office.countryCt)}` : ''}</div>`
        : '';
      const phone = office.phone
        ? `<div style="font-size:12px;color:#64748b;margin-bottom:6px;">📞 ${escapeHtml(
            office.phone,
          )}</div>`
        : '';

      const popupContent = `
        <div style="font-family:-apple-system,sans-serif; min-width:180px;">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
            <span style="font-size:16px">${escapeHtml(emoji)}</span>
            <strong style="font-size:13px;color:#0f172a">${name}</strong>
          </div>
          <div style="font-size:11px;font-family:monospace;background:#f1f5f9;padding:2px 6px;border-radius:4px;margin-bottom:6px;display:inline-block">${code}</div>
          <div style="display:flex;align-items:center;gap:5px;margin-bottom:4px;">
            <span style="font-size:10px;padding:1px 6px;border-radius:10px;font-weight:600;background:${colors.bg};color:${colors.text}">${typeLabel}</span>
            <span style="font-size:10px;padding:1px 6px;border-radius:10px;background:${
              isActive ? '#dcfce7' : '#f3f4f6'
            };color:${isActive ? '#16a34a' : '#6b7280'};font-weight:600;">${statusLabel}</span>
          </div>
          ${city}
          ${phone}
          <button type="button" data-office-id="${escapeHtml(office.id)}" style="
            width:100%;padding:5px 0;background:#3b82f6;color:white;
            border:none;border-radius:5px;font-size:12px;font-weight:600;cursor:pointer;
          ">${escapeHtml(t('map.viewDetails'))}</button>
        </div>`;

      const existing = markersRef.current[office.id];
      if (existing) {
        existing.setLatLng([lat, lng]).setIcon(icon);
        existing.setPopupContent(popupContent);
      } else {
        const marker = L.marker([lat, lng], { icon })
          .addTo(map)
          .bindPopup(popupContent, { maxWidth: 240 });
        marker.on('click', () => setSelectedId(office.id));
        // Wire the "View details" button each time the popup opens.
        marker.on('popupopen', (e) => {
          const btn = e.popup
            .getElement()
            ?.querySelector<HTMLButtonElement>('button[data-office-id]');
          if (btn) {
            btn.onclick = () => viewDetailRef.current(office.id);
          }
        });
        markersRef.current[office.id] = marker;
      }
    }

    // Fit bounds to all geo offices, or fall back to a world view.
    if (geoOffices.length === 0) {
      map.setView([20, 0], 2);
    } else {
      const bounds = L.latLngBounds(
        geoOffices
          .map((o) => parseGps(o.gpsCoordinates))
          .filter((c): c is [number, number] => c !== null),
      );
      map.fitBounds(bounds, { padding: [40, 40] });
    }
  }, [geoOffices, mapReady, t, tOffices]);

  // ── flyTo the selected office and open its popup ───────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId || !mapReady) return;
    const office = geoOffices.find((o) => o.id === selectedId);
    if (!office) return;
    const coords = parseGps(office.gpsCoordinates);
    if (!coords) return;

    map.flyTo(coords, 13, { duration: 1.2 });
    const marker = markersRef.current[selectedId];
    if (marker) {
      const timer = setTimeout(() => marker.openPopup(), 1300);
      return () => clearTimeout(timer);
    }
  }, [selectedId, geoOffices, mapReady]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div style={styles.layout}>
      {/* ── Sidebar ──────────────────────────────────────────────────────── */}
      <div style={styles.sidebar}>
        <div style={styles.sidebarHeader}>
          <span className="p-input-icon-left" style={styles.searchWrap}>
            <i className="pi pi-search" />
            <InputText
              placeholder={t('map.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '100%', fontSize: 12 }}
            />
          </span>
          <div style={styles.count}>
            {t('map.withGps', { count: filteredList.length })}
          </div>
        </div>

        <div style={styles.list}>
          {filteredList.map((office) => {
            const selected = selectedId === office.id;
            return (
              <div
                key={office.id}
                style={{
                  ...styles.item,
                  ...(selected ? styles.itemSelected : {}),
                }}
                onClick={() => setSelectedId(office.id)}
              >
                <div style={styles.itemTop}>
                  <span style={{ fontSize: 15 }}>{office.icon || '🏢'}</span>
                  <span style={styles.itemName}>{office.name || office.code}</span>
                  <StatusDot status={office.status} />
                </div>
                <div style={styles.itemMeta}>
                  {office.typeId && <TypeBadge typeId={office.typeId} small />}
                  <span style={styles.itemCity}>{office.cityCt}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Map ──────────────────────────────────────────────────────────── */}
      <div style={styles.mapContainer}>
        <div ref={mapElRef} style={{ width: '100%', height: '100%' }} />

        {mapReady && geoOffices.length === 0 && (
          <div style={styles.noGpsBanner}>
            <span className="pi pi-info-circle" style={{ color: '#3b82f6' }} />
            {t('map.noGps')}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  layout: {
    display: 'flex',
    flex: 1,
    height: '100%',
    minHeight: 0,
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    overflow: 'hidden',
  },
  sidebar: {
    width: 264,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    borderRight: '1px solid #e5e7eb',
    background: '#fff',
    minHeight: 0,
  },
  sidebarHeader: {
    padding: 12,
    borderBottom: '1px solid #e5e7eb',
  },
  searchWrap: {
    width: '100%',
    display: 'block',
    marginBottom: 8,
  },
  count: {
    fontSize: 11,
    color: '#94a3b8',
  },
  list: {
    flex: 1,
    overflowY: 'auto',
    minHeight: 0,
  },
  item: {
    padding: '8px 12px',
    cursor: 'pointer',
    borderLeft: '2px solid transparent',
    borderBottom: '1px solid #f1f5f9',
  },
  itemSelected: {
    background: '#eff6ff',
    borderLeft: '2px solid var(--color-primary, #3b82f6)',
  },
  itemTop: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    marginBottom: 3,
  },
  itemName: {
    fontWeight: 600,
    fontSize: 13,
    color: '#1e293b',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flex: 1,
  },
  itemMeta: {
    display: 'flex',
    gap: 5,
    alignItems: 'center',
    marginLeft: 22,
  },
  itemCity: {
    fontSize: 11,
    color: '#94a3b8',
  },
  mapContainer: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
  },
  noGpsBanner: {
    position: 'absolute',
    bottom: 24,
    left: '50%',
    transform: 'translateX(-50%)',
    background: 'white',
    border: '1px solid #e5e7eb',
    borderRadius: 8,
    padding: '10px 16px',
    fontSize: 13,
    color: '#64748b',
    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
    zIndex: 1000,
    display: 'flex',
    alignItems: 'center',
    gap: 7,
  },
};

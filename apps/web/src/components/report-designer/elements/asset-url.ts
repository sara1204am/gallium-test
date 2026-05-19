// Report Designer — image asset URL resolution (RD-2).
//
// An `ImageElement` either carries a static MinIO object key (`assetKey`) or a
// data binding to an image-URL column. This helper turns a MinIO key into a
// servable URL.
//
// The Gallium convention (form-engine / dms): `GET /api/<feature>/files/[key]`
// 302-redirects to a short-TTL presigned URL. Bound image-URL columns and
// absolute URLs are used as-is; MinIO keys point at the asset route below.

/** Base path of the report-designer asset endpoint. */
const ASSET_ROUTE = '/api/reports/assets';

/**
 * Resolve an image source to a `src` URL.
 *
 * - A `http(s)` / `data:` / `blob:` value is already a URL — returned as-is.
 * - Anything else is treated as a MinIO object key and pointed at the
 *   report-designer asset route, which presigns + redirects.
 */
export function resolveAssetUrl(source: string): string {
  if (
    source.startsWith('http://') ||
    source.startsWith('https://') ||
    source.startsWith('data:') ||
    source.startsWith('blob:') ||
    source.startsWith('/')
  ) {
    return source;
  }
  return `${ASSET_ROUTE}/${encodeURIComponent(source)}`;
}

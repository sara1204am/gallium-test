'use client';

// Report Designer — Image element renderer (RD-2).
//
// Renders an `ImageElement` (`type: 'image'`): either a static upload (MinIO
// object key in `assetKey`) or a binding to an image-URL column. `fit` maps to
// CSS `object-fit`. The static upload UI lives in the inspector
// (`ImageSourceEditor`); this renderer only displays the resolved image.

import { useTranslations } from 'next-intl';

import type { ImageRendererProps } from './types';
import { elementStyleToCss } from './style';
import { resolveAssetUrl } from './asset-url';
import { resolveBindingValue } from './format';

/** Resolve the image element's `src`: bound column value wins, then `assetKey`. */
function resolveImageSource(
  element: ImageRendererProps['element'],
  data: ImageRendererProps['data'],
): string | undefined {
  if (element.binding) {
    const bound = resolveBindingValue(element.binding, data);
    if (typeof bound === 'string' && bound.trim() !== '') {
      return resolveAssetUrl(bound);
    }
  }
  if (element.assetKey && element.assetKey.trim() !== '') {
    return resolveAssetUrl(element.assetKey);
  }
  return undefined;
}

export function ImageRenderer({
  element,
  data,
  mode = 'design',
}: ImageRendererProps): React.JSX.Element {
  const t = useTranslations('reportDesigner.elements');

  const src = resolveImageSource(element, data);
  const objectFit = element.fit ?? 'contain';
  const alt = element.alt ? safeTranslate(t, element.alt) : '';

  return (
    <div
      data-testid="rd-image"
      data-element-type="image"
      data-image-source={element.binding ? 'bound' : 'static'}
      className="ga10-rd-image flex h-full w-full items-center justify-center overflow-hidden"
      style={elementStyleToCss(element.style)}
    >
      {src ? (
        // A report image is an arbitrary user-uploaded / data-driven URL —
        // `next/image` cannot statically know the host, so a plain <img> is
        // correct here. The server renderer (RD-3) emits the same tag.
        // biome-ignore lint/performance/noImgElement: report images are arbitrary user/data URLs; next/image cannot host-resolve them, and the PDF renderer emits the same <img>
        <img
          src={src}
          alt={alt}
          style={{ objectFit, width: '100%', height: '100%' }}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-400">
          <i className="pi pi-image mb-1 text-lg" aria-hidden="true" />
          <span>
            {mode === 'design'
              ? t('image_placeholder')
              : t('image_missing')}
          </span>
        </div>
      )}
    </div>
  );
}

/** Translate a key, returning the key itself if next-intl cannot resolve it. */
function safeTranslate(
  t: ReturnType<typeof useTranslations>,
  key: string,
): string {
  if (!key) return '';
  try {
    return typeof t.has === 'function' && t.has(key) ? t(key) : key;
  } catch {
    return key;
  }
}

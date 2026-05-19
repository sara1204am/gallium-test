// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { ImageRenderer } from '../ImageRenderer';
import { EMPTY_RENDER_DATA } from '../types';
import { makeImageElement, makeRenderData, renderWithIntl } from './test-utils';

/** Read the single `<img>` rendered inside the image host. */
function imgIn(host: HTMLElement): HTMLImageElement {
  const img = host.querySelector('img');
  if (!img) throw new Error('no <img> rendered');
  return img;
}

describe('ImageRenderer', () => {
  it('renders a static asset image through the asset route', () => {
    renderWithIntl(
      <ImageRenderer
        element={makeImageElement({ assetKey: 'logo.png', alt: 'Logo' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    const img = imgIn(screen.getByTestId('rd-image'));
    expect(img).toHaveAttribute('src', '/api/reports/assets/logo.png');
  });

  it('marks the image source as static for a static upload', () => {
    renderWithIntl(
      <ImageRenderer
        element={makeImageElement({ assetKey: 'logo.png' })}
        data={EMPTY_RENDER_DATA}
      />,
    );
    expect(screen.getByTestId('rd-image')).toHaveAttribute(
      'data-image-source',
      'static',
    );
  });

  it('renders a bound image-URL column value', () => {
    renderWithIntl(
      <ImageRenderer
        element={makeImageElement({
          assetKey: undefined,
          binding: { dataSourceId: 'main', column: 'photo' },
        })}
        data={makeRenderData({ detailRow: { photo: 'p3.png' } })}
      />,
    );
    const host = screen.getByTestId('rd-image');
    expect(host).toHaveAttribute('data-image-source', 'bound');
    expect(imgIn(host)).toHaveAttribute(
      'src',
      '/api/reports/assets/p3.png',
    );
  });

  it('shows the placeholder when no source is configured', () => {
    renderWithIntl(
      <ImageRenderer
        element={makeImageElement({ assetKey: undefined })}
        data={EMPTY_RENDER_DATA}
        mode="design"
      />,
    );
    expect(
      screen.getByText('No image — choose a source'),
    ).toBeInTheDocument();
  });
});

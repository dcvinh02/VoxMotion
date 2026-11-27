// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithI18n } from '../__tests__/render';
import { messages } from '../i18n';
import GalleryPage from './GalleryPage';
import { DEV_ONLY_MARKER } from './marker';

afterEach(cleanup);

describe('UI gallery (development only)', () => {
  it('carries the dev-only marker checked by the release build', () => {
    renderWithI18n(<GalleryPage />);
    expect(screen.getByTestId('page-gallery').getAttribute('data-dev-only')).toBe(DEV_ONLY_MARKER);
  });

  it.each(['light', 'dark'] as const)('shows every component section in %s mode', (theme) => {
    renderWithI18n(<GalleryPage />);
    const column = screen.getByTestId(`gallery-${theme}`);
    expect(column.closest('[data-theme]')?.getAttribute('data-theme')).toBe(theme);
    for (const title of Object.values(messages.vi.gallery.sections)) {
      expect(within(column).getByRole('heading', { name: title })).toBeTruthy();
    }
    expect(within(column).getAllByRole('button').length).toBeGreaterThan(8);
    expect(within(column).getByRole('tablist')).toBeTruthy();
    expect(within(column).getByRole('slider')).toBeTruthy();
    expect(within(column).getAllByRole('switch')).toHaveLength(2);
    expect(within(column).getByRole('list')).toBeTruthy();
    expect(within(column).getAllByRole('radiogroup')).toHaveLength(2);
  });

  it('opens the dialog in the theme of its column', async () => {
    renderWithI18n(<GalleryPage />, 'en');
    const dark = screen.getByTestId('gallery-dark');
    await userEvent.click(within(dark).getByRole('button', { name: 'Open dialog' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this project?' });
    expect(dialog.closest('[data-theme]')?.getAttribute('data-theme')).toBe('dark');
  });
});

// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, BootstrapInfo } from '@core/index';
import { bootstrapWith, fakeApi } from '../__tests__/fakeApi';
import { createI18n } from '../i18n';
import { App } from './App';
import { NAV_ROUTES } from './routes';

function setup(
  settings: Partial<AppSettings> = {},
  systemLanguage: BootstrapInfo['systemLanguage'] = 'vi',
) {
  const bootstrap = bootstrapWith(settings, systemLanguage);
  const api = fakeApi(bootstrap);
  const i18n = createI18n(bootstrap.settings.language ?? systemLanguage);
  render(<App api={api} bootstrap={bootstrap} i18n={i18n} />);
  return { api, i18n };
}

beforeEach(() => {
  window.location.hash = '';
});
afterEach(cleanup);

describe('App shell', () => {
  it('follows the system language when none is chosen', () => {
    setup({}, 'en');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Turn ideas into paper cut-out videos',
    );
    expect(document.documentElement.lang).toBe('en');
  });

  it('shows every sidebar section and navigates between them', async () => {
    setup();
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(NAV_ROUTES.length);
    expect(links.map((l) => l.textContent)).toEqual([
      'Trang chính',
      'Dự án',
      'Kho',
      'Thương hiệu',
      'Bài đăng',
      'Chi phí',
      'Cài đặt',
    ]);
    for (const link of links) {
      await act(async () => {
        window.location.hash = link.getAttribute('href') ?? '';
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
      const expected =
        link.getAttribute('href') === '#/home'
          ? 'Biến ý tưởng thành video giấy cắt'
          : link.textContent;
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(expected);
      expect(link.getAttribute('aria-current')).toBe('page');
    }
  });

  it('changes language at once and saves the choice', async () => {
    const { api } = setup({ language: 'vi' });
    const group = screen.getByRole('radiogroup', { name: 'Ngôn ngữ' });
    await userEvent.click(within(group).getByRole('radio', { name: 'English' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Turn ideas into paper cut-out videos',
    );
    expect(
      within(screen.getByRole('radiogroup', { name: 'Language' }))
        .getByRole('radio', { name: 'English' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeTruthy();
    expect(api.updateSettings).toHaveBeenCalledWith({ language: 'en' });
  });

  it('switches between light and dark and saves the choice', async () => {
    const { api } = setup({ theme: 'light' });
    expect(document.documentElement.dataset.theme).toBe('light');
    await userEvent.click(screen.getByRole('radio', { name: 'Tối' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(api.updateSettings).toHaveBeenCalledWith({ theme: 'dark' });
  });

  it('tells the user when a choice could not be saved', async () => {
    const { api } = setup();
    vi.mocked(api.updateSettings).mockRejectedValueOnce(new Error('disk full'));
    await userEvent.click(screen.getByRole('radio', { name: 'Sáng' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'Chưa lưu được lựa chọn' })).toBeTruthy();
    expect(within(alert).getByText('Ổ đĩa không còn đủ chỗ trống để lưu file.')).toBeTruthy();
    expect(within(alert).getByText(/lần mở sau ứng dụng có thể quay về như cũ/)).toBeTruthy();
    await userEvent.click(within(alert).getByRole('button', { name: 'Mở thư mục dữ liệu' }));
    expect(api.openDataFolder).toHaveBeenCalled();
  });

  it('starts in dark mode by default', () => {
    setup();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('radio', { name: 'Tối' }).getAttribute('aria-checked')).toBe('true');
  });

  it('explains that creating a video is not available yet', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Tạo video mới' }));
    const dialog = screen.getByRole('dialog', { name: 'Tính năng này đang được xây dựng' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Đã hiểu' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows what is coming on placeholder pages', async () => {
    setup();
    await act(async () => {
      window.location.hash = '#/projects';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByTestId('page-projects')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Đang được dựng' })).toBeTruthy();
  });

  it('hides development pages unless they are provided', async () => {
    setup();
    expect(screen.queryByTestId('nav-gallery')).toBeNull();
    await act(async () => {
      window.location.hash = '#/gallery';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByTestId('page-home')).toBeTruthy();
  });
});

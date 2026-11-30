import { expect, test, type Page } from '@playwright/test';
import { launchApp, makeDataDir } from './helpers';

const SECTIONS = {
  vi: [
    'Trang chính',
    'Dự án',
    'Tạo hàng loạt',
    'Kho',
    'Thương hiệu',
    'Bài đăng',
    'AI',
    'Chi phí',
    'Cài đặt',
  ],
  en: ['Home', 'Projects', 'Batch', 'Library', 'Brand', 'Posts', 'AI', 'Costs', 'Settings'],
};
const HOME_TITLE = {
  vi: 'Biến ý tưởng thành video giấy cắt',
  en: 'Turn ideas into paper cut-out videos',
};
const IDS = ['home', 'projects', 'batch', 'library', 'brand', 'posts', 'ai', 'costs', 'settings'];

const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('opens the app in the operating system language, in dark mode', async () => {
  const data = makeDataDir();
  const enData = makeDataDir();
  try {
    const vi = await launchApp(data.dir, 'vi');
    expect(await vi.page.title()).toBe('VoxMotion');
    await expect(h1(vi.page)).toHaveText(HOME_TITLE.vi);
    await expect(vi.page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(vi.page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await vi.app.close();

    const en = await launchApp(enData.dir, 'en');
    await expect(h1(en.page)).toHaveText(HOME_TITLE.en);
    await en.app.close();
  } finally {
    data.cleanup();
    enData.cleanup();
  }
});

test('goes through every sidebar section', async () => {
  const data = makeDataDir();
  const { app, page } = await launchApp(data.dir, 'vi');
  try {
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await expect(nav.getByRole('link')).toHaveText(SECTIONS.vi);
    for (const [index, id] of IDS.entries()) {
      await page.getByTestId(`nav-${id}`).click();
      await expect(page.getByTestId(`page-${id}`)).toBeVisible();
      await expect(h1(page)).toHaveText(id === 'home' ? HOME_TITLE.vi : (SECTIONS.vi[index] ?? ''));
      await expect(page.getByTestId(`nav-${id}`)).toHaveAttribute('aria-current', 'page');
    }
    // The development-only UI gallery is not part of the release build.
    await expect(page.getByTestId('nav-gallery')).toHaveCount(0);
  } finally {
    await app.close();
    data.cleanup();
  }
});

test('switches language instantly and remembers it', async () => {
  const data = makeDataDir();
  try {
    const first = await launchApp(data.dir, 'vi');
    await first.page.getByTestId('nav-settings').click();
    await expect(h1(first.page)).toHaveText('Cài đặt');
    await first.page.getByTestId('language-en').click();
    await expect(h1(first.page)).toHaveText('Settings');
    await expect(
      first.page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link'),
    ).toHaveText(SECTIONS.en);
    await expect(first.page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(first.page.getByTestId('language-en')).toHaveAttribute('aria-checked', 'true');
    await first.app.close();

    // System language is still Vietnamese, but the saved choice wins.
    const second = await launchApp(data.dir, 'vi');
    await expect(h1(second.page)).toHaveText(HOME_TITLE.en);
    await second.page.getByTestId('language-vi').click();
    await expect(h1(second.page)).toHaveText(HOME_TITLE.vi);
    await second.app.close();
  } finally {
    data.cleanup();
  }
});

test('switches between light and dark and remembers it', async () => {
  const data = makeDataDir();
  try {
    const first = await launchApp(data.dir, 'en');
    await expect.poll(() => background(first.page)).toBe('rgb(11, 11, 13)');

    await first.page.getByTestId('theme-light').click();
    await expect(first.page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => background(first.page)).toBe('rgb(243, 240, 232)');
    // The sidebar stays dark in both modes.
    await expect(first.page.getByTestId('sidebar').locator('..')).toHaveAttribute(
      'data-theme',
      'dark',
    );
    await first.app.close();

    const second = await launchApp(data.dir, 'en');
    await expect(second.page.locator('html')).toHaveAttribute('data-theme', 'light');
    await second.page.getByTestId('theme-dark').click();
    await expect(second.page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(() => background(second.page)).toBe('rgb(11, 11, 13)');
    await second.app.close();
  } finally {
    data.cleanup();
  }
});

test('preferences work with the keyboard', async () => {
  const data = makeDataDir();
  const { app, page } = await launchApp(data.dir, 'en');
  try {
    await page.getByTestId('theme-dark').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('theme-light')).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  } finally {
    await app.close();
    data.cleanup();
  }
});

test('the create button opens the script brief form', async () => {
  const data = makeDataDir();
  const { app, page } = await launchApp(data.dir, 'en');
  try {
    await page.getByTestId('home-create').click();
    await expect(page.getByRole('heading', { name: 'Video idea' })).toBeVisible();
    await expect(page.getByTestId('flow-topic')).toBeVisible();
  } finally {
    await app.close();
    data.cleanup();
  }
});

test('the (?) button opens a short step-by-step guide', async () => {
  const data = makeDataDir();
  const { app, page } = await launchApp(data.dir, 'vi');
  try {
    const help = page.getByTestId('help-makeVideo');
    await expect(help).toHaveAccessibleName('Hướng dẫn: Cách làm một video');
    await help.click();
    const dialog = page.getByRole('dialog', { name: 'Cách làm một video' });
    await expect(dialog).toBeVisible();
    const steps = dialog.getByTestId('help-steps-makeVideo').getByRole('listitem');
    await expect(steps).toHaveCount(4);
    await expect(steps.first()).toContainText('Tạo video mới');
    await dialog.getByRole('button', { name: 'Đã hiểu' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(help).toBeFocused();

    // Same guide in English, closed with the keyboard.
    await page.getByTestId('language-en').click();
    await page.getByTestId('help-makeVideo').click();
    const english = page.getByRole('dialog', { name: 'How to make a video' });
    await expect(english.getByRole('listitem')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(english).toHaveCount(0);
  } finally {
    await app.close();
    data.cleanup();
  }
});

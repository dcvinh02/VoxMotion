import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/800.css';
import { continueRender, delayRender } from 'remotion';

/** Bundled fonts (no network). Rendering waits until they are ready. */
export const FONT_FAMILY = '"Be Vietnam Pro", sans-serif';

const handle = delayRender('Loading bundled fonts');
Promise.all([
  document.fonts.load(`800 64px ${FONT_FAMILY}`, 'Giấy cắt Tiếng Việt'),
  document.fonts.load(`600 32px ${FONT_FAMILY}`, 'Giấy cắt Tiếng Việt'),
])
  .catch(() => undefined)
  .finally(() => continueRender(handle));

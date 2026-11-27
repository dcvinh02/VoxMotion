// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RenderProgress } from '../../../render/types';
import { bootstrapWith, fakeApi } from '../../__tests__/fakeApi';
import { createI18n } from '../../i18n';
import { App } from '../App';

beforeEach(() => {
  window.location.hash = '#/settings';
});
afterEach(cleanup);

function setup() {
  const bootstrap = bootstrapWith({}, 'en');
  const api = fakeApi(bootstrap);
  let report: ((p: RenderProgress) => void) | undefined;
  api.onRenderProgress.mockImplementation((listener) => {
    report = listener;
    return () => {};
  });
  let finish: ((ok: boolean) => void) | undefined;
  api.renderDemo.mockImplementation(
    (format) =>
      new Promise((resolve) => {
        finish = (ok) =>
          resolve(
            ok
              ? {
                  ok: true,
                  value: {
                    output: '/d/exports/video-9x16.mp4',
                    width: 1080,
                    height: 1920,
                    fps: 30,
                    durationInFrames: 300,
                    bytes: 1,
                    projectDir: '/d',
                    format,
                  },
                }
              : { ok: false, error: { kind: 'cancelled', message: 'Render cancelled' } },
          );
      }),
  );
  render(<App api={api} bootstrap={bootstrap} i18n={createI18n('en')} />);
  return {
    api,
    report: (p: RenderProgress) => act(() => report?.(p)),
    finish: (ok: boolean) => act(async () => finish?.(ok)),
  };
}

const progress = (value: number, renderedFrames: number): RenderProgress => ({
  stage: 'rendering',
  progress: value,
  renderedFrames,
  encodedFrames: 0,
  totalFrames: 300,
});

describe('Settings: sample render', () => {
  it('renders the chosen format in the background and announces the result', async () => {
    const { api, report, finish } = setup();
    await userEvent.click(screen.getByRole('radio', { name: 'Vertical 9:16' }));
    await userEvent.click(screen.getByTestId('render-start'));
    expect(api.renderDemo).toHaveBeenCalledWith('9:16');
    expect(screen.getByTestId('render-start')).toHaveProperty('disabled', true);

    await report(progress(0.4, 120));
    const center = await screen.findByTestId('task-center', {}, { timeout: 2000 });
    expect(within(center).getByText('Rendering sample video 9:16')).toBeTruthy();
    expect(within(center).getByTestId('task-percent').textContent).toBe('40%');
    expect(within(center).getByTestId('task-step').textContent).toBe('Drawing frames 120/300');

    await finish(true);
    expect(await screen.findByRole('heading', { name: 'Sample video rendered' })).toBeTruthy();
    expect(screen.getByText('The 10-second 9:16 video (1080×1920) has been saved.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Show video' }));
    expect(api.showItemInFolder).toHaveBeenCalledWith('/d/exports/video-9x16.mp4');
  });

  it('cancel in the task center stops the render process', async () => {
    const { api, report, finish } = setup();
    await userEvent.click(screen.getByTestId('render-start'));
    await report(progress(0.2, 60));
    const center = await screen.findByTestId('task-center', {}, { timeout: 2000 });
    await userEvent.click(within(center).getByTestId('task-cancel'));
    expect(api.cancelRender).toHaveBeenCalled();
    await finish(false);
    expect(within(center).getByTestId('task').getAttribute('data-status')).toBe('cancelled');
    expect(screen.queryByRole('heading', { name: 'Sample video rendered' })).toBeNull();
  });
});

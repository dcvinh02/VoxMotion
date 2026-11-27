// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import { renderWithI18n } from '../__tests__/render';
import { ConfirmDialog } from './ConfirmDialog';
import { formatDuration, formatElapsed } from './formatDuration';
import { HelpButton } from './HelpButton';
import { HELP_TOPIC_IDS, MAX_HELP_STEPS, MIN_HELP_STEPS, helpStepKeys } from './helpTopics';
import { Notice } from './Notice';
import { NoticeToasts, useNotices } from './NoticeCenter';
import type { NoticeContent } from './types';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const content: NoticeContent = {
  level: 'error',
  title: 'Export stopped',
  reason: 'The disk is full.',
  impact: 'The video was not saved.',
  actions: [
    { id: 'open', label: 'Open folder', primary: true },
    { id: 'later', label: 'Later' },
  ],
  details: 'ENOSPC: no space left on device',
};

describe('Notice', () => {
  it('always shows title, why, impact and actions', () => {
    renderWithI18n(<Notice {...content} />, 'en');
    const notice = screen.getByRole('alert');
    expect(within(notice).getByRole('heading', { name: 'Export stopped' })).toBeTruthy();
    expect(within(notice).getByText('Why')).toBeTruthy();
    expect(within(notice).getByText('The disk is full.')).toBeTruthy();
    expect(within(notice).getByText('What this means')).toBeTruthy();
    expect(within(notice).getByText('The video was not saved.')).toBeTruthy();
    expect(within(notice).getByRole('button', { name: 'Open folder' }).className).toContain(
      'primary',
    );
  });

  it('calls action handlers', async () => {
    const onClick = vi.fn();
    const onAction = vi.fn();
    renderWithI18n(
      <Notice {...content} actions={[{ id: 'go', label: 'Go', onClick }]} onAction={onAction} />,
      'en',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(onAction).toHaveBeenCalledWith('go');
  });

  it('keeps technical details collapsed and copies them', async () => {
    const copyText = vi.fn(async () => {});
    renderWithI18n(<Notice {...content} />, 'vi', { services: { copyText, log: () => {} } });
    const details = screen.getByText('Chi tiết kỹ thuật').closest('details')!;
    expect(details.open).toBe(false);
    await userEvent.click(screen.getByText('Chi tiết kỹ thuật'));
    await userEvent.click(within(details).getByRole('button', { name: 'Sao chép' }));
    expect(copyText).toHaveBeenCalledWith('ENOSPC: no space left on device');
    expect(await within(details).findByRole('button', { name: 'Đã sao chép' })).toBeTruthy();
  });

  it('uses a polite status for info and success', () => {
    renderWithI18n(<Notice {...content} level="success" details={undefined} />, 'en');
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByText('Technical details')).toBeNull();
  });
});

describe('Notice toasts', () => {
  function Trigger({ level }: { level: NoticeContent['level'] }) {
    const notices = useNotices();
    return <button onClick={() => notices.show({ ...content, level })}>show</button>;
  }

  it('keeps problems until closed and hides info by itself', async () => {
    vi.useFakeTimers();
    renderWithI18n(
      <>
        <Trigger level="error" />
        <NoticeToasts />
      </>,
      'en',
    );
    fireEvent.click(screen.getByText('show'));
    expect(screen.getAllByTestId('toast')).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getAllByTestId('toast')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close notification' }));
    expect(screen.queryByTestId('toast')).toBeNull();
    cleanup();

    renderWithI18n(
      <>
        <Trigger level="info" />
        <NoticeToasts />
      </>,
      'en',
    );
    fireEvent.click(screen.getByText('show'));
    expect(screen.getAllByTestId('toast')).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(screen.queryByTestId('toast')).toBeNull();
  });
});

describe('ConfirmDialog', () => {
  function Harness({ reversible, onConfirm }: { reversible: boolean; onConfirm: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <ConfirmDialog
        open={open}
        title="Delete scene 3?"
        consequence="Scene 3 and its voice-over will be removed."
        confirmLabel="Delete scene"
        reversible={reversible}
        onConfirm={() => {
          onConfirm();
          setOpen(false);
        }}
        onCancel={() => setOpen(false)}
      />
    );
  }

  it('states the consequence and whether it can be undone', async () => {
    const onConfirm = vi.fn();
    renderWithI18n(<Harness reversible onConfirm={onConfirm} />, 'en');
    const dialog = screen.getByRole('dialog', { name: 'Delete scene 3?' });
    expect(within(dialog).getByText('What will happen')).toBeTruthy();
    expect(within(dialog).getByText('Scene 3 and its voice-over will be removed.')).toBeTruthy();
    expect(within(dialog).getByTestId('confirm-reversibility').textContent).toBe(
      'You can undo this right after.',
    );
    // The safe choice has focus first.
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete scene' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('warns when it cannot be undone and cancels with Escape', async () => {
    const onConfirm = vi.fn();
    renderWithI18n(<Harness reversible={false} onConfirm={onConfirm} />, 'vi');
    expect(screen.getByTestId('confirm-reversibility').textContent).toBe('Không thể hoàn tác.');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('Help (?) button', () => {
  it.each(HELP_TOPIC_IDS)('topic %s has 3–5 steps in every language', (topic) => {
    const keys = helpStepKeys(topic);
    expect(keys.length).toBeGreaterThanOrEqual(MIN_HELP_STEPS);
    expect(keys.length).toBeLessThanOrEqual(MAX_HELP_STEPS);
    expect(Object.keys(messages.en.help.topics[topic].steps)).toEqual(
      Object.keys(messages.vi.help.topics[topic].steps),
    );
  });

  it('opens a numbered guide and closes it', async () => {
    renderWithI18n(<HelpButton topic="makeVideo" />, 'en');
    await userEvent.click(screen.getByRole('button', { name: 'Help: How to make a video' }));
    const dialog = screen.getByRole('dialog', { name: 'How to make a video' });
    const steps = within(dialog).getAllByRole('listitem');
    expect(steps).toHaveLength(4);
    expect(steps[0]?.textContent).toContain('1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('formatDuration', () => {
  it('uses the language’s own words and plurals', () => {
    expect(formatDuration(12_000, 'en')).toBe('12 seconds');
    expect(formatDuration(1_000, 'en')).toBe('1 second');
    expect(formatDuration(150_000, 'en')).toBe('3 minutes');
    expect(formatDuration(12_000, 'vi')).toBe('12 giây');
    // ICU picks the Vietnamese word for hours (giờ or tiếng); the number format is what matters.
    expect(formatDuration(5_400_000, 'vi')).toMatch(/^1,5 (giờ|tiếng)$/);
    expect(formatDuration(0, 'en')).toBe('1 second');
    expect(formatElapsed(1500, 'en')).toBe('1.5 seconds');
    expect(formatElapsed(1500, 'vi')).toBe('1,5 giây');
  });
});

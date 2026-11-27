// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../__tests__/render';
import { ThemeScope } from '../theme/ThemeContext';
import { Button } from './Button';
import { Card } from './Card';
import { Dialog } from './Dialog';
import { Input } from './Input';
import { Menu } from './Menu';
import { SegmentedControl } from './SegmentedControl';
import { Slider } from './Slider';
import { Switch } from './Switch';
import { Tabs } from './Tabs';
import { ThumbnailGrid } from './ThumbnailGrid';
import { Tooltip } from './Tooltip';

afterEach(cleanup);

describe('Button', () => {
  it('renders variants and handles clicks', async () => {
    const onClick = vi.fn();
    renderWithI18n(
      <Button variant="primary" size="lg" onClick={onClick}>
        Go
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Go' });
    expect(button.className).toContain('vm-button--primary');
    expect(button.className).toContain('vm-button--lg');
    expect(button.getAttribute('type')).toBe('button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does not fire when disabled', async () => {
    const onClick = vi.fn();
    renderWithI18n(
      <Button disabled onClick={onClick}>
        Go
      </Button>,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Input', () => {
  it('links label, hint and error to the input', () => {
    renderWithI18n(<Input label="Name" hint="Short" error="Required" />);
    const input = screen.getByLabelText('Name');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const describedBy = input.getAttribute('aria-describedby') ?? '';
    const texts = describedBy.split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(texts).toEqual(['Required', 'Short']);
  });
});

describe('Card', () => {
  it('shows title, description and actions', () => {
    renderWithI18n(<Card title="Paper" description="Cream" actions={<Button>Use</Button>} />);
    expect(screen.getByRole('heading', { name: 'Paper' })).toBeTruthy();
    expect(screen.getByText('Cream')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use' })).toBeTruthy();
  });
});

describe('Tabs', () => {
  const items = [
    { id: 'a', label: 'A', content: 'Panel A' },
    { id: 'b', label: 'B', content: 'Panel B' },
    { id: 'c', label: 'C', content: 'Panel C' },
  ];

  it('switches panels by click and arrow keys', async () => {
    renderWithI18n(<Tabs label="Steps" items={items} />);
    expect(screen.getByRole('tabpanel').textContent).toBe('Panel A');
    await userEvent.click(screen.getByRole('tab', { name: 'B' }));
    expect(screen.getByRole('tabpanel').textContent).toBe('Panel B');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'B' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'C' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'C' }));
    fireEvent.keyDown(screen.getByRole('tab', { name: 'C' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tabpanel').textContent).toBe('Panel A');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'A' }), { key: 'End' });
    expect(screen.getByRole('tabpanel').textContent).toBe('Panel C');
  });
});

describe('Menu', () => {
  const items = [
    { id: 'one', label: 'One' },
    { id: 'two', label: 'Two', disabled: true },
    { id: 'three', label: 'Three' },
  ];

  it('opens, moves with the keyboard, skips disabled items and selects', async () => {
    const onSelect = vi.fn();
    renderWithI18n(<Menu label="More" items={items} onSelect={onSelect} />);
    const trigger = screen.getByRole('button', { name: 'More' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('One');
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toBe('Three');
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('three');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes with Escape and when clicking outside', async () => {
    renderWithI18n(
      <div>
        <Menu label="More" items={items} onSelect={() => {}} />
        <p>outside</p>
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(screen.getByText('outside'));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('marks the selected option for radio menus', async () => {
    renderWithI18n(<Menu label="Lang" items={items} selectedId="three" onSelect={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Lang' }));
    const option = screen.getByRole('menuitemradio', { name: 'Three' });
    expect(option.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(option);
  });
});

describe('Dialog', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <ThemeScope theme="dark">
        <Button onClick={() => setOpen(true)}>Open</Button>
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title="Delete?"
          description="Cannot be undone"
          footer={<Button onClick={() => setOpen(false)}>Cancel</Button>}
        />
      </ThemeScope>
    );
  }

  it('opens with focus inside, keeps the theme and closes with Escape', async () => {
    renderWithI18n(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Delete?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.closest('[data-theme]')?.getAttribute('data-theme')).toBe('dark');
    expect(document.activeElement?.textContent).toBe('Cancel');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('has a translated close button', async () => {
    renderWithI18n(<Harness />, 'en');
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Slider', () => {
  it('reports numeric changes and shows the formatted value', () => {
    const onChange = vi.fn();
    renderWithI18n(
      <Slider label="Volume" value={40} onChange={onChange} formatValue={(v) => `${v}%`} />,
    );
    const input = screen.getByLabelText('Volume');
    expect(input.getAttribute('aria-valuetext')).toBe('40%');
    expect(screen.getByText('40%')).toBeTruthy();
    fireEvent.change(input, { target: { value: '75' } });
    expect(onChange).toHaveBeenCalledWith(75);
  });
});

describe('Switch', () => {
  it('toggles and exposes its state', async () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <Switch label="Subtitles" checked={on} onChange={setOn} />;
    }
    renderWithI18n(<Harness />);
    const control = screen.getByRole('switch', { name: 'Subtitles' });
    expect(control.getAttribute('aria-checked')).toBe('false');
    await userEvent.click(control);
    expect(control.getAttribute('aria-checked')).toBe('true');
  });
});

describe('ThumbnailGrid', () => {
  it('selects an item and shows an empty state', async () => {
    const onSelect = vi.fn();
    const { rerender } = renderWithI18n(
      <ThumbnailGrid
        label="Images"
        items={[
          { id: 'a', label: 'House', duration: '0:12' },
          { id: 'b', label: 'Tree', src: 'data:image/png;base64,iVBORw0KGgo=' },
        ]}
        selectedId="a"
        onSelect={onSelect}
      />,
    );
    expect(screen.getByRole('list', { name: 'Images' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'House' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('0:12')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Tree' }));
    expect(onSelect).toHaveBeenCalledWith('b');
    rerender(<ThumbnailGrid label="Images" items={[]} />);
    expect(screen.getByText('Chưa có gì ở đây')).toBeTruthy();
  });
});

describe('Tooltip', () => {
  it('shows on focus, describes the trigger and hides with Escape', async () => {
    renderWithI18n(
      <Tooltip content="Explains the tool">
        <Button>Help</Button>
      </Tooltip>,
    );
    const trigger = screen.getByRole('button', { name: 'Help' });
    await act(async () => {
      trigger.focus();
      await new Promise((r) => setTimeout(r, 10));
    });
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toBe('Explains the tool');
    expect(trigger.getAttribute('aria-describedby')).toBe(tip.id);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('SegmentedControl', () => {
  function Harness({ onChange }: { onChange?: (v: string) => void }) {
    const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
    return (
      <SegmentedControl
        label="Format"
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange?.(v);
        }}
        options={[
          { id: 'a', label: 'Alpha' },
          { id: 'b', label: 'Beta', short: 'B' },
          { id: 'c', label: 'Gamma', icon: <span />, iconOnly: true },
        ]}
      />
    );
  }

  it('is a radio group that changes by click and arrow keys', async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    expect(screen.getByRole('radiogroup', { name: 'Format' })).toBeTruthy();
    const alpha = screen.getByRole('radio', { name: 'Alpha' });
    expect(alpha.getAttribute('aria-checked')).toBe('true');
    expect(alpha.tabIndex).toBe(0);
    await userEvent.click(screen.getByRole('radio', { name: 'Beta' }));
    expect(onChange).toHaveBeenLastCalledWith('b');
    expect(screen.getByRole('radio', { name: 'Beta' }).textContent).toBe('B');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Beta' }), { key: 'ArrowRight' });
    const gamma = screen.getByRole('radio', { name: 'Gamma' });
    expect(gamma.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(gamma);
    fireEvent.keyDown(gamma, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Alpha' }).getAttribute('aria-checked')).toBe('true');
  });
});

import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx';
import { Icon } from './Icon';
import './ThumbnailGrid.css';

export interface ThumbnailItem {
  id: string;
  label: string;
  /** Image URL. Without it a neutral placeholder is drawn. */
  src?: string;
  meta?: ReactNode;
  /** Duration or similar short label drawn on the frame, e.g. "0:12". */
  duration?: string;
}

export interface ThumbnailGridProps {
  items: ThumbnailItem[];
  /** Accessible name of the grid. */
  label: string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Smallest tile width in px; the grid fits as many columns as possible. */
  minItemWidth?: number;
  /** Shape of every frame. */
  aspect?: '16/9' | '4/3' | '1/1' | '9/16';
  className?: string;
}

export function ThumbnailGrid({
  items,
  label,
  selectedId,
  onSelect,
  minItemWidth = 160,
  aspect = '16/9',
  className,
}: ThumbnailGridProps) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return <p className="vm-thumbs__empty">{t('common.empty')}</p>;
  }
  return (
    <ul
      aria-label={label}
      className={cx('vm-thumbs', className)}
      style={
        { '--vm-thumb-min': `${minItemWidth}px`, '--vm-thumb-aspect': aspect } as CSSProperties
      }
    >
      {items.map((item) => {
        const selected = item.id === selectedId;
        return (
          <li key={item.id} className="vm-thumbs__cell">
            <button
              type="button"
              className={cx('vm-thumb', selected && 'vm-thumb--selected')}
              aria-pressed={selected}
              onClick={() => onSelect?.(item.id)}
            >
              <span className="vm-thumb__media">
                {item.src ? (
                  <img src={item.src} alt="" loading="lazy" draggable={false} />
                ) : (
                  <Icon name="image" size={36} className="vm-thumb__placeholder" />
                )}
                <span className="vm-thumb__play" aria-hidden="true">
                  <Icon name="play" size={18} fill="currentColor" />
                </span>
                {item.duration ? (
                  <span className="vm-thumb__duration vm-mono" aria-hidden="true">
                    {item.duration}
                  </span>
                ) : null}
                {selected ? (
                  <span className="vm-thumb__badge" title={t('common.selected')}>
                    <Icon name="check" size={14} />
                  </span>
                ) : null}
              </span>
              <span className="vm-thumb__label">{item.label}</span>
              {item.meta ? <span className="vm-thumb__meta">{item.meta}</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

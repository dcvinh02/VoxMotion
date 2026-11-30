import type { CSSProperties } from 'react';
import type { Vendor } from '@core/ai';
import { cx } from '../../components/cx';
import { VENDOR_MARKS } from './vendors';

/** Monogram tile for an AI service (not the company logo). */
export function VendorBadge({
  vendor,
  size = 'md',
}: {
  vendor: Vendor;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { mark, color } = VENDOR_MARKS[vendor];
  return (
    <span
      className={cx('vm-vendor', `vm-vendor--${size}`)}
      style={{ '--vm-vendor': color } as CSSProperties}
      aria-hidden="true"
    >
      {mark}
    </span>
  );
}

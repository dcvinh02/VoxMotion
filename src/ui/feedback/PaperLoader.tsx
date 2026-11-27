import { cx } from '../components/cx';
import './PaperLoader.css';

export interface PaperLoaderProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Waiting animation for work whose progress cannot be measured: yellow and black paper pieces
 * that fold, flip and get taped down, in the paper cut-out style. Decorative; pair it with text.
 */
export function PaperLoader({ size = 'md', className }: PaperLoaderProps) {
  return (
    <span
      className={cx('vm-loader', `vm-loader--${size}`, className)}
      aria-hidden="true"
      data-testid="paper-loader"
    >
      <span className="vm-loader__piece vm-loader__piece--a" />
      <span className="vm-loader__piece vm-loader__piece--b" />
      <span className="vm-loader__piece vm-loader__piece--c" />
      <span className="vm-loader__piece vm-loader__piece--d" />
      <span className="vm-loader__tape" />
    </span>
  );
}

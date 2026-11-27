import { createContext, useContext, type ReactNode } from 'react';
import type { ResolvedTheme } from '@core/settings';
import { cx } from '../components/cx';

const ThemeContext = createContext<ResolvedTheme>('light');

export const ThemeProvider = ThemeContext.Provider;

/** The theme in effect for the current part of the tree. */
export function useResolvedTheme(): ResolvedTheme {
  return useContext(ThemeContext);
}

export interface ThemeScopeProps {
  theme: ResolvedTheme;
  children: ReactNode;
  className?: string;
}

/** Renders its children with a fixed theme, independent of the app theme. */
export function ThemeScope({ theme, children, className }: ThemeScopeProps) {
  return (
    <ThemeContext.Provider value={theme}>
      <div data-theme={theme} className={cx('vm-theme-scope', className)}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
}

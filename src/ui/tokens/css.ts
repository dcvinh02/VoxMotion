import type { ResolvedTheme } from '@core/settings';
import { colors, font, layout, motion, radius, shadows, space, zIndex } from './tokens';

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export const cssVar = {
  color: (name: string) => `--vm-color-${kebab(name)}`,
};

function block(selector: string, vars: Record<string, string>): string {
  const body = Object.entries(vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${body}\n}`;
}

function themeVars(theme: ResolvedTheme): Record<string, string> {
  const vars: Record<string, string> = { 'color-scheme': theme };
  for (const [name, value] of Object.entries(colors[theme])) vars[cssVar.color(name)] = value;
  for (const [name, value] of Object.entries(shadows[theme])) vars[`--vm-shadow-${name}`] = value;
  return vars;
}

function staticVars(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries(radius)) vars[`--vm-radius-${name}`] = `${value}px`;
  for (const [name, value] of Object.entries(space)) vars[`--vm-space-${name}`] = `${value}px`;
  for (const [name, value] of Object.entries(font.size))
    vars[`--vm-font-size-${name}`] = `${value}px`;
  for (const [name, value] of Object.entries(font.weight))
    vars[`--vm-font-weight-${name}`] = `${value}`;
  for (const [name, value] of Object.entries(font.lineHeight))
    vars[`--vm-line-height-${name}`] = `${value}`;
  vars['--vm-font-family'] = font.family;
  vars['--vm-font-family-mono'] = font.familyMono;
  for (const [name, value] of Object.entries(motion.duration))
    vars[`--vm-duration-${name}`] = `${value}ms`;
  for (const [name, value] of Object.entries(motion.easing))
    vars[`--vm-ease-${kebab(name)}`] = value;
  for (const [name, value] of Object.entries(zIndex)) vars[`--vm-z-${kebab(name)}`] = `${value}`;
  vars['--vm-sidebar-width'] = `${layout.sidebarWidth}px`;
  vars['--vm-content-max-width'] = `${layout.contentMaxWidth}px`;
  vars['--vm-control-height'] = `${layout.controlHeight}px`;
  return vars;
}

/**
 * Builds the stylesheet with every token as a CSS variable. Themes apply to the root element
 * and to any element carrying data-theme, so light and dark can be shown side by side.
 */
export function tokensToCss(): string {
  const reducedMotion = `@media (prefers-reduced-motion: reduce) {\n  :root {\n${Object.keys(
    motion.duration,
  )
    .map((name) => `    --vm-duration-${name}: 0ms;`)
    .join('\n')}\n  }\n}`;
  return [
    block(':root', staticVars()),
    block(':root, [data-theme="light"]', themeVars('light')),
    block('[data-theme="dark"]', themeVars('dark')),
    reducedMotion,
  ].join('\n\n');
}

/** Injects (or refreshes) the token stylesheet in the document head. */
export function installTokens(doc: Document = document): void {
  const id = 'vm-tokens';
  let style = doc.getElementById(id) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = id;
    doc.head.prepend(style);
  }
  style.textContent = tokensToCss();
}

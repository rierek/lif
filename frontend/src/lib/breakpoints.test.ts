import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from 'vitest';
import { DESKTOP_REM, SIZES, TABLET_REM, VIEWPORTS } from './breakpoints';

const theme = readFileSync(createRequire(import.meta.url).resolve('tailwindcss/theme.css'), 'utf8');
const rem = (name: string) => Number(new RegExp(`--breakpoint-${name}:\\s*([\\d.]+)rem`).exec(theme)?.[1]);

test('the breakpoints are the Tailwind md and lg, so md: and lg: classes agree with the code', () => {
  expect(TABLET_REM).toBe(rem('md'));
  expect(DESKTOP_REM).toBe(rem('lg'));
});

test('every preset lies in the range of its name, and the Storybook presets use the same sizes', () => {
  const px = (r: number) => r * 16;
  expect(SIZES.phone.width).toBeLessThan(px(TABLET_REM));
  expect(SIZES.tablet.width).toBeGreaterThanOrEqual(px(TABLET_REM));
  expect(SIZES.tablet.width).toBeLessThan(px(DESKTOP_REM));
  expect(SIZES.desktop.width).toBeGreaterThanOrEqual(px(DESKTOP_REM));
  for (const key of ['phone', 'tablet', 'desktop'] as const) expect(VIEWPORTS[key].styles.width).toBe(`${SIZES[key].width}px`);
});

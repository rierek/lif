import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { themeFirstPaintScript } from '../theme-control/theme-store';
import { THEME } from './theme';

describe('first paint', () => {
  it('index.html carries the kit script for the key of the app, so the stored choice is painted before the app loads', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../../../index.html'), 'utf8');
    expect(html).toContain(`<script>${themeFirstPaintScript(THEME)}</script>`);
  });
});

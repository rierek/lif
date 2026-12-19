import { THEME_CHOICES, useThemeChoice, writeThemeChoice, type ThemeChoice } from '@/components/theme-control/theme-store';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { THEME } from './theme';

const LABELS: Record<ThemeChoice, string> = { light: 'Light', dark: 'Dark', system: 'System' };
const OPTIONS = THEME_CHOICES.map((value) => ({ value, label: LABELS[value] }));

/** The theme choice, light, dark or system, as one ToggleGroup. It only stores the choice (FEK `theme-store.ts`); the shell applies it. */
export function ThemeSwitcher() {
  const choice = useThemeChoice(THEME.storageKey);
  return <ToggleGroup label="Theme" options={OPTIONS} value={[choice]} onValueChange={([next]) => writeThemeChoice(next as ThemeChoice, THEME.storageKey)} />;
}

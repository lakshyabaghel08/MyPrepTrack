import type { DensityMode, ThemeMode } from '../types';

export type Theme = ThemeMode;

type ThemeSetter = (patch: { theme: Theme }) => void;

let themeBeforeNight: Theme | null = null;
let manualThemeDuringNight = false;
let atmosphereDriven = false;

function readDomTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme: Theme, updateSettings?: ThemeSetter): void {
  if (!atmosphereDriven && themeBeforeNight !== null) manualThemeDuringNight = true;
  updateSettings?.({ theme });
  document.documentElement.dataset.theme = theme;
  const meta = document.getElementById('themeColorMeta');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0d111a' : '#f5f6f8');
  try {
    localStorage.setItem('mpt.theme', theme);
    localStorage.setItem('mup.theme', theme);
  } catch {
    /* ignore storage errors */
  }
}

export function applyDensity(density: DensityMode): void {
  document.documentElement.dataset.density = density === 'compact' ? 'compact' : 'comfortable';
  try {
    localStorage.setItem('mpt.density', density);
  } catch {
    /* ignore */
  }
}

export function syncThemeToEnvironment(
  environment: 'woodland' | 'night' | 'rain' | 'fireside' | 'ocean' | 'lotr',
  updateSettings?: ThemeSetter,
): void {
  atmosphereDriven = true;
  try {
    if (environment === 'night') {
      if (themeBeforeNight === null) {
        themeBeforeNight = readDomTheme();
        manualThemeDuringNight = false;
      }
      if (!manualThemeDuringNight) applyTheme('dark', updateSettings);
    } else if (themeBeforeNight !== null) {
      const restore = manualThemeDuringNight ? null : themeBeforeNight;
      themeBeforeNight = null;
      manualThemeDuringNight = false;
      if (restore) applyTheme(restore, updateSettings);
    }
  } finally {
    atmosphereDriven = false;
  }
}

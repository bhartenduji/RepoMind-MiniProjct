import { useSyncExternalStore } from 'react';

const preferenceKey = 'repomind_theme_v2';
const changeEvent = 'rm-theme-change';
let transitionTimer: number | undefined;

function isDark() {
  return document.documentElement.classList.contains('dark');
}

function applyTheme(dark: boolean) {
  if (isDark() === dark) return;
  const root = document.documentElement;
  root.dataset.themeChanging = '';
  root.classList.toggle('dark', dark);
  root.classList.toggle('light', !dark);
  clearTimeout(transitionTimer);
  transitionTimer = window.setTimeout(() => delete root.dataset.themeChanging, 260);
  window.dispatchEvent(new Event(changeEvent));
}

function subscribe(notify: () => void) {
  function syncPreference(event: StorageEvent) {
    if (event.key === preferenceKey || event.key === null) applyTheme(event.newValue === 'dark');
  }
  window.addEventListener(changeEvent, notify);
  window.addEventListener('storage', syncPreference);
  return () => {
    window.removeEventListener(changeEvent, notify);
    window.removeEventListener('storage', syncPreference);
  };
}

function selectTheme(dark: boolean) {
  try { localStorage.setItem(preferenceKey, dark ? 'dark' : 'light'); } catch {}
  applyTheme(dark);
}

export function useWorkspaceTheme() {
  return [useSyncExternalStore(subscribe, isDark), selectTheme] as const;
}

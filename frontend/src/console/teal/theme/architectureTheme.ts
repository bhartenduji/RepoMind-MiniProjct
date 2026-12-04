import { useWorkspaceTheme } from '../../useWorkspaceTheme';

export type ThemeId = 'teal' | 'purple' | 'blue' | 'amber' | 'emerald';

export interface ArchitectureTheme {
  id: ThemeId;
  name: string;
  primaryAccent: string;
  brightAccent: string;
  sidebar: string;
  backgroundTint: string;
  borderTint: string;
  glow: string;
  description: string;
}

export const ARCHITECTURE_THEMES: Record<ThemeId, ArchitectureTheme> = {
  teal: {
    id: 'teal',
    name: 'Teal — Default',
    primaryAccent: '#008C87',
    brightAccent: '#14B8A6',
    sidebar: '#0C2233',
    backgroundTint: '#E6F5F3',
    borderTint: 'rgba(0, 140, 135, 0.35)',
    glow: 'rgba(20, 184, 166, 0.4)',
    description: 'Deep midnight navy with crisp teal & cyan accents',
  },
  purple: {
    id: 'purple',
    name: 'Purple',
    primaryAccent: '#7C3AED',
    brightAccent: '#A78BFA',
    sidebar: '#211638',
    backgroundTint: '#F3E8FF',
    borderTint: 'rgba(124, 58, 237, 0.35)',
    glow: 'rgba(167, 139, 250, 0.4)',
    description: 'Electric violet workspace with amethyst highlights',
  },
  blue: {
    id: 'blue',
    name: 'Blue',
    primaryAccent: '#2563EB',
    brightAccent: '#38BDF8',
    sidebar: '#10233F',
    backgroundTint: '#EFF6FF',
    borderTint: 'rgba(37, 99, 235, 0.35)',
    glow: 'rgba(56, 189, 248, 0.4)',
    description: 'Engineering sapphire with radiant sky-blue contours',
  },
  amber: {
    id: 'amber',
    name: 'Amber',
    primaryAccent: '#D97706',
    brightAccent: '#F59E0B',
    sidebar: '#2C2115',
    backgroundTint: '#FFFBEB',
    borderTint: 'rgba(217, 119, 6, 0.35)',
    glow: 'rgba(245, 158, 11, 0.4)',
    description: 'Industrial warm bronze with amber status glow',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald',
    primaryAccent: '#059669',
    brightAccent: '#34D399',
    sidebar: '#0C2B23',
    backgroundTint: '#ECFDF5',
    borderTint: 'rgba(5, 150, 105, 0.35)',
    glow: 'rgba(52, 211, 153, 0.4)',
    description: 'Clean forest pine with vivid mint indicators',
  },
};

const STORAGE_KEY = 'repomind_theme';

export function getSavedTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemeId;
    if (saved && ARCHITECTURE_THEMES[saved]) {
      return saved;
    }
  } catch {
    // fallback if localStorage not accessible
  }
  return 'teal';
}

export function saveTheme(id: ThemeId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function useArchitecturePalette(id: ThemeId): ArchitectureTheme {
  const [dark] = useWorkspaceTheme();
  const selected = ARCHITECTURE_THEMES[id] || ARCHITECTURE_THEMES.teal;
  if (!dark) return selected;
  return {
    ...selected,
    primaryAccent: 'var(--ui-accent)', brightAccent: 'var(--ui-amber)', sidebar: 'var(--ui-nav)',
    backgroundTint: 'var(--ui-active)', borderTint: 'var(--ui-line)', glow: 'transparent',
  };
}

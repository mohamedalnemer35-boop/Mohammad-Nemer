export type ThemePresetId = 'crimson' | 'royal' | 'emerald' | 'amber' | 'violet';
export type BgToneId = 'obsidian' | 'midnight' | 'charcoal';

export interface AppBranding {
  appName: string;
  tagline: string;
  themePreset: ThemePresetId;
  accentColor: string;
  secondaryColor?: string;
  focusColor?: string;
  logoUrl?: string;
  backgroundUrl?: string;
  bgTone: BgToneId;
}

export interface ThemePresetDefinition {
  id: ThemePresetId;
  label: string;
  accent: string;
}

export const THEME_PRESETS: ThemePresetDefinition[] = [
  { id: 'crimson', label: 'أحمر سينمائي', accent: '#C61A1E' },
  { id: 'royal', label: 'أزرق ملكي', accent: '#2563EB' },
  { id: 'emerald', label: 'أخضر زمردي', accent: '#059669' },
  { id: 'amber', label: 'ذهبي عنبري', accent: '#D97706' },
  { id: 'violet', label: 'بنفسجي فاخر', accent: '#7C3AED' },
];

export const BG_TONES: Array<{ id: BgToneId; label: string; canvas: string; surface: string; elevated: string }> = [
  { id: 'obsidian', label: 'أسود داكن', canvas: '#080405', surface: '#12090B', elevated: '#1B0E11' },
  { id: 'midnight', label: 'كحلي ليلي', canvas: '#060A12', surface: '#0E1524', elevated: '#152036' },
  { id: 'charcoal', label: 'فحمي هادئ', canvas: '#0C0D0F', surface: '#16181C', elevated: '#202329' },
];

export const DEFAULT_BRANDING: AppBranding = {
  appName: 'شاشة',
  tagline: 'بث مباشر',
  themePreset: 'crimson',
  accentColor: '#C61A1E',
  bgTone: 'obsidian',
};

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : 'C61A1E';
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function mixRgb(
  rgb: { r: number; g: number; b: number },
  factor: number
): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(rgb.r * factor)}, ${clamp(rgb.g * factor)}, ${clamp(rgb.b * factor)})`;
}

export function applyBrandingToDocument(branding: AppBranding): void {
  const root = document.documentElement;
  const rgb = hexToRgb(branding.accentColor);
  const bg = BG_TONES.find((t) => t.id === branding.bgTone) || BG_TONES[0];

  root.style.setProperty('--brand-accent', branding.accentColor);
  root.style.setProperty('--brand-accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  root.style.setProperty('--brand-accent-hover', mixRgb(rgb, 1.18));
  root.style.setProperty('--brand-accent-deep', mixRgb(rgb, 0.56));
  root.style.setProperty('--brand-accent-dark', mixRgb(rgb, 0.30));
  root.style.setProperty('--brand-accent-border', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.42)`);
  root.style.setProperty('--brand-accent-soft', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.16)`);
  if (branding.secondaryColor && /^#[0-9a-fA-F]{6}$/.test(branding.secondaryColor)) {
    root.style.setProperty('--brand-secondary', branding.secondaryColor);
  }
  if (branding.focusColor && /^#[0-9a-fA-F]{6}$/.test(branding.focusColor)) {
    root.style.setProperty('--brand-focus', branding.focusColor);
  } else {
    root.style.setProperty('--brand-focus', '#FFFFFF');
  }
  root.style.setProperty('--brand-canvas', bg.canvas);
  root.style.setProperty('--brand-surface', bg.surface);
  root.style.setProperty('--brand-elevated', bg.elevated);

  // Sync document title and Android/PWA status bar color dynamically
  if (branding.appName) {
    document.title = `${branding.appName} — ${branding.tagline || 'بث القنوات المباشر'}`;
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta && /^#[0-9a-fA-F]{6}$/.test(branding.accentColor)) {
    themeMeta.setAttribute('content', branding.accentColor);
  }
}

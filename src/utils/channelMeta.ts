import type { Channel } from '../types';

export const CATEGORY_LABELS: Record<string, string> = {
  all: 'الكل',
  news: 'أخبار',
  sports: 'رياضة',
  general: 'عامة',
  entertainment: 'ترفيه',
  movies: 'أفلام',
  series: 'مسلسلات',
  kids: 'أطفال',
  documentary: 'وثائقيات',
  religious: 'دينية',
  music: 'موسيقى',
  education: 'تعليمية',
  culture: 'ثقافة',
  business: 'اقتصاد',
  cooking: 'طبخ',
  lifestyle: 'منوعات',
  travel: 'سفر',
  comedy: 'كوميديا',
  science: 'علوم',
  weather: 'طقس',
  shop: 'تسوق',
  legislative: 'برلمانية',
  family: 'عائلية',
  classic: 'كلاسيكية',
  animation: 'رسوم متحركة',
  auto: 'سيارات',
  outdoor: 'طبيعة',
  relax: 'استرخاء',
  custom: 'قوائمي',
  other: 'متنوعة',
};

export const COUNTRY_LABELS: Record<string, string> = {
  ALL: 'كل الدول',
  SA: 'السعودية',
  EG: 'مصر',
  AE: 'الإمارات',
  QA: 'قطر',
  KW: 'الكويت',
  BH: 'البحرين',
  OM: 'عُمان',
  JO: 'الأردن',
  LB: 'لبنان',
  PS: 'فلسطين',
  SY: 'سوريا',
  IQ: 'العراق',
  YE: 'اليمن',
  MA: 'المغرب',
  DZ: 'الجزائر',
  TN: 'تونس',
  LY: 'ليبيا',
  SD: 'السودان',
  MR: 'موريتانيا',
  SO: 'الصومال',
  DJ: 'جيبوتي',
  KM: 'جزر القمر',
  GB: 'بريطانيا',
  FR: 'فرنسا',
  DE: 'ألمانيا',
  US: 'أمريكا',
  RU: 'روسيا',
  TR: 'تركيا',
  CN: 'الصين',
  INT: 'عالمية',
};

export function normalizeCategoryKey(raw?: string): string {
  if (!raw) return 'general';
  const primary = raw.split(';')[0].trim().toLowerCase();
  if (!primary) return 'general';

  if (primary.includes('news')) return 'news';
  if (primary.includes('sport')) return 'sports';
  if (primary.includes('kid') || primary.includes('child')) return 'kids';
  if (primary.includes('anim')) return 'animation';
  if (primary.includes('doc')) return 'documentary';
  if (primary.includes('movie') || primary.includes('film') || primary.includes('cinema')) return 'movies';
  if (primary.includes('series') || primary.includes('drama')) return 'series';
  if (primary.includes('relig') || primary.includes('islam') || primary.includes('quran')) return 'religious';
  if (primary.includes('music')) return 'music';
  if (primary.includes('edu')) return 'education';
  if (primary.includes('cultur')) return 'culture';
  if (primary.includes('busin') || primary.includes('econom') || primary.includes('finance')) return 'business';
  if (primary.includes('cook') || primary.includes('food')) return 'cooking';
  if (primary.includes('life')) return 'lifestyle';
  if (primary.includes('travel')) return 'travel';
  if (primary.includes('comedy')) return 'comedy';
  if (primary.includes('scien')) return 'science';
  if (primary.includes('weather')) return 'weather';
  if (primary.includes('shop')) return 'shop';
  if (primary.includes('legislat')) return 'legislative';
  if (primary.includes('family')) return 'family';
  if (primary.includes('classic')) return 'classic';
  if (primary.includes('entertain')) return 'entertainment';
  if (primary.includes('general')) return 'general';
  if (primary.includes('auto')) return 'auto';
  if (primary.includes('outdoor')) return 'outdoor';
  if (primary.includes('relax')) return 'relax';
  return 'other';
}

export function getCategoryLabel(key: string): string {
  return CATEGORY_LABELS[key] || CATEGORY_LABELS.other;
}

export function getCountryLabel(code?: string): string {
  if (!code) return COUNTRY_LABELS.INT;
  const upper = code.toUpperCase();
  return COUNTRY_LABELS[upper] || COUNTRY_LABELS.INT;
}

export function inferCountryFromTvgId(tvgId?: string): string {
  if (!tvgId) return 'INT';
  const match = tvgId.match(/\.([a-z]{2})(?:@|$)/i);
  if (match) {
    const code = match[1].toUpperCase();
    if (COUNTRY_LABELS[code]) return code;
  }
  return 'INT';
}

export function cleanChannelName(raw: string): { name: string; quality?: string } {
  let quality: string | undefined;
  let name = raw.trim();

  const qualityMatch = name.match(/\((\d{3,4}p|HD|FHD|UHD|4K|SD)\)/i);
  if (qualityMatch) {
    quality = qualityMatch[1].toUpperCase();
    name = name.replace(qualityMatch[0], '');
  }

  // Strip trailing bracket tags like [Geo-blocked] or [Not 24/7]
  name = name.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();

  return { name: name || raw.trim(), quality };
}

export function parseM3U(
  content: string,
  options?: {
    playlistId?: string;
    playlistName?: string;
    isCustom?: boolean;
  }
): Channel[] {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const channels: Channel[] = [];
  const seenUrls = new Set<string>();

  let currentMeta: {
    tvgId?: string;
    logo?: string;
    group?: string;
    name?: string;
    quality?: string;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/i);
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(',');
      const rawName = commaIdx !== -1 ? line.slice(commaIdx + 1).trim() : 'قناة غير مسماة';
      const { name, quality } = cleanChannelName(rawName);

      currentMeta = {
        tvgId: tvgIdMatch?.[1]?.trim() || undefined,
        logo: logoMatch?.[1]?.trim() || undefined,
        group: groupMatch?.[1]?.trim() || undefined,
        name,
        quality,
      };
    } else if (!line.startsWith('#') && /^https?:\/\//i.test(line)) {
      if (seenUrls.has(line)) {
        currentMeta = null;
        continue;
      }
      seenUrls.add(line);

      const categoryKey = normalizeCategoryKey(currentMeta?.group);
      const countryCode = inferCountryFromTvgId(currentMeta?.tvgId);
      const rawId = `${options?.playlistId || 'iptv'}-${channels.length + 1}-${line.slice(-18).replace(/[^a-zA-Z0-9]/g, '')}`;

      channels.push({
        id: rawId,
        name: currentMeta?.name || `قناة ${channels.length + 1}`,
        url: line,
        logo: currentMeta?.logo && /^https?:\/\//i.test(currentMeta.logo) ? currentMeta.logo : undefined,
        group: options?.isCustom && !currentMeta?.group ? 'قوائمي' : getCategoryLabel(categoryKey),
        categoryKey: options?.isCustom && !currentMeta?.group ? 'custom' : categoryKey,
        countryCode,
        countryName: getCountryLabel(countryCode),
        quality: currentMeta?.quality,
        isCustom: options?.isCustom,
        playlistId: options?.playlistId,
        playlistName: options?.playlistName,
        tvgId: currentMeta?.tvgId,
      });

      currentMeta = null;
    }
  }

  return channels;
}

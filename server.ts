import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { createServer as createViteServer } from 'vite';
import type { Channel } from './src/types.ts';
import {
  getCategoryLabel,
  getCountryLabel,
  normalizeCategoryKey,
  parseM3U,
} from './src/utils/channelMeta.ts';
import { CURATED_CHANNELS } from './src/data/curatedChannels.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const SOURCE_URLS: Record<string, string> = {
  ara: 'https://iptv-org.github.io/iptv/languages/ara.m3u',
  news: 'https://iptv-org.github.io/iptv/categories/news.m3u',
  sports: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
  documentary: 'https://iptv-org.github.io/iptv/categories/documentary.m3u',
  kids: 'https://iptv-org.github.io/iptv/categories/kids.m3u',
  movies: 'https://iptv-org.github.io/iptv/categories/movies.m3u',
  music: 'https://iptv-org.github.io/iptv/categories/music.m3u',
  religious: 'https://iptv-org.github.io/iptv/categories/religious.m3u',
  education: 'https://iptv-org.github.io/iptv/categories/education.m3u',
};

interface CacheEntry {
  channels: Channel[];
  fetchedAt: number;
  fallback: boolean;
}

const channelCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000;

let metaMapCache: {
  data: Map<string, { country?: string; category?: string }>;
  fetchedAt: number;
} | null = null;

function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a >= 224) return true;
    return false;
  }

  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
    const v4Match = normalized.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Match) {
      return isPrivateIp(v4Match[1]);
    }
    return false;
  }

  return true;
}

async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('رابط غير صالح');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('يُسمح فقط بروابط HTTP و HTTPS');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('نطاق غير مسموح به');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('عنوان IP غير مسموح به');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records.length || records.some((r) => isPrivateIp(r.address))) {
    throw new Error('النطاق يشير إلى عنوان داخلي غير مسموح به');
  }

  return parsed;
}

async function safeFetch(
  initialUrl: string,
  options: { timeoutMs?: number; accept?: string; range?: string } = {}
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  const maxRedirects = 4;
  const timeoutMs = options.timeoutMs ?? 12000;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const valid = await assertSafeRemoteUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (compatible; ShashaTV/1.0; +https://iptv-org.github.io)',
        Accept: options.accept || '*/*',
      };
      if (options.range) {
        headers.Range = options.range;
      }

      const response = await fetch(valid.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { response, finalUrl: valid.toString() };
        }
        currentUrl = new URL(location, valid).toString();
        continue;
      }

      return { response, finalUrl: valid.toString() };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('عدد عمليات إعادة التوجيه كبير جداً');
}

async function loadChannelMetadataMap(): Promise<
  Map<string, { country?: string; category?: string }>
> {
  if (metaMapCache && Date.now() - metaMapCache.fetchedAt < 60 * 60 * 1000) {
    return metaMapCache.data;
  }

  const map = new Map<string, { country?: string; category?: string }>();
  try {
    const { response } = await safeFetch('https://iptv-org.github.io/api/channels.json', {
      timeoutMs: 9000,
      accept: 'application/json',
    });
    if (!response.ok) return map;

    const list = (await response.json()) as Array<{
      id?: string;
      country?: string;
      categories?: string[];
    }>;

    for (const item of list) {
      if (!item?.id) continue;
      map.set(item.id.toLowerCase(), {
        country: item.country?.toUpperCase(),
        category: item.categories?.[0],
      });
    }

    metaMapCache = { data: map, fetchedAt: Date.now() };
  } catch {
    // Enrichment is optional; proceed with parsed #EXTINF metadata.
  }

  return map;
}

const ARAB_COUNTRY_ORDER = new Set([
  'SA',
  'EG',
  'AE',
  'QA',
  'JO',
  'KW',
  'LB',
  'MA',
  'DZ',
  'TN',
  'IQ',
  'BH',
  'OM',
  'PS',
  'SY',
  'YE',
  'SD',
  'LY',
  'MR',
  'SO',
]);

async function fetchChannelsForSource(sourceKey: string): Promise<CacheEntry> {
  const key = SOURCE_URLS[sourceKey] ? sourceKey : 'ara';
  const cached = channelCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const playlistUrl = SOURCE_URLS[key];

  try {
    const [playlistRes, metaMap] = await Promise.all([
      safeFetch(playlistUrl, { timeoutMs: 12000, accept: 'text/plain,*/*' }),
      loadChannelMetadataMap(),
    ]);

    if (!playlistRes.response.ok) {
      throw new Error(`Playlist HTTP ${playlistRes.response.status}`);
    }

    const text = await playlistRes.response.text();
    let channels = parseM3U(text, { playlistId: key });

    // Enrich country & category from iptv-org metadata when available
    channels = channels.map((ch) => {
      const lookupId = ch.tvgId?.split('@')[0]?.toLowerCase();
      const meta = lookupId ? metaMap.get(lookupId) : undefined;
      const countryCode =
        meta?.country && meta.country !== 'INT' ? meta.country : ch.countryCode;
      const categoryKey =
        meta?.category ? normalizeCategoryKey(meta.category) : ch.categoryKey;

      return {
        ...ch,
        countryCode,
        countryName: getCountryLabel(countryCode),
        categoryKey,
        group: getCategoryLabel(categoryKey),
      };
    });

    // Prioritize HTTPS streams, channels with logos, and Arab countries first
    channels.sort((a, b) => {
      const aHttps = a.url.startsWith('https://') ? 1 : 0;
      const bHttps = b.url.startsWith('https://') ? 1 : 0;
      if (aHttps !== bHttps) return bHttps - aHttps;

      const aLogo = a.logo ? 1 : 0;
      const bLogo = b.logo ? 1 : 0;
      if (aLogo !== bLogo) return bLogo - aLogo;

      const aArab = ARAB_COUNTRY_ORDER.has(a.countryCode) ? 1 : 0;
      const bArab = ARAB_COUNTRY_ORDER.has(b.countryCode) ? 1 : 0;
      if (aArab !== bArab) return bArab - aArab;

      return a.name.localeCompare(b.name, 'ar');
    });

    // Ensure curated Arabic channels appear in the main `ara` directory if missing
    if (key === 'ara' && channels.length > 0) {
      const existingUrls = new Set(channels.map((c) => c.url));
      const curatedToPrepend = CURATED_CHANNELS.filter((c) => !existingUrls.has(c.url));
      channels = [...curatedToPrepend, ...channels];
    }

    if (channels.length === 0) {
      throw new Error('Empty playlist');
    }

    const entry: CacheEntry = {
      channels,
      fetchedAt: Date.now(),
      fallback: false,
    };
    channelCache.set(key, entry);
    return entry;
  } catch {
    const fallbackChannels =
      key === 'ara'
        ? CURATED_CHANNELS
        : CURATED_CHANNELS.filter((c) => c.categoryKey === key);
    const entry: CacheEntry = {
      channels: fallbackChannels.length > 0 ? fallbackChannels : CURATED_CHANNELS,
      fetchedAt: Date.now(),
      fallback: true,
    };
    return entry;
  }
}

function rewriteHlsManifest(manifestText: string, baseUrl: string): string {
  const base = new URL(baseUrl);
  const toProxyUrl = (rawTarget: string): string => {
    try {
      const resolved = new URL(rawTarget.trim(), base).toString();
      if (!/^https?:\/\//i.test(resolved)) return rawTarget;
      return `/api/proxy?url=${encodeURIComponent(resolved)}`;
    } catch {
      return rawTarget;
    }
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_match, uri: string) => {
          return `URI="${toProxyUrl(uri)}"`;
        });
      }
      return toProxyUrl(trimmed);
    })
    .join('\n');
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/channels', async (req, res) => {
    const source = typeof req.query.source === 'string' ? req.query.source : 'ara';
    const forceRefresh = req.query.refresh === '1';
    if (forceRefresh) {
      channelCache.delete(SOURCE_URLS[source] ? source : 'ara');
    }
    const result = await fetchChannelsForSource(source);
    res.json({
      channels: result.channels,
      source: SOURCE_URLS[source] ? source : 'ara',
      fetchedAt: result.fetchedAt,
      fallback: result.fallback,
    });
  });

  app.get('/api/playlist', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const playlistName =
      typeof req.query.name === 'string' && req.query.name.trim()
        ? req.query.name.trim().slice(0, 80)
        : 'قائمة مخصصة';

    if (!rawUrl) {
      res.status(400).json({ error: 'يرجى إدخال رابط القائمة' });
      return;
    }

    try {
      const { response } = await safeFetch(rawUrl, {
        timeoutMs: 12000,
        accept: 'application/x-mpegurl,application/vnd.apple.mpegurl,text/plain,*/*',
      });

      if (!response.ok) {
        res.status(502).json({ error: `تعذر تحميل القائمة (رمز الحالة ${response.status})` });
        return;
      }

      const contentLength = Number(response.headers.get('content-length') || '0');
      if (contentLength > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'حجم القائمة كبير جداً (الحد الأقصى 10MB)' });
        return;
      }

      const text = await response.text();
      const playlistId = `custom-${Date.now()}`;
      const channels = parseM3U(text, {
        playlistId,
        playlistName,
        isCustom: true,
      });

      if (channels.length === 0) {
        res.status(422).json({ error: 'لم يتم العثور على قنوات صالحة داخل هذا الملف' });
        return;
      }

      res.json({
        playlist: {
          id: playlistId,
          name: playlistName,
          sourceUrl: rawUrl,
          addedAt: Date.now(),
          channelCount: channels.length,
        },
        channels: channels.slice(0, 2000),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تحميل القائمة الخارجية';
      res.status(400).json({ error: message });
    }
  });

  const MAXPLAY_PANEL_URL = (process.env.MAXPLAY_PANEL_URL || 'https://maxplay.pro8k.pro')
    .trim()
    .replace(/\/api\/?$/i, '')
    .replace(/\/+$/, '');

  interface MaxPlayServerItem {
    id: number;
    name: string;
    url: string;
    priority: number;
  }

  let maxplayConfigCache: { fetchedAt: number; data: Record<string, unknown> } | null = null;
  let maxplayServersCache: { fetchedAt: number; data: MaxPlayServerItem[] } | null = null;
  const MAXPLAY_CACHE_TTL_MS = 5 * 60 * 1000;

  function sanitizeHttpUrl(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  function sanitizeHex(value: unknown, fallback: string): string {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())
      ? value.trim()
      : fallback;
  }

  async function fetchMaxPlayConfig(forceRefresh = false) {
    if (!forceRefresh && maxplayConfigCache && Date.now() - maxplayConfigCache.fetchedAt < MAXPLAY_CACHE_TTL_MS) {
      return maxplayConfigCache.data;
    }
    const { response } = await safeFetch(`${MAXPLAY_PANEL_URL}/api/config.php`, {
      timeoutMs: 10000,
      accept: 'application/json',
    });
    if (!response.ok) {
      throw new Error(`تعذر جلب إعدادات لوحة التحكم (${response.status})`);
    }
    const json = (await response.json()) as { success?: boolean; data?: Record<string, unknown> };
    if (!json.success || !json.data) {
      throw new Error('استجابة غير صالحة من لوحة التحكم');
    }
    const d = json.data;
    const normalized = {
      panelUrl: MAXPLAY_PANEL_URL,
      appName: typeof d.app_name === 'string' && d.app_name.trim() ? d.app_name.trim().slice(0, 60) : 'MaxPlay Ultra',
      theme: typeof d.theme === 'string' ? d.theme.trim().slice(0, 60) : '',
      primaryColor: sanitizeHex(d.primary_color, '#17c98d'),
      secondaryColor: sanitizeHex(d.secondary_color, '#d9ac52'),
      focusColor: sanitizeHex(d.focus_color, '#ffca69'),
      footer: typeof d.footer === 'string' ? d.footer.trim().slice(0, 120) : '',
      logo: sanitizeHttpUrl(d.logo),
      background: sanitizeHttpUrl(d.background),
      supportName: typeof d.support_name === 'string' ? d.support_name.trim().slice(0, 80) : undefined,
      supportWhatsapp: sanitizeHttpUrl(d.support_whatsapp),
      supportTelegram: sanitizeHttpUrl(d.support_telegram),
      supportText: typeof d.support_text === 'string' ? d.support_text.trim().slice(0, 200) : undefined,
      supportLink: sanitizeHttpUrl(d.support_link),
      supportPhone: typeof d.support_phone === 'string' ? d.support_phone.trim().slice(0, 30) : undefined,
      supportTelegramUser: typeof d.support_telegram_user === 'string' ? d.support_telegram_user.trim().slice(0, 60) : undefined,
      refreshHours: Number(d.refresh_hours) > 0 ? Number(d.refresh_hours) : 12,
      maintenance: String(d.maintenance || '0') === '1',
    };
    maxplayConfigCache = { fetchedAt: Date.now(), data: normalized };
    return normalized;
  }

  async function fetchMaxPlayServers(forceRefresh = false): Promise<MaxPlayServerItem[]> {
    if (!forceRefresh && maxplayServersCache && Date.now() - maxplayServersCache.fetchedAt < MAXPLAY_CACHE_TTL_MS) {
      return maxplayServersCache.data;
    }
    const { response } = await safeFetch(`${MAXPLAY_PANEL_URL}/api/servers.php`, {
      timeoutMs: 10000,
      accept: 'application/json',
    });
    if (!response.ok) {
      throw new Error(`تعذر جلب قائمة الخوادم (${response.status})`);
    }
    const json = (await response.json()) as {
      success?: boolean;
      data?: Array<{ id?: unknown; name?: unknown; url?: unknown; priority?: unknown }>;
    };
    if (!json.success || !Array.isArray(json.data)) {
      throw new Error('استجابة خوادم غير صالحة من لوحة التحكم');
    }
    const items: MaxPlayServerItem[] = [];
    for (const raw of json.data) {
      const id = Number(raw.id);
      const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
      const rawUrl = typeof raw.url === 'string' ? raw.url.trim().replace(/\/+$/, '') : '';
      const priority = Number.isFinite(Number(raw.priority)) ? Number(raw.priority) : 100;
      const safeUrl = sanitizeHttpUrl(/^https?:\/\//i.test(rawUrl) ? rawUrl : `http://${rawUrl}`);
      if (Number.isFinite(id) && name && safeUrl) {
        items.push({ id, name, url: safeUrl.replace(/\/+$/, ''), priority });
      }
    }
    items.sort((a, b) => a.priority - b.priority || a.id - b.id);
    maxplayServersCache = { fetchedAt: Date.now(), data: items };
    return items;
  }

  async function connectXtreamServer(opts: {
    serverUrl: string;
    username: string;
    password: string;
    playlistName: string;
  }) {
    const normalizedServer = (/^https?:\/\//i.test(opts.serverUrl) ? opts.serverUrl : `http://${opts.serverUrl}`).replace(/\/+$/, '');
    const apiBase = `${normalizedServer}/player_api.php?username=${encodeURIComponent(opts.username)}&password=${encodeURIComponent(opts.password)}`;

    const authRes = await safeFetch(apiBase, {
      timeoutMs: 12000,
      accept: 'application/json',
    });
    if (!authRes.response.ok) {
      return {
        ok: false as const,
        status: 502,
        error: `تعذر الاتصال بالخادم (رمز الحالة ${authRes.response.status})`,
      };
    }

    const authJson = (await authRes.response.json()) as {
      user_info?: {
        auth?: number;
        status?: string;
        exp_date?: string | null;
        max_connections?: string;
        username?: string;
      };
    };

    const userInfo = authJson.user_info;
    if (!userInfo || userInfo.auth === 0) {
      return {
        ok: false as const,
        status: 401,
        error: 'بيانات الدخول غير صحيحة أو الحساب غير مفعل',
      };
    }

    const [catsRes, streamsRes, vodCatsRes, vodRes] = await Promise.allSettled([
      safeFetch(`${apiBase}&action=get_live_categories`, {
        timeoutMs: 12000,
        accept: 'application/json',
      }),
      safeFetch(`${apiBase}&action=get_live_streams`, {
        timeoutMs: 15000,
        accept: 'application/json',
      }),
      safeFetch(`${apiBase}&action=get_vod_categories`, {
        timeoutMs: 10000,
        accept: 'application/json',
      }),
      safeFetch(`${apiBase}&action=get_vod_streams`, {
        timeoutMs: 12000,
        accept: 'application/json',
      }),
    ]);

    const categoryMap = new Map<string, string>();
    if (catsRes.status === 'fulfilled' && catsRes.value.response.ok) {
      const cats = (await catsRes.value.response.json()) as Array<{
        category_id?: string | number;
        category_name?: string;
      }>;
      if (Array.isArray(cats)) {
        for (const cat of cats) {
          if (cat.category_id !== undefined && cat.category_name) {
            categoryMap.set(String(cat.category_id), cat.category_name);
          }
        }
      }
    }

    const vodCatMap = new Map<string, string>();
    if (vodCatsRes.status === 'fulfilled' && vodCatsRes.value.response.ok) {
      const vcats = (await vodCatsRes.value.response.json()) as Array<{
        category_id?: string | number;
        category_name?: string;
      }>;
      if (Array.isArray(vcats)) {
        for (const cat of vcats) {
          if (cat.category_id !== undefined && cat.category_name) {
            vodCatMap.set(String(cat.category_id), cat.category_name);
          }
        }
      }
    }

    const playlistId = `xtream-${Date.now()}`;
    const channels: Channel[] = [];

    if (streamsRes.status === 'fulfilled' && streamsRes.value.response.ok) {
      const streams = (await streamsRes.value.response.json()) as Array<{
        stream_id?: string | number;
        name?: string;
        stream_icon?: string;
        category_id?: string | number;
      }>;
      if (Array.isArray(streams)) {
        for (let idx = 0; idx < Math.min(streams.length, 1500); idx++) {
          const s = streams[idx];
          const catName =
            s.category_id !== undefined ? categoryMap.get(String(s.category_id)) : undefined;
          const categoryKey = normalizeCategoryKey(catName);
          const streamId = String(s.stream_id ?? idx + 1);
          channels.push({
            id: `${playlistId}-live-${streamId}`,
            name: (s.name || `قناة ${idx + 1}`).trim(),
            url: `${normalizedServer}/live/${encodeURIComponent(opts.username)}/${encodeURIComponent(opts.password)}/${encodeURIComponent(streamId)}.m3u8`,
            logo: s.stream_icon && /^https?:\/\//i.test(s.stream_icon) ? s.stream_icon : undefined,
            group: catName || getCategoryLabel(categoryKey),
            categoryKey,
            countryCode: 'INT',
            countryName: 'بث مباشر',
            isCustom: true,
            playlistId,
            playlistName: opts.playlistName,
            contentType: 'live',
          });
        }
      }
    }

    if (vodRes.status === 'fulfilled' && vodRes.value.response.ok) {
      const movies = (await vodRes.value.response.json()) as Array<{
        stream_id?: string | number;
        name?: string;
        stream_icon?: string;
        category_id?: string | number;
        container_extension?: string;
      }>;
      if (Array.isArray(movies)) {
        for (let idx = 0; idx < Math.min(movies.length, 500); idx++) {
          const m = movies[idx];
          const catName =
            m.category_id !== undefined ? vodCatMap.get(String(m.category_id)) : undefined;
          const ext = (m.container_extension || 'mp4').replace(/[^a-zA-Z0-9]/g, '') || 'mp4';
          const streamId = String(m.stream_id ?? idx + 1);
          channels.push({
            id: `${playlistId}-movie-${streamId}`,
            name: (m.name || `فيلم ${idx + 1}`).trim(),
            url: `${normalizedServer}/movie/${encodeURIComponent(opts.username)}/${encodeURIComponent(opts.password)}/${encodeURIComponent(streamId)}.${ext}`,
            logo: m.stream_icon && /^https?:\/\//i.test(m.stream_icon) ? m.stream_icon : undefined,
            group: catName || 'أفلام',
            categoryKey: 'movies',
            countryCode: 'INT',
            countryName: 'فيلم',
            isCustom: true,
            playlistId,
            playlistName: opts.playlistName,
            contentType: 'movie',
          });
        }
      }
    }

    if (channels.length === 0) {
      return {
        ok: false as const,
        status: 422,
        error: 'لا توجد قنوات أو أفلام متاحة في هذا الحساب',
      };
    }

    let expiresAt: string | undefined;
    if (userInfo.exp_date && /^\d+$/.test(String(userInfo.exp_date))) {
      const d = new Date(Number(userInfo.exp_date) * 1000);
      if (!Number.isNaN(d.getTime())) {
        expiresAt = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      }
    }

    return {
      ok: true as const,
      playlist: {
        id: playlistId,
        name: opts.playlistName,
        addedAt: Date.now(),
        channelCount: channels.length,
        type: 'xtream' as const,
        serverUrl: normalizedServer,
        username: userInfo.username || opts.username,
        expiresAt,
        status: userInfo.status || 'Active',
        maxConnections: userInfo.max_connections,
      },
      channels,
    };
  }

  app.get('/api/maxplay/config', async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      const data = await fetchMaxPlayConfig(refresh);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, data });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر الاتصال بلوحة التحكم';
      res.status(502).json({ success: false, error: message });
    }
  });

  app.get('/api/maxplay/servers', async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      const data = await fetchMaxPlayServers(refresh);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, data });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر جلب الخوادم من لوحة التحكم';
      res.status(502).json({ success: false, error: message });
    }
  });

  app.post('/api/maxplay/login', async (req, res) => {
    const body = (req.body || {}) as {
      username?: string;
      password?: string;
      serverId?: number | string | null;
    };
    const username = typeof body.username === 'string' ? body.username.trim().slice(0, 128) : '';
    const password = typeof body.password === 'string' ? body.password.trim().slice(0, 256) : '';
    const requestedServerId =
      body.serverId !== undefined && body.serverId !== null && String(body.serverId).trim() !== ''
        ? Number(body.serverId)
        : null;

    if (!username || !password) {
      res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور' });
      return;
    }

    try {
      const servers = await fetchMaxPlayServers(false);
      if (servers.length === 0) {
        res.status(502).json({ error: 'لا توجد خوادم متاحة في لوحة التحكم حالياً' });
        return;
      }

      const candidates =
        requestedServerId !== null && Number.isFinite(requestedServerId)
          ? servers.filter((s) => s.id === requestedServerId)
          : servers;

      if (candidates.length === 0) {
        res.status(404).json({ error: 'الخادم المحدد غير موجود في لوحة التحكم' });
        return;
      }

      let lastError = 'اسم المستخدم أو كلمة المرور غير صحيحة على خوادم اللوحة';
      let lastStatus = 401;

      for (const srv of candidates) {
        try {
          const result = await connectXtreamServer({
            serverUrl: srv.url,
            username,
            password,
            playlistName: `${srv.name} — ${username}`,
          });
          if (result.ok) {
            res.json({
              playlist: result.playlist,
              channels: result.channels,
              serverName: srv.name,
            });
            return;
          }
          lastError = result.error;
          lastStatus = result.status;
        } catch (srvErr) {
          lastError = srvErr instanceof Error ? srvErr.message : lastError;
          lastStatus = 502;
        }
      }

      res.status(lastStatus).json({ error: lastError });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر التحقق من الحساب عبر لوحة التحكم';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/xtream', async (req, res) => {
    const body = (req.body || {}) as {
      serverUrl?: string;
      username?: string;
      password?: string;
      name?: string;
    };

    const rawServer = typeof body.serverUrl === 'string' ? body.serverUrl.trim().replace(/\/+$/, '') : '';
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    const playlistName =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 80)
        : 'خادم Xtream';

    if (!rawServer || !username || !password) {
      res.status(400).json({ error: 'يرجى إدخال رابط الخادم واسم المستخدم وكلمة المرور' });
      return;
    }

    try {
      const result = await connectXtreamServer({
        serverUrl: rawServer,
        username,
        password,
        playlistName,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        playlist: result.playlist,
        channels: result.channels,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر الاتصال بخادم Xtream';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).send('Missing url parameter');
      return;
    }

    try {
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const { response, finalUrl } = await safeFetch(rawUrl, {
        timeoutMs: 15000,
        range: rangeHeader,
      });

      if (!response.ok && response.status !== 206) {
        res.status(response.status).send('Upstream stream error');
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      const lowerUrl = finalUrl.toLowerCase();
      const isPlaylist =
        lowerUrl.includes('.m3u8') ||
        contentType.includes('mpegurl') ||
        contentType.includes('m3u');

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (isPlaylist) {
        const bodyText = await response.text();
        if (bodyText.trimStart().startsWith('#EXTM3U')) {
          const rewritten = rewriteHlsManifest(bodyText, finalUrl);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.send(rewritten);
          return;
        }
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.send(bodyText);
        return;
      }

      res.status(response.status);
      res.setHeader('Content-Type', contentType || 'video/mp2t');
      const acceptRanges = response.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentRange = response.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const contentLength = response.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      res.setHeader('Cache-Control', 'public, max-age=10');

      if (!response.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(response.body as unknown as NodeWebReadableStream);
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).send('Stream proxy failed');
      } else {
        res.end();
      }
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shasha TV server running on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

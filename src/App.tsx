import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppView,
  Channel,
  ChannelsApiResponse,
  CustomPlaylist,
  MaxPlayPanelConfig,
  MaxPlayPanelServer,
  PlayerSettings,
} from './types';
import { doc, getDoc } from 'firebase/firestore';
import { CURATED_CHANNELS } from './data/curatedChannels';
import { db, testFirestoreConnection } from './firebase';
import {
  DEFAULT_BRANDING,
  applyBrandingToDocument,
  type AppBranding,
  type BgToneId,
  type ThemePresetId,
} from './utils/theme';
import { PortalLauncher } from './components/PortalLauncher';
import { AdminPanel } from './components/AdminPanel';
import { AccountModal, SettingsModal } from './components/PortalModals';
import { VideoPlayer, type PlayerStatus } from './components/VideoPlayer';
import { ChannelSidebar } from './components/ChannelSidebar';
import { ChannelGrid } from './components/ChannelGrid';
import { ChannelAvatar } from './components/ChannelAvatar';
import { AddPlaylistModal } from './components/AddPlaylistModal';
import { OfflineIndicator } from './components/OfflineIndicator';

const STORAGE_KEYS = {
  favorites: 'shasha_favorites_v1',
  recent: 'shasha_recent_v1',
  customChannels: 'shasha_custom_channels_v1',
  customPlaylists: 'shasha_custom_playlists_v1',
  activePlaylistId: 'shasha_active_playlist_v1',
  settings: 'shasha_settings_v1',
  volume: 'shasha_volume_v1',
  lastChannelId: 'shasha_last_channel_v1',
};

const DEFAULT_SETTINGS: PlayerSettings = {
  defaultProxyMode: false,
  autoPlay: true,
  showChannelNumbers: true,
  bufferMode: 'low',
};

const SOURCE_TABS = [
  { id: 'ara', label: 'العربية' },
  { id: 'news', label: 'أخبار عالمية' },
  { id: 'sports', label: 'رياضة' },
  { id: 'documentary', label: 'وثائقيات' },
  { id: 'kids', label: 'أطفال' },
  { id: 'movies', label: 'أفلام' },
  { id: 'religious', label: 'دينية' },
  { id: 'music', label: 'موسيقى' },
  { id: 'education', label: 'تعليمية' },
];

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    if (typeof window === 'undefined') return 'launcher';
    const path = window.location.pathname.replace(/\/+$/, '');
    const hash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    if (
      path === '/admin' ||
      path.endsWith('/admin') ||
      hash === 'admin' ||
      params.has('admin') ||
      params.get('view') === 'admin'
    ) {
      return 'admin';
    }
    return 'launcher';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isAdminUrl = () => {
      const path = window.location.pathname.replace(/\/+$/, '');
      const hash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '');
      const params = new URLSearchParams(window.location.search);
      return (
        path === '/admin' ||
        path.endsWith('/admin') ||
        hash === 'admin' ||
        params.has('admin') ||
        params.get('view') === 'admin'
      );
    };
    const handleNav = () => {
      setView((prev) => (isAdminUrl() ? 'admin' : prev === 'admin' ? 'launcher' : prev));
    };
    window.addEventListener('popstate', handleNav);
    window.addEventListener('hashchange', handleNav);
    return () => {
      window.removeEventListener('popstate', handleNav);
      window.removeEventListener('hashchange', handleNav);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const path = window.location.pathname.replace(/\/+$/, '');
    const onAdminPath = path === '/admin' || path.endsWith('/admin');
    const search = window.location.search;
    if (view === 'admin' && !onAdminPath) {
      window.history.replaceState(null, '', `/admin${search}`);
    } else if (view !== 'admin' && onAdminPath) {
      window.history.replaceState(null, '', `/${search}`);
    }
  }, [view]);
  const [branding, setBranding] = useState<AppBranding>(DEFAULT_BRANDING);
  const [maxplayConfig, setMaxplayConfig] = useState<MaxPlayPanelConfig | null>(null);
  const [maxplayServers, setMaxplayServers] = useState<MaxPlayPanelServer[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);

  const [source, setSource] = useState<string>('ara');
  const [remoteChannels, setRemoteChannels] = useState<Channel[]>(CURATED_CHANNELS);
  const [loadingChannels, setLoadingChannels] = useState<boolean>(true);
  const [isFallback, setIsFallback] = useState<boolean>(false);

  const [customChannels, setCustomChannels] = useState<Channel[]>(() =>
    readJsonStorage<Channel[]>(STORAGE_KEYS.customChannels, [])
  );
  const [customPlaylists, setCustomPlaylists] = useState<CustomPlaylist[]>(() =>
    readJsonStorage<CustomPlaylist[]>(STORAGE_KEYS.customPlaylists, [])
  );
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(() =>
    readJsonStorage<string | null>(STORAGE_KEYS.activePlaylistId, null)
  );
  const [settings, setSettings] = useState<PlayerSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...readJsonStorage<Partial<PlayerSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [favoriteList, setFavoriteList] = useState<string[]>(() =>
    readJsonStorage<string[]>(STORAGE_KEYS.favorites, [])
  );
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    readJsonStorage<string[]>(STORAGE_KEYS.recent, [])
  );
  const [volume, setVolume] = useState<number>(() => {
    const saved = readJsonStorage<number>(STORAGE_KEYS.volume, 0.85);
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
  });
  const [isMuted, setIsMuted] = useState(false);

  const [activeChannelId, setActiveChannelId] = useState<string | null>(() =>
    readJsonStorage<string | null>(STORAGE_KEYS.lastChannelId, null)
  );
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>('idle');
  const [liveResolution, setLiveResolution] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Directory view filters
  const [dirSearch, setDirSearch] = useState('');
  const [dirCategory, setDirCategory] = useState('all');
  const [dirCountry, setDirCountry] = useState('ALL');
  const [dirLimit, setDirLimit] = useState(48);

  const favoriteIds = useMemo(() => new Set(favoriteList), [favoriteList]);

  const activePlaylist = useMemo(
    () =>
      activePlaylistId
        ? customPlaylists.find((p) => p.id === activePlaylistId) || null
        : null,
    [customPlaylists, activePlaylistId]
  );

  const allChannels = useMemo(() => {
    if (activePlaylist) {
      return customChannels.filter((ch) => ch.playlistId === activePlaylist.id);
    }
    const seen = new Set<string>();
    const merged: Channel[] = [];
    for (const ch of [...customChannels, ...remoteChannels]) {
      if (seen.has(ch.url)) continue;
      seen.add(ch.url);
      merged.push(ch);
    }
    return merged;
  }, [activePlaylist, customChannels, remoteChannels]);

  const activeChannel = useMemo(() => {
    if (allChannels.length === 0) return null;
    if (activeChannelId) {
      const found = allChannels.find((c) => c.id === activeChannelId);
      if (found) return found;
    }
    return allChannels[0];
  }, [allChannels, activeChannelId]);

  const fetchChannels = useCallback(async (sourceKey: string, refresh = false) => {
    setLoadingChannels(true);
    try {
      const res = await fetch(
        `/api/channels?source=${encodeURIComponent(sourceKey)}${refresh ? '&refresh=1' : ''}`
      );
      if (!res.ok) throw new Error('Failed to load channels');
      const data = (await res.json()) as ChannelsApiResponse;
      if (Array.isArray(data.channels) && data.channels.length > 0) {
        setRemoteChannels(data.channels);
        setIsFallback(Boolean(data.fallback));
      }
    } catch {
      setIsFallback(true);
    } finally {
      setLoadingChannels(false);
    }
  }, []);

  useEffect(() => {
    fetchChannels(source);
  }, [source, fetchChannels]);

  // Apply dynamic theme CSS variables whenever branding changes
  useEffect(() => {
    applyBrandingToDocument(branding);
  }, [branding]);

  const fetchMaxPlayPanel = useCallback(async (refresh = false) => {
    const q = refresh ? '?refresh=1' : '';
    const [cfgRes, srvRes] = await Promise.allSettled([
      fetch(`/api/maxplay/config${q}`),
      fetch(`/api/maxplay/servers${q}`),
    ]);

    let appliedPanelBranding = false;
    if (cfgRes.status === 'fulfilled' && cfgRes.value.ok) {
      try {
        const json = (await cfgRes.value.json()) as { success?: boolean; data?: MaxPlayPanelConfig };
        if (json.success && json.data) {
          const cfg = json.data;
          setMaxplayConfig(cfg);
          setBranding({
            appName: cfg.appName || DEFAULT_BRANDING.appName,
            tagline: cfg.footer || cfg.theme || DEFAULT_BRANDING.tagline,
            themePreset: 'emerald',
            accentColor: cfg.primaryColor || DEFAULT_BRANDING.accentColor,
            secondaryColor: cfg.secondaryColor,
            focusColor: cfg.focusColor,
            logoUrl: cfg.logo,
            backgroundUrl: cfg.background,
            bgTone: 'obsidian',
          });
          appliedPanelBranding = true;
        }
      } catch {
        // Ignore malformed panel config
      }
    }

    if (srvRes.status === 'fulfilled' && srvRes.value.ok) {
      try {
        const json = (await srvRes.value.json()) as { success?: boolean; data?: MaxPlayPanelServer[] };
        if (json.success && Array.isArray(json.data)) {
          setMaxplayServers(json.data);
        }
      } catch {
        // Ignore malformed server list
      }
    }

    return appliedPanelBranding;
  }, []);

  // Startup: connect to user's MaxPlay Ultra panel, and fall back to Firestore branding if unreachable
  useEffect(() => {
    testFirestoreConnection();
    fetchMaxPlayPanel(false).then((appliedPanelBranding) => {
      if (appliedPanelBranding) return;
      getDoc(doc(db, 'settings', 'branding'))
        .then((snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          const preset = ['crimson', 'royal', 'emerald', 'amber', 'violet'].includes(d.themePreset)
            ? (d.themePreset as ThemePresetId)
            : DEFAULT_BRANDING.themePreset;
          const bgTone = ['obsidian', 'midnight', 'charcoal'].includes(d.bgTone)
            ? (d.bgTone as BgToneId)
            : DEFAULT_BRANDING.bgTone;
          setBranding({
            appName: typeof d.appName === 'string' && d.appName.trim() ? d.appName.trim() : DEFAULT_BRANDING.appName,
            tagline: typeof d.tagline === 'string' ? d.tagline.trim() : DEFAULT_BRANDING.tagline,
            themePreset: preset,
            accentColor: typeof d.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.accentColor)
              ? d.accentColor
              : DEFAULT_BRANDING.accentColor,
            bgTone,
          });
        })
        .catch(() => {
          // Keep default branding if offline or not yet configured
        });
    });
  }, [fetchMaxPlayPanel]);

  // Persist local preferences
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteList));
    } catch {
      // Ignore quota errors
    }
  }, [favoriteList]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.recent, JSON.stringify(recentIds));
    } catch {
      // Ignore quota errors
    }
  }, [recentIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.customChannels, JSON.stringify(customChannels));
    } catch {
      // Ignore quota errors
    }
  }, [customChannels]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.customPlaylists, JSON.stringify(customPlaylists));
    } catch {
      // Ignore quota errors
    }
  }, [customPlaylists]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activePlaylistId, JSON.stringify(activePlaylistId));
    } catch {
      // Ignore quota errors
    }
  }, [activePlaylistId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.volume, JSON.stringify(volume));
    } catch {
      // Ignore quota errors
    }
  }, [volume]);

  useEffect(() => {
    if (!activeChannelId) return;
    try {
      localStorage.setItem(STORAGE_KEYS.lastChannelId, JSON.stringify(activeChannelId));
    } catch {
      // Ignore quota errors
    }
  }, [activeChannelId]);

  const handleSelectChannel = useCallback((channel: Channel) => {
    setActiveChannelId(channel.id);
    setRecentIds((prev) => [channel.id, ...prev.filter((id) => id !== channel.id)].slice(0, 30));
    setView('home');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleFavorite = useCallback((channelId: string) => {
    setFavoriteList((prev) =>
      prev.includes(channelId)
        ? prev.filter((id) => id !== channelId)
        : [channelId, ...prev]
    );
  }, []);

  const handleNextChannel = useCallback(() => {
    if (allChannels.length === 0) return;
    const idx = activeChannel
      ? allChannels.findIndex((c) => c.id === activeChannel.id)
      : -1;
    const next = allChannels[(idx + 1) % allChannels.length];
    handleSelectChannel(next);
  }, [allChannels, activeChannel, handleSelectChannel]);

  const handlePrevChannel = useCallback(() => {
    if (allChannels.length === 0) return;
    const idx = activeChannel
      ? allChannels.findIndex((c) => c.id === activeChannel.id)
      : 0;
    const prevIdx = (idx - 1 + allChannels.length) % allChannels.length;
    handleSelectChannel(allChannels[prevIdx]);
  }, [allChannels, activeChannel, handleSelectChannel]);

  const handleImportPlaylist = useCallback(
    (playlist: CustomPlaylist, channels: Channel[]) => {
      setCustomPlaylists((prev) => [playlist, ...prev]);
      setCustomChannels((prev) => {
        const existingUrls = new Set(prev.map((c) => c.url));
        const fresh = channels.filter((c) => !existingUrls.has(c.url));
        return [...fresh, ...prev];
      });
      setActivePlaylistId(playlist.id);
      if (channels[0]) {
        setActiveChannelId(channels[0].id);
        setView('home');
      }
    },
    []
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      setCustomPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      setCustomChannels((prev) => prev.filter((c) => c.playlistId !== playlistId));
      if (activePlaylistId === playlistId) {
        setActivePlaylistId(null);
      }
    },
    [activePlaylistId]
  );

  const handleDeleteCustomChannel = useCallback((channelId: string) => {
    setCustomChannels((prev) => prev.filter((c) => c.id !== channelId));
    setFavoriteList((prev) => prev.filter((id) => id !== channelId));
  }, []);

  const handleCopyLink = useCallback(async () => {
    if (!activeChannel) return;
    try {
      await navigator.clipboard.writeText(activeChannel.url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }, [activeChannel]);

  const favoriteChannels = useMemo(
    () => allChannels.filter((c) => favoriteIds.has(c.id)),
    [allChannels, favoriteIds]
  );

  const recentChannels = useMemo(() => {
    const map = new Map(allChannels.map((c) => [c.id, c]));
    return recentIds.map((id) => map.get(id)).filter((c): c is Channel => Boolean(c));
  }, [allChannels, recentIds]);

  const homeRecommended = useMemo(() => {
    if (!activeChannel) return allChannels.slice(0, 12);
    const sameCategory = allChannels.filter(
      (c) => c.id !== activeChannel.id && c.categoryKey === activeChannel.categoryKey
    );
    const others = allChannels.filter(
      (c) => c.id !== activeChannel.id && c.categoryKey !== activeChannel.categoryKey
    );
    return [...sameCategory, ...others].slice(0, 12);
  }, [allChannels, activeChannel]);

  // Directory filters
  const dirCategories = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const ch of allChannels) {
      const existing = map.get(ch.categoryKey);
      if (existing) existing.count += 1;
      else map.set(ch.categoryKey, { label: ch.group, count: 1 });
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .map(([key, val]) => ({ key, ...val }));
  }, [allChannels]);

  const dirCountries = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const ch of allChannels) {
      const existing = map.get(ch.countryCode);
      if (existing) existing.count += 1;
      else map.set(ch.countryCode, { label: ch.countryName, count: 1 });
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .map(([code, val]) => ({ code, ...val }));
  }, [allChannels]);

  const filteredDirectory = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return allChannels.filter((ch) => {
      if (dirCategory !== 'all' && ch.categoryKey !== dirCategory) return false;
      if (dirCountry !== 'ALL' && ch.countryCode !== dirCountry) return false;
      if (
        q &&
        !ch.name.toLowerCase().includes(q) &&
        !ch.group.toLowerCase().includes(q) &&
        !ch.countryName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allChannels, dirCategory, dirCountry, dirSearch]);

  useEffect(() => {
    setDirLimit(48);
  }, [dirCategory, dirCountry, dirSearch, source]);

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'launcher', label: 'الرئيسية' },
    { id: 'home', label: 'البث المباشر' },
    { id: 'channels', label: 'القنوات' },
    { id: 'favorites', label: 'المفضلة' },
    { id: 'admin', label: 'لوحة التحكم' },
  ];

  const isActiveFav = activeChannel ? favoriteIds.has(activeChannel.id) : false;

  const modals = (
    <>
      <AddPlaylistModal
        isOpen={addModalOpen}
        savedPlaylists={customPlaylists}
        activePlaylistId={activePlaylistId}
        maxplayServers={maxplayServers}
        maxplayAppName={maxplayConfig?.appName}
        onSelectPlaylist={(id) => {
          setActivePlaylistId(id);
          setActiveChannelId(null);
        }}
        onDeletePlaylist={handleDeletePlaylist}
        onClose={() => setAddModalOpen(false)}
        onImport={handleImportPlaylist}
      />

      <SettingsModal
        isOpen={settingsModalOpen}
        settings={settings}
        onUpdate={setSettings}
        onClearHistory={() => setRecentIds([])}
        onClearFavorites={() => setFavoriteList([])}
        onClose={() => setSettingsModalOpen(false)}
      />

      <AccountModal
        isOpen={accountModalOpen}
        activePlaylist={activePlaylist}
        panelConfig={maxplayConfig}
        totalChannels={allChannels.length}
        favoriteCount={favoriteList.length}
        recentCount={recentIds.length}
        customPlaylistCount={customPlaylists.length}
        onOpenChangePlaylist={() => setAddModalOpen(true)}
        onOpenFavorites={() => setView('favorites')}
        onOpenAdmin={() => setView('admin')}
        onClose={() => setAccountModalOpen(false)}
      />

      <OfflineIndicator />
    </>
  );

  if (view === 'admin') {
    return (
      <AdminPanel
        branding={branding}
        onBrandingSaved={setBranding}
        onBack={() => setView('launcher')}
      />
    );
  }

  if (view === 'launcher') {
    return (
      <>
        <PortalLauncher
          branding={branding}
          maintenance={Boolean(maxplayConfig?.maintenance)}
          totalChannels={allChannels.length}
          favoriteCount={favoriteList.length}
          activePlaylist={activePlaylist}
          loading={loadingChannels}
          onOpenLiveTv={() => {
            setDirCategory('all');
            setView('home');
          }}
          onOpenMovies={() => {
            if (activePlaylist) {
              setDirCategory('movies');
            } else {
              setSource('movies');
              setDirCategory('all');
            }
            setDirSearch('');
            setView('channels');
          }}
          onOpenSeries={() => {
            if (!activePlaylist) {
              setSource('ara');
            }
            setDirCategory('series');
            setDirSearch('');
            setView('channels');
          }}
          onOpenAccount={() => setAccountModalOpen(true)}
          onOpenChangePlaylist={() => setAddModalOpen(true)}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onReloadPortal={() => {
            fetchChannels(source, true);
            fetchMaxPlayPanel(true);
          }}
          onOpenFavorites={() => setView('favorites')}
          onOpenAdmin={() => setView('admin')}
        />
        {modals}
      </>
    );
  }

  return (
    <div className="min-h-screen brand-canvas text-[#F4F1F1] flex flex-col">
      {/* Top Bar Contract: strictly 1 row, 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 h-16 brand-surface/95 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1480px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setView('launcher')}
            className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {branding.appName}
          </button>

          {/* Zone 2: 5 single-line navigation links */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 inset-x-0 h-[2px] brand-bg rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (+ mobile menu toggle on small screens) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="px-4 py-2 text-xs sm:text-sm font-medium brand-bg text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              إضافة قائمة
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="القائمة"
              className="md:hidden w-9 h-9 rounded-lg flex items-center justify-center text-white/80 hover:bg-white/[0.08] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-[#12090B] border-b border-white/[0.08] px-4 py-3 flex flex-wrap gap-2">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#6F0C10] text-white'
                      : 'text-white/65 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setSettingsModalOpen(true);
              }}
              className="px-3.5 py-2 text-sm font-medium rounded-lg text-white/65 hover:text-white hover:bg-white/[0.05] cursor-pointer inline-flex items-center gap-1.5"
            >
              <Settings className="w-4 h-4" />
              الإعدادات
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1480px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {view === 'home' && (
          <div className="space-y-8">
            <div
              className={`grid gap-6 items-start ${
                theaterMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-[1fr_340px]'
              }`}
            >
              {/* Primary Player Column */}
              <div className="space-y-4 min-w-0">
                <VideoPlayer
                  channel={activeChannel}
                  volume={volume}
                  isMuted={isMuted}
                  theaterMode={theaterMode}
                  defaultProxyMode={settings.defaultProxyMode}
                  autoPlay={settings.autoPlay}
                  bufferMode={settings.bufferMode}
                  onVolumeChange={(val) => {
                    setVolume(val);
                    if (val > 0 && isMuted) setIsMuted(false);
                  }}
                  onToggleMute={() => setIsMuted((m) => !m)}
                  onToggleTheater={() => setTheaterMode((t) => !t)}
                  onNextChannel={handleNextChannel}
                  onPrevChannel={handlePrevChannel}
                  onStatusChange={setPlayerStatus}
                  onResolutionChange={setLiveResolution}
                />

                {/* Active Channel Metadata Row */}
                {activeChannel && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChannelAvatar
                        name={activeChannel.name}
                        logo={activeChannel.logo}
                        size="lg"
                      />
                      <div className="min-w-0">
                        <h1 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                          {activeChannel.name}
                        </h1>
                        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-white/60 mt-1">
                          {playerStatus === 'playing' && (
                            <>
                              <span className="inline-flex items-center gap-1.5 text-[#FCA5A5] font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#E02428]" />
                                بث مباشر
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{activeChannel.group}</span>
                          <span aria-hidden="true">·</span>
                          <span>{activeChannel.countryName}</span>
                          {(liveResolution || activeChannel.quality) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">
                                {liveResolution || activeChannel.quality}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handlePrevChannel}
                        className="px-3 py-2 text-xs font-medium bg-[#12090B] hover:bg-[#230B0F] text-white/85 hover:text-white border border-white/[0.1] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        السابقة
                      </button>
                      <button
                        type="button"
                        onClick={handleNextChannel}
                        className="px-3 py-2 text-xs font-medium bg-[#12090B] hover:bg-[#230B0F] text-white/85 hover:text-white border border-white/[0.1] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        التالية
                        <SkipBack className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(activeChannel.id)}
                        className={`px-3.5 py-2 text-xs font-medium border rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                          isActiveFav
                            ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#FCD34D]'
                            : 'bg-[#12090B] border-white/[0.1] text-white/85 hover:text-white hover:bg-[#230B0F]'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isActiveFav ? 'fill-current' : ''}`} />
                        {isActiveFav ? 'في المفضلة' : 'إضافة للمفضلة'}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        title="نسخ رابط البث"
                        className="px-3 py-2 text-xs font-medium bg-[#12090B] hover:bg-[#230B0F] text-white/85 hover:text-white border border-white/[0.1] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {copiedUrl ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            تم النسخ
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            نسخ الرابط
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Subtle source notice & keyboard hints */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>اختصارات: مسافة للتشغيل</span>
                    <span aria-hidden="true">·</span>
                    <span>M كتم الصوت</span>
                    <span aria-hidden="true">·</span>
                    <span>F ملء الشاشة</span>
                    <span aria-hidden="true">·</span>
                    <span>الأسهم للتنقل</span>
                  </div>
                  {isFallback && !activePlaylist && (
                    <span className="text-[#F59E0B]">
                      يتم عرض القنوات الأساسية حالياً — اضغط تحديث لمزامنة الدليل الكامل
                    </span>
                  )}
                </div>

                {/* Quick source selector strip */}
                <div className="pt-2">
                  <div className="flex items-center justify-between gap-4 mb-3">
                    <h2 className="font-display text-lg font-bold text-white">
                      تصفح القنوات السريع
                    </h2>
                    <button
                      type="button"
                      onClick={() => setView('channels')}
                      className="text-xs font-medium text-[#FCA5A5] hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      عرض جميع القنوات ({allChannels.length})
                    </button>
                  </div>
                  {!activePlaylist && (
                    <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-2 mb-4">
                      {SOURCE_TABS.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSource(s.id)}
                          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            source === s.id
                              ? 'bg-[#6F0C10] text-white border border-[#EF4444]/40'
                              : 'bg-[#12090B] text-white/60 hover:text-white border border-white/[0.07]'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <ChannelGrid
                    channels={homeRecommended}
                    activeChannelId={activeChannel?.id || null}
                    favoriteIds={favoriteIds}
                    emptyTitle="لا توجد قنوات متاحة"
                    emptyDescription="حاول تحديث قائمة القنوات أو إضافة قائمة M3U خاصة بك."
                    onSelectChannel={handleSelectChannel}
                    onToggleFavorite={handleToggleFavorite}
                    onDeleteCustom={handleDeleteCustomChannel}
                  />
                </div>
              </div>

              {/* Channel Rail */}
              {!theaterMode && (
                <ChannelSidebar
                  channels={allChannels}
                  activeChannelId={activeChannel?.id || null}
                  favoriteIds={favoriteIds}
                  recentIds={recentIds}
                  loading={loadingChannels}
                  showChannelNumbers={settings.showChannelNumbers}
                  onSelectChannel={handleSelectChannel}
                  onToggleFavorite={handleToggleFavorite}
                  onRefresh={() => fetchChannels(source, true)}
                  onOpenAddModal={() => setAddModalOpen(true)}
                />
              )}
            </div>
          </div>
        )}

        {view === 'channels' && (
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {activePlaylist ? activePlaylist.name : 'دليل القنوات المباشرة'}
                </h1>
                <p className="text-sm text-white/55 mt-1">
                  <span className="font-mono-num">{filteredDirectory.length}</span> قناة متاحة
                  {' · '}
                  {activePlaylist
                    ? 'قائمة مخصصة محفوظة محلياً'
                    : 'قنوات مجانية مفتوحة من مصادر البث الرسمية'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsModalOpen(true)}
                  className="px-3.5 py-2 text-xs font-medium bg-[#12090B] hover:bg-[#230B0F] text-white/80 hover:text-white border border-white/[0.1] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Settings className="w-3.5 h-3.5" />
                  الإعدادات
                </button>
                <button
                  type="button"
                  onClick={() => fetchChannels(source, true)}
                  disabled={loadingChannels}
                  className="px-4 py-2 text-xs font-medium bg-[#12090B] hover:bg-[#230B0F] text-white border border-white/[0.1] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingChannels ? 'animate-spin' : ''}`} />
                  تحديث الدليل
                </button>
              </div>
            </div>

            {/* Source playlists switcher */}
            {!activePlaylist && (
              <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-1">
                {SOURCE_TABS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSource(s.id);
                      setDirCategory('all');
                    }}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      source === s.id
                        ? 'bg-[#C61A1E] text-white'
                        : 'bg-[#12090B] text-white/60 hover:text-white border border-white/[0.08]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            {/* Filter toolbar */}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_200px_200px] gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-white/45 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="ابحث باسم القناة أو التصنيف أو الدولة..."
                  className="w-full pr-10 pl-9 py-2.5 text-sm bg-[#12090B] text-white placeholder-white/40 border border-white/[0.08] rounded-lg focus:outline-none focus:border-[#EF4444]/50"
                />
                {dirSearch && (
                  <button
                    type="button"
                    onClick={() => setDirSearch('')}
                    aria-label="مسح البحث"
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <select
                value={dirCategory}
                onChange={(e) => setDirCategory(e.target.value)}
                aria-label="تصفية حسب التصنيف"
                className="px-3.5 py-2.5 text-sm bg-[#12090B] text-white border border-white/[0.08] rounded-lg focus:outline-none focus:border-[#EF4444]/50 cursor-pointer"
              >
                <option value="all">كل التصنيفات</option>
                {dirCategories.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label} ({c.count})
                  </option>
                ))}
              </select>

              <select
                value={dirCountry}
                onChange={(e) => setDirCountry(e.target.value)}
                aria-label="تصفية حسب الدولة"
                className="px-3.5 py-2.5 text-sm bg-[#12090B] text-white border border-white/[0.08] rounded-lg focus:outline-none focus:border-[#EF4444]/50 cursor-pointer"
              >
                <option value="ALL">كل الدول</option>
                {dirCountries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label} ({c.count})
                  </option>
                ))}
              </select>
            </div>

            <ChannelGrid
              channels={filteredDirectory}
              activeChannelId={activeChannel?.id || null}
              favoriteIds={favoriteIds}
              limit={dirLimit}
              emptyTitle="لم يتم العثور على قنوات"
              emptyDescription="جرّب إزالة بعض الفلاتر أو البحث بكلمة مختلفة."
              emptyActionLabel="إعادة ضبط البحث"
              onEmptyAction={() => {
                setDirSearch('');
                setDirCategory('all');
                setDirCountry('ALL');
              }}
              onSelectChannel={handleSelectChannel}
              onToggleFavorite={handleToggleFavorite}
              onDeleteCustom={handleDeleteCustomChannel}
            />

            {filteredDirectory.length > dirLimit && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setDirLimit((n) => n + 48)}
                  className="px-6 py-2.5 text-sm font-medium bg-[#12090B] hover:bg-[#230B0F] text-white border border-white/[0.12] rounded-lg transition-colors cursor-pointer"
                >
                  عرض المزيد ({filteredDirectory.length - dirLimit} قناة متبقية)
                </button>
              </div>
            )}
          </section>
        )}

        {view === 'favorites' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  القنوات المفضلة
                </h1>
                <p className="text-sm text-white/55 mt-1">
                  <span className="font-mono-num">{favoriteChannels.length}</span> قناة محفوظة للوصول السريع
                </p>
              </div>
              {favoriteChannels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFavoriteList([])}
                  className="px-3.5 py-2 text-xs font-medium text-[#FCA5A5] hover:bg-[#C61A1E]/15 border border-[#EF4444]/30 rounded-lg transition-colors cursor-pointer"
                >
                  مسح المفضلة
                </button>
              )}
            </div>

            <ChannelGrid
              channels={favoriteChannels}
              activeChannelId={activeChannel?.id || null}
              favoriteIds={favoriteIds}
              emptyTitle="قائمة المفضلة فارغة"
              emptyDescription="أضف قنواتك المفضلة بالنقر على أيقونة النجمة بجانب أي قناة لتصل إليها بضغطة واحدة."
              emptyActionLabel="تصفح القنوات"
              onEmptyAction={() => setView('channels')}
              onSelectChannel={handleSelectChannel}
              onToggleFavorite={handleToggleFavorite}
              onDeleteCustom={handleDeleteCustomChannel}
            />
          </section>
        )}

        {view === 'history' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  شاهدت مؤخراً
                </h1>
                <p className="text-sm text-white/55 mt-1">
                  <span className="font-mono-num">{recentChannels.length}</span> قناة في سجل المشاهدة الأخير
                </p>
              </div>
              {recentChannels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRecentIds([])}
                  className="px-3.5 py-2 text-xs font-medium text-[#FCA5A5] hover:bg-[#C61A1E]/15 border border-[#EF4444]/30 rounded-lg transition-colors cursor-pointer"
                >
                  مسح السجل
                </button>
              )}
            </div>

            <ChannelGrid
              channels={recentChannels}
              activeChannelId={activeChannel?.id || null}
              favoriteIds={favoriteIds}
              emptyTitle="لا يوجد سجل مشاهدة بعد"
              emptyDescription="ستظهر هنا القنوات التي تقوم بتشغيلها لتسهيل العودة إليها لاحقاً."
              emptyActionLabel="ابدأ المشاهدة"
              onEmptyAction={() => setView('home')}
              onSelectChannel={handleSelectChannel}
              onToggleFavorite={handleToggleFavorite}
              onDeleteCustom={handleDeleteCustomChannel}
            />
          </section>
        )}

        {view === 'custom' && (
          <section className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  قوائمي المضافة
                </h1>
                <p className="text-sm text-white/55 mt-1">
                  <span className="font-mono-num">{customPlaylists.length}</span> قوائم
                  {' · '}
                  <span className="font-mono-num">{customChannels.length}</span> قناة محفوظة محلياً
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="px-4 py-2 text-xs font-medium bg-[#C61A1E] hover:bg-[#E02428] text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                إضافة قائمة أو حساب
              </button>
            </div>

            {customPlaylists.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {customPlaylists.map((pl) => {
                  const isActive = activePlaylistId === pl.id;
                  return (
                    <div
                      key={pl.id}
                      onClick={() => {
                        setActivePlaylistId(pl.id);
                        setView('home');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          setActivePlaylistId(pl.id);
                          setView('home');
                        }
                      }}
                      className={`p-4 border rounded-xl flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#4E0B0E]/60 border-[#EF4444]/45'
                          : 'bg-[#12090B] border-white/[0.08] hover:border-[#EF4444]/30'
                      }`}
                    >
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-bold text-white truncate">
                          {pl.name}
                        </h3>
                        <div className="text-xs text-white/60 mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num">{pl.channelCount} قناة</span>
                          {pl.username && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">{pl.username}</span>
                            </>
                          )}
                          {pl.expiresAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">تنتهي {pl.expiresAt}</span>
                            </>
                          )}
                        </div>
                        {(pl.sourceUrl || pl.serverUrl) && (
                          <p
                            dir="ltr"
                            className="text-[11px] font-mono text-white/40 truncate mt-1.5 text-left"
                          >
                            {pl.sourceUrl || pl.serverUrl}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePlaylist(pl.id);
                        }}
                        aria-label={`حذف قائمة ${pl.name}`}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-white/50 hover:text-[#FCA5A5] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <ChannelGrid
              channels={customChannels}
              activeChannelId={activeChannel?.id || null}
              favoriteIds={favoriteIds}
              emptyTitle="لم تضف أي قوائم بعد"
              emptyDescription="يمكنك تسجيل الدخول بحساب Xtream (رابط الخادم، اسم المستخدم، كلمة المرور) أو استيراد رابط M3U."
              emptyActionLabel="إضافة أول قائمة أو حساب"
              onEmptyAction={() => setAddModalOpen(true)}
              onSelectChannel={handleSelectChannel}
              onToggleFavorite={handleToggleFavorite}
              onDeleteCustom={handleDeleteCustomChannel}
            />
          </section>
        )}
      </main>

      {/* Quiet minimal footer */}
      <footer className="border-t border-white/[0.07] py-5 px-4 sm:px-6 mt-10">
        <div className="max-w-[1480px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/45">
          <span>{branding.appName} — مشغل القنوات التلفزيونية المباشرة</span>
          <span>يعرض روابط البث المفتوح والمجاني أو القوائم التي تضيفها بنفسك</span>
        </div>
      </footer>

      {modals}
    </div>
  );
}

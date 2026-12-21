import { useEffect, useState } from 'react';
import {
  Clapperboard,
  Film,
  Maximize,
  Minimize,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  Star,
  UserRound,
} from 'lucide-react';
import type { CustomPlaylist } from '../types';
import type { AppBranding } from '../utils/theme';
import { PWAInstallButton } from './PWAInstallButton';

const CRIMSON_BACKDROP = '/src/assets/images/crimson_smoke_backdrop_1797891331302.jpg';

interface PortalLauncherProps {
  branding: AppBranding;
  maintenance?: boolean;
  totalChannels: number;
  favoriteCount: number;
  activePlaylist: CustomPlaylist | null;
  loading: boolean;
  onOpenLiveTv: () => void;
  onOpenMovies: () => void;
  onOpenSeries: () => void;
  onOpenAccount: () => void;
  onOpenChangePlaylist: () => void;
  onOpenSettings: () => void;
  onReloadPortal: () => void;
  onOpenFavorites: () => void;
  onOpenAdmin: () => void;
}

type TileId =
  | 'live'
  | 'movies'
  | 'series'
  | 'account'
  | 'playlist'
  | 'settings'
  | 'reload'
  | 'favorites';

function LiveTvIcon() {
  return (
    <svg
      viewBox="0 0 112 84"
      fill="none"
      className="w-24 h-20 sm:w-28 sm:h-22"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tvStroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E0F2FE" />
          <stop offset="55%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F8FAFC" />
        </linearGradient>
      </defs>
      <rect
        x="8"
        y="10"
        width="74"
        height="48"
        rx="5"
        stroke="url(#tvStroke)"
        strokeWidth="3.2"
      />
      <path
        d="M36 58v9M54 58v9M27 67h36"
        stroke="url(#tvStroke)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <rect
        x="72"
        y="24"
        width="26"
        height="52"
        rx="5"
        fill="var(--brand-accent-dark)"
        stroke="#F8FAFC"
        strokeWidth="3"
      />
      <circle cx="80" cy="34" r="1.8" fill="#F8FAFC" />
      <circle cx="90" cy="34" r="1.8" fill="var(--brand-accent)" />
      <circle cx="80" cy="41" r="1.8" fill="#F8FAFC" />
      <circle cx="90" cy="41" r="1.8" fill="#F8FAFC" />
      <circle cx="85" cy="54" r="7" stroke="#F8FAFC" strokeWidth="2.5" />
      <circle cx="85" cy="54" r="2.2" fill="#F8FAFC" />
      <circle cx="80" cy="67" r="1.6" fill="#F8FAFC" />
      <circle cx="90" cy="67" r="1.6" fill="#F8FAFC" />
    </svg>
  );
}

function BrandCrest({ appName, logoUrl }: { appName: string; logoUrl?: string }) {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoUrl]);

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      {logoUrl && !logoFailed ? (
        <img
          src={logoUrl}
          alt={appName}
          onError={() => setLogoFailed(true)}
          className="h-16 sm:h-20 max-w-[220px] object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
        />
      ) : (
        <div
          className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border border-white/25 flex items-center justify-center"
          style={{
            background:
              'linear-gradient(145deg, var(--brand-accent) 0%, var(--brand-accent-deep) 60%, var(--brand-accent-dark) 100%)',
            boxShadow: '0 12px 32px rgba(var(--brand-accent-rgb), 0.45)',
          }}
        >
          <svg viewBox="0 0 48 48" fill="none" className="w-9 h-9" aria-hidden="true">
            <rect
              x="6"
              y="10"
              width="36"
              height="24"
              rx="4"
              stroke="#FFFFFF"
              strokeWidth="2.6"
            />
            <path
              d="M20 17.5L30 22L20 26.5V17.5Z"
              fill="rgba(255,255,255,0.85)"
              stroke="#FFFFFF"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M17 38H31"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}
      <span className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)]">
        {appName}
      </span>
    </div>
  );
}

export function PortalLauncher({
  branding,
  maintenance = false,
  totalChannels,
  favoriteCount,
  activePlaylist,
  loading,
  onOpenLiveTv,
  onOpenMovies,
  onOpenSeries,
  onOpenAccount,
  onOpenChangePlaylist,
  onOpenSettings,
  onReloadPortal,
  onOpenFavorites,
  onOpenAdmin,
}: PortalLauncherProps) {
  const [focusedTile, setFocusedTile] = useState<TileId>('live');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  useEffect(() => {
    setBgFailed(false);
  }, [branding.backgroundUrl]);

  useEffect(() => {
    const handleFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in sandboxed iframes
    }
  };

  const triggerTile = (id: TileId) => {
    switch (id) {
      case 'live':
        onOpenLiveTv();
        break;
      case 'movies':
        onOpenMovies();
        break;
      case 'series':
        onOpenSeries();
        break;
      case 'account':
        onOpenAccount();
        break;
      case 'playlist':
        onOpenChangePlaylist();
        break;
      case 'settings':
        onOpenSettings();
        break;
      case 'reload':
        onReloadPortal();
        break;
      case 'favorites':
        onOpenFavorites();
        break;
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const moves: Record<TileId, Partial<Record<'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', TileId>>> = {
        live: { ArrowLeft: 'movies' },
        movies: { ArrowRight: 'live', ArrowLeft: 'series', ArrowDown: 'account' },
        series: { ArrowRight: 'movies', ArrowLeft: 'settings', ArrowDown: 'playlist' },
        account: { ArrowRight: 'live', ArrowLeft: 'playlist', ArrowUp: 'movies' },
        playlist: { ArrowRight: 'account', ArrowLeft: 'favorites', ArrowUp: 'series' },
        settings: { ArrowRight: 'series', ArrowDown: 'reload' },
        reload: { ArrowRight: 'series', ArrowUp: 'settings', ArrowDown: 'favorites' },
        favorites: { ArrowRight: 'playlist', ArrowUp: 'reload' },
      };

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const next = moves[focusedTile][e.key];
        if (next) {
          e.preventDefault();
          setFocusedTile(next);
        }
      } else if (e.key === 'Enter') {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        triggerTile(focusedTile);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const statusText = activePlaylist?.expiresAt
    ? `انتهاء القائمة: ${activePlaylist.expiresAt}`
    : activePlaylist
      ? `القائمة النشطة: ${activePlaylist.name}`
      : `الدليل العربي المفتوح · ${totalChannels} قناة`;

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col brand-canvas text-white">
      {/* Dramatic smoke backdrop tinted dynamically by selected theme color */}
      <img
        src={branding.backgroundUrl && !bgFailed ? branding.backgroundUrl : CRIMSON_BACKDROP}
        alt=""
        aria-hidden="true"
        onError={() => setBgFailed(true)}
        className="absolute inset-0 w-full h-full object-cover object-center opacity-55 pointer-events-none select-none mix-blend-luminosity"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 68% 72% at 18% 58%, rgba(var(--brand-accent-rgb), 0.42) 0%, rgba(var(--brand-accent-rgb), 0.14) 45%, transparent 78%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/30 to-black/80 pointer-events-none"
      />

      {/* Top metadata bar */}
      <header className="relative z-10 w-full max-w-[1440px] mx-auto px-6 sm:px-10 pt-6 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white brand-bg border border-white/25 rounded-xl shadow-lg transition-transform hover:scale-[1.03] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            لوحة التحكم
          </button>
          <PWAInstallButton />
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm text-white/75 hover:text-white rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}</span>
          </button>
        </div>

        <p className="text-sm sm:text-base font-medium text-white/90 truncate font-mono-num">
          {statusText}
        </p>
      </header>

      {/* Main centered portal stage */}
      <main className="relative z-10 flex-1 w-full max-w-[1180px] mx-auto px-5 sm:px-8 py-6 flex flex-col items-center justify-center gap-7 sm:gap-9">
        {maintenance && (
          <div className="w-full max-w-2xl px-4 py-2.5 rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-100 text-xs sm:text-sm text-center">
            التطبيق حالياً في وضع الصيانة المؤقت من لوحة التحكم.
          </div>
        )}
        <BrandCrest appName={branding.appName} logoUrl={branding.logoUrl} />

        {/* Signature 3-zone launcher tile grid */}
        <div className="w-full grid grid-cols-1 lg:grid-cols-[310px_1fr_280px] gap-4 sm:gap-5 items-stretch">
          <button
            type="button"
            data-focused={focusedTile === 'live'}
            onMouseEnter={() => setFocusedTile('live')}
            onClick={() => triggerTile('live')}
            className="portal-tile-hero group relative min-h-[220px] lg:min-h-[344px] rounded-2xl border data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex flex-col items-center justify-center gap-5 p-6 cursor-pointer focus:outline-none"
          >
            <LiveTvIcon />
            <div className="text-center">
              <span className="block font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                البث المباشر
              </span>
              <span className="block text-xs sm:text-sm text-white/80 mt-1.5 font-mono-num">
                {totalChannels} قناة متاحة
              </span>
            </div>
          </button>

          <div className="grid grid-cols-2 gap-4 sm:gap-5">
            <button
              type="button"
              data-focused={focusedTile === 'movies'}
              onMouseEnter={() => setFocusedTile('movies')}
              onClick={() => triggerTile('movies')}
              className="portal-tile-medium min-h-[154px] lg:min-h-[162px] rounded-2xl border data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex flex-col items-center justify-center gap-3.5 p-5 cursor-pointer focus:outline-none"
            >
              <Film className="w-11 h-11 sm:w-12 sm:h-12 text-white/95 stroke-[1.6]" />
              <span className="font-display text-lg sm:text-xl font-bold text-white">
                الأفلام
              </span>
            </button>

            <button
              type="button"
              data-focused={focusedTile === 'series'}
              onMouseEnter={() => setFocusedTile('series')}
              onClick={() => triggerTile('series')}
              className="portal-tile-medium min-h-[154px] lg:min-h-[162px] rounded-2xl border data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex flex-col items-center justify-center gap-3.5 p-5 cursor-pointer focus:outline-none"
            >
              <Clapperboard className="w-11 h-11 sm:w-12 sm:h-12 text-white/95 stroke-[1.6]" />
              <span className="font-display text-lg sm:text-xl font-bold text-white">
                المسلسلات
              </span>
            </button>

            <button
              type="button"
              data-focused={focusedTile === 'account'}
              onMouseEnter={() => setFocusedTile('account')}
              onClick={() => triggerTile('account')}
              className="portal-tile-medium min-h-[154px] lg:min-h-[162px] rounded-2xl border data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex flex-col items-center justify-center gap-3.5 p-5 cursor-pointer focus:outline-none"
            >
              <UserRound className="w-11 h-11 sm:w-12 sm:h-12 text-white/95 stroke-[1.6]" />
              <span className="font-display text-lg sm:text-xl font-bold text-white">
                الحساب
              </span>
            </button>

            <button
              type="button"
              data-focused={focusedTile === 'playlist'}
              onMouseEnter={() => setFocusedTile('playlist')}
              onClick={() => triggerTile('playlist')}
              className="portal-tile-medium min-h-[154px] lg:min-h-[162px] rounded-2xl border data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex flex-col items-center justify-center gap-3.5 p-5 cursor-pointer focus:outline-none"
            >
              <Server className="w-11 h-11 sm:w-12 sm:h-12 text-white/95 stroke-[1.6]" />
              <span className="font-display text-lg sm:text-xl font-bold text-white whitespace-nowrap">
                تغيير القائمة
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3.5 sm:gap-4">
            <button
              type="button"
              data-focused={focusedTile === 'settings'}
              onMouseEnter={() => setFocusedTile('settings')}
              onClick={() => triggerTile('settings')}
              className="portal-tile-slim flex-1 min-h-[78px] lg:min-h-[102px] rounded-2xl border border-white/20 data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex items-center justify-start gap-4 px-6 cursor-pointer focus:outline-none"
            >
              <Settings className="w-8 h-8 text-white/90 stroke-[1.7] shrink-0" />
              <span className="font-display text-lg font-semibold text-white whitespace-nowrap">
                الإعدادات
              </span>
            </button>

            <button
              type="button"
              data-focused={focusedTile === 'reload'}
              onMouseEnter={() => setFocusedTile('reload')}
              onClick={() => triggerTile('reload')}
              disabled={loading}
              className="portal-tile-slim flex-1 min-h-[78px] lg:min-h-[102px] rounded-2xl border border-white/20 data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex items-center justify-start gap-4 px-6 cursor-pointer focus:outline-none disabled:opacity-70"
            >
              <RefreshCw
                className={`w-8 h-8 text-white/90 stroke-[1.7] shrink-0 ${
                  loading ? 'animate-spin' : ''
                }`}
              />
              <span className="font-display text-lg font-semibold text-white whitespace-nowrap">
                {loading ? 'جارٍ التحديث...' : 'تحديث القائمة'}
              </span>
            </button>

            <button
              type="button"
              data-focused={focusedTile === 'favorites'}
              onMouseEnter={() => setFocusedTile('favorites')}
              onClick={() => triggerTile('favorites')}
              className="portal-tile-slim flex-1 min-h-[78px] lg:min-h-[102px] rounded-2xl border border-white/20 data-[focused=true]:border-white/85 data-[focused=true]:scale-[1.02] transition-all duration-150 ease-out flex items-center justify-start gap-4 px-6 cursor-pointer focus:outline-none"
            >
              <Star className="w-8 h-8 text-white/90 stroke-[1.7] shrink-0" />
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-display text-lg font-semibold text-white whitespace-nowrap">
                  المفضلة
                </span>
                {favoriteCount > 0 && (
                  <span className="font-mono-num text-xs text-white/60">
                    {favoriteCount}
                  </span>
                )}
              </div>
            </button>
          </div>
        </div>
      </main>

      {/* Quiet bottom strip */}
      <footer className="relative z-10 w-full max-w-[1440px] mx-auto px-6 sm:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/55">
        <span>استخدم الأسهم و Enter للتنقل السريع أو انقر على أي قسم</span>
        <span className="font-mono-num">
          {branding.appName} · {branding.tagline || 'بث مباشر'}
        </span>
      </footer>
    </div>
  );
}

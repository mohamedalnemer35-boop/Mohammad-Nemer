import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  Loader2,
  Maximize,
  Minimize,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Settings,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Channel, QualityLevel } from '../types';

const BACKDROP_URL = '/src/assets/images/player_studio_backdrop_1797890440197.jpg';

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

interface VideoPlayerProps {
  channel: Channel | null;
  volume: number;
  isMuted: boolean;
  theaterMode: boolean;
  defaultProxyMode?: boolean;
  autoPlay?: boolean;
  bufferMode?: 'low' | 'balanced';
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleTheater: () => void;
  onNextChannel: () => void;
  onPrevChannel: () => void;
  onStatusChange?: (status: PlayerStatus) => void;
  onResolutionChange?: (label: string | null) => void;
}

export function VideoPlayer({
  channel,
  volume,
  isMuted,
  theaterMode,
  defaultProxyMode = false,
  autoPlay = true,
  bufferMode = 'low',
  onVolumeChange,
  onToggleMute,
  onToggleTheater,
  onNextChannel,
  onPrevChannel,
  onStatusChange,
  onResolutionChange,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const autoProxyTriedRef = useRef<string | null>(null);

  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [useProxy, setUseProxy] = useState(defaultProxyMode);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [qualityLevels, setQualityLevels] = useState<QualityLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [activeResolution, setActiveResolution] = useState<string | null>(null);
  const [pipSupported, setPipSupported] = useState(false);

  const updateStatus = useCallback(
    (next: PlayerStatus) => {
      setStatus(next);
      onStatusChange?.(next);
    },
    [onStatusChange]
  );

  // Check PiP support
  useEffect(() => {
    setPipSupported(
      typeof document !== 'undefined' &&
        'pictureInPictureEnabled' in document &&
        Boolean(document.pictureInPictureEnabled)
    );
  }, []);

  // Reset proxy state when switching to a different channel
  useEffect(() => {
    if (!channel) return;
    const isMixedContent =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      channel.url.startsWith('http://');
    const initialProxy = isMixedContent || defaultProxyMode;
    setUseProxy(initialProxy);
    autoProxyTriedRef.current = initialProxy ? channel.id : null;
    setErrorMessage(null);
    setQualityLevels([]);
    setSelectedLevel(-1);
    setActiveResolution(null);
    onResolutionChange?.(null);
    setShowQualityMenu(false);
  }, [channel?.id, channel?.url, defaultProxyMode, onResolutionChange]);

  // Keep video volume & mute synced
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = isMuted;
  }, [volume, isMuted]);

  // Fullscreen listener
  useEffect(() => {
    const handleFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  // Attach HLS stream
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel) {
      updateStatus('idle');
      return;
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setErrorMessage(null);
    updateStatus('loading');

    const streamUrl = useProxy
      ? `/api/proxy?url=${encodeURIComponent(channel.url)}`
      : channel.url;

    const lower = channel.url.toLowerCase();
    const isDirectMedia =
      lower.endsWith('.mp4') ||
      lower.endsWith('.webm') ||
      lower.endsWith('.ogg');

    const tryAutoProxyFallback = () => {
      if (!useProxy && autoProxyTriedRef.current !== channel.id) {
        autoProxyTriedRef.current = channel.id;
        setUseProxy(true);
        return true;
      }
      return false;
    };

    if (isDirectMedia) {
      video.src = streamUrl;
      if (autoPlay) {
        video.play().catch(() => {
          updateStatus('paused');
        });
      } else {
        updateStatus('paused');
      }
      return;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: bufferMode === 'low',
        backBufferLength: 30,
        maxBufferLength: bufferMode === 'balanced' ? 40 : 18,
        manifestLoadingTimeOut: 14000,
        manifestLoadingMaxRetry: 1,
        levelLoadingTimeOut: 14000,
        fragLoadingTimeOut: 16000,
      });

      hlsRef.current = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const unique = new Map<number, QualityLevel>();
        data.levels.forEach((lvl, idx) => {
          const h = lvl.height || 0;
          if (!h) return;
          if (!unique.has(h) || (unique.get(h)?.bitrate || 0) < (lvl.bitrate || 0)) {
            unique.set(h, {
              index: idx,
              height: h,
              label: `${h}p`,
              bitrate: lvl.bitrate || 0,
            });
          }
        });
        const sorted = Array.from(unique.values()).sort((a, b) => b.height - a.height);
        setQualityLevels(sorted);
        setSelectedLevel(-1);

        if (autoPlay) {
          video.play().catch(() => {
            updateStatus('paused');
          });
        } else {
          updateStatus('paused');
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl && lvl.height) {
          const label = `${lvl.height}p`;
          setActiveResolution(label);
          onResolutionChange?.(label);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (tryAutoProxyFallback()) {
            return;
          }
        }

        hls.destroy();
        hlsRef.current = null;
        setErrorMessage(
          useProxy
            ? 'البث غير متاح حالياً أو قد يكون مقيداً جغرافياً من المصدر.'
            : 'تعذر تشغيل البث المباشر. جرّب إعادة المحاولة أو التشغيل عبر الخادم.'
        );
        updateStatus('error');
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl;
      video.play().catch(() => {
        updateStatus('paused');
      });
    } else {
      setErrorMessage('متصفحك لا يدعم تشغيل بث HLS المباشر.');
      updateStatus('error');
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [channel?.id, channel?.url, useProxy, reloadNonce, updateStatus, onResolutionChange]);

  // Video element events
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlaying = () => updateStatus('playing');
    const handlePause = () => {
      if (status !== 'error') updateStatus('paused');
    };
    const handleWaiting = () => {
      if (channel) updateStatus('loading');
    };
    const handleError = () => {
      if (!channel) return;
      if (!useProxy && autoProxyTriedRef.current !== channel.id) {
        autoProxyTriedRef.current = channel.id;
        setUseProxy(true);
        return;
      }
      setErrorMessage('تعذر تحميل إشارة البث لهذه القناة في الوقت الحالي.');
      updateStatus('error');
    };

    video.addEventListener('playing', handlePlaying);
    video.addEventListener('pause', handlePause);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('error', handleError);

    return () => {
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('error', handleError);
    };
  }, [channel, useProxy, status, updateStatus]);

  const scheduleHideControls = useCallback(() => {
    setShowControls(true);
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !showQualityMenu) {
        setShowControls(false);
      }
    }, 3200);
  }, [showQualityMenu]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video || !channel) return;
    if (status === 'error') {
      setReloadNonce((n) => n + 1);
      return;
    }
    if (video.paused) {
      video.play().catch(() => {
        setReloadNonce((n) => n + 1);
      });
    } else {
      video.pause();
    }
  }, [channel, status]);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection in restricted iframes
    }
  }, []);

  const togglePiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP rejection
    }
  }, []);

  const handleSelectQuality = (index: number) => {
    setSelectedLevel(index);
    setShowQualityMenu(false);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = index;
    }
  };

  // Global keyboard shortcuts (ignore when typing in inputs)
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

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        onToggleMute();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onPrevChannel();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        onNextChannel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause, onToggleMute, toggleFullscreen, onPrevChannel, onNextChannel]);

  const controlsVisible = showControls || status === 'paused' || status === 'error' || status === 'loading';

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHideControls}
      onMouseEnter={scheduleHideControls}
      onMouseLeave={() => {
        if (status === 'playing' && !showQualityMenu) setShowControls(false);
      }}
      className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/[0.08] select-none group"
    >
      {/* Studio backdrop when loading or idle */}
      <img
        src={BACKDROP_URL}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
          status === 'playing' || status === 'paused' ? 'opacity-0 pointer-events-none' : 'opacity-70'
        }`}
      />
      <div
        className={`absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/30 transition-opacity duration-500 ${
          status === 'playing' ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      />

      {/* Video element */}
      <video
        ref={videoRef}
        playsInline
        autoPlay
        onClick={togglePlayPause}
        className={`relative z-10 w-full h-full object-contain bg-transparent cursor-pointer ${
          status === 'error' || !channel ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Empty state */}
      {!channel && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center">
          <p className="font-display text-xl font-bold text-white mb-2">
            اختر قناة لبدء المشاهدة
          </p>
          <p className="text-sm text-[#9AA4B2] max-w-sm">
            تصفح القنوات العربية والعالمية المباشرة من القائمة الجانبية أو أضف قائمة M3U الخاصة بك.
          </p>
        </div>
      )}

      {/* Loading overlay */}
      {channel && status === 'loading' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <Loader2 className="w-9 h-9 text-white animate-spin" />
          <p className="text-sm font-medium text-white/90">
            جارٍ الاتصال ببث {channel.name}
            {useProxy ? ' عبر الخادم' : ''}...
          </p>
        </div>
      )}

      {/* Error overlay */}
      {channel && status === 'error' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-6 text-center bg-black/75">
          <div className="w-12 h-12 rounded-full bg-[#E53935]/15 border border-[#E53935]/40 flex items-center justify-center mb-4">
            <AlertCircle className="w-6 h-6 text-[#F87171]" />
          </div>
          <h3 className="font-display text-lg font-bold text-white mb-1.5">
            تعذر تشغيل {channel.name}
          </h3>
          <p className="text-sm text-[#B4BCC8] max-w-md mb-5 leading-relaxed">
            {errorMessage || 'الإشارة غير متوفرة حالياً من مصدر القناة.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="px-4 py-2 text-sm font-medium bg-white text-[#0B0D10] rounded-lg hover:bg-white/90 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              إعادة المحاولة
            </button>
            <button
              type="button"
              onClick={() => {
                setUseProxy((p) => !p);
                setReloadNonce((n) => n + 1);
              }}
              className="px-4 py-2 text-sm font-medium bg-white/10 text-white border border-white/15 rounded-lg hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {useProxy ? 'التجربة مباشرة' : 'التشغيل عبر الخادم'}
            </button>
            <button
              type="button"
              onClick={onNextChannel}
              className="px-4 py-2 text-sm font-medium bg-[#E53935] text-white rounded-lg hover:bg-[#EF4444] transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              القناة التالية
              <SkipBack className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Top scrim + active channel title inside fullscreen/hover */}
      {channel && (
        <div
          className={`absolute top-0 inset-x-0 z-20 px-4 pt-4 pb-10 bg-gradient-to-b from-black/80 via-black/35 to-transparent flex items-center justify-between gap-4 transition-opacity duration-200 pointer-events-none ${
            controlsVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {status === 'playing' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white shrink-0">
                <span className="w-2 h-2 rounded-full bg-[#E53935] animate-pulse" />
                مباشر
              </span>
            )}
            <span className="text-sm font-semibold text-white truncate">
              {channel.name}
            </span>
          </div>
          {activeResolution && (
            <span className="font-mono-num text-xs text-white/80 shrink-0">
              {activeResolution}
            </span>
          )}
        </div>
      )}

      {/* Bottom control bar */}
      {channel && (
        <div
          className={`absolute bottom-0 inset-x-0 z-30 px-4 pb-3 pt-12 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            {/* Right side (RTL start): Playback controls */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={status === 'playing' ? 'إيقاف مؤقت' : 'تشغيل'}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                {status === 'playing' ? (
                  <Pause className="w-5 h-5" />
                ) : (
                  <Play className="w-5 h-5 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={onPrevChannel}
                aria-label="القناة السابقة"
                title="القناة السابقة (↑)"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onNextChannel}
                aria-label="القناة التالية"
                title="القناة التالية (↓)"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                aria-label="تحديث البث"
                title="إعادة تحميل البث"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 ms-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? 'إلغاء الكتم' : 'كتم الصوت'}
                  title="كتم الصوت (M)"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-[#F87171]" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="مستوى الصوت"
                  dir="ltr"
                  className="volume-slider w-16 sm:w-20 hidden sm:block cursor-pointer"
                />
              </div>
            </div>

            {/* Left side (RTL end): Stream mode, Quality, PiP, Theater, Fullscreen */}
            <div className="flex items-center gap-1 sm:gap-1.5 relative">
              <button
                type="button"
                onClick={() => {
                  setUseProxy((p) => !p);
                  setReloadNonce((n) => n + 1);
                }}
                title="تبديل مسار البث بين المباشر والخادم"
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 hidden sm:inline-flex ${
                  useProxy
                    ? 'bg-white/20 text-white'
                    : 'text-white/75 hover:text-white hover:bg-white/10'
                }`}
              >
                {useProxy ? 'عبر الخادم' : 'بث مباشر'}
              </button>

              {qualityLevels.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowQualityMenu((v) => !v)}
                    aria-label="جودة الفيديو"
                    title="اختيار الجودة"
                    className="h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Settings className="w-4 h-4" />
                    <span className="font-mono-num hidden sm:inline">
                      {selectedLevel === -1
                        ? activeResolution
                          ? `تلقائي`
                          : 'تلقائي'
                        : qualityLevels.find((q) => q.index === selectedLevel)?.label || 'تلقائي'}
                    </span>
                  </button>
                  {showQualityMenu && (
                    <div className="absolute bottom-11 left-0 min-w-[132px] py-1.5 bg-[#12151B]/95 backdrop-blur-md border border-white/10 rounded-lg shadow-xl z-40">
                      <button
                        type="button"
                        onClick={() => handleSelectQuality(-1)}
                        className={`w-full px-3 py-1.5 text-xs text-right flex items-center justify-between hover:bg-white/10 cursor-pointer ${
                          selectedLevel === -1 ? 'text-[#F87171] font-semibold' : 'text-white/85'
                        }`}
                      >
                        <span>تلقائي</span>
                        {activeResolution && (
                          <span className="font-mono-num text-[11px] text-white/50">
                            {activeResolution}
                          </span>
                        )}
                      </button>
                      {qualityLevels.map((lvl) => (
                        <button
                          key={lvl.index}
                          type="button"
                          onClick={() => handleSelectQuality(lvl.index)}
                          className={`w-full px-3 py-1.5 text-xs text-right font-mono-num hover:bg-white/10 cursor-pointer ${
                            selectedLevel === lvl.index
                              ? 'text-[#F87171] font-semibold'
                              : 'text-white/85'
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {pipSupported && (
                <button
                  type="button"
                  onClick={togglePiP}
                  aria-label="صورة داخل صورة"
                  title="صورة داخل صورة"
                  className="w-9 h-9 rounded-lg hidden sm:flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onToggleTheater}
                aria-label={theaterMode ? 'إظهار قائمة القنوات' : 'توسيع المشاهدة'}
                title={theaterMode ? 'إظهار القائمة الجانبية' : 'وضع السينما'}
                className="w-9 h-9 rounded-lg hidden lg:flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                {theaterMode ? (
                  <PanelRightOpen className="w-4 h-4" />
                ) : (
                  <PanelRightClose className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
                title="ملء الشاشة (F)"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize className="w-4 h-4" />
                ) : (
                  <Maximize className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

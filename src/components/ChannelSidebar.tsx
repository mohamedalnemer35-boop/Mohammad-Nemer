import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Star, X } from 'lucide-react';
import type { Channel } from '../types';
import { ChannelAvatar } from './ChannelAvatar';

type RailFilter = 'all' | 'favorites' | 'recent' | 'custom';

interface ChannelSidebarProps {
  channels: Channel[];
  activeChannelId: string | null;
  favoriteIds: Set<string>;
  recentIds: string[];
  loading: boolean;
  showChannelNumbers?: boolean;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
  onRefresh: () => void;
  onOpenAddModal: () => void;
}

const INITIAL_BATCH = 60;

export function ChannelSidebar({
  channels,
  activeChannelId,
  favoriteIds,
  recentIds,
  loading,
  showChannelNumbers = true,
  onSelectChannel,
  onToggleFavorite,
  onRefresh,
  onOpenAddModal,
}: ChannelSidebarProps) {
  const [search, setSearch] = useState('');
  const [railFilter, setRailFilter] = useState<RailFilter>('all');
  const [category, setCategory] = useState('all');
  const [country, setCountry] = useState('ALL');
  const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH);

  const categoryOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const ch of channels) {
      const existing = map.get(ch.categoryKey);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(ch.categoryKey, { label: ch.group, count: 1 });
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .map(([key, val]) => ({ key, ...val }));
  }, [channels]);

  const countryOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const ch of channels) {
      const existing = map.get(ch.countryCode);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(ch.countryCode, { label: ch.countryName, count: 1 });
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .map(([code, val]) => ({ code, ...val }));
  }, [channels]);

  const filtered = useMemo(() => {
    let list = channels;

    if (railFilter === 'favorites') {
      list = list.filter((ch) => favoriteIds.has(ch.id));
    } else if (railFilter === 'recent') {
      const byId = new Map(list.map((c) => [c.id, c]));
      list = recentIds.map((id) => byId.get(id)).filter((c): c is Channel => Boolean(c));
    } else if (railFilter === 'custom') {
      list = list.filter((ch) => ch.isCustom);
    }

    if (category !== 'all') {
      list = list.filter((ch) => ch.categoryKey === category);
    }

    if (country !== 'ALL') {
      list = list.filter((ch) => ch.countryCode === country);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (ch) =>
          ch.name.toLowerCase().includes(q) ||
          ch.group.toLowerCase().includes(q) ||
          ch.countryName.toLowerCase().includes(q)
      );
    }

    return list;
  }, [channels, railFilter, favoriteIds, recentIds, category, country, search]);

  useEffect(() => {
    setVisibleCount(INITIAL_BATCH);
  }, [search, railFilter, category, country]);

  const displayed = filtered.slice(0, visibleCount);
  const remaining = filtered.length - displayed.length;

  return (
    <aside className="brand-surface border border-white/[0.09] rounded-xl flex flex-col lg:h-[calc(100vh-112px)] lg:sticky lg:top-20 overflow-hidden">
      {/* Rail Header & Search */}
      <div className="p-4 border-b border-white/[0.07] space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display text-base font-bold text-white">قائمة القنوات</h2>
            <span className="font-mono-num text-xs text-white/55">
              {filtered.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="تحديث قائمة القنوات"
            aria-label="تحديث قائمة القنوات"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-white/45 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن قناة أو دولة..."
            className="w-full pr-9 pl-8 py-2 text-sm bg-black/40 text-white placeholder-white/40 border border-white/[0.08] rounded-lg focus:outline-none focus:border-white/30"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="مسح البحث"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Segmented filter tabs */}
        <div className="grid grid-cols-4 gap-1 p-1 bg-black/40 rounded-lg border border-white/[0.06]">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'favorites', label: 'المفضلة' },
              { id: 'recent', label: 'مؤخراً' },
              { id: 'custom', label: 'قوائمي' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRailFilter(t.id)}
              className={`py-1.5 px-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                railFilter === t.id
                  ? 'brand-bg text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Category & Country dropdowns */}
        <div className="grid grid-cols-2 gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="تصفية حسب التصنيف"
            className="w-full px-2.5 py-1.5 text-xs bg-[#080405] text-white/85 border border-white/[0.08] rounded-lg focus:outline-none focus:border-[#EF4444]/50 cursor-pointer"
          >
            <option value="all">كل التصنيفات</option>
            {categoryOptions.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label} ({c.count})
              </option>
            ))}
          </select>

          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            aria-label="تصفية حسب الدولة"
            className="w-full px-2.5 py-1.5 text-xs bg-[#080405] text-white/85 border border-white/[0.08] rounded-lg focus:outline-none focus:border-[#EF4444]/50 cursor-pointer"
          >
            <option value="ALL">كل الدول</option>
            {countryOptions.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label} ({c.count})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Scrollable channel list */}
      <div className="flex-1 overflow-y-auto custom-scroll p-2 space-y-1 max-h-[420px] lg:max-h-none">
        {loading && channels.length === 0 ? (
          <div className="space-y-1.5 p-1">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 p-2.5 rounded-lg bg-white/[0.03] animate-pulse"
              >
                <div className="w-9 h-9 rounded-md bg-white/[0.06] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 bg-white/[0.07] rounded" />
                  <div className="h-2.5 w-1/2 bg-white/[0.04] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : displayed.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <p className="text-sm font-medium text-white/85 mb-1">
              لا توجد قنوات مطابقة
            </p>
            <p className="text-xs text-white/55 mb-4">
              {railFilter === 'favorites'
                ? 'اضغط على أيقونة النجمة لإضافة القنوات إلى مفضلتك.'
                : railFilter === 'custom'
                  ? 'يمكنك استيراد قائمة M3U أو إضافة قناة جديدة.'
                  : railFilter === 'recent'
                    ? 'ستظهر هنا القنوات التي تشاهدها تلقائياً.'
                    : 'جرّب تغيير كلمة البحث أو الفلاتر.'}
            </p>
            {railFilter === 'custom' && (
              <button
                type="button"
                onClick={onOpenAddModal}
                className="px-4 py-2 text-xs font-medium bg-[#C61A1E] text-white rounded-lg hover:bg-[#E02428] transition-colors cursor-pointer"
              >
                إضافة قائمة
              </button>
            )}
          </div>
        ) : (
          <>
            {displayed.map((channel, idx) => {
              const isActive = channel.id === activeChannelId;
              const isFav = favoriteIds.has(channel.id);

              return (
                <div
                  key={channel.id}
                  onClick={() => onSelectChannel(channel)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectChannel(channel);
                    }
                  }}
                  className={`group flex items-center gap-3 px-2.5 py-2 rounded-lg transition-colors cursor-pointer border ${
                    isActive
                      ? 'bg-[#5A0C10]/70 border-[#EF4444]/45'
                      : 'border-transparent hover:bg-white/[0.04]'
                  }`}
                >
                  {showChannelNumbers && (
                    <span
                      className={`font-mono-num text-[11px] w-6 text-center shrink-0 ${
                        isActive ? 'text-[#FCA5A5] font-semibold' : 'text-white/40'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  )}

                  <ChannelAvatar name={channel.name} logo={channel.logo} size="sm" />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-sm font-medium truncate ${
                          isActive ? 'text-white' : 'text-[#E3E7ED] group-hover:text-white'
                        }`}
                      >
                        {channel.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#8A94A3] truncate">
                      <span>{channel.group}</span>
                      <span aria-hidden="true">·</span>
                      <span>{channel.countryName}</span>
                      {channel.quality && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{channel.quality}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(channel.id);
                    }}
                    aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                    className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      isFav
                        ? 'text-[#F59E0B] hover:bg-white/[0.08]'
                        : 'text-[#6B7686] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                  </button>
                </div>
              );
            })}

            {remaining > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + 80)}
                className="w-full py-2.5 mt-1 text-xs font-medium text-[#B4BCC8] hover:text-white bg-white/[0.03] hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
              >
                عرض المزيد ({remaining} قناة متبقية)
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

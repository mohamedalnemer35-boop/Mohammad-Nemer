import { Play, Star, Trash2 } from 'lucide-react';
import type { Channel } from '../types';
import { ChannelAvatar } from './ChannelAvatar';

interface ChannelGridProps {
  channels: Channel[];
  activeChannelId: string | null;
  favoriteIds: Set<string>;
  emptyTitle: string;
  emptyDescription: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
  onDeleteCustom?: (channelId: string) => void;
  limit?: number;
}

export function ChannelGrid({
  channels,
  activeChannelId,
  favoriteIds,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  onSelectChannel,
  onToggleFavorite,
  onDeleteCustom,
  limit,
}: ChannelGridProps) {
  const items = limit ? channels.slice(0, limit) : channels;

  if (items.length === 0) {
    return (
      <div className="py-16 px-6 text-center brand-surface border border-white/[0.09] rounded-xl">
        <h3 className="font-display text-lg font-bold text-white mb-2">
          {emptyTitle}
        </h3>
        <p className="text-sm text-white/60 max-w-md mx-auto mb-5 leading-relaxed">
          {emptyDescription}
        </p>
        {emptyActionLabel && onEmptyAction && (
          <button
            type="button"
            onClick={onEmptyAction}
            className="px-5 py-2.5 text-sm font-medium brand-bg text-white rounded-lg transition-colors cursor-pointer"
          >
            {emptyActionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
      {items.map((channel) => {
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
            className={`group relative flex items-center gap-3.5 p-3.5 rounded-xl border transition-colors cursor-pointer ${
              isActive
                ? 'bg-white/[0.09] border-white/40'
                : 'brand-surface border-white/[0.08] hover:bg-white/[0.06] hover:border-white/20'
            }`}
          >
            <ChannelAvatar name={channel.name} logo={channel.logo} size="md" />

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white truncate">
                  {channel.name}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-white/55 mt-0.5 truncate">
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
              {isActive && (
                <div className="flex items-center gap-1 text-[11px] font-medium text-[#FCA5A5] mt-1">
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>قيد التشغيل</span>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(channel.id);
                }}
                aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  isFav
                    ? 'text-[#F59E0B] hover:bg-white/[0.08]'
                    : 'text-[#6B7686] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Star className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
              </button>
              {onDeleteCustom && channel.isCustom && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCustom(channel.id);
                  }}
                  aria-label="حذف القناة"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7686] hover:text-[#F87171] hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

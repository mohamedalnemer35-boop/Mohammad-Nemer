import { useEffect, useState } from 'react';

interface ChannelAvatarProps {
  name: string;
  logo?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const FALLBACK_BG = [
  'bg-[#1C222D] text-[#D7DFEA]',
  'bg-[#221D24] text-[#E6D6EA]',
  'bg-[#1B2422] text-[#CFE4DE]',
  'bg-[#26211B] text-[#EBDCC8]',
  'bg-[#231D1E] text-[#ECD2D4]',
  'bg-[#1D202A] text-[#D5DCF0]',
];

function getInitials(name: string): string {
  const cleaned = name.replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  if (!cleaned) return 'TV';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getToneIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash % FALLBACK_BG.length;
}

export function ChannelAvatar({
  name,
  logo,
  size = 'md',
  className = '',
}: ChannelAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logo]);

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 text-xs rounded-md'
      : size === 'lg'
        ? 'w-14 h-14 text-base rounded-lg'
        : 'w-11 h-11 text-sm rounded-lg';

  if (!logo || failed) {
    const tone = FALLBACK_BG[getToneIndex(name)];
    return (
      <div
        className={`${sizeClass} ${tone} shrink-0 flex items-center justify-center font-display font-bold select-none border border-white/[0.06] ${className}`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center overflow-hidden bg-[#181C24] border border-white/[0.07] p-1 ${className}`}
    >
      <img
        src={logo}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
      />
    </div>
  );
}

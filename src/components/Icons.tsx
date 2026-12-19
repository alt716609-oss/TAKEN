import React, { useEffect, useState } from 'react';
import type { PetItem } from '../types';

export function GemIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M6.2 4.5H17.8L22 9.5L12 20.5L2 9.5L6.2 4.5Z" fill="#27d1f5" />
      <path d="M6.2 4.5H17.8L15.4 9.5H8.6L6.2 4.5Z" fill="#7ce8ff" />
      <path d="M8.6 9.5H15.4L12 20.5L8.6 9.5Z" fill="#0ea5e9" />
      <path d="M2 9.5H8.6L12 20.5L2 9.5Z" fill="#0284c7" />
      <path d="M15.4 9.5H22L12 20.5L15.4 9.5Z" fill="#38bdf8" />
    </svg>
  );
}

export function PS99FlipLogo() {
  return (
    <span className="inline-flex items-center gap-2 select-none whitespace-nowrap shrink-0">
      <span className="relative w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-rose-700 border border-rose-300/40 shadow-md shadow-rose-950/60 flex items-center justify-center">
        <span className="font-display text-sm font-black tracking-tight text-white leading-none">
          99
        </span>
      </span>
      <span className="font-display text-lg sm:text-[19px] font-extrabold tracking-tight leading-none text-white">
        99<span className="text-rose-400">flip</span>
      </span>
    </span>
  );
}

function getInitials(name: string): string {
  const clean = (name || 'P').replace(/^@+/, '').trim();
  return clean.slice(0, 2).toUpperCase() || 'P';
}

const AVATAR_GRADIENTS = [
  'from-rose-500 to-red-700',
  'from-emerald-500 to-teal-700',
  'from-sky-500 to-blue-700',
  'from-amber-400 to-orange-600',
  'from-purple-500 to-indigo-700',
  'from-cyan-400 to-teal-600',
];

function pickAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

export function AvatarImage({
  src,
  username,
  sizeClass = 'w-10 h-10',
  className = '',
}: {
  src?: string | null;
  username: string;
  sizeClass?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImg = Boolean(src && src.trim().length > 0 && !failed);
  const gradient = pickAvatarGradient(username || '99flip');

  return (
    <div
      className={`${sizeClass} ${className} rounded-xl overflow-hidden border border-[#24343c] bg-[#0f1619] shrink-0 flex items-center justify-center`}
    >
      {showImg ? (
        <img
          src={src || undefined}
          alt={username}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${gradient} flex items-center justify-center text-xs font-extrabold text-white select-none`}
        >
          {getInitials(username)}
        </div>
      )}
    </div>
  );
}

const RARITY_BORDER: Record<string, string> = {
  Gargantuan: 'border-rose-400/60 bg-rose-500/12',
  Titanic: 'border-sky-400/60 bg-sky-500/12',
  Huge: 'border-amber-400/60 bg-amber-500/12',
  Exclusive: 'border-purple-400/60 bg-purple-500/12',
};

export function PetThumbnail({
  pet,
  sizeClass = 'w-10 h-10',
  className = '',
}: {
  pet: PetItem;
  sizeClass?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [pet?.imageUrl]);

  const borderCls = RARITY_BORDER[pet.rarity] || 'border-[#24343c] bg-[#131c20]';
  const hasImg = Boolean(pet.imageUrl && pet.imageUrl.trim().length > 0 && !failed);

  return (
    <div
      title={`${pet.name} (${pet.rarity})`}
      className={`${sizeClass} ${className} rounded-xl border ${borderCls} overflow-hidden shrink-0 flex items-center justify-center p-1`}
    >
      {hasImg ? (
        <img
          src={pet.imageUrl}
          alt={pet.name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain"
        />
      ) : (
        <span className="text-[10px] font-extrabold text-slate-200 leading-none select-none">
          {getInitials(pet.name)}
        </span>
      )}
    </div>
  );
}

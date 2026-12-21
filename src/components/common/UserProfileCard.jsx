import React, { useState } from 'react';
import { MapPin, Medal } from 'lucide-react';
import CountryFlagBadge from './CountryFlagBadge';

/**
 * Military rank name for a military rank level, for example 73 -> "Lt. Colonel".
 */
export function militaryRankName(level) {
  if (!level || level < 1) return '—';
  if (level === 117) return 'Commander';
  if (level === 118) return 'High Commander';
  if (level === 119) return 'Chief Commander';
  if (level === 120) return 'Supreme Commander';
  const tiers = [
    [1, 'Initiate'], [5, 'Trainee'], [9, 'Recruit'], [13, 'Cadet'], [17, 'Private'],
    [21, 'Trooper'], [25, 'Specialist'], [29, 'Corporal'], [33, 'Sergeant'], [37, 'Vanguard'],
    [41, 'Operative'], [45, 'Petty Officer'], [49, 'Chief'], [53, 'Warrant Officer'], [57, 'Ensign'],
    [61, 'Lieutenant'], [65, 'Captain'], [69, 'Major'], [73, 'Lt. Colonel'], [77, 'Colonel'],
    [81, 'Brigadier'], [85, 'Commodore'], [89, 'Marshal'], [93, 'Rear Admiral'], [97, 'Vice Admiral'],
    [101, 'Admiral'], [105, 'Lt. General'], [111, 'General']
  ];
  let base = 1;
  let name = 'Initiate';
  for (const [lvl, n] of tiers) {
    if (level >= lvl) { base = lvl; name = n; } else break;
  }
  const offset = level - base;
  const maxStars = (name === 'Lt. General' || name === 'General') ? 5 : 3;
  if (offset <= 0 || offset > maxStars) return name;
  return `${offset}\u2605 ${name}`;
}

function CardAvatar({ avatar, name }) {
  const [failed, setFailed] = useState(false);
  const initial = name ? name.charAt(0).toUpperCase() : 'U';
  return (
    <div className="w-24 h-28 mx-auto rounded-xl overflow-hidden p-0.5 border border-[#8a6316]/60 shadow-md mt-0.5 bg-gradient-to-b from-[#fceda2] to-[#875c12] relative">
      {avatar && !failed ? (
        <img
          src={avatar}
          alt={name || 'Citizen'}
          className="w-full h-full object-cover rounded-[8px]"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="w-full h-full bg-slate-900 text-amber-300 font-extrabold text-3xl flex items-center justify-center rounded-[8px]">
          {initial}
        </div>
      )}
    </div>
  );
}

/**
 * Gold user profile card. Used on the companies page and inside the user
 * profile popup. It grows with its content and keeps clear spacing between
 * rows.
 */
export default function UserProfileCard({
  avatar,
  name,
  level,
  countryFlag,
  countryName,
  countryCode,
  currentLocation,
  militaryRank = 0,
  extraRows = [],
  className = '',
  onClick
}) {
  const rankValue = Number(militaryRank) || 0;
  const rankName = militaryRankName(rankValue);

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(e); } : undefined}
      className={`rounded-2xl p-3 sm:p-3.5 border-2 border-[#fced9a] ring-1 ring-[#875c12]/40 select-none transition-all duration-300 flex flex-col justify-between gap-1.5 shadow-[0_12px_30px_rgba(0,0,0,0.12)] w-full ${className}`}
      style={{
        background: 'linear-gradient(160deg, #f7e7a3 0%, #ecd077 18%, #dbb048 42%, #c9992c 68%, #b3801a 88%, #9c6c10 100%)'
      }}
    >
      {/* 1. Image */}
      <CardAvatar avatar={avatar} name={name} />

      {/* 2. Name */}
      <div className="py-1.5 px-2.5 rounded-md bg-white/40 border border-[#8a6316]/30 text-center shadow-inner min-w-0">
        <span className="text-xs font-black uppercase text-[#241703] truncate block font-sans tracking-wide">
          {name || 'Citizen'}
        </span>
      </div>

      {/* 3. Level */}
      <div className="flex items-center justify-center gap-1 py-1 px-2 bg-black/15 rounded-md border border-[#8a6316]/30 text-center mx-auto w-full max-w-[160px] shadow-xs font-mono">
        <span className="text-[10px] font-extrabold text-[#241703] tracking-wider uppercase">
          Level {level || 1}
        </span>
      </div>

      {/* 4. Country */}
      <CountryFlagBadge
        countryCode={countryCode}
        countryFlag={countryFlag}
        countryName={countryName}
        className="mx-auto w-full"
      />

      {/* 5. Current Location */}
      <div className="flex items-center justify-center gap-1.5 py-1 px-2.5 bg-black/10 rounded-md border border-[#8a6316]/20 font-sans text-[10px] text-[#3a2503] font-bold min-w-0">
        <MapPin className="w-3.5 h-3.5 text-[#8B0000] shrink-0" />
        <span className="truncate">{currentLocation || 'Unknown location'}</span>
      </div>

      {/* 6. Military name and rank */}
      <div className="flex items-center justify-center gap-1.5 py-1 px-2.5 bg-black/15 rounded-md border border-[#8a6316]/30 w-full min-w-0">
        <Medal className="w-3.5 h-3.5 text-[#3a2503] shrink-0" />
        <span className="text-[10px] font-extrabold text-[#241703] tracking-wider uppercase font-mono truncate">
          {rankName}, LV {rankValue}
        </span>
      </div>

      {/* Context details, for example a management level */}
      {extraRows.length > 0 ? (
        <div className="flex flex-col gap-1">
          {extraRows.map((row, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-2 py-1 px-2.5 bg-black/10 rounded-md border border-[#8a6316]/20 font-mono text-[10px] text-[#3a2503]"
            >
              <span className="font-sans font-bold uppercase tracking-wide truncate">{row.label}</span>
              <strong className="font-black shrink-0">{row.value}</strong>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

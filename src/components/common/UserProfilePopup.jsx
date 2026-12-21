import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, ExternalLink } from 'lucide-react';
import UserProfileCard from './UserProfileCard';
import { api } from '../../services/wareraApi';
import { resolveCountry, getCountryFlag, getCountryName } from '../../data/wareraCountries';
import { closeUserProfile, useUserProfile } from '../../services/userProfileStore';

const HEX_ID = /^[a-f\d]{24}$/i;

function formatRegion(region) {
  if (!region) return null;
  const name = region.name || '';
  const code = region.countryCode ? String(region.countryCode).toUpperCase() : '';
  if (!name) return null;
  return `${name}${code ? ` (${code})` : ''}`;
}

async function resolveProfile(payload) {
  const initial = payload.user || {};
  let user = { ...initial };
  const userId = payload.userId || initial._id || initial.id || null;

  // Read the full profile when the card fields are not known yet.
  if (userId) {
    const missingCore = !user.leveling || user.militaryRank === undefined || !user.country || !user.location;
    if (missingCore) {
      const full = await api.getUserById(userId).catch(() => null);
      const lite = full ? null : await api.getUserLite(userId).catch(() => null);
      if (full || lite) user = { ...user, ...(full || lite) };
    }
  }

  // Country
  let countryCode = user.countryCode || user.countryData?.code || null;
  let countryName = user.countryName || user.countryData?.name || null;
  if (typeof countryCode === 'string') countryCode = countryCode.toUpperCase();
  if ((!countryCode || !countryName) && user.country) {
    if (typeof user.country === 'string' && HEX_ID.test(user.country)) {
      const c = await api.getCountryById(user.country).catch(() => null);
      if (c) {
        countryCode = c.code ? c.code.toUpperCase() : countryCode;
        countryName = c.name || countryName;
      }
    } else {
      const parsed = resolveCountry(user.country);
      countryCode = countryCode || parsed?.code || null;
      countryName = countryName || parsed?.name || null;
    }
  }
  const resolvedCountry = resolveCountry(countryCode || countryName || user.country);
  countryCode = countryCode || resolvedCountry?.code || null;
  countryName = countryName || resolvedCountry?.name || (countryCode ? getCountryName(countryCode) : null) || countryCode;

  // Current location. While travel is off in the game, `user.location` is
  // frozen at the last place visited, so show the home region instead.
  const movementEnabled = await api.isMovementEnabled();
  let currentLocation = null;
  if (movementEnabled) {
    currentLocation = formatRegion({
      name: user.currentLocationName,
      countryCode: user.currentCountryCode
    });
    if (!currentLocation && user.location) {
      if (typeof user.location === 'string' && HEX_ID.test(user.location)) {
        const r = await api.getRegionById(user.location).catch(() => null);
        currentLocation = formatRegion(r);
      } else if (typeof user.location === 'string') {
        currentLocation = user.location;
      }
    }
    if (!currentLocation && user.currentLocationData) {
      currentLocation = formatRegion(user.currentLocationData);
    }
  }
  if (!currentLocation) {
    currentLocation = formatRegion({
      name: user.homeRegionName,
      countryCode: user.homeCountryCode
    });
  }
  if (!currentLocation && user.region) {
    if (typeof user.region === 'string' && HEX_ID.test(user.region)) {
      const r = await api.getRegionById(user.region).catch(() => null);
      currentLocation = formatRegion(r);
    } else if (typeof user.region === 'string') {
      currentLocation = user.region;
    }
  }
  if (!currentLocation) currentLocation = countryName || 'Unknown location';

  const level = user.leveling?.level ?? user.level ?? null;
  const rawRank = user.militaryRank;
  const militaryRank = typeof rawRank === 'number'
    ? rawRank
    : (rawRank !== undefined && rawRank !== null && Number.isFinite(Number(rawRank)) ? Number(rawRank) : 0);

  return {
    avatar: user.avatarUrl || user.profilePicture || payload.avatar || null,
    name: user.username || user.name || payload.name || 'Citizen',
    level,
    countryFlag: getCountryFlag(countryCode),
    countryName: countryName || 'Global',
    countryCode,
    currentLocation,
    militaryRank
  };
}

export default function UserProfilePopupHost({ onLoadProfile, currentUserId }) {
  const profile = useUserProfile();
  const [card, setCard] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!profile) {
      setCard(null);
      setLoading(false);
      return undefined;
    }
    let live = true;
    setCard(null);
    setLoading(true);
    resolveProfile(profile)
      .then((res) => {
        if (!live) return;
        setCard(res);
        setLoading(false);
      })
      .catch(() => {
        if (!live) return;
        setCard(null);
        setLoading(false);
      });
    return () => { live = false; };
  }, [profile]);

  useEffect(() => {
    if (!profile) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') closeUserProfile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [profile]);

  if (!profile) return null;

  const userId = profile.userId || profile.user?._id || profile.user?.id || null;
  const isSelf = Boolean(currentUserId && userId && currentUserId === userId);
  const showLoad = !profile.hideLoadProfile && Boolean(userId) && Boolean(onLoadProfile) && !isSelf;

  const extraRows = [];
  if (profile.managementLevel !== undefined && profile.managementLevel !== null && Number(profile.managementLevel) > 0) {
    extraRows.push({ label: 'Management Level', value: `Lv ${profile.managementLevel}` });
  }
  if (Array.isArray(profile.extraRows)) extraRows.push(...profile.extraRows);

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-6 bg-slate-950/55 backdrop-blur-xs"
      onClick={closeUserProfile}
    >
      <div
        className="relative w-[min(92vw,320px)] max-h-[88vh] overflow-y-auto rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-2xl p-3 sm:p-4 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeUserProfile}
          className="absolute right-2 top-2 z-20 w-7 h-7 rounded-full bg-white/90 border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-white flex items-center justify-center shadow-xs"
          aria-label="Close profile"
        >
          <X className="w-4 h-4" />
        </button>

        {loading && !card ? (
          <div className="w-full p-5 flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            </div>
            <p className="text-xs font-mono text-slate-500">Loading profile…</p>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full w-1/2 rounded-full bg-amber-500 animate-pulse" />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <UserProfileCard
              avatar={card?.avatar}
              name={card?.name || 'Citizen'}
              level={card?.level}
              countryFlag={card?.countryFlag}
              countryName={card?.countryName}
              countryCode={card?.countryCode}
              currentLocation={card?.currentLocation}
              militaryRank={card?.militaryRank}
              extraRows={extraRows}
              className="w-full"
            />
            {showLoad ? (
              <button
                type="button"
                onClick={() => {
                  const targetId = userId;
                  closeUserProfile();
                  onLoadProfile?.(targetId);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Load profile
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

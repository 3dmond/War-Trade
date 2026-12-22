import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { getCountryFlag, resolveCountry } from '../../data/wareraCountries';
import { loadPlayerDossier, playerName, searchCitizens, skillLevel, summarizePlayer } from '../../services/playerCompare';
import { trackLoading } from '../../services/loadingStore';
import { openUserProfile } from '../../services/userProfileStore';
import { useTheme } from '../../context/ThemeContext';

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function money(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  return `${sign}${Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function pp(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function pct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${value.toFixed(1)}%`;
}

function big(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function skillText(skills, key) {
  const sk = skills?.[key] || {};
  const level = typeof sk.level === 'number' ? sk.level : 0;
  const value = typeof sk.value === 'number' ? sk.value : 0;
  const total = typeof sk.total === 'number' ? sk.total : 0;
  const tot = total > 0 ? total : value;
  // Show only the total for this level, for example "Lv 10 (200)".
  return `Lv ${level} (${big(tot)})`;
}

function playerCountry(user) {
  if (!user) return { flag: '', name: '—' };
  const resolved = user.countryData || resolveCountry(user.country);
  const code = user.countryCode || resolved?.code || resolved?.countryCode;
  const name = user.countryName || resolved?.name || 'Unknown';
  return { flag: getCountryFlag(code), name };
}

function PlayerCard({ dossier, loading, label, onRemove }) {
  const user = dossier?.user;
  const country = playerCountry(user);
  return (
    <div className="border border-slate-200 rounded-xl p-3 bg-white flex items-center gap-2.5 min-w-0">
      <button
        type="button"
        disabled={!user || loading}
        onClick={() => user && openUserProfile({ userId: user._id || user.id, user })}
        title={user ? `View ${playerName(user)}'s profile` : ''}
        className={`w-10 h-10 rounded-full overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center ${user && !loading ? 'cursor-pointer hover:ring-2 hover:ring-amber-300' : ''}`}
      >
        {user?.avatarUrl ? (
          <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <UserRound className="w-5 h-5 text-slate-400" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</div>
        {loading ? (
          <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
            <Loader2 className="w-3 h-3 animate-spin" /> Loading…
          </div>
        ) : (
          <>
            <div className="text-sm font-black text-slate-900 truncate">
              {user ? (
                <button
                  type="button"
                  onClick={() => openUserProfile({ userId: user._id || user.id, user })}
                  className="text-left max-w-full truncate hover:text-amber-700 hover:underline underline-offset-2"
                >
                  {playerName(user)}
                </button>
              ) : 'No player yet'}
            </div>
            <div className="text-[10px] text-slate-500 font-mono truncate">
              {user ? `${country.flag} ${country.name} · Lv. ${user.leveling?.level ?? '?'}` : 'Search a name below'}
            </div>
          </>
        )}
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          title="Remove this player"
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function PlayerSearch({ label, busy, error, onPick }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setResults([]);
      return undefined;
    }
    let live = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        await trackLoading('Searching players…', async () => {
          const list = await searchCitizens(text);
          if (live) setResults(list);
        });
      } finally {
        if (live) setSearching(false);
      }
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="border border-slate-200 rounded-xl p-3 bg-white">
      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1.5">{label}</div>
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search any player by name…"
          disabled={busy}
          className="w-full pl-7 pr-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-200 disabled:opacity-60"
        />
        {searching && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 absolute right-2.5 top-2" />}
      </div>
      {error && <div className="mt-1.5 text-[11px] text-rose-600">{error}</div>}
      {results.length > 0 && (
        <div className="mt-1.5 border border-slate-100 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
          {results.map((user) => {
            const country = playerCountry(user);
            return (
              <button
                key={user._id}
                type="button"
                onClick={() => {
                  setResults([]);
                  setQuery('');
                  onPick(user._id);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:bg-amber-50"
              >
                <div className="w-6 h-6 rounded-full overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <UserRound className="w-3 h-3 text-slate-400" />
                  )}
                </div>
                <span className="text-xs font-bold text-slate-800 truncate">{user.username}</span>
                <span className="text-[10px] text-slate-500 font-mono truncate ml-auto">
                  {country.flag} {country.name} · Lv. {user.leveling?.level ?? '?'}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {!searching && query.trim().length >= 2 && results.length === 0 && (
        <div className="mt-1.5 text-[10px] text-slate-400">No player found. Check the name.</div>
      )}
    </div>
  );
}

const SECTION_STYLES = {
  Profile: { row: '#dbeafe', head: 'text-blue-800', best: '#93c5fd' },
  War: { row: '#fee2e2', head: 'text-red-800', best: '#fca5a5' },
  Skills: { row: '#dcfce7', head: 'text-green-800', best: '#86efac' },
  'Wealth (BTC)': { row: '#fef3c7', head: 'text-amber-800', best: '#fcd34d' },
  Portfolio: { row: '#e5e7eb', head: 'text-slate-800', best: '#9ca3af' }
};

const SECTION_STYLES_DARK = {
  Profile: { row: '#121f35', head: 'text-blue-300', best: '#1e3a66' },
  War: { row: '#29151e', head: 'text-rose-300', best: '#4c2032' },
  Skills: { row: '#112520', head: 'text-emerald-300', best: '#1a4236' },
  'Wealth (BTC)': { row: '#261e11', head: 'text-amber-300', best: '#483619' },
  Portfolio: { row: '#181f2e', head: 'text-slate-300', best: '#293652' }
};

const ROWS = [
  { section: 'Profile' },
  { label: 'Level', get: (s) => s.user?.leveling?.level, best: true },
  { label: 'Prestige', get: (s) => s.user?.leveling?.prestigeLevel, best: true },
  { label: 'Skill points spent', get: (s) => s.user?.leveling?.spentSkillPoints },
  { label: 'Total skill points', get: (s) => s.user?.leveling?.totalSkillPoints },

  { section: 'War' },
  { label: 'Military rank', get: (s) => s.user?.militaryRank, best: true },
  { label: 'War damage', get: (s) => s.user?.stats?.damagesCount, format: big, best: true },
  { label: 'War damage rank', text: (s) => (s.user?.rankings?.userDamages ? `#${s.user.rankings.userDamages.rank} (${s.user.rankings.userDamages.tier})` : '—') },

  { section: 'Skills' },
  { label: 'Energy', get: (s) => skillLevel(s.skills, 'energy'), text: (s) => skillText(s.skills, 'energy'), best: true },
  { label: 'Stamina', get: (s) => skillLevel(s.skills, 'stamina'), text: (s) => skillText(s.skills, 'stamina'), best: true },
  { label: 'Health', get: (s) => skillLevel(s.skills, 'health'), text: (s) => skillText(s.skills, 'health'), best: true },
  { label: 'Hunger', get: (s) => skillLevel(s.skills, 'hunger'), text: (s) => skillText(s.skills, 'hunger'), best: true },
  { label: 'Attack', get: (s) => skillLevel(s.skills, 'attack'), text: (s) => skillText(s.skills, 'attack'), best: true },
  { label: 'Companies', get: (s) => skillLevel(s.skills, 'companies'), text: (s) => skillText(s.skills, 'companies'), best: true },
  { label: 'Production', get: (s) => skillLevel(s.skills, 'production'), text: (s) => skillText(s.skills, 'production'), best: true },
  { label: 'Critical chance', get: (s) => skillLevel(s.skills, 'criticalChance'), text: (s) => skillText(s.skills, 'criticalChance'), best: true },
  { label: 'Critical damage', get: (s) => skillLevel(s.skills, 'criticalDamages'), text: (s) => skillText(s.skills, 'criticalDamages'), best: true },
  { label: 'Armor', get: (s) => skillLevel(s.skills, 'armor'), text: (s) => skillText(s.skills, 'armor'), best: true },
  { label: 'Precision', get: (s) => skillLevel(s.skills, 'precision'), text: (s) => skillText(s.skills, 'precision'), best: true },
  { label: 'Dodge', get: (s) => skillLevel(s.skills, 'dodge'), text: (s) => skillText(s.skills, 'dodge'), best: true },
  { label: 'Loot chance', get: (s) => skillLevel(s.skills, 'lootChance'), text: (s) => skillText(s.skills, 'lootChance'), best: true },
  { label: 'Management', get: (s) => skillLevel(s.skills, 'management'), text: (s) => skillText(s.skills, 'management'), best: true },

  { section: 'Wealth (BTC)' },
  { label: 'Total wealth', get: (s) => s.wealth.total, format: money, best: true },
  { label: 'Money', get: (s) => s.wealth.money, format: money, best: true },
  { label: 'Companies', get: (s) => s.wealth.companies, format: money, best: true },
  { label: 'Items', get: (s) => s.wealth.items, format: money, best: true },
  { label: 'Equipment', get: (s) => s.wealth.equipments, format: money, best: true },
  { label: 'Weapons', get: (s) => s.wealth.weapons, format: money, best: true },

  { section: 'Portfolio' },
  { label: 'Companies owned', get: (s) => s.companyCount },
  { label: 'Workers', get: (s) => s.workerCount, best: true },
  { label: 'Production / day', get: (s) => s.dailyPp, format: pp, best: true },
  { label: 'Output value / day', get: (s) => s.dailyValue, format: money, best: true },
  { label: 'Wages / day', get: (s) => s.dailyWage, format: money },
  { label: 'Net profit / day', get: (s) => s.dailyProfit, format: money, best: true },
  { label: 'Profit margin', get: (s) => (s.dailyValue > 0 ? (s.dailyProfit / s.dailyValue) * 100 : null), format: pct },
  { label: 'Best company', text: (s) => (s.bestCompany ? s.bestCompany.name : '—') },
  { label: 'Best company profit / day', get: (s) => s.bestCompany?.dailyProfit, format: money, best: true }
];

export default function PortfolioCompare({ currentUser, currentDossier, ppMoney = {} }) {
  const { isDark } = useTheme();
  const sectionStyles = isDark ? SECTION_STYLES_DARK : SECTION_STYLES;
  const [selfDossier, setSelfDossier] = useState(currentDossier || (currentUser ? { user: currentUser } : null));
  useEffect(() => {
    setSelfDossier(currentDossier || (currentUser ? { user: currentUser } : null));
  }, [currentDossier, currentUser]);
  const [extras, setExtras] = useState([{ key: 'p2', dossier: null, loading: false, error: '' }]);

  const summaries = useMemo(() => {
    const self = selfDossier ? summarizePlayer(selfDossier, ppMoney) : null;
    return [self, ...extras.map((slot) => (slot.dossier ? summarizePlayer(slot.dossier, ppMoney) : null))];
  }, [selfDossier, extras, ppMoney]);

  const dossiers = [selfDossier, ...extras.map((slot) => slot.dossier)];

  function pick(key, userId) {
    setExtras((prev) => prev.map((slot) => (slot.key === key ? { ...slot, loading: true, error: '' } : slot)));
    trackLoading('Loading player…', async () => {
      let dossier = null;
      let error = '';
      try {
        dossier = await loadPlayerDossier(userId);
      } catch (err) {
        error = err.message || 'Could not load this player.';
      }
      setExtras((prev) => prev.map((slot) => {
        if (slot.key !== key) return slot;
        return error
          ? { ...slot, loading: false, error }
          : { ...slot, loading: false, dossier };
      }));
    });
  }

  // Remove the player and close the gap, so the row shrinks with the group.
  function clear(key) {
    setExtras((prev) => {
      const left = prev.filter((slot) => slot.key !== key);
      return left.length > 0 ? left : [{ key: 'p2', dossier: null, loading: false, error: '' }];
    });
  }

  // Up to four other players, so five in one view.
  const addSlot = () => {
    if (extras.length >= 4) return;
    setExtras((prev) => [...prev, { key: `p${Date.now().toString(36)}`, dossier: null, loading: false, error: '' }]);
  };

  const allFilled = extras.every((slot) => slot.dossier);
  const canAdd = extras.length < 4 && allFilled;
  const columns = 1 + extras.length;
  const gridClass = columns >= 5
    ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-5'
    : columns === 4
      ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';
  const bestByRow = ROWS.map((row) => {
    if (!row.get || !row.best) return null;
    const values = summaries.map((summary) => (summary ? row.get(summary) : null));
    const numbers = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
    if (numbers.length < 2) return null;
    const best = Math.max(...numbers);
    return values.map((value) => value === best);
  });

  return (
    <div className="space-y-3">
      <div className={`grid gap-3 ${gridClass}`}>
        <PlayerCard dossier={selfDossier} label="You" />
        {extras.map((slot, index) => (
          <div key={slot.key} className="space-y-2">
            {slot.dossier || slot.loading ? (
              <PlayerCard
                dossier={slot.dossier}
                loading={slot.loading}
                label={`Player ${index + 2}`}
                onRemove={slot.loading ? null : () => clear(slot.key)}
              />
            ) : (
              <PlayerSearch
                label={`Player ${index + 2}`}
                busy={slot.loading}
                error={slot.error}
                onPick={(userId) => pick(slot.key, userId)}
              />
            )}
          </div>
        ))}
      </div>

      {canAdd && (
        <button
          type="button"
          onClick={addSlot}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 text-[11px] font-bold text-slate-500 hover:border-amber-400 hover:text-amber-700"
        >
          <Plus className="w-3.5 h-3.5" /> Add a {['third', 'fourth', 'fifth'][extras.length - 1]} player
        </button>
      )}

      {summaries.filter(Boolean).length === 0 ? (
        <p className="text-xs text-slate-500">Connect a player, then search up to four more players to compare.</p>
      ) : (
        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white overflow-x-auto">
          <table className="compare-table w-full text-xs min-w-[560px]">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
              <tr>
                <th className="text-left px-3 py-2">Metric</th>
                {dossiers.map((dossier, index) => (
                  <th key={index} className="text-right px-3 py-2 whitespace-nowrap">
                    {dossier?.user ? (
                      <button
                        type="button"
                        onClick={() => openUserProfile({ userId: dossier.user._id || dossier.user.id, user: dossier.user })}
                        className="hover:text-amber-700 hover:underline underline-offset-2"
                      >
                        {playerName(dossier.user)}
                      </button>
                    ) : `Player ${index + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(() => {
                let currentSection = null;
                return ROWS.map((row, rowIndex) => {
                  if (row.section) {
                    currentSection = row.section;
                    const style = sectionStyles[currentSection] || {};
                    return (
                      <tr key={`section-${row.section}`} style={{ backgroundColor: style.row }}>
                        <td colSpan={columns + 1} className={`px-3 py-1.5 text-[10px] font-black uppercase tracking-wider ${style.head || 'text-slate-500'}`} style={{ backgroundColor: style.row }}>
                          {row.section}
                        </td>
                      </tr>
                    );
                  }
                  const style = sectionStyles[currentSection] || {};
                  return (
                    <tr key={`row-${rowIndex}`} className="border-t border-slate-200/40" style={{ backgroundColor: style.row }}>
                      <td className={`px-3 py-1.5 font-semibold ${isDark ? 'text-slate-200' : 'text-slate-600'}`} style={{ backgroundColor: style.row }}>{row.label}</td>
                      {summaries.map((summary, index) => {
                        const value = summary ? (row.text ? row.text(summary) : row.get(summary)) : null;
                        const isBest = Boolean(bestByRow[rowIndex]?.[index]);
                        const text = row.text
                          ? (value || '—')
                          : (row.format ? row.format(value) : (typeof value === 'number' ? value.toLocaleString() : '—'));
                        return (
                          <td
                            key={index}
                            className={`px-3 py-1.5 text-right font-mono ${
                              isBest
                                ? (isDark ? 'font-black text-white' : 'font-black text-slate-950')
                                : (isDark ? 'text-slate-200' : 'text-slate-800')
                            }`}
                            style={{ backgroundColor: isBest ? style.best : style.row }}
                          >
                            {text}
                          </td>
                        );
                      })}
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

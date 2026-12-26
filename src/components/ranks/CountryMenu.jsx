import { Check } from 'lucide-react';
import { sortCountriesSelectedFirst } from './countryToggle';

export default function CountryMenu({
  countrySearch,
  setCountrySearch,
  filteredCountryOptions,
  localSelectedIds,
  toggleCountry,
  getCountryFlag,
  multiSelect = true,
}) {
  const displayOptions = multiSelect
    ? sortCountriesSelectedFirst(filteredCountryOptions, localSelectedIds)
    : filteredCountryOptions;

  return (
    <div className="absolute left-0 mt-1 z-50 w-72 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
      <div className="p-2 border-b border-slate-100">
        <input
          type="search"
          value={countrySearch}
          onChange={(e) => setCountrySearch(e.target.value)}
          placeholder="Search countries…"
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-200 focus:bg-white"
        />
      </div>
      <div className="max-h-72 overflow-auto p-1">
        {displayOptions.length === 0 && (
          <div className="px-3 py-4 text-center text-xs text-slate-400">No country matches.</div>
        )}
        {displayOptions.map((c) => {
          const checked = localSelectedIds.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => toggleCountry(c.id)}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition ${checked ? 'bg-amber-50/70 text-slate-900 font-semibold' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              {multiSelect && (
                <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${checked ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-300 bg-white'}`}>
                  {checked && <Check className="w-3 h-3" />}
                </span>
              )}
              <span>{getCountryFlag(c.code)}</span>
              <span className="flex-1 truncate">{c.name}</span>
              {typeof c.population === 'number' && (
                <span className="text-[10px] font-mono text-slate-400">{c.population.toLocaleString()}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

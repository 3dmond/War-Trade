import React from 'react';
import {
  Building2,
  Users,
  User,
  Wallet,
  Zap,
  Coins,
  Search,
  Globe,
  RefreshCw
} from 'lucide-react';

const ICON_RULES = [
  { test: /compan/i, icon: Building2 },
  { test: /worker/i, icon: Users },
  { test: /search/i, icon: Search },
  { test: /production/i, icon: Zap },
  { test: /profit|money|cash|revenue/i, icon: Coins },
  { test: /portfolio/i, icon: Wallet },
  { test: /world|scan|global|region|countr/i, icon: Globe },
  { test: /refresh/i, icon: RefreshCw },
  { test: /player|profile|user/i, icon: User }
];

function inferIcon(label) {
  const text = String(label || '').toLowerCase();
  const rule = ICON_RULES.find((r) => r.test.test(text));
  return rule ? rule.icon : null;
}

/**
 * Loading animation used across the site. Shows an icon that matches the
 * process being run, instead of always showing the user's profile picture.
 */
export default function LoadingToast({ avatarUrl, username, label, detail = '', progress = null, icon = null }) {
  const hasProgress = typeof progress === 'number';
  const Icon = icon || inferIcon(label);
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,420px)] rounded-2xl border border-slate-200 bg-white shadow-2xl p-3">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
          {Icon ? (
            <Icon className="w-6 h-6 text-slate-700" />
          ) : avatarUrl ? (
            <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="text-slate-500 font-bold text-sm">
              {(username || '?').slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate">{label}</p>
          {detail ? <p className="text-[11px] text-slate-500 truncate">{detail}</p> : null}
          <div className="mt-1 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            {hasProgress ? (
              <div
                className="h-full bg-amber-500 transition-all"
                style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
              />
            ) : (
              <div className="h-full w-1/2 rounded-full bg-amber-500 animate-pulse" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
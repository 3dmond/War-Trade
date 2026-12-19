import React from 'react';

/**
 * Loading animation used across the site. It matches the user profile loading
 * toast: avatar, label and a progress bar.
 */
export default function LoadingToast({ avatarUrl, username, label, progress = null }) {
  const hasProgress = typeof progress === 'number';
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,420px)] rounded-2xl border border-slate-200 bg-white shadow-2xl p-3">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="text-slate-500 font-bold text-sm">
              {(username || '?').slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate">{label}</p>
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

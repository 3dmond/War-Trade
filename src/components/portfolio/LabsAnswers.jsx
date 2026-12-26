import React, { useMemo, useState } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import { buildLabsAnswers } from '../../data/labsAnswers';

function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function toolRarityColor(pct) {
  if (pct >= 46) return 'text-red-600';
  if (pct >= 31) return 'text-amber-600';
  if (pct >= 21) return 'text-purple-700';
  if (pct >= 13) return 'text-blue-600';
  if (pct >= 7) return 'text-emerald-600';
  return 'text-slate-500';
}

function formatMetricNum(value, mode) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0.0';
  const digits = mode === 'production' ? 1 : 2;
  return n.toFixed(digits);
}

function DetailRow({ detail }) {
  const m = detail.metric;
  const hasTool = typeof detail.bonus === 'number' && detail.verb;
  const deltaSign = m && m.delta >= 0 ? '+' : '';
  const deltaClass = m
    ? (m.delta < 0
        ? 'text-rose-600 font-bold'
        : (m.mode === 'production' ? 'text-blue-600 font-bold' : 'text-emerald-700 font-bold'))
    : '';

  return (
    <div className="w-full pl-4 pr-1 py-2.5">
      <span className="block text-xs font-bold text-slate-900">
        {detail.name}
        {detail.company ? <span className="ml-1.5 font-medium text-slate-400">{detail.company}</span> : null}
      </span>
      <span className="block text-xs font-semibold text-slate-700 leading-snug mt-0.5">
        {hasTool ? (
          <>
            {detail.verb}
            <span className={`font-mono font-bold ${toolRarityColor(detail.bonus)}`}>
              +{round1(detail.bonus)}%
            </span>
            {detail.pct !== null && detail.pct !== undefined ? (
              <span className="text-slate-400 font-mono"> ({detail.pct}%)</span>
            ) : null}
          </>
        ) : (
          detail.action
        )}
        {m ? (
          <span className="ml-1.5 font-mono">
            (<span className="text-slate-900">{formatMetricNum(m.current, m.mode)}</span>
            {' - '}
            <span className="text-orange-700 font-bold">{formatMetricNum(m.next, m.mode)}</span>
            {', '}
            <span className={deltaClass}>
              {deltaSign}{formatMetricNum(m.delta, m.mode)}
            </span>)
          </span>
        ) : null}
      </span>
    </div>
  );
}

const PAGE_SIZE = 5;

export default function LabsAnswers({ rows = [], companies = [] }) {
  const companyById = useMemo(() => {
    const map = new Map();
    (companies || []).forEach((c) => map.set(c.id || c._id, c));
    return map;
  }, [companies]);

  const data = useMemo(() => buildLabsAnswers(rows, companyById), [rows, companyById]);
  const { answers } = data;
  // All answers start closed. Leaving the Lab unmounts this view, so the
  // next visit starts with every answer closed again.
  const [openId, setOpenId] = useState(null);
  const [allocModeById, setAllocModeById] = useState({});
  const [visibleCountById, setVisibleCountById] = useState({});
  const toggle = (id) => setOpenId(openId === id ? null : id);

  const switchAllocMode = (id, mode) => {
    setAllocModeById((prev) => ({ ...prev, [id]: mode }));
    setVisibleCountById((prev) => ({ ...prev, [id]: PAGE_SIZE }));
  };

  if (rows.length === 0) {
    return (
      <div className="py-10 text-center">
        <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
        <p className="text-sm font-bold text-slate-700">No workers yet</p>
        <p className="text-xs text-slate-400 mt-1">Sync a profile with workers to see answers.</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl">
      {answers.map((a) => {
        const isOpen = openId === a.id;
        const rowMode = allocModeById[a.id] || 'profit';
        const active = a.modes ? (a.modes[rowMode] || a.modes.profit) : a;
        const visibleCount = visibleCountById[a.id] ?? PAGE_SIZE;
        const shownDetails = active.details.slice(0, visibleCount);
        const remaining = active.details.length - shownDetails.length;
        const passiveNotes = active.passiveNotes || a.passiveNotes || [];

        return (
          <div key={a.id} className="border-b border-slate-100">
            <button
              type="button"
              onClick={() => toggle(a.id)}
              aria-expanded={isOpen}
              className="w-full text-left py-3.5 flex items-center gap-3"
            >
              <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 leading-snug">{a.question}</span>
              <span className={`text-xs font-bold whitespace-nowrap ${active.yes ? 'text-rose-600' : 'text-emerald-600'}`}>
                {active.yes ? `Yes${active.details.length > 0 ? ` (${active.details.length})` : ''}` : 'No'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {isOpen ? (
              <div className="pb-2">
                {a.modes ? (
                  <div className="pl-4 pr-1 pb-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => switchAllocMode(a.id, 'profit')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                        rowMode === 'profit'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Max Profit
                    </button>
                    <button
                      type="button"
                      onClick={() => switchAllocMode(a.id, 'production')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                        rowMode === 'production'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Max Production
                    </button>
                  </div>
                ) : null}
                {active.details.length > 0 ? (
                  <div>
                    {active.note ? (
                      <div className="pl-4 pr-1 pb-1.5 text-[11px] font-medium text-slate-400">{active.note}</div>
                    ) : null}
                    {shownDetails.map((d, i) => (
                      <DetailRow key={`${d.rowKey}-${i}`} detail={d} />
                    ))}
                    {remaining > 0 || (visibleCount > PAGE_SIZE && active.details.length > PAGE_SIZE) ? (
                      <div className="pl-4 pr-1 pt-1 pb-1 flex items-center gap-3">
                        {remaining > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setVisibleCountById((prev) => ({
                                ...prev,
                                [a.id]: (prev[a.id] ?? PAGE_SIZE) + PAGE_SIZE
                              }))
                            }
                            className="text-xs font-bold text-slate-600 hover:text-slate-900 underline underline-offset-2"
                          >
                            Show more ({Math.min(PAGE_SIZE, remaining)} of {remaining} remaining)
                          </button>
                        ) : null}
                        {visibleCount > PAGE_SIZE && active.details.length > PAGE_SIZE ? (
                          <button
                            type="button"
                            onClick={() =>
                              setVisibleCountById((prev) => ({
                                ...prev,
                                [a.id]: Math.max(PAGE_SIZE, (prev[a.id] ?? PAGE_SIZE) - PAGE_SIZE)
                              }))
                            }
                            className="text-xs font-bold text-slate-500 hover:text-slate-900 underline underline-offset-2"
                          >
                            Show less
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                    {active.summary ? (
                      <div className="pl-4 pr-1 pt-2 mt-1 border-t border-slate-100 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900">
                          {active.summary.mode === 'production' ? 'Total Production' : 'Total Profit'}
                        </span>
                        <span className="font-mono font-semibold">
                          (<span className="text-slate-900">{formatMetricNum(active.summary.current, active.summary.mode)}</span>
                          {' - '}
                          <span className="text-orange-700 font-bold">{formatMetricNum(active.summary.next, active.summary.mode)}</span>
                          {', '}
                          <span
                            className={
                              active.summary.delta < 0
                                ? 'text-rose-600 font-bold'
                                : (active.summary.mode === 'production' ? 'text-blue-600 font-bold' : 'text-emerald-700 font-bold')
                            }
                          >
                            {active.summary.delta >= 0 ? '+' : ''}
                            {formatMetricNum(active.summary.delta, active.summary.mode)}
                          </span>)
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="pl-4 pr-1 pb-1.5 text-xs text-slate-500">
                    {active.note ? <span className="block text-[11px] text-slate-400 mb-1">{active.note}</span> : null}
                    {active.empty}
                  </div>
                )}
                {passiveNotes.length > 0 ? (
                  <div className="pl-4 pr-1 pt-1.5 pb-1 text-[11px] text-slate-400 space-y-0.5">
                    {passiveNotes.map((note, idx) => (
                      <div key={idx}>{note}</div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

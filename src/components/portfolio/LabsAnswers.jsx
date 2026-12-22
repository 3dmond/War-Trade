import React, { useMemo, useState } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import { buildLabsAnswers } from '../../data/labsAnswers';

function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function DetailRow({ detail }) {
  return (
    <div className="w-full pl-4 pr-1 py-2.5">
      <span className="block text-xs font-bold text-slate-900">
        {detail.name}
        {detail.company ? <span className="ml-1.5 font-medium text-slate-400">{detail.company}</span> : null}
      </span>
      <span className="block text-xs font-semibold text-slate-700 leading-snug mt-0.5">{detail.action}</span>
    </div>
  );
}

export default function LabsAnswers({ rows = [], companies = [] }) {
  const companyById = useMemo(() => {
    const map = new Map();
    (companies || []).forEach((c) => map.set(c.id || c._id, c));
    return map;
  }, [companies]);

  const data = useMemo(() => buildLabsAnswers(rows, companyById), [rows, companyById]);
  // Tool distribution is still being tested; keep it out of production builds.
  const answers = import.meta.env.DEV
    ? data.answers
    : data.answers.filter((a) => a.id !== 'toolFit');
  // All answers start closed. Leaving the Lab unmounts this view, so the
  // next visit starts with every answer closed again.
  const [openId, setOpenId] = useState(null);
  const toggle = (id) => setOpenId(openId === id ? null : id);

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
        return (
          <div key={a.id} className="border-b border-slate-100">
            <button
              type="button"
              onClick={() => toggle(a.id)}
              aria-expanded={isOpen}
              className="w-full text-left py-3.5 flex items-center gap-3"
            >
              <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 leading-snug">{a.question}</span>
              <span className={`text-xs font-bold whitespace-nowrap ${a.yes ? 'text-rose-600' : 'text-emerald-600'}`}>
                {a.yes ? 'Yes' : 'No'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {isOpen ? (
              a.details.length > 0 ? (
                <div className="pb-1.5">
                  {a.details.map((d, i) => (
                    <DetailRow key={`${d.rowKey}-${i}`} detail={d} />
                  ))}
                </div>
              ) : (
                <div className="pb-3 text-xs text-slate-500">{a.empty}</div>
              )
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

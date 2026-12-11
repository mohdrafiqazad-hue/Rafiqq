// Ek labour ki entry date-wise (bulk): labour chuno, shuru ki date chuno,
// save karte hi agli khaali date aa jati hai. Purane record bharne ke liye.
// Niyam wahi: save hui entry sirf malik badal/delete kar sakta hai.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../data/DataContext.jsx';
import { useUI } from '../components/ui.jsx';
import { DateBar, MonthCalendar, NumField } from '../components/common.jsx';
import { balanceAt, balanceBefore, fmtRs, parchi } from '../lib/calc.js';
import { addDays, fmtDate, fmtDateLong } from '../lib/dates.js';
import { t } from '../i18n/index.js';
import { ln } from '../lib/translit.js';

const EMPTY = { t: '', r: '', p: '', m: '' };
const toForm = (e) => (e ? { t: String(e.t ?? ''), r: String(e.r ?? ''), p: String(e.p ?? ''), m: String(e.m ?? '') } : EMPTY);

/** date ke baad (usko chhod kar) pehli date jiski entry nahi hai */
export function nextEmptyDate(filled, date) {
  let d = addDays(date, 1);
  for (let i = 0; i < 400 && filled.has(d); i++) d = addDays(d, 1);
  return d;
}

export default function BulkEntry({ labourId, setLabourId, date, setDate, goTab }) {
  const D = useData();
  const { confirm, toast } = useUI();
  const [form, setForm] = useState(EMPTY);
  const firstRef = useRef(null);
  const focusNext = useRef(false);

  const labour = D.labourById.get(labourId) || null;

  // Labour chuna nahi hai to pehla active labour
  useEffect(() => {
    if ((!labour || labour.archived) && D.active.length) setLabourId(D.active[0].id);
  }, [labour, D.active, setLabourId]);

  const list = useMemo(() => (labour ? D.byLabour.get(labour.id) || [] : []), [labour, D.byLabour]);
  const filled = useMemo(() => new Set(list.map((e) => e.d)), [list]);
  const marks = useMemo(() => new Map([...filled].map((d) => [d, 'full'])), [filled]);

  const existing = labour ? D.getEntry(labour.id, date) : null;
  const existingSig = existing ? JSON.stringify(existing) : '';

  useEffect(() => {
    setForm(toForm(existing));
    if (focusNext.current) {
      focusNext.current = false;
      setTimeout(() => firstRef.current?.focus(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labourId, date, existingSig]);

  if (!D.active.length) {
    return (
      <div className="empty-card">
        <p>{t('e.noLabour')}</p>
        <p className="muted">{t('e.noLabourHint')}</p>
        <button className="btn btn-primary" onClick={() => goTab('labour')}>{t('e.addLabour')}</button>
      </div>
    );
  }

  const prev = labour ? balanceBefore(labour, list, date) : { c: 0, m: 0 };
  const rate = existing ? existing.k : D.rate;
  const P = parchi(prev, form, rate);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const anyValue = ['t', 'r', 'p', 'm'].some((k) => form[k] !== '' && Number(form[k]) !== 0);
  const locked = !!existing && !D.can.editEntry;
  const goNextEmpty = () => {
    focusNext.current = true;
    setDate(nextEmptyDate(filled, date));
  };

  const save = async () => {
    if (!labour || locked) return;
    if (!anyValue && !existing) {
      const ok = await confirm({
        title: t('e.emptyTitle'),
        message: t('e.emptyMsg', { name: ln(labour), date: fmtDate(date) }),
        okText: t('e.emptyOk'),
      });
      if (!ok) return;
    }
    if (P.tooManyReturned) {
      const ok = await confirm({
        title: t('e.tooManyTitle'),
        message: t('e.tooManyMsg', { r: P.r, sum: P.prevC + P.t }),
        okText: t('e.tooManyOk'),
      });
      if (!ok) return;
    }
    const e = { l: labour.id, d: date, t: P.t, r: P.r, p: P.p, m: P.mila, k: Number(rate) || 0 };
    D.saveEntry(e, !!existing);
    if (existing) return; // badlav ke baad wahi date rahe
    // Wahi labour, agli khaali date
    const done = new Set(filled);
    done.add(date);
    const nd = nextEmptyDate(done, date);
    focusNext.current = true;
    setDate(nd);
    toast(t('b.saved', { date: fmtDate(date), next: fmtDate(nd) }), 'ok', 2500);
  };

  const del = async () => {
    const ok = await confirm({ title: t('e.delTitle'), message: t('e.delMsg', { name: ln(labour), date: fmtDate(date) }), okText: t('e.delOk'), danger: true });
    if (!ok) return;
    const ok2 = await confirm({ title: t('e.del2Title'), message: t('e.del2Msg'), okText: t('e.del2Ok'), danger: true });
    if (ok2) D.deleteEntry(labour.id, date);
  };

  const monthCount = list.filter((e) => e.d.slice(0, 7) === date.slice(0, 7)).length;
  const recent = [...list].sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 8);

  return (
    <>
      <p className="muted small note">{t('b.help')}</p>

      <div className="chips" role="listbox" aria-label={t('b.pick')}>
        {D.active.map((l) => (
          <button key={l.id} role="option" aria-selected={l.id === labourId} className={`chip ${l.id === labourId ? 'on' : ''}`} onClick={() => setLabourId(l.id)}>
            {ln(l)}
          </button>
        ))}
      </div>

      <DateBar date={date} onChange={setDate} />
      <MonthCalendar date={date} onPick={setDate} marks={marks} legend={[['full', t('b.filled')]]} />
      <div className="chips-info muted">{t('b.count', { n: monthCount })}</div>

      {labour && (
        <div className="card entry-card bulk-card">
          <div className="entry-head">
            <div>
              <div className="entry-name">{ln(labour)}</div>
              <div className="bulk-date">📅 {fmtDateLong(date)}</div>
              <div className="muted small">{t('e.prev', { c: prev.c, m: fmtRs(prev.m) })}</div>
            </div>
            {existing ? <span className="pill pill-green">{t('e.exists')}</span> : <span className="pill">{t('e.new')}</span>}
          </div>

          <div className="grid2">
            <NumField label={t('e.t')} value={form.t} onChange={set('t')} inputRef={firstRef} disabled={locked} />
            <NumField label={t('e.r')} value={form.r} onChange={set('r')} disabled={locked} />
            <NumField label={t('e.p')} value={form.p} onChange={set('p')} disabled={locked} />
            <NumField label={t('e.m')} value={form.m} onChange={set('m')} onEnter={save} disabled={locked} />
          </div>

          {P.tooManyReturned && <div className="warn-box">{t('e.warn', { r: P.r, prev: P.prevC, t: P.t, sum: P.prevC + P.t })}</div>}

          <div className="parchi" aria-label={t('e.parchi')}>
            <div className="parchi-title">{t('e.parchi')}</div>
            <div className="prow"><span>{t('e.pPrev')}</span><b>{P.prevC}</b></div>
            <div className="prow"><span>{t('e.pTaken')}</span><b>{P.t}</b></div>
            <div className="prow"><span>{t('e.pRet')}</span><b>{P.r}</b></div>
            <div className="prow ptotal"><span>{t('e.pCool')}</span><b className={P.coolerBaaki < 0 ? 'neg' : ''}>{P.coolerBaaki}</b></div>
            <div className="psep" />
            <div className="prow"><span>{t('e.pLage', { p: P.p, k: fmtRs(P.k) })}</span><b>{fmtRs(P.paisaBane)}</b></div>
            <div className="prow"><span>{t('e.pPrevM')}</span><b>{fmtRs(P.prevM)}</b></div>
            <div className="prow"><span>{t('e.pMila')}</span><b>{fmtRs(P.mila)}</b></div>
            <div className="prow ptotal"><span>{t('e.pTotal')}</span><b className={P.kulPaisaBaaki < 0 ? 'neg' : ''}>{fmtRs(P.kulPaisaBaaki)}</b></div>
            {existing && Number(existing.k) !== Number(D.rate) && (
              <div className="muted small">{t('e.rateNote', { k: fmtRs(existing.k), now: fmtRs(D.rate) })}</div>
            )}
          </div>

          {locked ? (
            <>
              <div className="lock-box">{t('pm.locked')}</div>
              <button className="btn btn-primary btn-big full" onClick={goNextEmpty}>{t('b.nextEmpty')}</button>
            </>
          ) : existing ? (
            <>
              <div className="row-actions">
                <button className="btn btn-danger-outline" onClick={del}>{t('c.delete')}</button>
                <button className="btn btn-primary btn-big grow" onClick={save}>{t('c.update')}</button>
              </div>
              <button className="btn full" onClick={goNextEmpty}>{t('b.nextEmpty')}</button>
            </>
          ) : (
            <button className="btn btn-primary btn-big full" onClick={save}>{t('b.saveNext')}</button>
          )}
        </div>
      )}

      {labour && (
        <div className="card">
          <div className="card-title">{t('b.recent', { name: ln(labour) })}</div>
          {!recent.length && <p className="muted small">{t('b.none')}</p>}
          {recent.map((e) => {
            const b = balanceAt(labour, list, e.d);
            return (
              <button key={e.d} className={`week-day ${e.d === date ? 'bulk-cur' : ''}`} onClick={() => setDate(e.d)}>
                <span className="week-day-name">{fmtDate(e.d)}</span>
                <span className="week-day-vals">
                  <span>{t('col.t')} <b>{e.t}</b></span>
                  <span>{t('col.m')} <b>{fmtRs(e.m)}</b></span>
                  <span className={`pill ${b.m > 0 ? 'pill-money' : ''}`}>{fmtRs(b.m)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

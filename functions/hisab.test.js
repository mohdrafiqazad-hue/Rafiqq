import { describe, it, expect } from 'vitest';
import {
  balanceAt, chunks, dailyMsg, diffMap, entryAddedMsg, entryChangedMsg, entryRemovedMsg, esc, expenseMsg,
  groupsFromUpdates, istNow, labourAddedMsg, sendTg,
} from './hisab.js';
import { balanceAt as appBalance, groupByLabour } from '../src/lib/calc.js';

const A = { id: 'A', name: 'Naseem', o: 0, ob: { d: '2026-10-31', c: 5, m: 200 } };
const B = { id: 'B', name: 'Rehman <bhai>', o: 1 };
const entries = [
  { l: 'A', d: '2026-10-30', t: 100, r: 0, p: 100, m: 0, k: 10 },
  { l: 'A', d: '2026-11-01', t: 20, r: 5, p: 12, m: 100, k: 10 },
  { l: 'A', d: '2026-11-02', t: 10, r: 12, p: 8, m: 150, k: 12, by: 'Kaleem', byRole: 'manager' },
  { l: 'B', d: '2026-11-02', t: 30, r: 0, p: 20, m: 100, k: 10 },
];

describe('Telegram hisab', () => {
  it('baaki app jaisa hi', () => {
    const list = groupByLabour(entries).get('A');
    for (const d of ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']) {
      expect(balanceAt(A, entries, d)).toEqual(appBalance(A, list, d));
    }
  });
  it('diff: juda, badla, hata (by/at ka badlav badlav nahi)', () => {
    const e1 = { l: 'A', d: '2026-11-01', t: 1 };
    const d = diffMap({ x: e1, y: { l: 'A', d: '2026-11-03', t: 2 } }, { x: { ...e1, by: 'M' }, z: { l: 'B', d: '2026-11-04', t: 3 } });
    expect(d.added.map((e) => e.t)).toEqual([3]);
    expect(d.changed).toEqual([]);
    expect(d.removed.map((e) => e.t)).toEqual([2]);
    const d2 = diffMap({ x: e1 }, { x: { ...e1, t: 9 } });
    expect(d2.changed[0].after.t).toBe(9);
  });
  it('nayi entry ka message', () => {
    const msg = entryAddedMsg(A, entries, entries[2]);
    expect(msg).toContain('Nayi entry</b> · 2 Nov 2026');
    expect(msg).toContain('Le gaye: <b>10</b> | Wapis: <b>12</b> | Lage: <b>8</b>');
    expect(msg).toContain('Paisa bane: <b>₹96</b> (8 × ₹12) | Mila: <b>₹150</b>');
    // 5 + (20-5) + (10-12) = 18 ; 200 + (120-100) + (96-150) = 166
    expect(msg).toContain('Baaki: <b>18 cooler</b> · <b>₹166</b>');
    expect(msg).toContain('Entry: Kaleem (Manager)');
  });
  it('badli / delete', () => {
    const before = entries[2];
    const after = { ...before, t: 11, editedBy: 'Rafiq' };
    expect(entryChangedMsg(A, entries, before, after)).toContain('Pehle: Le gaye <b>10</b>');
    expect(entryChangedMsg(A, entries, before, after)).toContain('Ab: Le gaye <b>11</b>');
    expect(entryRemovedMsg(A, entries, before)).toContain('Entry delete hui');
  });
  it('naam me < > surakshit', () => {
    expect(esc('Rehman <bhai>')).toBe('Rehman &lt;bhai&gt;');
    expect(labourAddedMsg(B)).toContain('Rehman &lt;bhai&gt;');
  });
  it('kharcha', () => {
    const x = { id: 'x1', d: '2026-11-02', c: 'diesel', a: 1500, p: 'Pump', n: '16 litre', by: 'Kaleem', byRole: 'manager' };
    const m = expenseMsg('added', x, []);
    expect(m).toContain('⛽ Diesel: <b>₹1,500</b>');
    expect(m).toContain('Kisko: Pump');
    expect(expenseMsg('added', { ...x, c: 'c_b' }, [{ id: 'c_b', name: 'Bottle' }])).toContain('🏷️ Bottle');
  });
  it('roz ki summary', () => {
    const m = dailyMsg([A, B, { id: 'C', name: 'Mohan', o: 2 }], entries, [{ d: '2026-11-02', c: 'diesel', a: 500 }], [], '2026-11-02');
    expect(m).toContain('Aaj ka hisab</b> · Somvar, 2 Nov 2026');
    expect(m).toContain('Din ka total:</b> le gaye 40, wapis 12, lage 28');
    expect(m).toContain('Aaj ka kharcha: <b>₹500</b>');
    expect(m).toContain('Entry baaki: Mohan');
    // A 18/166, B 30/100
    expect(m).toContain('Sab ka kul baaki: <b>48 cooler</b> · <b>₹266</b>');
  });
  it('lamba message tootta hai', () => {
    const parts = chunks(Array.from({ length: 300 }, (_, i) => `line ${i} ${'x'.repeat(40)}`).join('\n'));
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 3900)).toBe(true);
  });
  it('group list getUpdates se', () => {
    expect(groupsFromUpdates([
      { my_chat_member: { chat: { id: -100123, title: 'MGM Team', type: 'supergroup' } } },
      { message: { chat: { id: 55, type: 'private' } } },
      { message: { chat: { id: -100123, title: 'MGM Team', type: 'supergroup' } } },
    ])).toEqual([{ id: '-100123', title: 'MGM Team' }]);
  });
  it('India ka samay', () => {
    expect(istNow(Date.UTC(2026, 10, 22, 15, 30))).toEqual({ date: '2026-11-22', hour: 21 });
    expect(istNow(Date.UTC(2026, 10, 22, 19, 0))).toEqual({ date: '2026-11-23', hour: 0 });
  });
  it('group supergroup bana to naye id par dobara', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push(body.chat_id);
      if (body.chat_id === '-1') return { ok: false, status: 400, json: async () => ({ ok: false, description: 'group chat was upgraded', parameters: { migrate_to_chat_id: -1009 } }) };
      return { ok: true, status: 200, json: async () => ({ ok: true, result: {} }) };
    };
    let saved = null;
    await sendTg({ token: 'T', chatId: '-1' }, 'hi', { fetchImpl }, (id) => { saved = id; });
    expect(calls).toEqual(['-1', '-1009']);
    expect(saved).toBe('-1009');
  });
});
